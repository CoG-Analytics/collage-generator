import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { fullPrint, openSample, startBlank } from "./projects";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sheet = (page: Page, number: number) => button(page, "Print " + number);
const slot = (page: Page, i: number) => page.locator(".paper .slot").nth(i);
const item = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).click()]);
  return readFile(await file.path());
}

test.beforeEach(async ({page}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openSample(page);
  await expect(page.locator(".paper")).toBeVisible();
});

test("hover swaps directly without selecting on hover, even when a different photo is selected", async ({page}) => {
  await expect(button(page, "Shuffle photos")).toHaveCount(0);
  const first = slot(page,0), second = slot(page,1), third = slot(page,2);
  await second.hover();
  await expect(second.locator(".swap-handle")).toBeVisible();
  await expect(page.locator('.paper [aria-pressed="true"]')).toHaveCount(0);
  await expect(button(page,"Undo")).toBeDisabled();
  await second.locator(".swap-handle").dragTo(first);
  await expect(first.locator("img")).toHaveAttribute("src",/lemons/);
  await expect(second.locator("img")).toHaveAttribute("src",/manarola/);
  await third.hover();
  await expect(first.locator(".cell")).toHaveAttribute("aria-pressed","true");
  await expect(third.locator(".swap-handle")).toBeVisible();
  await third.locator(".swap-handle").dragTo(second);
  await expect(second.locator("img")).toHaveAttribute("src",/beach/);
  await expect(third.locator("img")).toHaveAttribute("src",/manarola/);
  await expect(first.locator("img")).toHaveAttribute("src",/lemons/);
  await expect(sheet(page,1)).toHaveAttribute("aria-current","page");
  await button(page, "Undo").click();
  await first.hover();
  await first.locator(".swap-handle").click();
  await expect(button(page, "Cancel swap")).toBeVisible();
  await third.click();
  await expect(first.locator("img")).toHaveAttribute("src",/beach/);
  await expect(third.locator("img")).toHaveAttribute("src",/lemons/);
});

test("dense grids leave the photo center free for selection and keep a usable grip", async ({page}) => {
  const click = (name: string) => button(page, name).click();
  await click("Edit layout");
  await click("Grid");
  await click("Whole layout");
  await click("6 columns, 6 rows");
  await click("Done");
  for (const [width, height] of [[1200, 700], [880, 760]]) {
    await page.setViewportSize({width, height});
    const photo = slot(page, 0);
    await photo.hover();
    await expect(photo.locator(".swap-handle")).toBeVisible();
    const box = (await photo.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(photo.locator(".cell")).toHaveAttribute("aria-pressed", "true");
    await expect(button(page, "Cancel swap")).toHaveCount(0);
    await click("Done editing");
  }
  await slot(page, 1).hover();
  await slot(page, 1).locator(".swap-handle").dragTo(slot(page, 0));
  await expect(slot(page, 0).locator("img")).toHaveAttribute("src", /lemons/);
});

test("a smaller layout hides only its own extra frames and restores them after saving", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  await sheet(page,2).click();
  const neighbors = [await sheet(page,1).innerHTML(),await sheet(page,3).innerHTML()];
  await button(page,"Select photo 1").dragTo(slot(page,2));
  await click("Change frame");
  await click("Arch");
  await expect(button(page,"Rotate both")).toHaveCount(0);
  await page.getByRole("slider",{name:"Frame zoom"}).press("End");
  await click("Apply");
  await click("Rotate right");
  await click("Edit layout");
  await click("Rotate frame");
  await click("Done");
  const original = await slot(page,2).locator("img").getAttribute("style");
  await expect(button(page,"Show 2 uses of Manarola")).toBeVisible();
  await click("Zoom in");
  await click("Side by side");
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await expect(page.locator(".paper .cell")).toHaveCount(2);
  await expect(sheet(page,2)).toHaveAttribute("aria-current","page");
  await expect(page.locator(".zoom-number")).toContainText("110%");
  await expect(page.locator(".usage-badge")).toHaveCount(0);
  await expect(page.locator(".page-list .photo-mask")).toHaveCount(0);
  await expect(slot(page,0).locator("img")).toHaveAttribute("src",/flowers/);
  await expect(slot(page,1).locator("img")).toHaveAttribute("src",/vespa/);
  await slot(page,0).hover();
  await slot(page,0).locator(".swap-handle").dragTo(slot(page,1));
  await click("Two rows");
  expect(await sheet(page,1).innerHTML()).toEqual(neighbors[0]);
  expect(await sheet(page,3).innerHTML()).toEqual(neighbors[1]);
  await page.reload();
  await sheet(page,2).click();
  await expect(button(page,"Two rows")).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".paper .cell")).toHaveCount(2);
  await click("View all");
  await click("Six photos");
  await expect(page.locator(".paper .placeholder")).toHaveCount(3);
  await expect(slot(page,0).locator("img")).toHaveAttribute("src",/vespa/);
  await expect(slot(page,1).locator("img")).toHaveAttribute("src",/flowers/);
  await expect(slot(page,2).locator("img")).toHaveAttribute("src",/manarola/);
  await expect(slot(page,2).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await expect(button(page,"Show 2 uses of Manarola")).toBeVisible();
  await click("Layout 1");
  await expect(slot(page,2).locator("img")).toHaveAttribute("style", original!);
  await expect(slot(page,2).locator("path").first()).toHaveAttribute("transform",/rotate\(90/);
  await click("View all");
  await click("Full print");
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await expect(page.locator(".paper .cell")).toHaveCount(1);
  await click("Undo");
  await expect(slot(page,2).locator("img")).toHaveAttribute("style",original!);
  await click("Redo");
  await expect(sheet(page,2)).toHaveAttribute("aria-current","page");
  await expect(page.locator(".paper .cell")).toHaveCount(1);
});

