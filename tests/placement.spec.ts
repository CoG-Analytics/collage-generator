import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { openSample, startBlank } from "./projects";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tile = (page: Page, i: number) => button(page, "Edit photo " + i);
const source = (page: Page, i: number) => button(page, "Select photo " + i);
const item = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });

test.beforeEach(async ({page}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openSample(page);
  await expect(page.locator(".paper")).toBeVisible();
});

test("sidebar drags make independent copies, including over the grip, without changing prints", async ({page}) => {
  const original = tile(page, 1).locator("img");
  const firstCrop = await original.getAttribute("style");
  const order = await page.locator(".thumb img").evaluateAll(nodes => nodes.map(n => n.getAttribute("src")));
  await tile(page, 2).click();
  await button(page, "Change frame").click();
  await button(page, "Heart").click();
  await button(page, "Apply").click();
  await source(page, 1).dragTo(page.locator('.cell[aria-pressed="true"] + .swap-handle'));
  await expect(tile(page, 2).locator(".photo-mask img")).toHaveAttribute("src", /manarola/);
  await expect(original).toHaveAttribute("src", /manarola/);
  await button(page, "Rotate right").click();
  await expect(tile(page, 2).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await expect(original).toHaveAttribute("style", firstCrop!);
  await expect(button(page, "Show 2 uses of Manarola")).toBeVisible();
  await button(page, "Print 2").click();
  await source(page, 1).dragTo(tile(page, 5));
  await expect(tile(page, 5).locator("img")).toHaveAttribute("src", /manarola/);
  await expect(tile(page, 5)).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Print 2")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "Print 1").locator('img[src*="manarola"]')).toHaveCount(2);
  await expect(page.locator(".thumb")).toHaveCount(9);
  await expect(source(page, 5)).toHaveAttribute("title", /Vespa.*Not used/);
  await source(page, 1).dragTo(source(page, 8));
  expect(await page.locator(".thumb img").evaluateAll(nodes => nodes.map(n => n.getAttribute("src")))).toEqual(order);
  await button(page, "Show 3 uses of Manarola").click();
  await expect(page.locator(".paper [data-match]")).toHaveCount(1);
  await expect(page.locator(".page-list [data-match]")).toHaveCount(3);
  await expect(button(page, "Print 1")).toHaveAttribute("aria-description", "Manarola · Frames 1, 2");
  await expect(button(page, "Print 2")).toHaveAttribute("aria-description", "Manarola · Frame 2");
  await page.keyboard.press("Escape");
  await expect(tile(page, 5)).toHaveAttribute("aria-pressed", "true");
  await button(page, "Undo").click();
  await expect(tile(page, 5).locator("img")).toHaveAttribute("src", /vespa/);
  await expect(button(page, "Show 2 uses of Manarola")).toBeVisible();
  await button(page, "Redo").click();
  await page.reload();
  await expect(button(page, "Show 3 uses of Manarola")).toBeVisible();
  await expect(source(page, 5)).toHaveAttribute("title", /Vespa.*Not used/);
  await expect(original).toHaveAttribute("style", firstCrop!);
});

test("a click inspects without navigating or editing, and placing requires a target", async ({page}) => {
  await button(page, "Print 2").click();
  await source(page, 1).click();
  await expect(button(page, "Print 2")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".paper [data-match]")).toHaveCount(0);
  await expect(page.locator(".paper .slot").first()).toHaveCSS("opacity", "1");
  await expect(button(page, "Print 1").locator("[data-match]")).toHaveCount(1);
  await source(page, 1).press("ArrowRight");
  await expect(source(page, 2)).toBeFocused();
  await expect(button(page, "Print 2")).toHaveAttribute("aria-current", "page");
  await expect(button(page, "Undo")).toBeDisabled();
  await button(page, "Place").click();
  await expect(button(page, "Undo")).toBeDisabled();
  await tile(page, 5).click();
  await expect(tile(page, 5).locator("img")).toHaveAttribute("src", /lemons/);
  await button(page, "Show 2 uses of Lemons").click();
  await button(page, "Previous print using this photo").click();
  await expect(button(page, "Print 1")).toHaveAttribute("aria-current","page");
  await expect(page.locator(".paper [data-match] img")).toHaveAttribute("src", /lemons/);
  await button(page, "Next print using this photo").click();
  await button(page, "Close photo highlights").click();
  await expect(page.locator("[data-match]")).toHaveCount(0);
  await expect(tile(page, 5).locator("img")).toHaveAttribute("src", /lemons/);
});

