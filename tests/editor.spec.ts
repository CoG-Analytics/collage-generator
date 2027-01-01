import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { frames } from "../lib/frames";
import { fullPrint, openSample } from "./projects";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function start(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator(".editor:not([inert])")).toBeVisible();
}
async function checkBrand(page: Page) {
  await expect(page).toHaveTitle("CoG Design Studio");
  const heading = page.getByRole("heading", { name: "CoG Design Studio", level: 1, exact: true });
  await expect(heading).toBeVisible();
  const logo = heading.getByRole("img", { name: "CoG", exact: true });
  await expect(logo).toHaveJSProperty("complete", true);
  expect(await logo.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const icon = await page.locator('link[rel="icon"]').getAttribute("href");
  const svg = icon?.startsWith("data:")
    ? Buffer.from(icon.split(",")[1], "base64").toString()
    : await (await page.request.get(new URL(icon!, page.url()).href)).text();
  expect(svg).toBe(await readFile("app/icon.svg", "utf8"));
  expect(svg.match(/A66 66/g)).toHaveLength(8);
}
const upload = (page: Page) => page.locator('input[type="file"]');
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).click()]);
  const bytes = await readFile(await file.path());
  return { name: file.suggestedFilename(), bytes };
}

test("the studio header keeps the logo and controls separate on wide and narrow screens", async ({ page }) => {
  await start(page);
  await checkBrand(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1024, 941, 800, 631, 430, 390, 356, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const items = await page.locator(".brand, .projects-button, .header-center, .header-right")
      .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect())
        .filter(rect => rect.width).map(({ left, right }) => ({ left, right })));
    expect(items[0].left).toBeGreaterThanOrEqual(0);
    for (let i = 1; i < items.length; i++) {
      expect(items[i].left, `header overlap at ${width}px`).toBeGreaterThanOrEqual(items[i-1].right);
    }
    expect(items.at(-1)!.right).toBeLessThanOrEqual(width);
  }
});

test("40 photos yield 10 ordered JPEGs, a current PNG, and 10 physical PDF pages", async ({ page }) => {
  await start(page);
  const colors = Array.from({ length: 40 }, (_, i) => ({
    r: 20 + i % 5 * 50, g: 20 + Math.floor(i / 5) % 4 * 60, b: 30 + Math.floor(i / 20) * 190
  }));
  const batch = await Promise.all(colors.map(async (background,i) => ({
    name: "photo-" + i + ".jpg", mimeType: "image/jpeg",
    buffer: await sharp({ create: { width: 1000, height: 800, channels: 3, background } }).jpeg().toBuffer()
  })));
  await page.getByTitle("Print size").click();
  await button(page,"Photo size").click();
  await button(page,"2 × 3 in").click();
  await upload(page).setInputFiles(batch);
  await expect(page.locator(".thumb")).toHaveCount(40, { timeout: 20000 });
  await expect(page.locator(".page-nav")).toContainText("1 of 1");
  await expect(page.locator(".paper .placeholder")).toHaveCount(4);
  await expect(button(page, "Download")).toBeDisabled();
  await button(page, "Autofill").click();
  await page.getByRole("menuitem", {name: /Fill & add 9 prints/}).click();
  await expect(page.locator(".page-nav")).toContainText("1 of 10");
  await button(page,"Print guides").click();
  await button(page,"Download").click();
  const archive = await download(page,"Download ZIP");
  const files = unzipSync(archive.bytes);
  expect(Object.keys(files)).toHaveLength(10);
  for (const [index, name] of Object.keys(files).entries()) {
    expect(name).toMatch(new RegExp("-" + String(index+1).padStart(2,"0") + "[.]jpg$"));
    const image = sharp(files[name]);
    expect(await image.metadata()).toMatchObject({ width: 1800, height: 1200, density: 300 });
    const pixels = await image.raw().toBuffer();
    for (let cell = 0; cell < 4; cell++) {
      const start = 3 * ((300 + Math.floor(cell/2)*600)*1800 + 450 + (cell%2)*900);
      const actual = pixels.subarray(start, start+3);
      Object.values(colors[index*4+cell]).forEach((value, k) => expect(Math.abs(actual[k]-value)).toBeLessThan(7));
    }
  }
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(40);
  await button(page,"Print 5").click();
  await button(page,"Download").click();
  await button(page,"PNG").click();
  await page.getByRole("combobox").selectOption("one");
  const png = await download(page,"Download PNG");
  expect(png.name).toMatch(/-05\.png$/);
  expect(await sharp(png.bytes).metadata()).toMatchObject({ format:"png", width:1800, height:1200, density:300 });
  await button(page,"Download").click();
  await button(page,"PDF").click();
  const doc = await PDFDocument.load((await download(page,"Download PDF")).bytes);
  expect(doc.getPageCount()).toBe(10);
  for (const sheet of doc.getPages()) expect(sheet.getSize()).toEqual({width:432, height:288});
});

