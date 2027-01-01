import assert from "node:assert/strict";
import test from "node:test";
import { adjustRect, measure } from "../lib/adjust";
import { blankPrint, sampleProject } from "../lib/constants";
import { applyDesign, changeLayer, changeMask, designFrom, designGeometry, draftSettings,
  duplicateObject, gridDesign, gridFrame, minimumSize, objectIndex, printableArea,
  rotateObject, templateFrom, toSlot, ungroup, type Design } from "../lib/design";
import { composePrint, layerOrder, printGeometry } from "../lib/layout";
import { frameAngle } from "../lib/templates";
import type { PrintSheet } from "../lib/types";
import { currentPrint, useCollageStore } from "../store/useCollageStore";

function repeat(sheet: PrintSheet, draft: Design, index: number, columns: number, rows: number) {
  return gridFrame(draft,index,columns,rows,designGeometry(sheet,draft).paper);
}

function save(sheet: PrintSheet, draft: Design): PrintSheet {
  return { ...sheet,...applyDesign(sheet,templateFrom(sheet,draft),draft) };
}

test("a group and its released frames have identical print pixels and photo positions", () => {
  const sheet = { ...sampleProject().prints[0],background:"#ff2222" };
  let draft = designFrom(sheet);
  draft.slots[1].mask = "heart";
  draft = repeat(sheet,draft,1,3,2);
  const {paper,settings} = designGeometry(sheet,draft);
  assert.equal(paper.rects.length,3);
  assert.equal(printGeometry(settings).rects.length,8);
  assert.doesNotMatch(JSON.stringify(settings),/background|#ff2222|photo|crop|source|from|spare|hidden/i);
  const saved = save(sheet,draft);
  assert.equal(saved.background,sheet.background);
  const copy = designFrom(structuredClone(saved));
  assert.equal(objectIndex(copy.slots,5),1);
  assert.equal(objectIndex(copy.slots,7),2);
  assert.deepEqual(designGeometry(saved,copy).paper,paper);
  const free = ungroup(copy,1);
  assert.equal(free.slots.length,8);
  assert.ok(free.slots.slice(1,7).every(s => s.independent && s.mask === "heart"));
  assert.ok(!free.slots[0].independent && !free.slots[7].independent);
  const result = save(saved,free);
  assert.equal(result.custom?.grids,undefined);
  assert.deepEqual(composePrint(result),composePrint(saved));
  assert.equal(designFrom(result).slots[4].independent,true);
  assert.equal(saved.custom?.grids?.[0].columns,3);
});

test("group reconfiguration restores each group's own hidden photos and crops after a save", () => {
  const original = sampleProject().prints[0];
  let draft = designFrom(original);
  draft = repeat(original,draft,0,2,2);
  draft = repeat(original,draft,2,2,2);
  const grouped = save(original,draft);
  grouped.photos = sampleProject().prints.flatMap(print => print.photos);
  grouped.photos[7]!.crop = {...grouped.photos[7]!.crop,zoom:3.1,rotation:270};
  grouped.frameStyles = { 2:{ mask:"cloud" },7:{ mask:"heart",maskRotation:180 } };
  draft = repeat(grouped,designFrom(grouped),0,2,1);
  draft = repeat(grouped,draft,2,1,2);
  const small = save(grouped,draft);
  assert.deepEqual(composePrint(small).frames.map(f => f.photo),[0,1,4,5,7].map(i=>grouped.photos[i]));
  assert.deepEqual(small.gridReserves,[
    [{row:1,column:0},{row:1,column:1}],0,[{row:0,column:1},{row:1,column:1}]
  ]);
  assert.doesNotMatch(JSON.stringify(small.custom),/gridReserves|spare|crop|photo|from/);
  assert.equal(blankPrint(small).gridReserves,undefined);
  // Grow only the second grid. Its earlier placements must not come from the first one.
  const second = repeat(small,designFrom(small),2,2,2);
  const partial = save(small,second);
  assert.deepEqual(composePrint(partial).frames.map(f=>f.photo),[0,1,4,5,6,7,8].map(i=>grouped.photos[i]));
  const restored = save(partial,repeat(partial,designFrom(partial),0,2,2));
  assert.deepEqual(composePrint(restored),composePrint(grouped));
});

test("rotating, copying, restacking and releasing a grid preserve separation of frames and placements", () => {
  const sheet = sampleProject().prints[0];
  const draft = gridDesign(designFrom(sheet),3,2);
  const original = changeMask(draft.slots[0],"arch");
  const turn = rotateObject(original);
  assert.equal(turn.grid?.columns,2);
  assert.equal(turn.grid?.rows,3);
  assert.deepEqual(turn.grid?.cells.map(cell => cell.from),[undefined,0,undefined,1,undefined,2]);
  assert.ok(turn.grid?.cells.every(cell => frameAngle(cell) === 90));
  const copy = duplicateObject(turn,{x:.1,y:.15,width:.65,height:.75},1);
  assert.ok(copy.grid?.cells.every(cell => cell.from === undefined && cell.mask==="arch"));
  assert.equal(original.grid?.cells[0].from,0);
  const design = {...draft,slots:changeLayer([turn,copy],1,0)};
  const result = save(sheet,design);
  assert.deepEqual(layerOrder(result.custom!.slots),[6,7,8,9,10,11,0,1,2,3,4,5]);
  const reopened = designFrom(result);
  assert.deepEqual(layerOrder(reopened.slots),[1,0]);
  assert.equal(reopened.slots.length,2);
  const free = save(result,ungroup(reopened,0));
  assert.deepEqual(composePrint(free),composePrint(result));
  assert.deepEqual(free.custom?.grids,[{start:6,columns:2,rows:3}]);
  assert.equal(designFrom(free).slots.length,7);
});

test("dragging and numeric resizing bound the group without closing the surrounding gaps", () => {
  const sheet = blankPrint();
  const draft = repeat(sheet,designFrom(sheet),0,4,3);
  const {paper} = designGeometry(sheet,draft);
  const min = minimumSize(draft.slots[0],paper.gap);
  const moved = adjustRect(paper,0,"se",-5000,-5000,0,false,min).rect;
  assert.equal(moved.width,min.width);
  assert.equal(moved.height,min.height);
  const numeric = measure(paper.rects[0],"width",1,printableArea(paper),false,min);
  assert.equal(numeric.width,moved.width);
  Object.assign(draft.slots[0],toSlot(moved,paper));
  const {paper:after,parts} = designGeometry(sheet,draft);
  assert.equal(after.gap,paper.gap);
  assert.deepEqual(after.rects.slice(1),paper.rects.slice(1));
  assert.ok(parts[0].every(r=>r.width===30 && r.height===30));
});

test("100-frame capacity counts cells, and invalid group hints leave existing frames editable", () => {
  const sheet = blankPrint();
  let draft = designFrom(sheet);
  draft = repeat(sheet,draft,0,6,6);
  draft = repeat(sheet,draft,1,6,6);
  assert.equal(repeat(sheet,draft,2,6,6),draft);
  draft = repeat(sheet,draft,2,5,5);
  assert.equal(templateFrom(sheet,draft).slots.length,97);
  const saved = save(sheet,draft);
  delete saved.custom!.grids;
  assert.equal(designFrom(saved).slots.length,97);
  saved.custom!.grids = [
    {start:0,columns:8,rows:1},{start:1,columns:2,rows:6},{start:96,columns:6,rows:6}
  ];
  assert.equal(designFrom(saved).slots.length,97);
});

test("the print selection follows a photo past the new grid and stays on the same print", () => {
  const store = useCollageStore.getState;
  store().setProject(sampleProject());
  store().go(1);
  store().select(2);
  const sheet = currentPrint(store());
  const draft = repeat(sheet,designFrom(sheet),0,3,2);
  store().applyTemplate(templateFrom(sheet,draft),draft);
  assert.equal(store().selected,7);
  assert.equal(store().page,1);
  assert.equal(currentPrint(store()).photos[7],sheet.photos[2]);
  assert.equal(store().project.prints.length,3);
  store().undo();
  assert.equal(store().selected,2);
  assert.equal(currentPrint(store()),sheet);
});

test("subdividing an edge exactly halfway between pixels never shifts the grid or its neighbor", () => {
  const sheet = { ...blankPrint(),width:4,height:4,gap:3 };
  const draft = designFrom(sheet);
  const {paper} = designGeometry(sheet,draft);
  for (let columns=2;columns<=6;columns++) for (let rows=1;rows<=6;rows++) {
    const divided = gridFrame(draft,0,columns,rows,paper);
    const {paper:after,parts} = designGeometry(sheet,divided);
    assert.deepEqual(after,paper);
    const end = parts[0].at(-1)!;
    assert.equal(end.x+end.width+paper.gap,paper.rects[1].x);
  }
});

test("a very thin quarter-turn cannot force a gap reduction on unrelated frames", () => {
  const sheet = {...blankPrint(),layout:"strips",width:4,height:6,gap:30};
  const draft = designFrom(sheet);
  draft.slots[0].frameRotation = 90;
  assert.ok(designGeometry(sheet,draft).visible.rects[0].height < 30);
  assert.equal(repeat(sheet,draft,0,2,1),draft);
});

test("editing a single grid axis preserves coordinates and restores hidden cells even in a different order", () => {
  const sheet = sampleProject().prints[0];
  const filled = save(sheet, gridDesign(designFrom(sheet),3,3));
  filled.photos = sampleProject().prints.flatMap(print => print.photos);
  filled.photos[5]!.crop = {...filled.photos[5]!.crop,zoom:2.4,rotation:90};
  filled.frameStyles = {2:{mask:"arch"},5:{mask:"circle"},6:{mask:"heart"},8:{mask:"flower"}};
  const resize = (print: PrintSheet, x: number, y: number) =>
    save(print,repeat(print,designFrom(print),0,x,y));
  const sources = (print: PrintSheet) => composePrint(print).frames.map(frame=>frame.photo?.id);
  const ids = sources(filled);
  const added = resize(filled,4,3);
  assert.deepEqual(sources(added),[ids[0],ids[1],ids[2],undefined,ids[3],ids[4],ids[5],undefined,ids[6],ids[7],ids[8],undefined]);
  const narrow = resize(filled,2,3);
  assert.deepEqual(sources(narrow),[ids[0],ids[1],ids[3],ids[4],ids[6],ids[7]]);
  const small = resize(narrow,2,2);
  assert.deepEqual(sources(small),[ids[0],ids[1],ids[3],ids[4]]);
  const wide = resize(structuredClone(small),3,2);
  assert.deepEqual(sources(wide),ids.slice(0,6));
  assert.equal(wide.photos[5]?.crop.zoom,2.4);
  assert.equal(composePrint(wide).frames[5].mask,"circle");
  assert.deepEqual(composePrint(resize(wide,3,3)),composePrint(filled));
  assert.doesNotMatch(JSON.stringify(small.custom),/gridReserves|position|photo|source|crop/);
});

test("a grid saved with legacy counts can still restore its hidden photos", () => {
  const sheet = sampleProject().prints[0];
  const small = save(sheet,gridDesign(designFrom(sheet),2,1));
  small.gridReserves = [1];
  const expanded = save(small,repeat(small,designFrom(small),0,3,1));
  assert.deepEqual(expanded.photos,sheet.photos);
});

test("rotating a reduced grid rotates the hidden cells with their original row or column", () => {
  const sheet = sampleProject().prints[0];
  const full = gridDesign(designFrom(sheet),3,2);
  full.slots[0] = changeMask(full.slots[0],"arch");
  const print = save(sheet,full);
  print.photos = sampleProject().prints.flatMap(p => p.photos).slice(0,6);
  print.photos[5]!.crop = {...print.photos[5]!.crop,zoom:2};
  const original = designFrom(print);
  const smaller = repeat(print,original,0,2,2);
  const turned = save(print,{...smaller,slots:[rotateObject(smaller.slots[0])]});
  const restored = save(turned,repeat(turned,designFrom(turned),0,2,3));
  const expected = save(print,{...original,slots:[rotateObject(original.slots[0])]});
  assert.deepEqual(restored.photos,expected.photos);
  assert.deepEqual(composePrint(restored),composePrint(expected));
});
