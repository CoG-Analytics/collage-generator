import assert from "node:assert/strict";
import test from "node:test";
import { adjustRect, measure, moveDivider, resizeNeighbors, sharedEdge } from "../lib/adjust";
import { blankPrint, defaults, DPI, newProject, sampleProject } from "../lib/constants";
import { applyDesign, blankDesign, changeLayer, designFrom, designGeometry, draftSettings, frameGeometry, gridDesign, newSlot, positionedFrame,
  printableArea, removeSlot, gridLimits, gridFrame, templateFrom, toSlot, ungroup } from "../lib/design";
import { composePrint, cutGrid, layerNeighbors, layerOrder, maskGeometry, printGeometry } from "../lib/layout";
import { pictureAt, unusedPhotos } from "../lib/photos";
import { frameStyleAt, getLayout, layouts } from "../lib/templates";
import { currentPrint, useCollageStore } from "../store/useCollageStore";

const state = useCollageStore.getState;
const current = () => currentPrint(state());

test("every preset and custom grid round trips through editable frames down to the last print pixel", () => {
  for (const layout of [...layouts, getLayout("grid-6-6"), getLayout("grid-5-1")]) {
    for (const [width, height] of [[6,4], [4,6], [8.5,11], [11.07,9.19], [12,12]]) {
      for (const [border, gap] of [[0,0],[10,6],[22,32],[40,230]]) {
        const sheet = blankPrint({ ...defaults, layout: layout.id, width, height, gap, border });
        const draft = designFrom(sheet);
        const output = printGeometry(sheet);
        const custom = templateFrom(sheet, draft);
        assert.deepEqual(printGeometry({ ...sheet, ...applyDesign(sheet, custom, draft) }), output);
        assert.deepEqual(printGeometry(draftSettings(sheet, draft)), output);
        draft.slots = output.rects.map(rect => toSlot(rect, output));
        assert.deepEqual(printGeometry(draftSettings(sheet, draft)), output);
      }
    }
  }
  for (const [w,h] of [[2,3],[1.75,2.25],[2.5,3.5]]) {
    const sheet = blankPrint({ ...defaults, gap:0, border:0, ...cutGrid(defaults,w,h)! });
    assert.deepEqual(printGeometry(draftSettings(sheet, designFrom(sheet))), printGeometry(sheet));
  }
});

test("a grid and one local split can reconstruct preset spacing even after changing the paper", () => {
  const sheet = blankPrint();
  const pair = ungroup(gridDesign(designFrom(sheet), 2, 1),0);
  const draft = gridFrame(pair, 1, 1, 2, designGeometry(sheet,pair).paper);
  for (const [width,height,gap,border] of [[6,4,6,10],[4,6,0,0],[10,8,24,28],[11,8.5,123,17]]) {
    const original = { ...sheet, width, height, gap, border };
    const custom = draftSettings(original,{...draft,gap,border});
    assert.deepEqual(printGeometry(custom),printGeometry(original));
    const columns = gridDesign({ ...draft, gap, border },4,1);
    assert.deepEqual(printGeometry(draftSettings(original,columns)),printGeometry({...original,layout:"strips"}));
  }
});

test("a saved arrangement contains no photos and filling or replacing them leaves each frame intact", () => {
  const sample = sampleProject();
  state().setProject(sample);
  state().go(1);
  const original = state().project;
  const draft = designFrom(current());
  draft.slots[0].mask = "circle";
  draft.slots[1].mask = "arch";
  draft.slots[1].frameRotation = 90;
  draft.slots = changeLayer(draft.slots,0,1);
  const template = templateFrom(current(),draft,"Album");
  assert(!/photo|crop|source|from|vespa|flowers|blob|italy/i.test(JSON.stringify(template)));
  state().applyTemplate(template,draft);
  const edited = current();
  assert.equal(state().page,1);
  assert.equal(state().project.prints.length,3);
  assert.equal(state().project.prints[0],original.prints[0]);
  assert.equal(state().project.prints[2],original.prints[2]);
  assert.equal(edited.photos[1],original.prints[1].photos[1]);
  assert.equal(pictureAt(edited,1)?.mask,"arch");
  state().undo();
  assert.equal(state().project,original);
  state().redo();
  state().swap(0,1);
  assert.equal(current().photos[0]?.source.id,"vespa");
  assert.equal(frameStyleAt(current(),0).mask,"circle");
  state().remove(1);
  assert.equal(frameStyleAt(current(),1).mask,"arch");
  const empty = composePrint(current()).frames[1];
  assert.equal(empty.photo,null);
  assert.equal(empty.mask,"arch");
  state().place("lemons",1);
  const filled = composePrint(current()).frames[1];
  assert.deepEqual(filled.rect,empty.rect);
  assert.equal(filled.mask,empty.mask);
  assert.equal(filled.photo?.source.id,"lemons");
  assert.equal(pictureAt(current(),1)?.frameRotation,90);
  state().setFrame(1,"star");
  assert.equal(template.slots[1].mask,"arch");
  state().addPrint();
  assert.equal(frameStyleAt(current(),1).mask,"star");
  assert.equal(frameStyleAt(current(),0).mask,"circle");
  assert.equal(current().photos.length,0);

  state().setProject(newProject());
  state().applyTemplate(template);
  state().add(sample.sources);
  assert.equal(current().photos.length,0);
  state().autofill("extend");
  assert.equal(state().project.prints.length,3);
  for (const sheet of state().project.prints) {
    assert.equal(pictureAt(sheet,0)?.mask,"circle");
    assert.equal(pictureAt(sheet,1)?.mask,"arch");
    assert.equal(pictureAt(sheet,1)?.frameRotation,90);
    assert.equal(sheet.custom?.slots[0].layer,1);
  }
  assert.equal(unusedPhotos(state().project).length,0);
});

