import { expect, test, type Locator, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { openSample, startBlank } from "./projects";

const button = (root: Page | Locator, name: string) => root.getByRole("button", {name, exact:true});
const dialog = (page: Page, name = "Edit layout") => page.getByRole("dialog", {name, exact:true});
const item = (page: Page, name: string) => page.getByRole("menuitem", {name, exact:true});
const frame = (page: Page, index: number) => button(dialog(page), "Frame " + index);
const field = (page: Page, name: string) => dialog(page).getByLabel(name + " in inches", { exact:true });

async function changeFrame(page: Page, name: string) {
  await button(dialog(page),"Change frame").click();
  const picker = dialog(page,"Change frame");
  await button(picker,name).click();
  await button(picker,"Apply").click();
}

async function set(page: Page, name: string, inches: number) {
  const input = field(page, name);
  await input.fill(String(inches));
  await input.press("Enter");
}

async function drag(page: Page, target: Locator, x: number, y: number) {
  const r = (await target.boundingBox())!;
  const startX = r.x+r.width/2, startY = r.y+r.height/2;
  await page.mouse.move(startX,startY);
  await page.mouse.down();
  await page.mouse.move(startX+x,startY+y,{steps:6});
  await page.mouse.up();
}

async function bounds(nodes: Locator) {
  return nodes.evaluateAll(items => items.map(item => {
    const {x,y,width,height} = item.getBoundingClientRect();
    return {x,y,width,height};
  }));
}

test.beforeEach(async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(button(page,"Add photos")).toBeVisible();
});

test("four columns, local split, spacing and frame style survive reuse on another project's paper", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  await click("Edit layout");
  await click("Grid");
  await click("Whole layout");
  await click("4 columns, 1 row");
  await click("Separate frames");
  await set(page,"Gap",.12);
  await set(page,"Border",.2);
  const paper = (await page.locator(".design-paper").boundingBox())!;
  const columns = await bounds(page.locator(".design-target"));
  expect(columns).toHaveLength(4);
  const inch = paper.width/6, w = (6-.4-3*.12)/4;
  for (const [i,r] of columns.entries()) {
    expect(Math.abs(r.x-paper.x-(.2+i*(w+.12))*inch)).toBeLessThan(1);
    expect(Math.abs(r.width-w*inch)).toBeLessThan(1);
    expect(Math.abs(r.height-3.6*inch)).toBeLessThan(1);
  }
  await frame(page,3).click();
  await click("Grid");
  await click("1 column, 2 rows");
  await click("Separate frames");
  await changeFrame(page,"Heart");
  await expect(page.locator(".design-target")).toHaveCount(5);
  await expect(frame(page,3).locator(".photo-mask")).toHaveCount(1);
  await expect(button(dialog(page),"Bring forward")).toHaveCount(0);
  const name = dialog(page).getByLabel("Layout name");
  await expect(name).toHaveValue("Layout 1");
  await expect(button(dialog(page),"Save layout")).toHaveCount(0);
  await name.fill("Family album");
  await name.press("Enter");
  await click("Done");
  await expect(page.locator(".paper .slot")).toHaveCount(5);
  await expect(page.locator(".paper .slot").nth(2).locator(".photo-mask")).toHaveCount(1);
  const saved = await page.evaluate(() => localStorage.getItem("cog-studio-layouts-v1")!);
  expect(saved).not.toMatch(/source|photo|from|blob|crop/i);
  expect(JSON.parse(saved)[0].slots).toHaveLength(5);
  await startBlank(page);
  await page.getByTitle("Print size").click();
  await click("8 × 10 in");
  await click("View all");
  await click("Custom");
  const savedButton=dialog(page,"Layouts").getByRole("button",{name:/^Family album/});
  await savedButton.click();
  await dialog(page,"Paper size").getByRole("button",{name:/Fit to this print/}).click();
  await expect(page.locator(".paper .placeholder")).toHaveCount(5);
  await expect(page.getByTitle("Print size")).toContainText("8 × 10");
  await click("View all");
  await click("Custom");
  await savedButton.click();
  await dialog(page,"Paper size").getByRole("button",{name:/Use saved size/}).click();
  await expect(page.getByTitle("Print size")).toContainText("4 × 6");
  await click("View all");
  await click("Custom");
  await click("Manage Family album");
  await item(page,"Rename layout").click();
  await page.getByLabel("Layout name").fill("Keepsakes");
  await click("Rename");
  await click("Manage Keepsakes");
  await item(page,"Delete layout").click();
  await click("Delete");
  await expect(dialog(page,"Layouts")).toContainText("No custom layouts yet");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".paper .slot")).toHaveCount(5);
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
  await expect(page.getByLabel("Gap in inches")).toHaveValue("0.12");
  await expect(page.getByLabel("Border in inches")).toHaveValue("0.2");
  await click("Add print");
  await expect(page.locator(".paper .slot")).toHaveCount(5);
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
});