test("crop, rotate, flip, fit, swap, undo and redo stay on the correct photos", async ({ page }) => {
  await start(page);
  await openSample(page);
  const cell = button(page,"Edit photo 1");
  const bounds = (await cell.boundingBox())!;
  const x = bounds.x + bounds.width/2, y = bounds.y + bounds.height/2;
  const image = cell.locator("img");
  const horizontalPosition = () => image.evaluate(icon => icon.getBoundingClientRect().x);
  const before = await horizontalPosition();
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x-70,y, {steps: 5});
  await page.mouse.up();
  await expect.poll(horizontalPosition).toBeLessThan(before - 55);
  await button(page,"Undo").click();
  await expect.poll(horizontalPosition).toBeCloseTo(before, 1);
  await button(page,"Redo").click();
  await button(page,"Rotate right").click();
  await expect(image).toHaveCSS("transform",/matrix\(0, 1, -1, 0,/);
  await button(page,"Fit photo").click();
  await expect(button(page,"Fit photo")).toHaveAttribute("aria-pressed","true");
  await button(page,"More photo tools").click();
  await button(page,"Flip horizontally").click();
  await expect(image).toHaveAttribute("style", /scale\(-1/);
  await button(page,"Swap photos").click();
  await button(page,"Edit photo 2").click();
  await expect(image).toHaveAttribute("src",/lemons/);
  await button(page,"Done editing").click();
  await button(page,"Switch to portrait").click();
  await button(page,"Download").click();
  await expect(page.getByText("Multiple print sizes")).toBeVisible();
  await page.getByRole("combobox").selectOption("one");
  await expect(page.getByText("1200 × 1800 px · 300 dpi")).toBeVisible();
});

test("project changes, duplicate photos, and favorites persist locally", async ({page}) => {
  await start(page);
  await upload(page).setInputFiles(["public/italy/lemons.jpg", "public/italy/boat.jpg"]);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await button(page, "Autofill").click();
  await page.locator(".project-name").click();
  await page.getByRole("textbox", {name:"Project name"}).fill("Vacation");
  await page.keyboard.press("Enter");
  await button(page,"Edit photo 2").click();
  await button(page,"More photo tools").click();
  await button(page,"Duplicate").click();
  await expect(page.locator(".thumb")).toHaveCount(2);
  await expect(button(page,"Show 2 uses of boat.jpg")).toBeVisible();
  await button(page,"View all").click();
  await button(page,"Favorite Nine photos").click();
  await page.keyboard.press("Escape");
  await button(page,"Projects").click();
  await button(page,"Make a copy").click();
  await expect(page.locator(".project-name")).toHaveText("Vacation copy");
  await button(page,"Projects").click();
  await button(page,"Delete Vacation").click();
  await button(page,"Delete").click();
  await expect(button(page,"Delete Vacation")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".project-name")).toHaveText("Vacation copy");
  await expect(page.locator(".thumb")).toHaveCount(2);
  await expect(button(page,"Show 2 uses of boat.jpg")).toBeVisible();
  await button(page,"View all").click();
  await button(page,"Favorites").click();
  await expect(page.locator(".catalog-item")).toHaveCount(1);
  await page.getByRole("dialog").getByRole("button",{name:"Nine photos",exact:true}).click();
  await expect(page.locator(".paper .cell")).toHaveCount(9);
  await button(page,"Projects").click();
  await button(page,"New project").click();
  await expect(button(page,"Download")).toBeDisabled();
  await upload(page).setInputFiles({name:"broken.jpg",mimeType:"image/jpeg",buffer:Buffer.from("xyz")});
  await expect(page.getByRole("alert").filter({hasText:"broken.jpg"})).toBeVisible();
  await expect(button(page,"Download")).toBeDisabled();
});