test("rapid layout changes save the last choice when reloading immediately", async ({page}) => {
  await sheet(page, 2).click();
  for (const count of [2, 6]) {
    const last = count === 2 ? "Side by side" : "Six photos";
    const buttons = await Promise.all(["Four photos", "Two rows", "Large left", "Four photos", last]
      .map(name => button(page, name).elementHandle()));
    // Separate events for the initial save, then one synchronous burst.
    // Reload immediately both times without waiting for storage.
    await page.evaluate(async ({elements, separate}) => {
      for (const el of elements) {
        (el as HTMLElement).click();
        if (separate) await new Promise(resolve => setTimeout(resolve, 0));
      }
    }, {elements: buttons, separate: count === 2});
    await expect(page.locator(".paper .cell")).toHaveCount(count);
    await page.reload();
    await sheet(page, 2).click();
    await expect(page.locator(".paper .cell")).toHaveCount(count);
    await expect(sheet(page, 1).locator("img")).toHaveCount(3);
    await expect(sheet(page, 3).locator("img")).toHaveCount(3);
  }
});

test("exact cutouts and custom grids keep the same print, gaps in the sequence and hidden edits", async ({page}) => {
  const click = (name: string) => button(page, name).click();
  const cutouts = async (size: string) => {
    await page.getByTitle("Print size").click();
    await click("Photo size");
    await click(size);
  };
  await sheet(page, 2).click();
  const previous = await sheet(page, 1).innerHTML(), next = await sheet(page, 3).innerHTML();
  await cutouts("2 × 3 in");
  await button(page, "Select photo 2").dragTo(slot(page, 3));
  await click("Rotate right");
  const rotated = await slot(page, 3).locator("img").getAttribute("style");
  await slot(page, 1).click();
  await page.keyboard.press("Delete");
  await cutouts("3 × 4 in");
  await expect(page.locator(".paper .cell")).toHaveCount(2);
  await expect(slot(page, 1).locator(".placeholder")).toBeVisible();
  await click("Edit layout");
  await click("Grid");
  await click("Whole layout");
  await click("3 columns, 3 rows");
  await click("Done");
  await expect(page.locator(".paper .cell")).toHaveCount(9);
  await expect(slot(page, 1).locator(".placeholder")).toBeVisible();
  await expect(slot(page, 2).locator("img")).toHaveAttribute("src", /boat/);
  await expect(slot(page, 3).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
  await cutouts("2 × 3 in");
  await expect(slot(page, 3).locator("img")).toHaveAttribute("style", rotated!);
  await expect(sheet(page, 2)).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".page-list button")).toHaveCount(3);
  expect(await sheet(page, 1).innerHTML()).toEqual(previous);
  expect(await sheet(page, 3).innerHTML()).toEqual(next);
});