test("dragging a shared edge, a corner or the frame itself keeps the selected print and undo boundaries", async ({page}) => {
  await openSample(page);
  const click = (name: string) => button(page,name).click();
  await click("Print 2");
  const original = await bounds(page.locator(".paper .slot"));
  await button(page,"Edit photo 4").click({button:"right"});
  await item(page,"Move & resize").click();
  await expect(frame(page,1)).toHaveAttribute("aria-pressed","true");
  const cells = dialog(page).locator(".design-target");
  const before = await bounds(cells);
  const edge = dialog(page).locator('[data-edge="e"][data-shared="x"]');
  await drag(page,edge,68,0);
  const after = await bounds(cells);
  expect(Math.abs(after[0].width-before[0].width-68)).toBeLessThan(1);
  for (const i of [1,2]) {
    expect(Math.abs(after[i].x-before[i].x-68)).toBeLessThan(1);
    expect(Math.abs(after[i].width-before[i].width+68)).toBeLessThan(1);
  }
  await button(dialog(page),"Undo").click();
  expect(await bounds(cells)).toEqual(before);
  await button(dialog(page),"Redo").click();
  expect(await bounds(cells)).toEqual(after);
  await drag(page,dialog(page).locator('[data-edge="se"]'),-100,-75);
  const corner = await bounds(cells);
  expect(corner.slice(1)).toEqual(after.slice(1));
  expect(Math.abs(corner[0].height-after[0].height+75)).toBeLessThan(1);
  await drag(page,frame(page,1),20,25);
  const moved = await bounds(cells);
  expect(Math.abs(moved[0].x-corner[0].x-20)).toBeLessThan(1);
  expect(Math.abs(moved[0].y-corner[0].y-25)).toBeLessThan(1);
  await button(dialog(page),"Cancel").click();
  expect(await bounds(page.locator(".paper .slot"))).toEqual(original);
  await expect(button(page,"Undo")).toBeDisabled();
  await click("Edit layout");
  await drag(page,edge,68,0);
  await frame(page,2).press("Shift+F10");
  await item(page,"Change frame").click();
  await button(dialog(page,"Change frame"),"Arch").click();
  await expect(dialog(page,"Change frame").locator(".frame-stage,img")).toHaveCount(0);
  await click("Favorite Arch");
  await expect(button(page,"Favorite Arch")).toHaveAttribute("aria-pressed","true");
  await click("Apply");
  await click("Done");
  await expect(button(page,"Print 2")).toHaveAttribute("aria-current","page");
  await expect(button(page,"Edit photo 5").locator(".photo-mask img")).toHaveAttribute("src",/vespa/);
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await click("Undo");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  expect(await bounds(page.locator(".paper .slot"))).toEqual(original);
  await click("Redo");
  await page.reload();
  await click("Print 2");
  await expect(button(page,"Edit photo 5").locator(".photo-mask img")).toHaveAttribute("src",/vespa/);
  await click("Edit photo 5");
  await click("Change frame");
  await page.getByLabel("Frame category").selectOption("Favorites");
  await expect(button(page,"Arch")).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("Escape");
  await click("Print 1");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await expect(button(page,"Edit photo 1").locator("img")).toHaveAttribute("src",/manarola/);
});

