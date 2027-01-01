import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import sharp from "sharp";
import { openSample } from "./projects";

const button = (page: Page, name: string) => page.getByRole("button", {name, exact:true});
const menu = (page: Page, name: RegExp) => page.getByRole("menuitem", {name});
const slot = (page: Page, index: number) => page.locator(".paper .slot").nth(index);
const unused = (page: Page) => page.locator(".photos-panel").getByRole("button", {name:/^Unused/});
const all = (page: Page) => page.locator(".photos-panel").getByRole("button", {name:/^All /});

async function files(count: number, start = 1) {
  return Promise.all(Array.from({length:count}, async (_,i) => {
    const n = i + start;
    return {
      name: "image-" + n + ".png", mimeType: "image/png",
      buffer: await sharp({create:{width:320, height:240, channels:3,
        background:{r: n*61%256, g: n*117%256, b: n*43%256}}}).png().toBuffer()
    };
  }));
}

async function add(page: Page, count: number, start = 1) {
  const incoming = await files(count, start);
  const pending = page.waitForEvent("filechooser");
  await button(page, "Add photos").click();
  const chooser = await pending;
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles(incoming);
  await expect(page.getByRole("dialog", {name:"Adding photos"})).toHaveCount(0);
  await expect(all(page)).toBeVisible();
}

test.beforeEach(async ({page}) => {
  await page.emulateMedia({reducedMotion: "reduce"});
  await page.goto("/");
  await expect(page.locator(".paper .placeholder")).toHaveCount(3);
});

test("opening a new library, importing, undoing and reopening never creates or populates a print", async ({page}) => {
  const click = (name:string) => button(page, name).click();
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await expect(page.locator(".thumb")).toHaveCount(0);
  await click("Four photos");
  const blank = await page.locator(".paper").innerHTML();
  await add(page, 9);
  await expect(unused(page)).toHaveText("Unused 9");
  expect(await page.locator(".paper").innerHTML()).toBe(blank);
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await expect(button(page,"Download")).toBeDisabled();
  await click("Undo");
  await expect(page.locator(".thumb")).toHaveCount(0);
  await click("Redo");
  await expect(page.locator(".thumb")).toHaveCount(9);
  await page.reload();
  await expect(unused(page)).toHaveText("Unused 9");
  await expect(page.locator(".paper .placeholder")).toHaveCount(4);
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await click("Autofill");
  await expect(menu(page, /Fill this print/)).toContainText("4 unused photos");
  await expect(menu(page, /Fill & add 2 prints/)).toContainText("9 unused photos");
  await page.keyboard.press("Escape");
  await expect(page.locator(".paper img")).toHaveCount(0);
  await click("Autofill");
  await menu(page, /Fill this print/).click();
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await expect(page.locator(".paper img")).toHaveCount(4);
  await expect(page.locator(".used-mark")).toHaveCount(4);
  await expect(unused(page)).toHaveText("Unused 5");
  await unused(page).click();
  await expect(page.locator(".thumb")).toHaveCount(5);
  await expect(button(page,"Select photo 1")).toHaveAttribute("title", /image-5.png/);
  await click("Autofill");
  await expect(page.getByRole("menuitem")).toHaveCount(1);
  await menu(page, /Add 2 prints/).click();
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await expect(button(page, "Print 2")).toHaveAttribute("aria-current","page");
  await expect(page.locator(".page-list img")).toHaveCount(9);
  await expect(unused(page)).toHaveText("Unused 0");
  await expect(page.getByText("All photos used")).toBeVisible();
  await expect(button(page, "Autofill")).toBeDisabled();
  await click("Undo");
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await expect(page.locator(".thumb")).toHaveCount(5);
});