test("small movements select without editing and dragging a usage badge places a copy", async ({page}) => {
  const photo = tile(page, 1);
  const bounds = (await photo.boundingBox())!;
  const original = await photo.locator("img").getAttribute("style");
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+2,y+1);
  await page.mouse.up();
  await expect(photo).toHaveAttribute("aria-pressed", "true");
  await expect(photo.locator("img")).toHaveAttribute("style", original!);
  await expect(button(page, "Undo")).toBeDisabled();
  // This photo fits the frame vertically. Only horizontal movement is possible.
  await photo.press("ArrowDown");
  await expect(button(page, "Undo")).toBeDisabled();
  await photo.press("ArrowRight");
  await expect(photo.locator("img")).not.toHaveAttribute("style", original!);
  await button(page, "Undo").click();
  await source(page, 1).dragTo(tile(page, 2));
  await button(page, "Show 2 uses of Manarola").dragTo(tile(page, 3));
  await expect(button(page, "Show 3 uses of Manarola")).toBeVisible();
  await expect(page.locator(".paper [data-match]")).toHaveCount(0);
  await expect(photo.locator("img")).toHaveAttribute("style", original!);
});

test("explicit placement can follow a print choice and clearing a frame leaves its neighbors intact", async ({page}) => {
  await source(page, 2).press("Enter");
  await button(page, "Place").press("Enter");
  await button(page, "Print 3").press("Enter");
  await expect(button(page, "Cancel placement")).toBeVisible();
  await expect(button(page, "Undo")).toBeDisabled();
  await tile(page, 8).press("Enter");
  await expect(tile(page, 8).locator("img")).toHaveAttribute("src", /lemons/);
  await expect(button(page, "Show 2 uses of Lemons")).toBeVisible();
  await tile(page, 8).click({button: "right"});
  await item(page, "Remove photo").click();
  await expect(tile(page, 7).locator("img")).toHaveAttribute("src", /gelato/);
  await expect(tile(page, 9).locator("img")).toHaveAttribute("src", /positano/);
  await expect(page.locator(".usage-badge")).toHaveCount(0);
  await expect(button(page, "Print 3")).toHaveAttribute("aria-current", "page");
  await button(page, "Add a photo").click({button: "right"});
  await item(page, "Choose photo").click();
  await button(page, "Use Umbrellas").click();
  await expect(tile(page, 8).locator("img")).toHaveAttribute("src", /umbrellas/);
  await expect(page.locator(".thumb")).toHaveCount(9);
});

test("dropping one file from the device or choosing it replaces only the target", async ({page}) => {
  await button(page, "Print 2").click();
  await button(page, "Zoom in").click();
  await tile(page, 5).click();
  await button(page, "Change frame").click();
  await button(page, "Circle").click();
  await button(page, "Apply").click();
  const file = { name: "new.png", mimeType: "image/png", buffer: await sharp({
    create: { width: 160, height: 120, channels: 3, background: "#445566" }
  }).png().toBuffer() };
  await tile(page, 5).drop({files:file});
  await expect(tile(page, 5)).toHaveAttribute("aria-description", /new.png.*Circle/);
  await expect(tile(page, 4).locator("img")).toHaveAttribute("src", /flowers/);
  await expect(tile(page, 6).locator("img")).toHaveAttribute("src", /boat/);
  await expect(button(page, "Print 2")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".zoom-number")).toContainText("110%");
  await expect(page.locator(".thumb")).toHaveCount(10);
  await expect(page.locator(".file-overlay")).toHaveCount(0);
  await tile(page, 4).click({ button: "right" });
  await item(page, "Replace photo").click();
  const pending = page.waitForEvent("filechooser");
  await button(page, "From device").click();
  const chooser = await pending;
  expect(chooser.isMultiple()).toBe(false);
  await chooser.setFiles(file);
  await expect(button(page, "Show 2 uses of new.png")).toBeVisible();
  await expect(tile(page, 5)).toHaveAttribute("aria-description", /new.png.*Circle/);
  await expect(tile(page, 4)).toHaveAttribute("aria-description", "new.png");
  await expect(page.locator(".thumb")).toHaveCount(10);
  await page.reload();
  await button(page, "Print 2").click();
  await expect(button(page, "Show 2 uses of new.png")).toBeVisible();
  await expect(source(page, 4)).toHaveAttribute("title", /Flowers.*Not used/);
  await expect(source(page, 5)).toHaveAttribute("title", /Vespa.*Not used/);
});

