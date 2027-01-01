import { turnLayoutFrame } from "./turnLayoutFrame";
import { frameStyleAt } from "../lib/templates";
import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { frames, framePath, getFrame, getFrameOption } from "../lib/frames";
import { sampleProject } from "../lib/constants";
import type { Project } from "../lib/types";
import { placement } from "../lib/layout";
import { useCollageStore } from "../store/useCollageStore";

test("each frame is addressable, non-empty and contained inside its slot", async () => {
  assert(frames.length >= 100);
  assert.equal(new Set(frames.map(f => f.name)).size, frames.length);
  const contours = new Set<string>();
  for (const frame of frames) {
    assert.equal(getFrame(frame.id), frame);
    assert.equal(getFrameOption(frame.id), frame);
    contours.add(framePath(frame) + ":" + frame.aspect);
    for (const ratio of typeof frame.path === "function" ? [.25, .75, 1, 1.6, 4] : [1]) {
      const path = framePath(frame, ratio);
      assert.match(path, /^M[\d.eACHLMQSTVZachlmqstvz ,\-]+Z$/, frame.id);
      // Draw onto an oversized surface, leaving a gutter outside every edge.
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="208" height="208">' +
        '<path transform="translate(4 4) scale(2)" fill-rule="evenodd" d="' + path + '"/></svg>';
      const alpha = await sharp(Buffer.from(svg)).extractChannel("alpha").raw().toBuffer();
      let count = 0;
      for (const [i, value] of alpha.entries()) {
        if (value < 128) continue;
        count++;
        const x = i % 208, y = Math.floor(i / 208);
        if (x < 4 || x >= 204 || y < 4 || y >= 204) assert.fail(frame.id + " overflows");
      }
      assert(count > 7000, frame.id + " leaves too little room for a photo");
    }
  }
  assert.equal(contours.size, frames.length);
});

test("retired paper edges still render and allow crop edits only on existing frames", () => {
  const state = useCollageStore.getState;
  for (const mask of ["zigzag", "scallop"]) {
    assert(!frames.some(frame => frame.id === mask));
    assert.equal(getFrameOption(mask), undefined);
    const project: Project = sampleProject();
    const sheet = project.prints[0];
    sheet.frameStyles = {0: {mask}};
    const photo = sheet.photos[0]!;
    assert.equal(placement({...photo,mask}, {x:0,y:0,width:600,height:400}).frame?.id, mask);
    state().setProject(project);
    state().setFrame(1,mask);
    state().setFrame(0,mask,{all:true});
    assert.equal(state().project,project);
    const crop = {...photo.crop, zoom:2};
    state().setFrame(0,mask,{crop});
    const edited = state().project.prints[0];
    assert.equal(edited.photos[0]?.crop, crop);
    assert.equal(frameStyleAt(edited,0).mask, mask);
    state().setFrame(0,"stamp");
    assert.equal(frameStyleAt(state().project.prints[0],0).mask,"stamp");
  }
});

test("framed crops cover the mask at the extremes of travel and never distort the source", () => {
  const original = sampleProject().prints[0].photos[0];
  for (const [width,height] of [[1800,1200],[1200,1800],[320,1600]]) {
    const slot = { x: 22, y: 11, width, height };
    const box = placement({ ...original, mask: "circle" }, slot);
    assert.equal(box.bounds.width, Math.min(width,height));
    assert.equal(box.bounds.height, box.bounds.width);
    assert.deepEqual(placement({ ...original, mask: "unknown" }, slot), placement(original, slot));
    assert.deepEqual(placement({ ...original, mask: "rounded" }, slot).bounds, { x: 0, y: 0, width, height });
    for (const frame of frames) for (const rotation of [0, 90, 180, 270]) for (const x of [-1, 1]) {
      const photo = { ...original, mask: frame.id, crop: { ...original.crop, x, y: -x, rotation, zoom: 2 } };
      const { bounds, cx, cy, width: w, height: h } = placement(photo, slot);
      assert(bounds.x >= 0 && bounds.y >= 0);
      assert(Math.abs(bounds.x * 2 + bounds.width - width) < .001);
      assert(Math.abs(bounds.y * 2 + bounds.height - height) < .001);
      if (frame.aspect) assert(Math.abs(bounds.width / bounds.height - frame.aspect) < .001);
      const rw = rotation % 180 ? h : w, rh = rotation % 180 ? w : h;
      assert(cx - rw / 2 < .001 && cy - rh / 2 < .001);
      assert(cx + rw / 2 > bounds.width - .001 && cy + rh / 2 > bounds.height - .001);
      assert(Math.abs(w / h - photo.source.width / photo.source.height) < .001);
    }
  }
});