test.describe("phone print tools", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });
  test("touch can add a print, turn its photo and frame separately, and manage the print", async ({page}) => {
    const tap = (name: string) => button(page, name).tap();
    for (const [width, height] of [[390,844], [568,320], [320,568]]) {
      await page.setViewportSize({width, height});
      await expect(button(page, "Add print").getByText("Add print")).toBeInViewport({ratio: .98});
    }
    await tap("Add print");
    await expect(sheet(page, 4)).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".paper .placeholder")).toHaveCount(3);
    await slot(page, 0).tap();
    await tap("Use Manarola");
    await tap("Change frame");
    await tap("Arch");
    await expect(button(page, "Rotate frame")).toHaveCount(0);
    await expect(button(page, "Rotate both")).toHaveCount(0);
    await tap("Apply");
    await tap("Rotate right");
    await expect(slot(page, 0).locator("path").first()).toHaveAttribute("transform", /rotate\(0/);
    await tap("Layouts");
    await tap("Edit layout");
    await tap("Rotate frame");
    await tap("Done");
    await expect(slot(page, 0).locator("path").first()).toHaveAttribute("transform", /rotate\(90/);
    await expect(slot(page, 0).locator("img")).toHaveAttribute("style", /rotate\(90deg\)/);
    await tap("More print tools");
    await item(page, "Duplicate print").tap();
    await expect(sheet(page, 5)).toHaveAttribute("aria-current", "page");
    await expect(sheet(page, 5).locator(".photo-mask")).toHaveCount(1);
    await tap("Undo");
    await expect(sheet(page, 4)).toHaveAttribute("aria-current", "page");
    await expect(sheet(page, 5)).toHaveCount(0);
  });
});

test("add, duplicate, and delete prints have explicit targets and independent history", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  await sheet(page,2).click();
  await click("Four photos");
  await click("Background color");
  await click("Sage");
  await click("Done");
  await click("Add print");
  await expect(sheet(page,4)).toHaveAttribute("aria-current","page");
  await expect(page.locator(".paper .placeholder")).toHaveCount(4);
  await expect(page.locator(".paper")).toHaveCSS("background-color","rgb(168, 200, 183)");
  await page.reload();
  await sheet(page,4).click();
  await expect(page.locator(".paper .placeholder")).toHaveCount(4);
  await button(page,"Select photo 1").dragTo(slot(page,2));
  await sheet(page,2).click({button:"right"});
  await item(page,"Duplicate print").click();
  await expect(sheet(page,3)).toHaveAttribute("aria-current","page");
  await expect(sheet(page,5).locator("img")).toHaveAttribute("src",/manarola/);
  await expect(page.locator(".paper img")).toHaveCount(3);
  await click("Two rows");
  await expect(sheet(page,2).locator("img")).toHaveCount(3);
  await expect(sheet(page,3).locator("img")).toHaveCount(2);
  await click("More print tools");
  await item(page,"Delete print").click();
  await expect(page.locator(".page-list button")).toHaveCount(4);
  await expect(sheet(page,3).locator("img").first()).toHaveAttribute("src",/gelato/);
  await click("Undo");
  await expect(sheet(page,3).locator("img")).toHaveCount(2);
  await sheet(page,1).press("Shift+F10");
  await item(page,"Delete print").click();
  await expect(sheet(page,2)).toHaveAttribute("aria-current","page");
  await expect(button(page,"Two rows")).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".thumb")).toHaveCount(9);
});