// Re-create either generation of the flat format in an isolated browser.
async function saveFlatProject(page: Page, withLibrary: boolean) {
  await page.evaluate(keepSources => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("snapstitch");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const get = store.get("italy");
      get.onsuccess = () => {
        const { id, title, sample, prints, sourceIds } = get.result;
        const saved = { ...prints[0], id, title, sample, ...(keepSources && {sourceIds}),
          photos: prints.flatMap((sheet: {photos: unknown[]}) => sheet.photos) };
        if (!keepSources) saved.photos.push({ ...saved.photos[0], id: "earlier-copy" });
        store.put(saved, "italy");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), withLibrary);
}

test("flat projects with a library keep empty positions, unused originals and print boundaries", async ({page}) => {
  const click = (name: string) => button(page, name).click();
  await click("Print 2");
  await tile(page, 6).click();
  await click("Rotate right");
  await tile(page, 5).click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".paper .placeholder")).toHaveCount(1);
  await saveFlatProject(page, true);
  await page.reload();
  await click("Print 2");
  await expect(page.locator(".thumb")).toHaveCount(9);
  await expect(source(page, 5)).toHaveAttribute("title", /Vespa.*Not used/);
  await expect(page.locator(".paper .slot").nth(1).locator(".placeholder")).toBeVisible();
  await click("Side by side");
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await expect(page.locator(".paper img")).toHaveCount(1);
  await page.reload();
  await click("Print 2");
  await click("Large left");
  await expect(tile(page, 6).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await expect(tile(page, 6).locator("img")).toHaveAttribute("src", /boat/);
  await expect(page.locator(".paper .slot").nth(1).locator(".placeholder")).toBeVisible();
  await click("Print 3");
  await expect(tile(page, 7).locator("img")).toHaveAttribute("src", /gelato/);
});