test("starting blank, sizing, rotating and duplicating frames stays independent of photos", async ({page}) => {
  await openSample(page);
  const click = (name: string) => button(page,name).click();
  await click("View all");
  await click("Create custom");
  await expect(dialog(page).locator(".design-target")).toHaveCount(0);
  await expect(button(dialog(page),"Done")).toBeDisabled();
  await click("Add Arch frame");
  await click("Rotate frame");
  await set(page,"Width",2);
  await set(page,"Height",1.5);
  await set(page,"Left",.25);
  await set(page,"Top",.5);
  await expect(field(page,"Width")).toHaveValue("2");
  await expect(field(page,"Height")).toHaveValue("1.5");
  await frame(page,1).press("Shift+ArrowRight");
  await expect(field(page,"Left")).toHaveValue("0.35");
  await frame(page,1).press("Control+d");
  await expect(frame(page,2)).toHaveAttribute("aria-pressed","true");
  await expect(dialog(page).locator(".photo-mask")).toHaveCount(2);
  await expect(dialog(page).locator("img")).toHaveCount(0);
  await expect(field(page,"Width")).toHaveValue("2");
  await expect(field(page,"Height")).toHaveValue("1.5");
  await frame(page,2).press("Delete");
  await expect(dialog(page).locator(".design-target")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(dialog(page).locator(".design-target")).toHaveCount(2);
  await click("Done");
  await expect(page.locator(".paper .placeholder")).toHaveCount(2);
  await expect(page.locator(".paper .photo-mask")).toHaveCount(2);
  await expect(page.locator(".thumb")).toHaveCount(9);
  await click("Autofill");
  await page.getByRole("menuitem",{name:/Fill this print/}).click();
  await expect(page.locator(".paper .photo-mask img")).toHaveCount(2);
  await expect(button(page,"Edit photo 1").locator("img")).toHaveAttribute("src",/manarola/);
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await button(page,"Edit photo 1").click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".paper .photo-mask .placeholder")).toHaveCount(1);
  await button(page,"Select photo 3").dragTo(button(page,"Add a photo"));
  await expect(button(page,"Edit photo 1").locator(".photo-mask img")).toHaveAttribute("src",/beach/);
});

test("visible mask receives the click or drop, and a transparent corner shows the lower photo in the print and export", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  const colors = [[217,48,43],[15,114,74],[33,74,199]];
  const files = await Promise.all(colors.map(async ([r,g,b],i) => ({
    name:"color-"+i+".png", mimeType:"image/png",
    buffer:await sharp({create:{ width:1200,height:1200,channels:3,background:{r,g,b} }}).png().toBuffer()
  })));
  await page.locator('input[type="file"]').setInputFiles(files);
  await expect(page.locator(".thumb")).toHaveCount(3);
  await expect(page.locator(".paper img")).toHaveCount(0);
  await click("Autofill");
  await click("Edit layout");
  await frame(page,2).click();
  await changeFrame(page,"Circle");
  await set(page,"Width",2);
  await set(page,"Height",2);
  await set(page,"Left",.5);
  await set(page,"Top",.5);
  const pt = async (paper: Locator, inch: number) => {
    const rect=(await paper.boundingBox())!;
    return {x:rect.x+inch*rect.width/6,y:rect.y+inch*rect.height/4};
  };
  const pressAt = async (paper: Locator, inch: number) => {
    const {x,y}=await pt(paper,inch);
    await page.mouse.click(x,y);
  };
  const design=page.locator(".design-paper");
  await pressAt(design,.67);
  await expect(frame(page,1)).toHaveAttribute("aria-pressed","true");
  await pressAt(design,1.5);
  await expect(frame(page,2)).toHaveAttribute("aria-pressed","true");
  await click("Send backward");
  await pressAt(design,1.5);
  await expect(frame(page,1)).toHaveAttribute("aria-pressed","true");
  await click("Send backward");
  await click("Done");
  const paper=page.locator(".paper");
  await pressAt(paper,.67);
  await expect(button(page,"Edit photo 1")).toHaveAttribute("aria-pressed","true");
  await pressAt(paper,1.5);
  await expect(button(page,"Edit photo 2")).toHaveAttribute("aria-pressed","true");
  await click("Done editing");
  await page.mouse.move(0,0);
  const check = async (bytes: Buffer, output=false) => {
    const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
    if (output) expect([info.width,info.height]).toEqual([1800,1200]);
    for (const [x,y,color] of [[.66,.66,0],[1.5,1.5,1],[2.35,2.35,0],[4.5,3,2]]) {
      const offset=(Math.round(y*info.height/4)*info.width+Math.round(x*info.width/6))*3;
      for (let i=0; i<3; i++) expect(Math.abs(data[offset+i]-colors[color][i])).toBeLessThan(8);
    }
  };
  await check(await paper.screenshot());
  await click("Download");
  await click("PNG");
  const [file]=await Promise.all([page.waitForEvent("download"),click("Download PNG")]);
  await check(await readFile(await file.path()),true);
  const r=(await paper.boundingBox())!;
  await button(page,"Select photo 3").dragTo(paper,{targetPosition:{x:.66*r.width/6,y:.66*r.height/4}});
  await expect(button(page,"Edit photo 1")).toHaveAttribute("aria-description",/color-2/);
  await expect(button(page,"Edit photo 2")).toHaveAttribute("aria-description",/color-1.*Circle/);
  await expect(button(page,"Edit photo 3")).toHaveAttribute("aria-description",/color-2/);
  await expect(button(page,"Show 2 uses of color-2.png")).toBeVisible();
});

