import { expect, test, type Locator, type Page } from "@playwright/test";
import { openSample } from "./projects";

const button = (root: Page | Locator,name: string) => root.getByRole("button",{ name, exact:true });
const editor = (page: Page) => page.getByRole("dialog",{name:"Edit layout",exact:true});
const center = async (node: Locator) => {
  const {x,y,width,height} = (await node.boundingBox())!;
  return {x:x+width/2,y:y+height/2};
};
const bounds = (nodes: Locator) => nodes.evaluateAll(list => list.map(node => {
  const {x,y,width,height} = node.getBoundingClientRect();
  return {x,y,width,height};
}));
async function move(page: Page, node: Locator, dx: number, dy: number) {
  const {x,y} = await center(node);
  await page.keyboard.down("Alt");
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:6});
  await page.mouse.up();
  await page.keyboard.up("Alt");
}

test.beforeEach(async ({page}) => {
  await page.emulateMedia({ reducedMotion:"reduce" });
  await page.goto("/");
  await expect(button(page,"Add photos")).toBeVisible();
});

test("the layout and frame picker stay independent of a filled print and its paper color", async ({page}) => {
  await openSample(page);
  const click = (name: string) => button(page,name).click();
  await click("Print 2");
  await click("Background color");
  await click("Sage");
  await click("Done");
  const print = page.locator(".paper");
  const photos = () => print.locator("img").evaluateAll(list => list.map(img=>img.getAttribute("src")));
  const before = await photos();
  await click("Edit layout");
  const d = editor(page);
  await expect(d.locator("img,.frame-stage,input[type=color]")).toHaveCount(0);
  await expect(d.locator(".design-paper")).toHaveCSS("background-color","rgb(255, 255, 255)");
  await expect(d.locator(".design-target").first()).not.toHaveAccessibleDescription(/Flowers/i);
  await expect(d.getByRole("button",{name:/^Tile/})).toHaveCount(0);
  await button(d,"Change frame").click();
  const picker = page.getByRole("dialog",{name:"Change frame"});
  await expect(picker.locator("img,.frame-stage,input[type=color]")).toHaveCount(0);
  await button(picker,"Heart").click();
  await button(picker,"Apply").click();
  await button(d,"Grid").click();
  await expect(button(page,"Selected frame")).toHaveAttribute("aria-pressed","true");
  await click("2 columns, 2 rows");
  await button(d,"Done").click();
  expect(await photos()).toEqual(before);
  await expect(print).toHaveCSS("background-color","rgb(168, 200, 183)");
  await expect(print.locator(".slot")).toHaveCount(6);
  await expect(print.locator(".photo-mask")).toHaveCount(4);
  await expect(button(page,"Print 2")).toHaveAttribute("aria-current","page");
  await expect(page.locator(".page-list button")).toHaveCount(3);
  const saved = await page.evaluate(()=>localStorage.getItem("cog-studio-layouts-v1"));
  expect(saved).not.toMatch(/background|#a8c8b7|photo|crop|from|source|vespa|flowers/i);
});

test("direct placement previews one frame, cancels safely and supports keyboard insertion", async ({page}) => {
  await button(page,"View all").click();
  await button(page,"Create custom").click();
  const d = editor(page), paper = d.locator(".design-paper");
  const targets = d.locator(".design-target");
  const palette = d.locator(".frame-palette");
  const source = button(palette,"Add Heart frame");
  const a = await center(source), box = (await paper.boundingBox())!;
  const x=box.x+box.width*.28,y=box.y+box.height*.36;
  async function begin() {
    await page.mouse.move(a.x,a.y);
    await page.mouse.down();
    await page.mouse.move(x,y,{steps:8});
    await expect(paper.locator(".frame-drop .photo-mask")).toHaveCount(1);
  }
  await begin();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(d).toBeVisible();
  await expect(paper.locator(".frame-drop")).toHaveCount(0);
  await expect(targets).toHaveCount(0);
  await begin();
  await page.mouse.move(box.x+8,box.y-10);
  await page.mouse.up();
  await expect(targets).toHaveCount(0);
  await expect(button(d,"Undo")).toBeDisabled();
  await begin();
  const preview = (await paper.locator(".frame-drop").boundingBox())!;
  await page.mouse.up();
  await expect(targets).toHaveCount(1);
  const dropped = (await targets.boundingBox())!;
  for (const key of ["x","y","width","height"] as const) expect(Math.abs(preview[key]-dropped[key])).toBeLessThan(1);
  expect(Math.abs(dropped.x+dropped.width/2-x)).toBeLessThan(2);
  expect(Math.abs(dropped.y+dropped.height/2-y)).toBeLessThan(2);
  await expect(targets).toHaveAttribute("aria-pressed","true");
  await expect(button(d,"Change frame")).toHaveAttribute("title",/Heart/);
  await page.keyboard.press("Control+z");
  await expect(targets).toHaveCount(0);
  await page.keyboard.press("Control+y");
  await expect(targets).toHaveCount(1);

  await palette.getByLabel("Search frames").fill("handmade");
  await button(palette,"Add Handmade heart frame").dragTo(paper,{targetPosition:{x:box.width*.76,y:box.height*.6}});
  await expect(targets).toHaveCount(2);
  await expect(button(d,"Change frame")).toHaveAttribute("title",/Handmade heart/);
  await palette.getByLabel("Search frames").clear();
  await button(palette,"Add Rectangle frame").press("ArrowRight");
  await expect(button(palette,"Add Circle frame")).toBeFocused();
  await expect(targets).toHaveCount(2);
  await page.keyboard.press("Enter");
  await expect(targets).toHaveCount(3);
  await expect(button(d,"Change frame")).toHaveAttribute("title",/Circle/);
  await expect(targets.first().locator(".photo-mask")).toHaveCount(1);
  await expect(targets.first()).toHaveAttribute("aria-pressed","false");
  await button(d,"Done").click();
  await expect(page.locator(".paper .photo-mask")).toHaveCount(3);
  await expect(page.locator(".paper img")).toHaveCount(0);
});

test("grid edits move and size all cells in one box, then release independent handles with no shift", async ({page}) => {
  await openSample(page);
  await button(page,"Edit layout").click();
  const d = editor(page), click = (name: string) => button(d,name).click();
  const set = async (field: string, value: string) => {
    const input = d.getByLabel(field+" in inches",{exact:true});
    await input.fill(value);
    await input.press("Enter");
  };
  await set("Width","1.85");
  await set("Height","2");
  await set("Left",".26");
  await set("Top",".5");
  const objects = d.locator(".design-target");
  const original = await bounds(objects);
  await click("Grid");
  await button(page,"2 columns, 2 rows").click();
  const group = button(d,"Grid 1"), parts = group.locator(".slot");
  await expect(parts).toHaveCount(4);
  expect(await bounds(objects)).toEqual(original);
  await expect(d.locator(".frame-selection")).toHaveCount(1);
  const before = await bounds(parts);
  await move(page,parts.nth(2),56,36);
  const moved = await bounds(parts);
  moved.forEach((r,i) => {
    expect(Math.abs(r.x-before[i].x-56)).toBeLessThan(1);
    expect(Math.abs(r.y-before[i].y-36)).toBeLessThan(1);
  });
  await set("Width","1.6");
  const resized = await bounds(parts);
  resized.forEach((r,i) => {
    expect(r.width).toBeLessThan(moved[i].width);
    expect(r.height).toBeCloseTo(moved[i].height,1);
  });
  expect((await bounds(objects)).slice(1)).toEqual(original.slice(1));
  await click("Grid");
  await button(page,"3 columns, 2 rows").click();
  await expect(parts).toHaveCount(6);
  await expect(objects).toHaveCount(3);
  await click("Duplicate grid");
  await expect(objects).toHaveCount(4);
  await expect(button(d,"Grid 4").locator(".slot")).toHaveCount(6);
  await click("Delete grid");
  await expect(objects).toHaveCount(3);
  await click("Done");
  await expect(page.locator(".paper .slot")).toHaveCount(8);
  await page.reload();
  await expect(page.locator(".paper .slot")).toHaveCount(8);
  await button(page,"Edit layout").click();
  await expect(group).toHaveAttribute("aria-pressed","true");
  await expect(parts).toHaveCount(6);
  const grouped = await bounds(d.locator(".design-target .slot"));
  await group.click({button:"right"});
  await expect(page.getByRole("menuitem",{name:"Separate frames"})).toBeVisible();
  await page.keyboard.press("Escape");
  await click("Separate frames");
  await expect(objects).toHaveCount(8);
  const free = await bounds(objects);
  for (const [i,r] of free.entries()) {
    for (const k of ["x","y","width","height"] as const)
      expect(Math.abs(r[k]-grouped[i][k])).toBeLessThan(.1);
  }
  await click("Undo");
  await expect(parts).toHaveCount(6);
  await click("Redo");
  await expect(objects).toHaveCount(8);
  await expect(d.locator("[data-shared]")).toHaveCount(0);
  await move(page,d.locator(".handle-e"),-12,0);
  const fine = await bounds(objects);
  expect(fine[0].width).toBeLessThan(free[0].width);
  expect(fine.slice(1)).toEqual(free.slice(1));
  await click("Done");
  await button(page,"Edit layout").click();
  await expect(objects).toHaveCount(8);
  await expect(button(d,"Separate frames")).toHaveCount(0);
  await expect(d.locator("[data-shared]")).toHaveCount(0);
  await click("Cancel");
  await expect(page.locator(".paper .slot").nth(6).locator("img")).toHaveAttribute("src",/lemons/);
});

test.describe("phone frame library", () => {
  test.use({hasTouch:true,viewport:{width:390,height:844}});
  test("scrolling, dropping and canceling use distinct touch gestures",async ({page,browserName})=>{
    test.skip(browserName!=="chromium","Multi-step touch input uses Chrome's device simulation.");
    const session = await page.context().newCDPSession(page);
    await button(page,"Layouts").tap();
    await button(page,"View all").tap();
    await button(page,"Create custom").tap();
    const d = editor(page), targets = d.locator(".design-target");
    const drag = async (name: string,dx: number,dy: number,cancel=false) => {
      const a = await center(button(d,name));
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[a]});
      for (let i=1;i<=10;i++) {
        await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:a.x+dx*i/10,y:a.y+dy*i/10}]});
      }
      await session.send("Input.dispatchTouchEvent",{type:cancel?"touchCancel":"touchEnd",touchPoints:[]});
    };
    await drag("Add Heart frame",70,-200,true);
    await expect(targets).toHaveCount(0);
    await drag("Add Heart frame",-55,-254);
    await drag("Add Circle frame",175,-291);
    await expect(targets).toHaveCount(2);
    await drag("Add Arch frame",-163,3);
    // During momentum scrolling Chrome uses the first tap to stop the strip.
    let previous = 0;
    await expect.poll(async () => {
      const x = await d.locator(".frame-grid").evaluate(node=>node.scrollLeft);
      const settled = x > 40 && previous === x;
      previous = x;
      return settled;
    }).toBe(true);
    await expect(targets).toHaveCount(2);
    await expect(targets.locator(".photo-mask")).toHaveCount(2);
    await button(d,"Done").tap();
    await expect(page.locator(".paper .slot")).toHaveCount(2);
  });
});