test("a separate template consumes only the untouched starter and survives reload", async ({page}) => {
  const click = (name:string) => button(page, name).click();
  await add(page, 7);
  await click("Add print");
  await click("Four photos");
  await page.getByTitle("Print size").click();
  await click("8 × 10 in");
  await page.reload();
  await click("Print 2");
  await click("Autofill");
  await menu(page, /Fill & add 1 print/).click();
  await expect(page.locator(".page-list button")).toHaveCount(2);
  await expect(button(page,"Print 1")).toHaveAttribute("aria-current","page");
  await expect(button(page,"Print 1").locator("img")).toHaveCount(4);
  await expect(button(page,"Print 2").locator("img")).toHaveCount(3);
  await expect(page.getByTitle("Print size")).toContainText("8 × 10");
  await click("Undo");
  await expect(button(page,"Print 2")).toHaveAttribute("aria-current","page");
  await expect(page.locator(".page-list img")).toHaveCount(0);
  await click("Redo");
  await page.reload();
  await expect(page.locator(".page-list img")).toHaveCount(7);
  await expect(page.locator(".page-list button")).toHaveCount(2);
  await expect(unused(page)).toHaveText("Unused 0");
  await click("Print 2");
  await expect(page.getByTitle("Print size")).toContainText("8 × 10");
  await expect(slot(page,0).locator(".cell")).toHaveAttribute("aria-description", /image-5.png/);
});

test("importing mid-edit preserves selection, crop, zoom and every print, even in the sample", async ({page}) => {
  const click = (name:string) => button(page, name).click();
  await openSample(page);
  await click("Print 2");
  await click("Four photos");
  await click("Zoom in");
  await slot(page, 1).click();
  await click("Rotate right");
  const strip = await page.locator(".page-list").innerHTML();
  const crop = await slot(page,1).locator("img").getAttribute("style");
  await add(page, 6);
  await expect(all(page)).toHaveText("All 15");
  await expect(unused(page)).toHaveText("Unused 6");
  await expect(slot(page, 1).locator(".cell")).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".zoom-number")).toContainText("110%");
  expect(await page.locator(".page-list").innerHTML()).toBe(strip);
  await click("Autofill");
  await menu(page, /Fill this print/).click();
  await expect(slot(page,3).locator(".cell")).toHaveAttribute("aria-description", /image-1.png/);
  await expect(slot(page,1).locator("img")).toHaveAttribute("style",crop!);
  await expect(button(page,"Print 2")).toHaveAttribute("aria-current","page");
  await expect(unused(page)).toHaveText("Unused 5");
  await click("Undo");
  expect(await page.locator(".page-list").innerHTML()).toBe(strip);
  await unused(page).click();
  await click("Select photo 1");
  await button(page,"Select photo 1").press("ArrowRight");
  await expect(button(page,"Select photo 2")).toBeFocused();
  await click("Place");
  await slot(page,3).click();
  await expect(slot(page,3).locator(".cell")).toHaveAttribute("aria-description", /image-2.png/);
  await expect(page.locator(".thumb")).toHaveCount(5);
  await expect(button(page,"Select photo 2")).toHaveAttribute("title", /image-3.png/);
});

test("only the last visible use makes a photo leave or return to Unused", async ({page}) => {
  const click = (name:string) => button(page, name).click();
  await add(page, 3);
  await click("Autofill");
  await click("Add print");
  await button(page,"Select photo 1").dragTo(slot(page, 2));
  await click("Print 1");
  await button(page,"Select photo 2").dragTo(slot(page, 0));
  await expect(unused(page)).toHaveText("Unused 0");
  await click("Print 2");
  await click("Side by side");
  await expect(unused(page)).toHaveText("Unused 1");
  await unused(page).click();
  await expect(page.locator(".thumb")).toHaveCount(1);
  await expect(button(page,"Select photo 1")).toHaveAttribute("title", /image-1.png/);
  await click("Large left");
  await expect(page.getByText("All photos used")).toBeVisible();
  await slot(page, 2).click();
  await page.keyboard.press("Delete");
  await expect(unused(page)).toHaveText("Unused 1");
  await button(page, "Select photo 1").dragTo(slot(page, 1));
  await expect(unused(page)).toHaveText("Unused 0");
  await expect(slot(page, 1).locator(".cell")).toHaveAttribute("aria-description", /image-1.png/);
  await click("Undo");
  await expect(unused(page)).toHaveText("Unused 1");
});