test("older projects retain masks on empty, occupied and hidden frames after a reload", async ({page}) => {
  await openSample(page);
  await button(page,"Side by side").click();
  await page.evaluate(() => new Promise<void>((resolve,reject) => {
    const request=indexedDB.open("snapstitch");
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction("projects","readwrite");
      const store=tx.objectStore("projects");
      const get=store.get("italy");
      get.onsuccess=()=>{
        const project=get.result;
        const sheet=project.prints[0];
        delete sheet.frameStyles;
        Object.assign(sheet.photos[0],{frame:"circle"});
        Object.assign(sheet.photos[2],{frame:"arch",frameRotation:90});
        store.put(project,"italy");
      };
      tx.oncomplete=()=>{db.close(); resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  await page.reload();
  await expect(button(page,"Edit photo 1")).toHaveAttribute("aria-description",/Circle/);
  await button(page,"Edit photo 1").click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".paper .photo-mask .placeholder")).toHaveCount(1);
  // Growing a legacy design in the editor can recover its hidden frame.
  await button(page,"Edit layout").click();
  await button(dialog(page),"Grid").click();
  await button(page,"Whole layout").click();
  await button(page,"3 columns, 1 row").click();
  await button(dialog(page),"Done").click();
  await expect(button(page,"Edit photo 3")).toHaveAttribute("aria-description",/Beach.*Arch/);
  await page.reload();
  await expect(page.locator(".paper .photo-mask .placeholder")).toHaveCount(1);
  await expect(button(page,"Edit photo 3").locator("clipPath path")).toHaveAttribute("transform",/rotate\(90 /);
  await button(page,"Large left").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await expect(button(page,"Edit photo 3")).toHaveAttribute("aria-description",/Beach/);
  await button(page,"Layout 1").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(2);
});

test("the editable layout, grid, frame library and inline layout name support keyboard navigation and accessible controls", async ({page,browserName}) => {
  const check=async () => {
    if (browserName!=="chromium") return;
    const report=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(report.violations.map(rule=>[rule.id,rule.nodes.map(n=>n.target)])).toEqual([]);
  };
  await button(page,"Edit layout").press("Enter");
  await check();
  await button(dialog(page),"Grid").press("Enter");
  await check();
  await expect(button(page,"2 columns, 1 row")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(button(page,"4 columns, 1 row")).toBeFocused();
  await page.keyboard.press("Enter");
  await check();
  await button(page,"Separate frames").press("Enter");
  await expect(dialog(page).locator(".design-target")).toHaveCount(6);
  await frame(page,2).press("Enter");
  await expect(frame(page,2)).toHaveAttribute("aria-pressed","true");
  await frame(page,2).press("Shift+F10");
  await expect(item(page,"Grid")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await button(dialog(page),"Change frame").press("Enter");
  await check();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  const name = dialog(page).getByLabel("Layout name");
  await name.fill("New name");
  await expect(name).toBeFocused();
  await check();
  await page.keyboard.press("Escape");
  await expect(name).toHaveValue("Layout 1");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".paper .cell")).toHaveCount(3);
});

test.describe("small touch screens", () => {
  test.use({viewport:{width:320,height:568},hasTouch:true});
  test("a tap can add, divide, change and save frames on a phone",async ({page}) => {
    const tap=(name:string) => button(page,name).tap();
    await openSample(page);
    await tap("Layouts");
    await tap("Edit layout");
    await tap("Grid");
    await tap("Whole layout");
    await tap("4 columns, 1 row");
    await tap("Separate frames");
    await frame(page,3).tap();
    await tap("Grid");
    await tap("1 column, 2 rows");
    await tap("Separate frames");
    await tap("Change frame");
    await tap("Circle");
    await tap("Apply");
    await tap("Change frame");
    const picker=dialog(page,"Change frame");
    await picker.getByLabel("Search frames").fill("handmade");
    await button(picker,"Handmade heart").tap();
    await expect(picker.locator("img,.frame-stage")).toHaveCount(0);
    expect(await picker.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    await button(picker,"Cancel").tap();
    await expect(button(dialog(page),"Change frame")).toHaveAttribute("title",/Circle/);
    await expect(frame(page,3).locator(".photo-mask")).toHaveCount(1);
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:width===320?568:844});
      for (const name of ["Add Rectangle frame","Grid","Done","Change frame"]) {
        const rect=(await button(dialog(page),name).boundingBox())!;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x+rect.width).toBeLessThanOrEqual(width);
      }
      expect(await dialog(page).evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:320,height:568});
    await dialog(page).getByLabel("Layout name").tap();
    await page.getByLabel("Layout name").fill("Trip");
    await tap("Done");
    await expect(page.locator(".paper .slot")).toHaveCount(5);
    await expect(page.locator(".paper .photo-mask img")).toHaveCount(1);
    await expect(page.locator(".page-list button")).toHaveCount(3);
    await expect(button(page,"Trip")).toHaveAttribute("aria-pressed","true");
    await tap("Favorite this layout");
    await tap("View all");
    await tap("Favorites");
    await expect(button(dialog(page,"Layouts"),"Favorite Trip")).toBeInViewport({ratio:.98});
    await tap("Favorite Trip");
    await expect(dialog(page,"Layouts")).toContainText("No favorite layouts yet");
    await tap("Custom");
    await expect(button(dialog(page,"Layouts"),"Favorite Trip")).toHaveAttribute("aria-pressed","false");
  });
});