test("reopening a grid with different masks requires an explicit choice to replace all its frames",async ({page}) => {
  await openSample(page);
  const d = editor(page);
  await button(page,"Edit layout").click();
  await button(d,"Grid").click();
  const map = page.locator(".grid-map");
  const before = await map.boundingBox();
  await button(page,"Whole layout").click();
  expect(await map.boundingBox()).toEqual(before);
  await button(page,"3 columns, 1 row").click();
  await button(d,"Done").click();
  await button(page,"Edit photo 2").click();
  await button(page,"Change frame").click();
  await button(page,"Circle").click();
  await button(page,"Apply").click();
  await button(page,"Edit layout").click();
  await expect(button(d,"Grid 1")).toHaveAttribute("aria-pressed","true");
  const frames = d.locator(".design-paper .photo-mask");
  await expect(frames).toHaveCount(1);
  await button(d,"Change frames").click();
  const picker = page.getByRole("dialog",{name:"Change frames",exact:true});
  await expect(button(picker,"Apply")).toBeDisabled();
  await expect(picker.locator(".frame-tile[aria-pressed=true]")).toHaveCount(0);
  await button(picker,"Heart").click();
  await button(picker,"Apply").click();
  await expect(frames).toHaveCount(3);
  await button(d,"Undo").click();
  await expect(frames).toHaveCount(1);
  await button(d,"Cancel").click();
  await expect(button(page,"Edit photo 2")).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".paper .photo-mask")).toHaveCount(1);
});