test("independent photo and frame rotations match in the preview, paper, JPG, PNG and PDF", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  const buffer = await sharp({create: {width: 1200, height: 800, channels: 3, background:"#da3932"}})
    .composite([{input:{create:{width:600,height:800,channels:3,background:"#183bb3"}},left:600,top:0}])
    .png().toBuffer();
  await startBlank(page);
  await fullPrint(page);
  await page.locator("input[type=file]").setInputFiles({name:"split.png",mimeType:"image/png",buffer});
  await expect(page.locator(".thumb")).toHaveCount(1);
  await click("Autofill");
  await page.getByLabel("Border in inches").fill("0");
  await page.getByLabel("Border in inches").press("Enter");
  await slot(page,0).click();
  await click("Edit layout");
  await page.getByRole("dialog",{name:"Edit layout"}).getByRole("button",{name:"Change frame",exact:true}).click();
  await click("Arch");
  await click("Apply");
  await click("Rotate frame");
  const draft = page.locator(".design-target");
  await expect(draft.locator("img")).toHaveCount(0);
  await expect(draft.locator("path")).toHaveAttribute("transform",/rotate\(90/);
  await click("Cancel");
  await expect(slot(page,0).locator(".photo-mask")).toHaveCount(0);
  await click("Rotate right");
  await click("Edit layout");
  await page.getByRole("dialog",{name:"Edit layout"}).getByRole("button",{name:"Change frame",exact:true}).click();
  await click("Arch");
  await click("Apply");
  await click("Rotate frame");
  await click("Done");
  await click("Change frame");
  const preview = page.locator(".frame-stage .slot");
  await expect(preview.locator("img")).toHaveAttribute("style",/rotate\(90deg\)/);
  await expect(preview.locator("path")).toHaveAttribute("transform",/rotate\(90/);
  const check = async (bytes: Buffer) => {
    const {data,info} = await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const at = (x: number,y: number,expected: number[]) => {
      const offset = 3*(Math.floor(info.height*y)*info.width + Math.floor(info.width*x));
      expected.forEach((c,i) => expect(Math.abs(c-data[offset+i]), x+","+y).toBeLessThan(14));
    };
    at(.1,.5,[255,255,255]);  // Rotated portrait frame fits within landscape paper.
    at(.35,.15,[218,57,50]);  // Original left side now on top.
    at(.35,.85,[24,59,179]);
    at(.65,.93,[255,255,255]); // Rounded end points right.
    at(.65,.6,[24,59,179]);
  };
  await check(await preview.screenshot());
  await click("Apply");
  await click("Done editing");
  await page.mouse.move(10,10);
  await check(await page.locator(".paper").screenshot());
  await click("Undo");
  await expect(slot(page,0).locator(".photo-mask")).toHaveCount(0);
  await click("Redo");
  await page.reload();
  await expect(slot(page,0).locator("img")).toHaveAttribute("style",/rotate\(90deg\)/);
  for (const format of ["JPG","PNG"]) {
    await click("Download");
    await click(format);
    await check(await download(page,"Download " + format));
  }
  await click("Download");
  await click("PDF");
  const pdf = await PDFDocument.load(await download(page,"Download PDF"));
  const image = pdf.context.enumerateIndirectObjects().map(([,obj]) => obj).find(
    (obj): obj is PDFRawStream => obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")
  );
  await check(Buffer.from(image!.getContents()));
});

test("print sizes, expanded gaps and hidden photos agree across the strip, ZIP and PDF", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  const inputs = await Promise.all(["#da3932","#183bb3"].map(async (background,i) => ({
    name: i+".png", mimeType:"image/png",
    buffer: await sharp({create:{width:900,height:600,channels:3,background}}).png().toBuffer()
  })));
  await startBlank(page);
  await click("Side by side");
  await page.locator("input[type=file]").setInputFiles(inputs);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await click("Autofill");
  await click("View all");
  await click("Full print");
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await click("Add print");
  await click("Side by side");
  const gap = page.getByRole("slider",{name:"Gap"});
  await expect(gap).toHaveAttribute("max","100");
  await page.getByTitle("Print size").click();
  await click("8 × 8 in");
  await expect(gap).toHaveAttribute("max","200");
  await gap.press("End");
  await expect(page.getByLabel("Gap in inches")).toHaveValue("2");
  await button(page,"Select photo 2").dragTo(slot(page,0));
  await button(page,"Select photo 2").dragTo(slot(page,1));
  await expect(button(page,"Show 2 uses of 1.png")).toBeVisible();
  await expect(sheet(page,1).locator("img")).toHaveCount(1);
  await expect(sheet(page,2).locator("img")).toHaveCount(2);
  await click("Download");
  await click("PNG");
  const files = Object.values(unzipSync(await download(page,"Download ZIP")));
  expect(files).toHaveLength(2);
  expect(await sharp(files[0]).metadata()).toMatchObject({width:1800,height:1200});
  expect(await sharp(files[1]).metadata()).toMatchObject({width:2400,height:2400});
  const row = async (image: Uint8Array) => {
    const {width,height} = await sharp(image).metadata();
    return sharp(image).extract({width,height:1,left:0,top:Math.floor(height/2)}).removeAlpha().raw().toBuffer();
  };
  const first = await row(files[0]);
  expect([...first.subarray(3*1400,3*1400+3)]).toEqual([218,57,50]);
  const second = await row(files[1]);
  const pixel = (x:number) => [...second.subarray(3*x,3*x+3)];
  expect(pixel(899)).toEqual([24,59,179]);
  expect(pixel(900)).toEqual([255,255,255]);
  expect(pixel(1499)).toEqual([255,255,255]);
  expect(pixel(1500)).toEqual([24,59,179]);
  await click("Download");
  await click("PDF");
  const pdf = await PDFDocument.load(await download(page,"Download PDF"));
  expect(pdf.getPages().map(p => p.getSize())).toEqual([{width:432,height:288},{width:576,height:576}]);
  await page.reload();
  await expect(button(page,"Show 2 uses of 1.png")).toBeVisible();
  await click("Side by side");
  await expect(button(page,"Show 3 uses of 1.png")).toBeVisible();
  await expect(page.getByLabel("Gap in inches")).toHaveValue("0.06");
  await sheet(page,2).click();
  await expect(page.getByLabel("Gap in inches")).toHaveValue("2");
});