test("hidden positions retain their crops when restored in a rectangular preset", () => {
  state().setProject(sampleProject());
  state().setFrame(2, "heart");
  state().changeCrop(2,{ zoom:2.5 });
  const last=current().photos[2];
  state().changeLayout("pair");
  const draft = designFrom(current());
  draft.slots = removeSlot(draft.slots,0);
  draft.slots.push({...newSlot(printGeometry(draftSettings(current(),draft))),layer:1});
  state().applyTemplate(templateFrom(current(),draft),draft);
  assert.equal(current().photos[0]?.source.id,"lemons");
  assert.equal(current().photos[1],null);
  assert.equal(pictureAt(current(),2),undefined);
  state().changeLayout("left");
  assert.equal(current().photos[2],last);
  assert.equal(frameStyleAt(current(),2).mask,undefined);
  assert.equal(state().page,0);
});

test("manual sizing, bounded drag and shared gutter snapping have the same output in inches", () => {
  const sheet=blankPrint();
  const paper=printGeometry(sheet);
  const area=printableArea(paper);
  const exact=measure(paper.rects[0],"width",DPI*2,area,false);
  assert.equal(exact.width,600);
  const draft=designFrom(sheet);
  Object.assign(draft.slots[0],toSlot(exact,paper));
  const edited=printGeometry(draftSettings(sheet,draft));
  assert.deepEqual(edited.rects[0],exact);
  const moved=adjustRect(edited,0,"move",10000,10000,5);
  assert.equal(moved.rect.x+moved.rect.width,paper.width-paper.border);
  assert.equal(moved.rect.y+moved.rect.height,paper.height-paper.border);
  const resized=adjustRect(edited,0,"e",paper.rects[0].width-exact.width-3,0,6);
  assert.equal(resized.rect.x+resized.rect.width+paper.gap,paper.rects[1].x);
  assert.deepEqual(resized.rect,paper.rects[0]);
  const locked=adjustRect(edited,0,"se",-200,-50,0,true);
  assert(Math.abs(locked.rect.width/locked.rect.height - exact.width/exact.height) < .001);
});

test("all preset layouts can be constructed with Grid and Separate frames using identical frame boundaries", () => {
  // For asymmetric arrangements each triple is frame index, columns, rows.
  const splits: Record<string, [number,number,number][]> = {
    left:[[1,1,2]], right:[[0,1,2]], top:[[1,2,1]], bottom:[[0,2,1]],
    feature:[[1,3,1]], tall:[[1,1,3]], quilt:[[1,2,2]],
    five:[[1,3,1],[0,2,1]], seven:[[1,4,1],[0,3,1]]
  };
  for (const layout of layouts) {
    const sheet = blankPrint({ ...defaults, layout: layout.id });
    const ops = splits[layout.id] ?? [];
    const horizontal = ["left","right","tall","quilt"].includes(layout.id);
    const cols = ops.length ? (horizontal ? 2 : 1) : Math.round(1/layout.slots[0].width);
    const rows = ops.length ? (horizontal ? 1 : 2) : Math.round(1/layout.slots[0].height);
    let draft = ungroup(gridDesign(blankDesign(designFrom(sheet)),cols,rows),0);
    for (const [index,x,y] of ops) draft = gridFrame(draft,index,x,y,designGeometry(sheet,draft).paper);
    assert.deepEqual(printGeometry(draftSettings(sheet,draft)),printGeometry(sheet),layout.name);
  }
});