test("dropping files on Photos, dropping a batch on paper and pasting add only to the library", async ({page}) => {
  const first = await files(1);
  const others = await files(2, 2);
  const importing = page.getByRole("dialog", {name:"Adding photos"});
  await page.locator(".drop-area").drop({files:first});
  await expect(unused(page)).toHaveText("Unused 1");
  await expect(importing).toHaveCount(0);
  await slot(page, 0).locator(".cell").drop({files:others});
  await expect(unused(page)).toHaveText("Unused 3");
  // dispatchEvent bypasses the native modal that blocks input during a save.
  await expect(importing).toHaveCount(0);
  const [paste] = await files(1,4);
  await page.evaluate(bytes => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "pasted.png", {type:"image/png"}));
    const event = new Event("paste", {bubbles:true, cancelable:true});
    Object.defineProperty(event, "clipboardData", {value:data});
    document.body.dispatchEvent(event);
  }, [...paste.buffer]);
  await expect(unused(page)).toHaveText("Unused 4");
  await expect(importing).toHaveCount(0);
  await expect(page.locator(".page-list button")).toHaveCount(1);
  await expect(page.locator(".paper .placeholder")).toHaveCount(3);
  await slot(page, 2).locator(".cell").drop({files:first});
  await expect(slot(page,2).locator(".cell")).toHaveAttribute("aria-description",/image-1.png/);
  await expect(unused(page)).toHaveText("Unused 3");
  await expect(all(page)).toHaveText("All 4");
});

test.describe("mobile library", () => {
  test.use({viewport:{width:320,height:568},hasTouch:true});
  test("filtering a scrolled library starts with the first unused original", async ({page}) => {
    await add(page, 22);
    await button(page,"Autofill").tap();
    await menu(page,/Fill this print/).tap();
    await add(page, 7, 23);
    await expect(all(page)).toHaveText("All 29");
    await expect.poll(() => page.locator(".panel").evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await unused(page).tap();
    await expect(unused(page)).toHaveText("Unused 26");
    const first = button(page,"Select photo 1");
    await expect(first).toHaveAttribute("title", /image-4.png/);
    await expect(first).toBeInViewport({ratio:.98});
    await expect.poll(() => page.locator(".panel").evaluate(node => node.scrollTop)).toBe(0);
    await first.tap();
    await expect(button(page, "Place")).toBeVisible();
    await expect(page.locator(".page-list button")).toHaveCount(1);
  });

  test("unused-only browsing, frame picking and explicit autofill are reachable by touch", async ({page}) => {
    await add(page, 8);
    const tap = (name:string) => button(page,name).tap();
    await tap("Autofill");
    await expect(menu(page,/Fill this print/)).toBeInViewport({ratio: .98});
    await menu(page,/Fill this print/).tap();
    await unused(page).tap();
    await expect(page.locator(".thumb")).toHaveCount(5);
    await tap("Add print");
    await slot(page,1).tap();
    const picker = page.getByRole("dialog",{name:"Add photo",exact:true});
    await expect(picker.locator(".replace-grid button")).toHaveCount(5);
    await picker.getByRole("button",{name:"Use image-6.png"}).tap();
    await expect(unused(page)).toHaveText("Unused 4");
    await expect(slot(page,1).locator(".cell")).toHaveAttribute("aria-description",/image-6.png/);
    await page.setViewportSize({width:568,height:320});
    await tap("Autofill");
    await expect(menu(page,/Fill & add 1 print/)).toBeInViewport({ratio:.98});
    await menu(page,/Fill & add 1 print/).tap();
    await expect(page.locator(".page-list button")).toHaveCount(3);
    await expect(page.locator(".page-list img")).toHaveCount(8);
    await expect(unused(page)).toHaveText("Unused 0");
  });
});

test("filter controls and Autofill choices have accessible names and keyboard actions", async ({page,browserName}) => {
  test.skip(browserName !== "chromium", "Accessibility scan in Chrome");
  const check = async () => {
    const result = await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(result.violations.map(rule=>[rule.id,rule.nodes.map(node=>node.target)])).toEqual([]);
  };
  await add(page, 5);
  await check();
  await button(page,"Autofill").press("Enter");
  await check();
  await page.keyboard.press("End");
  await expect(menu(page,/Fill & add 1 print/)).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(unused(page)).toHaveText("Unused 2");
  await check();
  await unused(page).press("Space");
  await expect(page.locator(".thumb")).toHaveCount(2);
  await button(page,"Autofill").press("Enter");
  await page.keyboard.press("Enter");
  await expect(unused(page)).toHaveText("Unused 0");
  await check();
});