test("the left settings panel updates only the selected grid, with direct counts, undo and separation", async ({page}) => {
  await openSample(page);
  await button(page,"Edit layout").click();
  const d = editor(page), settings = d.getByRole("complementary",{name:"Layout settings"});
  const objects = d.locator(".design-target");
  const group = button(d,"Grid 1");
  const columns = settings.getByRole("spinbutton",{name:"Columns"});
  const rows = settings.getByRole("spinbutton",{name:"Rows"});
  const separate = button(settings,"Separate frames");
  const panel = (await settings.boundingBox())!;
  expect(panel.x + panel.width).toBeLessThanOrEqual((await d.locator(".design-main").boundingBox())!.x+1);
  await expect(columns).toHaveCount(0);
  await expect(separate).toHaveCount(0);
  await button(d,"Grid").click();
  await button(page,"2 columns, 2 rows").click();
  const original = await bounds(objects);
  await expect(columns).toHaveValue("2");
  await expect(rows).toHaveValue("2");
  await button(settings,"Add column").click();
  await expect(columns).toHaveValue("3");
  await expect(group.locator(".slot")).toHaveCount(6);
  await button(settings,"Remove row").click();
  await expect(group.locator(".slot")).toHaveCount(3);
  await expect(button(settings,"Remove row")).toBeDisabled();
  await rows.fill("4");
  await rows.press("Enter");
  await expect(group.locator(".slot")).toHaveCount(12);
  await columns.press("ArrowUp");
  await expect(group.locator(".slot")).toHaveCount(16);
  await columns.fill("9");
  await columns.press("Enter");
  await expect(columns).toHaveValue("4");
  await rows.fill("1");
  await rows.press("Escape");
  await expect(rows).toHaveValue("4");
  await expect(d).toBeVisible();
  await button(d,"Undo").click();
  await expect(columns).toHaveValue("3");
  await button(d,"Redo").click();
  await expect(columns).toHaveValue("4");
  await button(settings,"Remove column").click();
  await expect(group).toHaveAttribute("aria-pressed","true");
  expect(await bounds(objects)).toEqual(original);
  await expect(d.locator("img")).toHaveCount(0);
  await button(d,"Frame 2").click();
  await expect(rows).toHaveCount(0);
  await expect(separate).toHaveCount(0);
  await group.click();
  await expect(rows).toHaveValue("4");
  await expect(columns).toHaveValue("3");
  await button(d,"Done").click();
  await expect(page.locator(".paper .slot")).toHaveCount(14);
  await page.reload();
  await expect(page.locator(".paper .slot")).toHaveCount(14);
  await button(page,"Edit layout").click();
  await expect(columns).toHaveValue("3");
  await expect(rows).toHaveValue("4");
  await separate.click();
  await expect(objects).toHaveCount(14);
  await expect(separate).toHaveCount(0);
  await expect(rows).toHaveCount(0);
  await button(d,"Undo").click();
  await expect(rows).toHaveValue("4");
  await expect(button(d,"Grid 1").locator(".slot")).toHaveCount(12);
});