test("offline file keeps the layout and all its masks when reopened without a network",async ({page,browserName}) => {
  test.skip(browserName!=="chromium","The portable build uses the installed desktop Chrome.");
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve("offline/CoG Design Studio.html")).href);
  await openSample(page);
  await button(page,"Edit layout").click();
  await changeFrame(page,"Circle");
  await set(page,"Width",2);
  await set(page,"Height",1);
  await page.getByLabel("Layout name").fill("Offline frames");
  await button(dialog(page),"Done").click();
  await page.reload();
  await expect(button(page,"Offline frames")).toHaveAttribute("aria-pressed","true");
  await button(page,"Print guides").click();
  await expect(page.locator(".paper .guides").first()).toHaveText("2 × 1″");
  await expect(page.locator(".paper img")).toHaveCount(3);
});

test("layout filters and Create custom stay put as results change and scroll", async ({page}) => {
  await button(page,"View all").click();
  const picker = dialog(page,"Layouts");
  const results = picker.locator(".layout-results");
  const filters = picker.locator(".filters");
  const create = button(picker,"Create custom");
  await expect(button(picker,"Saved")).toHaveCount(0);
  for (const [width,height] of [[1280,800], [390,844], [320,568], [568,320]]) {
    await page.setViewportSize({width,height});
    await button(picker,"All").click();
    await expect(picker.locator(".catalog-item").first()).toBeVisible();
    const before = await picker.boundingBox();
    const controls = await filters.boundingBox();
    const createBox = await create.boundingBox();
    await results.evaluate(node => { node.scrollTop = node.scrollHeight; });
    expect(await results.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    for (const option of ["2","3","4","5+","Favorites","Custom","All"]) {
      await button(picker,option).click();
      await expect(button(picker,option)).toHaveAttribute("aria-pressed","true");
      await expect(create).toBeInViewport({ratio:.98});
      await expect(filters).toBeInViewport({ratio:.98});
      expect(await picker.boundingBox()).toEqual(before);
      expect(await filters.boundingBox()).toEqual(controls);
      expect(await create.boundingBox()).toEqual(createBox);
      expect(await results.evaluate(node => node.scrollTop)).toBe(0);
      if (option === "Custom") {
        await expect(picker).toContainText("No custom layouts yet");
        await expect(picker.locator(".grid-map,.custom-grid,.catalog-item,select")).toHaveCount(0);
      }
    }
  }
  await button(picker,"3").click();
  await create.click();
  await expect(dialog(page).locator(".design-target")).toHaveCount(0);
  await expect(button(dialog(page),"Grid")).toBeFocused();
  await button(dialog(page),"Cancel").click();
  await button(page,"View all").click();
  await expect(button(picker,"3")).toHaveAttribute("aria-pressed","true");
});

test("Done saves one named layout, and editing it leaves existing prints independent", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  const title = dialog(page).getByLabel("Layout name");
  const templates = () => page.evaluate(() => JSON.parse(localStorage.getItem("cog-studio-layouts-v1") || "[]"));
  await openSample(page);
  await click("Print 2");
  await click("Edit layout");
  await expect(title).toHaveValue("Layout 1");
  await click("Grid");
  await click("Whole layout");
  await click("3 columns, 1 row");
  await click("Separate frames");
  for (let i=1; i<=3; i++) {
    await frame(page,i).click();
    await changeFrame(page,"Heart");
  }
  await click("Rotate frame");
  await click("Done");
  const saved = await templates();
  expect(saved).toHaveLength(1);
  expect(saved[0].name).toBe("Layout 1");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(3);
  await click("Side by side");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await click("Large left");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await expect(button(page,"Edit photo 6").locator("img")).toHaveAttribute("src",/boat/);
  await expect(button(page,"Print 2")).toHaveAttribute("aria-current","page");
  await click("Layout 1");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(3);
  await click("Add print");
  await click("Edit layout");
  await title.fill("Summer hearts");
  await changeFrame(page,"Circle");
  await click("Done");
  const updated = await templates();
  expect(updated).toHaveLength(1);
  expect(updated[0].id).toBe(saved[0].id);
  expect(updated[0].name).toBe("Summer hearts");
  expect(updated[0].slots[0].mask).toBe("circle");
  await click("Print 2");
  await expect(button(page,"Edit photo 4")).toHaveAttribute("aria-description",/Heart/);
  await click("View all");
  await click("Custom");
  await expect(dialog(page,"Layouts").locator(".saved-card")).toHaveCount(1);
  await expect(dialog(page,"Layouts").locator(".catalog-item")).toHaveCount(0);
  await click("Create custom");
  await click("Add Rectangle frame");
  await title.fill("  summer HEARTS ");
  await click("Done");
  await expect(title).toBeFocused();
  expect(await templates()).toEqual(updated);
  await title.fill("  ");
  await click("Done");
  expect((await templates()).map((layout:{ name:string }) => layout.name)).toEqual(["Layout 1", "Summer hearts"]);
  await click("View all");
  await expect(button(dialog(page,"Layouts"),"Custom")).toHaveAttribute("aria-pressed","true");
  await click("Create custom");
  await expect(title).toHaveValue("Layout 2");
  await click("Add Rectangle frame");
  await title.fill("Abandoned");
  await click("Cancel");
  expect(await templates()).toHaveLength(2);
});