test("a shared divider moves every adjoining edge and never changes a partial neighbor", () => {
  const sheet=blankPrint();
  const draft=designFrom(sheet);
  const paper=printGeometry(sheet);
  const divider=sharedEdge(paper,0,"e")!;
  assert.deepEqual(divider.before,[0]);
  assert.deepEqual(divider.after,[1,2]);
  assert.deepEqual(sharedEdge(paper,2,"w"),divider);
  assert.deepEqual(sharedEdge(paper,1,"s")?.after,[2]);
  assert.equal(sharedEdge(paper,0,"se"),undefined);
  const {amount}=moveDivider(paper,divider,135,5);
  const slots=resizeNeighbors(draft.slots,divider,amount);
  for (const [gap,border] of [[6,10],[13,4],[30,25]]) {
    const next=printGeometry(draftSettings(sheet,{...draft,slots,gap,border}));
    const [a,b,c]=next.rects;
    assert.equal(a.x+a.width+next.gap,b.x);
    assert.equal(b.x,c.x);
    assert.equal(b.width,c.width);
    assert.equal(b.y+b.height+next.gap,c.y);
    assert.equal(c.x+c.width,next.width-next.border);
    if (gap === 6) assert.equal(a.width,paper.rects[0].width+135);
  }
  const partial=printGeometry(sheet);
  partial.rects[1].y++;
  assert.equal(sharedEdge(partial,0,"e"),undefined);
  assert.deepEqual(gridLimits({x:0,y:0,width:59,height:150},15),{columns:1,rows:3});
  assert.deepEqual(gridLimits({x:0,y:0,width:47,height:50},10),{columns:1,rows:1});
});

test("layer changes skip unrelated frames, preserve their order and keep placements attached", () => {
  const sheet=sampleProject().prints[0];
  const draft=designFrom(sheet);
  const area=printGeometry(sheet);
  const rect={x:120,y:120,width:450,height:450};
  Object.assign(draft.slots[2],toSlot(rect,area),{mask:"circle"});
  const paper=printGeometry(draftSettings(sheet,draft));
  const {behind,ahead}=layerNeighbors(draft.slots,paper.rects,2);
  assert.equal(behind,0);
  assert.equal(ahead,undefined);
  draft.slots=changeLayer(draft.slots,2,behind!);
  assert.deepEqual(layerOrder(draft.slots),[2,0,1]);
  assert.deepEqual(draft.slots.map(s=>s.from),[0,1,2]);
  const next={...sheet,...applyDesign(sheet,templateFrom(sheet,draft),draft)};
  assert.deepEqual(next.photos,sheet.photos);
  assert.equal(frameStyleAt(next,2).mask,"circle");
});

test("numbers and resize handles refer to the visible frame, including after a quarter turn", () => {
  const sheet=blankPrint();
  for (const mask of [undefined,"circle","arch","rounded","heart"]) {
    const draft=designFrom(sheet);
    Object.assign(draft.slots[0],{mask,frameRotation:90});
    const paper=printGeometry(draftSettings(sheet,draft));
    const view=frameGeometry(paper,draft.slots);
    const target=measure(view.rects[0],"width",2*DPI,printableArea(view),mask==="circle" || mask==="heart");
    const style=positionedFrame(draft.slots[0],toSlot(target,paper));
    Object.assign(draft.slots[0],style);
    const template=templateFrom(sheet,draft);
    const actual=printGeometry({...sheet,...applyDesign(sheet,template)});
    const result=frameGeometry(actual,template.slots).rects[0];
    assert(Math.abs(result.width-2*DPI)<1);
    assert(Math.abs(result.height-target.height)<1);
    if(mask) assert.equal(maskGeometry(template.slots[0],actual.rects[0]).angle,90);
  }
});

test("grid changes and starting blank keep earlier placements private to the same print", () => {
  state().setProject(sampleProject());
  state().setFrame(2,"heart");
  state().changeCrop(2,{zoom:3.25});
  const original=current();
  const blank=blankDesign(designFrom(original));
  const less=gridDesign(blank,1,1);
  state().applyTemplate(templateFrom(original,less),less);
  assert.equal(pictureAt(current(),2),undefined);
  const more=gridDesign(designFrom(current()),3,1);
  state().applyTemplate(templateFrom(current(),more),more);
  assert.deepEqual(current().photos,original.photos);
  assert.equal(pictureAt(current(),2)?.mask,"heart");
  assert.equal(state().project.prints.length,3);
  const cleared=blankDesign(designFrom(current()));
  cleared.slots=[{x:0,y:0,width:.5,height:1},{x:.5,y:0,width:.5,height:1}];
  state().applyTemplate(templateFrom(current(),cleared),cleared);
  state().autofill("current");
  state().changeLayout("left");
  assert.deepEqual(current().photos.map(p=>p?.source.id),["manarola","lemons","beach"]);
  assert.equal(pictureAt(current(),2)?.crop.zoom,3.25);
});