test("old favorites cannot put retired paper edges back in either frame library", async ({page}) => {
  await start(page);
  await openSample(page);
  await page.evaluate(() => localStorage.setItem("cog-studio-favorite-frames", JSON.stringify(["scallop","zigzag","stamp"])));
  const library = page.locator(".frame-library");
  const category = library.getByLabel("Frame category");
  const tiles = library.locator(".frame-tile");
  const check = async () => {
    await expect(tiles).toHaveCount(frames.length+1);
    await category.selectOption("Paper");
    await expect(library.getByRole("button",{name:/Zigzag|Scalloped edge/})).toHaveCount(0);
    await expect(library.getByRole("button",{name:/Postage stamp/})).toBeVisible();
    await category.selectOption("Favorites");
    await expect(tiles).toHaveCount(1);
    await expect(tiles.first()).toHaveAccessibleName(/Postage stamp/);
  };
  await button(page,"Edit photo 1").click();
  await button(page,"Change frame").click();
  await check();
  await button(page,"Cancel").click();
  await button(page,"Edit layout").click();
  await check();
});

test("frames preview, cancel, search, keyboard navigation and batch edits stay reversible", async ({ page }) => {
  await start(page);
  await openSample(page);
  const cell = button(page, "Edit photo 1");
  const preview = page.locator(".frame-stage .slot");
  const tiles = page.locator(".frame-tile");
  const category = page.getByLabel("Frame category");
  const search = page.getByRole("searchbox", { name: "Search frames" });
  await expect(button(page, "Change frame")).toHaveCount(0);
  await cell.click();
  await button(page, "Change frame").click();
  await expect(tiles).toHaveCount(frames.length + 1);
  await button(page, "Rectangle").press("ArrowRight");
  await expect(button(page, "Circle")).toHaveAttribute("aria-pressed","true");
  await expect(preview.locator(".photo-mask")).toBeVisible();
  await expect(cell.locator(".photo-mask")).toHaveCount(0);
  await page.getByRole("slider", { name: "Frame zoom" }).press("End");
  await page.keyboard.press("Escape");
  await expect(button(page, "Change frame")).toBeFocused();
  await expect(cell.locator(".photo-mask")).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Photo zoom" })).toHaveValue("1");
  await expect(button(page, "Undo")).toBeDisabled();

  await button(page, "Change frame").click();
  await category.selectOption("Paper");
  await expect(button(page, "Circle")).toHaveCount(0);
  await search.fill("NO_MATCH");
  await expect(page.getByText("No matching frames.")).toBeVisible();
  await button(page, "All frames").click();
  await search.fill("postage");
  await button(page, "Postage stamp").click();
  await button(page, "Favorite Postage stamp").click();
  await page.getByRole("slider", { name: "Frame zoom" }).press("End");
  const image = preview.locator("img");
  const original = await image.getAttribute("style");
  const bounds = (await preview.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width/2, bounds.y + bounds.height/2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width/3, bounds.y + bounds.height/3, { steps: 4 });
  await page.mouse.up();
  // WebKit can render the last move after pointerup. Check the final drag
  // distance before comparing the committed crop to the preview.
  await expect.poll(() => image.evaluate(el =>
    Math.abs(parseFloat((el as HTMLImageElement).style.top) - 100/3))).toBeLessThan(1);
  await expect(image).not.toHaveAttribute("style",original!);
  const draft = await image.getAttribute("style");
  await page.getByLabel("Apply to all 9 photos").check();
  await button(page, "Apply").click();
  await expect(cell.locator("img")).toHaveAttribute("style",draft!);
  await expect(page.locator(".page-list .photo-mask")).toHaveCount(9);
  await button(page, "Undo").click();
  await expect(page.locator(".photo-mask")).toHaveCount(0);
  await button(page, "Redo").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(3);
  await page.reload();
  await expect(page.locator(".page-list .photo-mask")).toHaveCount(9);
  await cell.click();
  await expect(page.getByRole("slider", { name: "Photo zoom" })).toHaveValue("5");
  await button(page, "Change frame").click();
  await category.selectOption("Favorites");
  await expect(tiles).toHaveCount(1);
  await expect(button(page, "Postage stamp")).toHaveAttribute("aria-pressed","true");
  await category.selectOption("All frames");
  await button(page, "Rectangle").click();
  await button(page, "Apply").click();
  await expect(page.locator(".page-list .photo-mask")).toHaveCount(8);
  await expect(cell.locator("img")).toHaveAttribute("style",draft!);
});