test("a heart can be resized one axis at a time, locked, turned and repeated in a grid without leaving its selected bounds", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  await openSample(page);
  await click("Edit layout");
  await changeFrame(page,"Heart");
  const lock = button(dialog(page),"Lock proportions");
  await expect(lock).toHaveAttribute("aria-pressed","false");
  const h = await field(page,"Height").inputValue();
  await set(page,"Width",1.5);
  await expect(field(page,"Height")).toHaveValue(h);
  await set(page,"Height",2);
  await expect(field(page,"Width")).toHaveValue("1.5");
  await lock.click();
  await set(page,"Width",1.8);
  await expect(field(page,"Height")).toHaveValue("2.4");
  await lock.click();
  await drag(page,dialog(page).locator(".handle-e"),58,0);
  expect(+(await field(page,"Width").inputValue())).toBeGreaterThan(2);
  await expect(field(page,"Height")).toHaveValue("2.4");
  await click("Rotate frame");
  const old = (await dialog(page).locator(".frame-selection").boundingBox())!;
  await click("Grid");
  await button(page,"3 columns, 2 rows").hover();
  await expect(page.locator(".grid-map [data-fill=true] svg")).toHaveCount(6);
  await click("3 columns, 2 rows");
  const tiles = await bounds(dialog(page).locator(".design-target .slot"));
  expect(tiles).toHaveLength(8);
  expect(Math.abs(tiles[0].x-old.x)).toBeLessThan(1);
  expect(Math.abs(tiles[0].y-old.y)).toBeLessThan(1);
  expect(Math.abs(tiles[5].x+tiles[5].width-old.x-old.width)).toBeLessThan(1);
  expect(Math.abs(tiles[5].y+tiles[5].height-old.y-old.height)).toBeLessThan(1);
  await expect(dialog(page).locator(".photo-mask")).toHaveCount(6);
  await expect(dialog(page).locator("img")).toHaveCount(0);
  await expect(button(page,"Grid 1").locator(".slot")).toHaveCount(6);
  await expect(dialog(page).locator(".design-target")).toHaveCount(3);
  await button(dialog(page),"Undo").click();
  await expect(frame(page,1).locator(".slot")).toHaveCount(1);
  await button(dialog(page),"Redo").click();
  await click("Done");
  const printed = page.locator(".paper .slot");
  await expect(printed.nth(0).locator("img")).toHaveAttribute("src",/manarola/);
  await expect(printed.nth(1).locator("img")).toHaveCount(0);
  await expect(printed.nth(6).locator("img")).toHaveAttribute("src",/lemons/);
  await expect(page.locator(".page-list button")).toHaveCount(3);
  await expect(page.locator(".paper .photo-mask")).toHaveCount(6);
  await click("Edit photo 1");
  const silhouette = page.locator(".paper .slot").first().locator("clipPath path");
  await click("Rotate right");
  await expect(silhouette).toHaveAttribute("transform",/rotate\(90 /);
  await expect(button(page,"Edit photo 1").locator("img")).toHaveAttribute("style",/rotate\(90deg\)/);
  await expect(button(page,"Rotate frame")).toHaveCount(0);
  await click("Change frame");
  await expect(button(page,"Rotate frame")).toHaveCount(0);
  await click("Apply");
  await page.reload();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(6);
  await expect(silhouette).toHaveAttribute("transform",/rotate\(90 /);
});

test("custom favorites share the palette with presets, follow renames and disappear on deletion", async ({page}) => {
  const click = (name: string) => button(page,name).click();
  const picker = dialog(page,"Layouts");
  const custom = page.locator(".layout-palette .layout-option");
  await openSample(page);
  await click("Edit layout");
  await changeFrame(page,"Heart");
  await click("Done");
  await click("Favorite this layout");
  await expect(button(page,"Remove from favorites")).toHaveAttribute("aria-pressed","true");
  await expect(custom.first()).toHaveAttribute("aria-label","Layout 1");
  await expect(custom.first().locator(".saved-diagram")).toHaveCount(1);
  await click("View all");
  await click("Favorite Nine photos");
  await click("Custom");
  await expect(button(picker,"Favorite Layout 1")).toHaveAttribute("aria-pressed","true");
  await click("Manage Layout 1");
  await item(page,"Rename layout").click();
  await dialog(page,"Rename layout").getByLabel("Layout name").fill("Heart and two photos");
  await click("Rename");
  await click("Favorites");
  await expect(picker.locator(".catalog-item")).toHaveCount(1);
  await expect(picker.locator(".saved-card")).toHaveCount(1);
  await expect(button(picker,"Favorite Heart and two photos")).toHaveAttribute("aria-pressed","true");
  await button(picker,"Nine photos").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(0);
  await page.reload();
  await expect(custom.first()).toHaveAttribute("aria-label","Nine photos");
  await expect(custom.nth(1)).toHaveAttribute("aria-label","Heart and two photos");
  await click("Heart and two photos");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
  await click("Remove from favorites");
  await click("View all");
  await click("Favorites");
  await expect(picker.locator(".saved-card")).toHaveCount(0);
  await click("Custom");
  await click("Favorite Heart and two photos");
  await click("Favorites");
  await click("Manage Heart and two photos");
  await item(page,"Delete layout").click();
  await click("Delete");
  await expect(picker.locator(".saved-card")).toHaveCount(0);
  await expect(picker.locator(".catalog-item")).toHaveCount(1);
  await expect(button(picker,"Side by side")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("snapstitch-favorites")!))).toEqual(["nine"]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
  await expect(button(page,"Favorite this layout")).toHaveAttribute("aria-pressed","false");
});