test("the visible delete button removes only the current print and supports repeated taps and undo", async ({page}) => {
  const trash = button(page,"Delete print");
  await sheet(page,2).click();
  for (const [width,height] of [[1280,800],[1151,700],[801,600],[390,844],[568,320],[320,568]]) {
    await page.setViewportSize({width,height});
    await expect(trash).toBeInViewport({ratio:.99});
    const coords = (await trash.boundingBox())!;
    const tray = (await page.locator(".print-tray").boundingBox())!;
    expect(coords.x+coords.width).toBeLessThanOrEqual(tray.x);
    await trash.click();
    await expect(sheet(page,2)).toHaveAttribute("aria-current","page");
    await expect(sheet(page,2).locator("img").first()).toHaveAttribute("src",/gelato/);
    await expect(page.locator(".page-list button")).toHaveCount(2);
    await expect(page.locator(".thumb")).toHaveCount(9);
    expect((await trash.boundingBox())!.x).toBe(coords.x);
    await trash.press("Enter");
    await expect(page.locator(".page-list button")).toHaveCount(1);
    await expect(trash).toBeDisabled();
    await button(page,"Undo").click();
    await button(page,"Undo").click();
    await expect(sheet(page,2)).toHaveAttribute("aria-current","page");
    await expect(sheet(page,2).locator("img").first()).toHaveAttribute("src",/flowers/);
    await expect(page.locator(".page-list button")).toHaveCount(3);
  }
});