test("switching away from three hearts resets every preset frame but preserves the print's hidden placements", () => {
  const project = sampleProject();
  state().setProject(project);
  state().go(1);
  state().changeCrop(2,{ zoom: 2.3, x: -.52, rotation: 270 });
  const photos = current().photos;
  const draft = ungroup(gridDesign(designFrom(current()), 3, 1),0);
  draft.slots = draft.slots.map((r,i) => ({...r, mask:"heart", frameRotation:i*90, stretched:true}));
  const hearts = templateFrom(current(),draft,"Three hearts");
  state().applyTemplate(hearts,draft);
  const original = JSON.stringify(hearts);
  for (const layout of [...layouts, getLayout("grid-5-6"), cutGrid(current(), 3, 2)!]) {
    const exact = "photoSize" in layout;
    state().changeLayout(exact ? layout.layout : layout.id,exact ? layout.photoSize : undefined);
    assert.equal(state().page,1);
    assert.equal(state().project.prints.length,3);
    assert.equal(state().project.prints[0],project.prints[0]);
    assert.equal(state().project.prints[2],project.prints[2]);
    assert.deepEqual(current().photos,photos);
    for (const frame of composePrint(current()).frames) {
      assert.equal(frame.mask,undefined);
      assert.equal(frame.frameRotation,undefined);
      assert.equal(frame.maskRotation,undefined);
      assert.equal(frame.stretched,undefined);
    }
    assert.equal(JSON.stringify(hearts),original);
    state().applyTemplate(hearts);
    assert.deepEqual(composePrint(current()).frames.map(f=>f.mask),["heart","heart","heart"]);
    assert.equal(current().photos[2],photos[2]);
  }
  state().changeLayout("pair");
  state().setFrame(0,"heart");
  state().changeLayout("pair");
  assert.equal(composePrint(current()).frames[0].mask,undefined);
  state().changeLayout("grid");
  assert.equal(current().photos[2],photos[2]);
});

test("a grouped grid follows the visible edges of a rotated mask, including spacing, layer and photo assignments", () => {
  const sheet = sampleProject().prints[0];
  for (const mask of [undefined,"heart","circle","arch","type-a"]) {
    for (const angle of [0,90,180,270]) {
      const draft = designFrom(sheet);
      draft.slots[0] = {...draft.slots[0], mask, frameRotation:angle};
      draft.slots = changeLayer(draft.slots,0,1);
      const paper = printGeometry(draftSettings(sheet,draft));
      const before = frameGeometry(paper,draft.slots);
      const origin = before.rects[0];
      const next = gridFrame(draft,0,3,2,paper);
      assert.equal(next.slots.length,3);
      assert.equal(next.slots[0].grid!.cells.length,6);
      const template = templateFrom(sheet,next);
      const output = {...sheet,...applyDesign(sheet,template,next)};
      const after = frameGeometry(printGeometry(output),template.slots).rects;
      assert.deepEqual(after.slice(6), before.rects.slice(1));
      assert.deepEqual(layerOrder(next.slots),[1,0,2]);
      assert.deepEqual(layerOrder(template.slots), [6,0,1,2,3,4,5,7]);
      assert.deepEqual(template.grids,[{start:0,columns:3,rows:2}]);
      const released = ungroup(designFrom(output),0);
      assert.equal(released.slots.length,8);
      assert.deepEqual(layerOrder(released.slots),layerOrder(template.slots));
      assert.deepEqual(printGeometry(draftSettings(output,released)),printGeometry(output));
      assert.deepEqual(output.photos,[sheet.photos[0],null,null,null,null,null,...sheet.photos.slice(1)]);
      assert(Math.abs(after[0].x-origin.x)<=.51);
      assert(Math.abs(after[0].y-origin.y)<=.51);
      assert(Math.abs(after[5].x+after[5].width-origin.x-origin.width)<=.51);
      assert(Math.abs(after[5].y+after[5].height-origin.y-origin.height)<=.51);
      for(let i=0;i<6;i++){
        assert.equal(template.slots[i].mask,mask);
        assert.equal(maskGeometry(template.slots[i], after[i]).angle,angle);
        if(i%3) assert.equal(after[i].x-after[i-1].x-after[i-1].width,paper.gap);
        if(i>=3) assert.equal(after[i].y-after[i-3].y-after[i-3].height,paper.gap);
      }
      assert.equal(gridFrame(draft,0,7,1,paper),draft);
      assert.equal(gridFrame(draft,0,1,1,paper),draft);
    }
  }
});