test("a new frame survives an immediate reload and print guides reflect its dimensions", async ({page}) => {
  await start(page);
  await openSample(page);
  await button(page, "Edit photo 1").click();
  await button(page, "Change frame").click();
  await button(page, "Circle").click();
  await button(page, "Apply").click();
  await page.reload();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
  await page.getByTitle("Print size").click();
  await button(page, "Photo size").click();
  await button(page, "2 × 3 in").click();
  await button(page, "Print guides").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await expect(page.locator(".guides").first()).toHaveText("3 × 2″");
  await button(page, "Edit photo 1").click();
  await button(page, "Change frame").click();
  await button(page, "Circle").click();
  await button(page, "Apply").click();
  await expect(page.locator(".guides").first()).toHaveText("2 × 2″");
  await expect(page.locator(".guides").nth(1)).toHaveText("3 × 2″");
  await button(page, "Edit photo 1").click();
  await button(page, "Change frame").click();
  await button(page, "Rectangle").click();
  await button(page, "Apply").click();
  await expect(page.locator(".guides").first()).toHaveText("3 × 2″");
});

test("frame holes, paper color and photo transforms agree in the preview, sheet, PNG, JPG and PDF", async ({page}) => {
  await start(page);
  const buffer = await sharp({ create: { width: 1200, height: 1200, channels: 3, background: "#da3932" } })
    .composite([{ input: { create: { width: 600, height: 1200, channels: 3, background: "#183bb3" } }, left: 600, top: 0 }])
    .png().toBuffer();
  await fullPrint(page);
  await upload(page).setInputFiles({ name: "halves.png", mimeType: "image/png", buffer });
  await expect(page.locator(".thumb")).toHaveCount(1);
  await button(page, "Autofill").click();
  await button(page, "Background color").click();
  await button(page, "Sage").click();
  await button(page, "Done").click();
  await button(page, "Edit photo 1").click();
  await button(page, "Rotate right").click();
  await button(page, "More photo tools").click();
  await button(page, "Flip horizontally").click();
  await button(page, "Change frame").click();
  await button(page, "Ring").click();
  const checkRing = async (bytes: Buffer) => {
    const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number, rgb: number[]) => {
      const start = (Math.floor(info.height * y) * info.width + Math.floor(info.width * x)) * 3;
      for (const [i, value] of rgb.entries()) expect(Math.abs(data[start+i] - value)).toBeLessThan(10);
    };
    pixel(.5, .5, [168,200,183]); // The hole is transparent to the paper.
    pixel(.1, .5, [168,200,183]); // A circle stays round on landscape paper.
    pixel(.5, .15, [24,59,179]);
    pixel(.5, .85, [218,57,50]);
  };
  await checkRing(await page.locator(".frame-stage .slot").screenshot({ animations: "disabled" }));
  await button(page, "Apply").click();
  await button(page, "Done editing").click();
  await checkRing(await page.locator(".paper").screenshot());
  await checkRing(await page.locator(".page-list .miniature").screenshot());
  await button(page, "Download").click();
  await checkRing(await page.locator(".export-mini .print").screenshot({ animations: "disabled" }));
  await button(page, "PNG").click();
  await checkRing((await download(page, "Download PNG")).bytes);
  await button(page, "Download").click();
  await button(page, "JPG").click();
  await checkRing((await download(page, "Download JPG")).bytes);
  await button(page, "Download").click();
  await button(page, "PDF").click();
  const pdf = await PDFDocument.load((await download(page, "Download PDF")).bytes);
  const embedded = pdf.context.enumerateIndirectObjects().map(([,object]) => object).find(
    (object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")
  );
  expect(embedded).toBeDefined();
  await checkRing(Buffer.from(embedded!.getContents()));
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("edits a photo, chooses a grid and changes spacing using touch", async ({ page }) => {
    await start(page);
    await openSample(page);
    const tap = (name: string) => button(page, name).tap();
    await tap("Edit photo 2");
    await tap("Rotate right");
    await expect(button(page,"Edit photo 2").locator("img")).toHaveAttribute("style", /90deg/);
    await tap("Done editing");
    await tap("Layouts");
    await tap("Four photos");
    await expect(page.locator(".paper .cell")).toHaveCount(4);
    await tap("Spacing");
    await tap("Background color");
    await tap("Sage");
    await tap("Done");
    await expect(page.locator(".paper")).toHaveCSS("background-color","rgb(168, 200, 183)");
    await tap("Next print");
    await expect(button(page,"Print 2")).toHaveAttribute("aria-current", "page");
    await tap("Photos");
    await tap("Projects");
    const title = page.getByRole("textbox", {name:"Project name"});
    await title.fill("Trip");
    await title.press("Enter");
    await tap("Close");
    await tap("Download");
    await expect(page.getByRole("dialog")).toBeVisible();
    await tap("Close");
    for (const width of [320,360,390,430,768]) {
      await page.setViewportSize({width, height: width === 320 ? 568 : 844});
      const overflow = await page.locator(".editor").evaluate(el => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeLessThan(2);
      const rect = await page.locator(".paper").boundingBox();
      expect(rect!.width).toBeGreaterThan(width * 0.65);
      expect(rect!.x + rect!.width).toBeLessThan(width);
    }
  });

  test("frames remain reachable on small touchscreens in both orientations", async ({page}) => {
    await start(page);
    await openSample(page);
    await button(page, "Edit photo 2").tap();
    for (const [width,height] of [[320,568],[390,844],[430,932],[568,320],[640,360],[800,1024],[801,900]]) {
      await page.setViewportSize({width,height});
      const toolbar = (await page.locator(".photo-tools").boundingBox())!;
      expect(toolbar.x).toBeGreaterThanOrEqual(0);
      expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(width);
      await button(page, "Change frame").tap();
      await button(page, "Heart").tap();
      await expect(page.locator(".frame-stage .photo-mask")).toBeInViewport({ratio: .95});
      await expect(button(page, "Apply")).toBeInViewport({ratio: .95});
      await expect(page.locator(".frame-grid")).toBeInViewport({ratio: .95});
      await button(page, "Apply").tap();
      await expect(button(page, "Edit photo 2").locator(".photo-mask")).toBeVisible();
    }
  });
});

test("portable file opens without networking and exports", async ({page, context, browserName}) => {
  test.skip(browserName !== "chromium", "Portable file smoke test uses desktop Chrome");
  const remote: string[] = [];
  page.on("request", request => { if (request.url().startsWith("http")) remote.push(request.url()); });
  await context.setOffline(true);
  await start(page, pathToFileURL(resolve("offline/CoG Design Studio.html")).toString());
  await openSample(page);
  await checkBrand(page);
  await button(page,"Edit photo 1").click();
  await button(page,"Change frame").click();
  await button(page,"Letter A").click();
  await button(page,"Apply").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
  await button(page,"Download").click();
  await page.getByRole("combobox").selectOption("one");
  const jpg = await download(page,"Download JPG");
  expect(await sharp(jpg.bytes).metadata()).toMatchObject({width:1800,height:1200,density:300});
  const corner = await sharp(jpg.bytes).extract({left: 100, top: 100, width: 1, height: 1}).raw().toBuffer();
  expect([...corner].every(value => value > 247)).toBe(true);
  expect(remote).toEqual([]);
});

test("checks the default editor and its dialogs for accessibility regressions", async ({page, browserName}) => {
  test.skip(browserName !== "chromium", "Accessibility scan on Chromium");
  // Sample the rendered colors, outside the dialog's fade-in transition.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page);
  for (const name of ["", "View all", "Print size", "Download", "Projects", "Quick tour", "Background color", "Change frame"]) {
    if (name === "Download") await openSample(page);
    if (name === "Change frame") await button(page, "Edit photo 1").click();
    if (name === "Print size") await page.getByTitle(name).click();
    else if (name) await button(page,name).click();
    if (name) await expect(page.getByRole("dialog")).toBeVisible();
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(report.violations.map(rule => [rule.id, rule.nodes.map(n => n.target)]), name).toEqual([]);
    if (name) await page.keyboard.press("Escape");
  }
});