test("adding a column leaves the first photo of the next row on that row after save and reload", async ({page}) => {
  await openSample(page);
  await button(page,"Edit layout").click();
  const d = editor(page), click = (name: string) => button(d,name).click();
  await click("Grid");
  await button(page,"Whole layout").click();
  await button(page,"2 columns, 2 rows").click();
  await click("Add column");
  await click("Done");
  const slots = page.locator(".paper .slot");
  await expect(slots).toHaveCount(6);
  await expect(slots.nth(2).locator("img")).toHaveCount(0);
  await expect(slots.nth(3).locator("img")).toHaveAttribute("src",/beach/);
  await button(page,"Edit layout").click();
  await click("Remove column");
  await click("Remove column");
  await expect(button(d,"Remove row")).toBeDisabled();
  await click("Done");
  await expect(slots).toHaveCount(2);
  await expect(slots.nth(1).locator("img")).toHaveAttribute("src",/beach/);
  await page.reload();
  await expect(slots).toHaveCount(2);
  await button(page,"Edit layout").click();
  await click("Add column");
  await click("Done");
  await expect(slots).toHaveCount(4);
  await expect(slots.nth(1).locator("img")).toHaveAttribute("src",/lemons/);
  await expect(slots.nth(2).locator("img")).toHaveAttribute("src",/beach/);
  await expect(page.locator(".page-list button")).toHaveCount(3);
});