test("a project saved before separate libraries retains its copies, crops and unused originals after editing", async ({page}) => {
  await tile(page, 1).click();
  await button(page, "Rotate right").click();
  await saveFlatProject(page, false);
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(9);
  await expect(button(page, "Show 2 uses of Manarola")).toBeVisible();
  await button(page, "Print 4").click();
  await expect(tile(page, 10).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await button(page, "Print 1").click();
  await source(page, 1).dragTo(tile(page, 2));
  await expect(button(page, "Show 3 uses of Manarola")).toBeVisible();
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(9);
  await expect(source(page, 2)).toHaveAttribute("title", /Lemons.*Not used/);
  await expect(button(page, "Show 3 uses of Manarola")).toBeVisible();
  await expect(tile(page, 1).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await expect(tile(page, 2).locator("img")).toHaveAttribute("style", /rotate\(0deg\)/);
});

test("only the grip swaps two local photos, keeping the frames in place", async ({page}) => {
  await tile(page, 1).click();
  await button(page, "Change frame").click();
  await button(page, "Circle").click();
  await button(page, "Apply").click();
  await button(page, "Rotate right").click();
  const otherPrint = await button(page, "Print 2").innerHTML();
  const grip = page.locator('.cell[aria-pressed="true"] + .swap-handle');
  await grip.dragTo(button(page, "Print 2"));
  await expect(tile(page, 1).locator(".photo-mask img")).toHaveAttribute("src", /manarola/);
  await expect(page.locator(".swap-ghost")).toHaveCount(0);
  await grip.dragTo(tile(page, 3));
  await expect(tile(page, 1).locator(".photo-mask img")).toHaveAttribute("src", /beach/);
  await expect(tile(page, 3).locator("img")).toHaveAttribute("src", /manarola/);
  await expect(tile(page, 3).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await expect(tile(page, 3).locator(".photo-mask")).toHaveCount(0);
  expect(await button(page, "Print 2").innerHTML()).toEqual(otherPrint);
  await expect(page.locator(".usage-badge")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(tile(page, 1).locator(".photo-mask img")).toHaveAttribute("src", /manarola/);
  await button(page, "Swap photos").click();
  await button(page, "Print 2").click();
  await tile(page, 4).click();
  await expect(tile(page, 4).locator("img")).toHaveAttribute("src", /flowers/);
  await expect(button(page, "Print 1").locator(".photo-mask img")).toHaveAttribute("src", /manarola/);
});

test("context menus act on the clicked item and support keyboard dismissal", async ({page}) => {
  await tile(page, 2).click({button:"right"});
  await expect(item(page, "Replace photo")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(item(page, "Change frame")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, "Undo")).toBeDisabled();
  await tile(page, 3).press("Shift+F10");
  await item(page, "Replace photo").click();
  await button(page, "Use Manarola").click();
  await expect(tile(page, 1).locator("img")).toHaveAttribute("src", /manarola/);
  await expect(tile(page, 2).locator("img")).toHaveAttribute("src", /lemons/);
  await expect(tile(page, 3).locator("img")).toHaveAttribute("src", /manarola/);
  await source(page, 3).click({button:"right"});
  await item(page, "Place on print").click();
  await tile(page, 3).click();
  await expect(tile(page, 3).locator("img")).toHaveAttribute("src", /beach/);
  await source(page, 4).press("Shift+F10");
  await item(page, "Show uses").click();
  await expect(button(page, "Print 2").locator("[data-match]")).toHaveCount(1);
  await expect(button(page, "Print 1")).toHaveAttribute("aria-current","page");
});

test("an empty slot accepts a copy without filling earlier gaps; saved positions export correctly", async ({page}) => {
  await button(page, "Four photos").click();
  await button(page, "Add print").click();
  await source(page, 9).dragTo(page.locator(".paper .cell").first());
  await source(page, 1).dragTo(page.locator(".paper .cell").last());
  await expect(tile(page, 14).locator("img")).toHaveAttribute("src", /manarola/);
  await expect(page.locator(".paper .placeholder")).toHaveCount(2);
  await page.reload();
  await button(page, "Print 4").click();
  await expect(tile(page, 14).locator("img")).toHaveAttribute("src", /manarola/);
  await expect(page.locator(".paper .placeholder")).toHaveCount(2);
  await button(page, "Download").click();
  await button(page, "PNG").click();
  await page.getByRole("combobox").selectOption("one");
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, "Download PNG").click()]);
  const data = await sharp(await readFile(await file.path())).removeAlpha().raw().toBuffer();
  const white = (x: number, y: number) => data.subarray(3*(y*1800+x), 3*(y*1800+x)+3).every(c => c === 255);
  expect(white(1350,300)).toBe(true);
  expect(white(450,900)).toBe(true);
  expect(white(1350,900)).toBe(false);
});

test("repeated files share one thumbnail, while different files with the same name remain distinct", async ({page}) => {
  await startBlank(page);
  const [red, green] = await Promise.all(["#ee2222", "#119944"].map(background =>
    sharp({ create: { width: 320, height: 240, channels: 3, background } }).png().toBuffer()));
  await page.locator("input[type=file]").setInputFiles([
    { name: "red.png", mimeType: "image/png", buffer: red },
    { name: "renamed.png", mimeType: "image/png", buffer: red },
    { name: "red.png", mimeType: "image/png", buffer: green }
  ]);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await expect(page.locator(".paper .cell img")).toHaveCount(0);
  await button(page, "Autofill").click();
  await expect(page.locator(".paper .cell img")).toHaveCount(2);
  await source(page, 1).dragTo(page.locator(".paper .placeholder"));
  await expect(button(page, "Show 2 uses of red.png")).toBeVisible();
  await expect(page.locator(".paper .cell img")).toHaveCount(3);
  await source(page, 1).dragTo(tile(page, 2));
  await expect(button(page, "Show 3 uses of red.png")).toBeVisible();
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(2);
  await expect(source(page, 2)).toHaveAttribute("title", /Not used/);
  await button(page, "Show 3 uses of red.png").click();
  await expect(page.locator(".paper [data-match]")).toHaveCount(3);
  await source(page, 2).dragTo(tile(page, 2));
  await expect(button(page, "Show 2 uses of red.png")).toBeVisible();
  await expect(source(page, 2)).toHaveAttribute("title", /Used once/);
});

test("touch users can inspect, place and swap without long presses", async ({browser,baseURL}) => {
  const context = await browser.newContext({ baseURL, viewport: {width: 320, height: 568}, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await openSample(page);
    await source(page, 2).tap();
    await expect(button(page, "Undo")).toBeDisabled();
    await button(page, "Place").tap();
    await tile(page, 1).tap();
    await button(page, "Show 2 uses of Lemons").tap();
    await expect(page.locator(".paper [data-match]")).toHaveCount(2);
    await expect(page.locator(".source-tools")).toBeInViewport({ratio:.98});
    await button(page, "Close photo highlights").tap();
    await page.locator('.cell[aria-pressed="true"] + .swap-handle').tap();
    await tile(page, 3).tap();
    await expect(tile(page, 1).locator("img")).toHaveAttribute("src", /beach/);
    await expect(tile(page, 3).locator("img")).toHaveAttribute("src", /lemons/);
    await source(page, 1).tap();
    await button(page, "Remove Manarola from library").tap();
    await expect(page.locator(".thumb")).toHaveCount(8);
    await button(page, "Undo").tap();
    await expect(page.locator(".thumb")).toHaveCount(9);
    await button(page, "More photo tools").tap();
    await button(page, "Replace photo").tap();
    await button(page, "Use Manarola").tap();
    await expect(tile(page, 3).locator("img")).toHaveAttribute("src", /manarola/);
    await expect(page.locator(".usage-badge")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("fast touch drags cancel cleanly and respond to the first tap on Undo", async ({browser,browserName,baseURL}) => {
  test.skip(browserName !== "chromium", "Touch move and cancel events use Chromium's device emulation");
  const context = await browser.newContext({ baseURL, viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await page.goto("/");
    await openSample(page);
    const center = async (target: Locator) => {
      const box = (await target.boundingBox())!;
      return { x: box.x + box.width/2, y: box.y + box.height/2 };
    };
    const drag = async (from: Locator, to: Locator, cancel = false) => {
      const a = await center(from), b = await center(to);
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
      for (let i = 1; i <= 7; i++) {
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
          { x: a.x + (b.x-a.x)*i/7, y: a.y + (b.y-a.y)*i/7 }
        ] });
      }
      await session.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
    };
    const first = tile(page, 1), second = tile(page, 2);
    await first.tap();
    const handle = page.locator('.cell[aria-pressed="true"] + .swap-handle');
    const undo = button(page, "Undo");
    await drag(handle, second, true);
    await expect(page.locator(".swap-ghost")).toHaveCount(0);
    await expect(undo).toBeDisabled();
    await drag(handle, button(page, "Print 2"));
    await expect(undo).toBeDisabled();
    await drag(handle, second);
    await expect(first.locator("img")).toHaveAttribute("src", /lemons/);
    await undo.tap();
    await expect(first.locator("img")).toHaveAttribute("src", /manarola/);
    const before = await first.locator("img").getAttribute("style");
    await drag(first, second);
    await expect(first.locator("img")).not.toHaveAttribute("style", before!);
    await expect(first.locator("img")).toHaveAttribute("src", /manarola/);
    await undo.tap();
    await expect(first.locator("img")).toHaveAttribute("style", before!);
    await expect(undo).toBeDisabled();
  } finally {
    await context.close();
  }
});

test("the photo controls, context menu and reuse highlights are accessible", async ({page,browserName}) => {
  test.skip(browserName !== "chromium", "Accessibility scan on Chromium");
  const check = async () => {
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(report.violations.map(rule => [rule.id, rule.nodes.map(n => n.target)])).toEqual([]);
  };
  await source(page, 1).dragTo(tile(page, 3));
  await check();
  await button(page, "Show 2 uses of Manarola").click();
  await check();
  await tile(page, 1).click({button: "right"});
  await check();
  await item(page, "Replace photo").click();
  await expect(button(page, "Use Manarola, already used 2 times")).toContainText("×2");
  await check();
});