test("a frame and its preview crop are one undo step, with independent crops across a batch", () => {
  const state = useCollageStore.getState;
  const project = sampleProject();
  const original = project.prints.flatMap(print => print.photos);
  state().setProject(project);
  state().go(1);
  state().select(1);
  state().setFrame(1, "unknown");
  state().setFrame(1, undefined);
  assert.equal(state().past.length, 0);
  const crop = { ...original[4].crop, x: -.6, zoom: 2 };
  state().setFrame(1, "heart", { all: true, crop });
  for (const [index, photo] of state().project.prints.flatMap(sheet => sheet.photos).entries()) {
    assert(photo);
    assert.equal(frameStyleAt(state().project.prints[Math.floor(index/3)], index%3).mask, "heart");
    assert.equal(photo.crop, index === 4 ? crop : original[index].crop);
    assert.equal(photo.source, original[index].source);
  }
  state().undo();
  assert.equal(state().project, project);
  assert.equal(state().selected, 1);
  state().redo();
  state().changeLayout("grid");
  state().setFrame(2, "heart");
  state().setFrame(1, "circle");
  state().swap(1, 2);
  const active = () => state().project.prints[1];
  assert.equal(frameStyleAt(active(), 1).mask, "circle");
  assert.equal(frameStyleAt(active(), 2).mask, "heart");
  assert.equal(active().photos[2]?.crop, crop);
  state().duplicate(2);
  assert.equal(state().page, 1);
  assert.equal(frameStyleAt(active(), 3).mask, "heart");
  state().setFrame(2, undefined, { all: true });
  assert(state().project.prints.every(sheet => sheet.photos.every((_, i) => frameStyleAt(sheet, i).mask === undefined)));
  assert.equal(active().photos[3]?.crop, crop);
});

test("library imports preserve sample frames and replacing a framed photo keeps the frame", () => {
  const state = useCollageStore.getState;
  const project = sampleProject();
  const batch = Array.from({length: 16}, (_, i) => ({ ...project.prints[0].photos[1],
    source: { ...project.sources[1], id: "source-" + i } }));
  state().setProject(project);
  state().setFrame(0, "stamp", { all: true });
  const original = state().project.prints;
  assert.equal(state().add(batch.map(p=>p.source)), 16);
  assert.equal(state().project.prints, original);
  assert(state().project.prints.every(sheet => sheet.photos.every((_, i) => frameStyleAt(sheet, i).mask === "stamp")));
  state().setFrame(1, "flower");
  state().add([project.prints[0].photos[2].source], 1);
  assert.equal(frameStyleAt(state().project.prints[0], 1).mask, "flower");
  assert.equal(state().project.prints[0].photos[1]?.source, project.prints[0].photos[2].source);
  state().undo();
  assert.equal(state().project.prints[0].photos[1]?.id, "lemons");
  state().setProject(project);
  state().setFrame(0, "stamp");
  state().add([batch[0].source], 2);
  assert.equal(frameStyleAt(state().project.prints[0], 0).mask, "stamp");
  assert.equal(frameStyleAt(state().project.prints[0], 2).mask, undefined);
  assert.equal(state().project.prints[0].photos[2]?.source.id, batch[0].source.id);
});

test("import leaves a rotated sample unchanged and autofill uses only the requested open slot", () => {
  const state = useCollageStore.getState;
  const sample = sampleProject();
  state().setProject(sample);
  state().setFrame(0, "circle");
  state().go(1);
  state().changeLayout("grid");
  state().setFrame(0, "arch");
  turnLayoutFrame(0);
  state().changeCrop(0, { rotation: 90 });
  const before = state().project.prints;
  const photos = sample.prints.flatMap(print => print.photos).slice(0, 5)
    .map(p => ({ ...p, source: { ...p.source, id: p.source.id + "-copy" } }));
  state().add(photos.map(p=>p.source));
  assert.equal(state().project.prints, before);
  state().autofill("current");
  const prints = state().project.prints;
  assert.equal(prints.length, 3);
  assert.equal(prints[0], before[0]);
  assert.equal(prints[2], before[2]);
  assert.equal(frameStyleAt(prints[1], 0).frameRotation, 90);
  assert.deepEqual(prints[1].photos.map((_, i) => frameStyleAt(prints[1], i).mask), ["arch", undefined, undefined, undefined]);
  assert.equal(prints[1].photos[3]?.source, photos[0].source);
});

test("frame rotation fits every mask without modifying the photo and crop rotation leaves the frame alone", () => {
  const rect = {x: 12, y: 20, width: 420, height: 1038};
  const source = sampleProject().prints[0].photos[0];
  for (const frame of [undefined, ...frames.map(item => item.id)]) {
    let photo = { ...source, mask: frame, crop: { ...source.crop, x: -.4, y: .8, zoom: 1.8, rotation: 90, flipX: true } };
    const start = placement(photo,rect);
    for (let i=0; i<4; i++) {
      const before = placement(photo,rect);
      const rotated = { ...photo, frameRotation: (i+1)*90 % 360 };
      const after = placement(rotated,rect);
      assert(Math.abs(before.bounds.width / before.bounds.height - after.bounds.height / after.bounds.width) < 1e-7);
      assert.equal(rotated.crop, photo.crop);
      const photoTurn = placement({ ...rotated, crop: { ...photo.crop, rotation: 180 } }, rect);
      assert.deepEqual(photoTurn.bounds, after.bounds);
      assert.equal(photoTurn.angle, after.angle);
      assert(after.bounds.width <= rect.width && after.bounds.height <= rect.height);
      assert.equal(rotated.crop.flipX, true);
      photo = { ...rotated, mask: frame };
    }
    assert.deepEqual(placement(photo, rect), start);
  }
});