test.describe("touch grid settings", () => {
  test.use({hasTouch:true,viewport:{width:390,height:844}});
  test("the selected grid stays editable in portrait and landscape",async ({page}) => {
    await openSample(page);
    const tap = (name: string) => button(page,name).tap();
    await tap("Layouts");
    await tap("Edit layout");
    const d = editor(page), settings = d.getByRole("complementary",{name:"Layout settings"});
    await tap("Grid");
    await tap("2 columns, 2 rows");
    for (const [width,height] of [[390,844],[320,568],[568,320],[844,390]]) {
      await page.setViewportSize({width,height});
      const panel = (await settings.boundingBox())!;
      const canvas = (await d.locator(".design-main").boundingBox())!;
      if (width < height) expect(panel.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      else expect(panel.x + panel.width).toBeLessThanOrEqual(canvas.x + 1);
      for (const name of ["Add row","Add column","Remove row","Remove column","Separate frames"])
        await expect(button(settings,name)).toBeInViewport({ratio:0.98});
      expect(await settings.evaluate(node => node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    }
    await tap("Add row");
    await page.setViewportSize({width:390,height:844});
    await tap("Add column");
    await expect(button(d,"Grid 1").locator(".slot")).toHaveCount(9);
    await tap("Separate frames");
    await expect(d.locator(".design-target")).toHaveCount(11);
    await expect(settings.getByRole("group",{name:"Grid dimensions"})).toHaveCount(0);
  });
});

test("grid settings stop at the available width, height and total frame count",async ({page}) => {
  await openSample(page);
  await button(page,"Edit layout").click();
  const d = editor(page), click = (name: string) => button(d,name).click();
  const columns = d.getByRole("spinbutton",{name:"Columns"});
  const rows = d.getByRole("spinbutton",{name:"Rows"});
  await click("Grid");
  await button(page,"2 columns, 2 rows").click();
  const width = d.getByLabel("Width in inches",{exact:true});
  await width.fill("0.1");
  await width.press("Enter");
  await expect(button(d,"Add column")).toBeDisabled();
  await expect(button(d,"Add row")).toBeEnabled();
  await expect(columns).toHaveAttribute("max","2");
  await click("Undo");
  await columns.fill("5");
  await columns.press("ArrowUp");
  await rows.fill("6");
  await rows.press("Tab");
  await expect(columns).toHaveValue("6");
  await expect(rows).toHaveValue("6");
  await expect(button(d,"Add column")).toBeDisabled();
  await expect(button(d,"Add row")).toBeDisabled();
  await click("Duplicate grid");
  await d.getByLabel("Select frame").selectOption("1");
  await click("Grid");
  await button(page,"5 columns, 5 rows").click();
  await expect(d.locator(".design-target .slot")).toHaveCount(98);
  await expect(button(d,"Add column")).toBeDisabled();
  await expect(button(d,"Add row")).toBeDisabled();
  await click("Remove column");
  await expect(button(d,"Add column")).toBeEnabled();
  await expect(button(d,"Add row")).toBeEnabled();
  await click("Add row");
  await expect(d.locator(".design-target .slot")).toHaveCount(97);
});
