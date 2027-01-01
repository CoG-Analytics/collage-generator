import test from "node:test";
import assert from "node:assert/strict";
import { defaults, DPI, newProject, sampleProject, SIZES } from "../lib/constants";
import { layouts, getLayout } from "../lib/templates";
import { cutGrid, placement, printCount, printGeometry, maxGap } from "../lib/layout";
import { useCollageStore } from "../store/useCollageStore";

test("preset print dimensions and integer slot edges, including portrait and odd sheets", () => {
  for (const [w,h] of [...SIZES, [4.03,5.79], [1,1], [12,1]]) {
    for (const layout of [...layouts, getLayout("grid-6-6")]) {
      for (const [width,height] of [[w,h],[h,w]]) {
        for (const [gap,border] of [[0,0],[6,10],[25,40],[300,0],[300,40]]) {
          const sheet = printGeometry({ ...defaults, width, height, layout: layout.id, gap, border });
          assert.equal(sheet.width, Math.round(width * DPI));
          assert.equal(sheet.height, Math.round(height * DPI));
          let area = 0;
          for (const [i,a] of sheet.rects.entries()) {
            assert(Object.values(a).every(Number.isInteger));
            assert(a.width > 0 && a.height > 0 && a.x >= sheet.border && a.y >= sheet.border);
            assert(a.x + a.width <= sheet.width - sheet.border);
            assert(a.y + a.height <= sheet.height - sheet.border);
            for (const b of sheet.rects.slice(i+1)) {
              assert(a.x + a.width <= b.x || b.x+b.width <= a.x ||
                a.y + a.height <= b.y || b.y + b.height <= a.y, "Slots must not overlap");
            }
            area += a.width * a.height;
          }
          if (!gap && !border) assert.equal(area, sheet.width * sheet.height);
        }
      }
    }
  }
});

test("2×3, 3×4 and nonstandard photo sizes are exact on 4×6 sheets", () => {
  for (const [w,h,count] of [[2,3,4],[3,4,2],[1.75,2.25,4],[2.5,3.5,2]]) {
    for (const [width,height] of [[4,6],[6,4]]) {
      const paper = { ...defaults, width, height };
      const grid = cutGrid(paper,w,h);
      assert(grid);
      const { rects } = printGeometry({ ...paper, ...grid });
      assert.equal(rects.length, count);
      for (const rect of rects) {
        assert.equal(Math.min(rect.width,rect.height), w * DPI);
        assert.equal(Math.max(rect.width,rect.height), h * DPI);
      }
    }
  }
  assert.equal(cutGrid(defaults, 6, 6), null);
});

test("pan and zoom preserve the crop at every quarter turn", () => {
  const photo = sampleProject().prints[0].photos[0];
  const rect = { x: 300, y: 0, width: 1011, height: 1407 };
  for (const rotation of [0,90,180,270]) for (const x of [-1,0,1]) for (const zoom of [1, 2.5, 5]) {
    const box = placement({ ...photo, crop: { ...photo.crop, rotation, x, y: x, zoom } }, rect);
    const w = rotation % 180 ? box.height : box.width;
    const h = rotation % 180 ? box.width : box.height;
    assert(box.cx - w/2 <= 0.001 && box.cy - h/2 <= 0.001);
    assert(box.cx + w/2 >= rect.width - 0.001 && box.cy + h/2 >= rect.height - 0.001);
    assert(Math.abs(box.width / box.height - photo.source.width / photo.source.height) < 1e-8);
  }
});

test("explicit batch fill paginates once and switching layout preserves print membership and grouped crop undo", () => {
  const state = useCollageStore.getState;
  const photo = sampleProject().prints[0].photos[1];
  const photos = Array.from({length: 40}, (_, i) => ({ ...photo, source: { ...photo.source, id: "p" + i } }));
  state().setProject(newProject());
  state().changeLayout("grid");
  assert.equal(state().add(photos.map(p=>p.source)), 40);
  assert.equal(printCount(state().project), 1);
  assert.deepEqual(state().project.prints[0].photos, []);
  state().autofill("extend");
  const before = state().project;
  assert.equal(printCount(before), 10);
  assert.equal(before.sample, false);
  state().go(9);
  state().changeLayout("thirds");
  assert.equal(state().page, 9);
  assert.equal(printCount(state().project), 10);
  assert.deepEqual(state().project.prints.flatMap(sheet => sheet.photos.map(p => p?.source)), photos.map(p => p.source));
  for (let i=0; i<9; i++) assert.equal(state().project.prints[i], before.prints[i]);
  const last = () => state().project.prints[9];
  assert.equal(last().photos[3]?.source.id, "p39");
  state().changeCrop(1,{x: -1},"pan");
  state().changeCrop(1,{x: 1},"pan");
  state().finishEdit();
  assert.equal(last().photos[1]?.crop.x, 1);
  state().undo();
  assert.equal(last().photos[1]?.crop.x, 0);
  state().redo();
  state().swap(1, 3); // Hidden fourth frame is off limits.
  assert.equal(last().photos[3]?.source.id, "p39");
  assert.equal(last().photos[3]?.crop.x, 0);
  assert.equal(state().page, 9);
  state().swap(1, 0);
  assert.equal(last().photos[0]?.crop.x, 1);
  state().remove(0);
  assert.equal(state().project.prints.flatMap(sheet => sheet.photos).filter(Boolean).length, 39);
  assert.equal(last().photos[0], null);
  state().undo();
  assert.equal(last().photos[0]?.crop.x, 1);
  state().changeLayout("grid");
  assert.equal(last().photos[3],before.prints[9].photos[3]);
  assert.equal(last().photos[0]?.crop.x, 1);
});

test("gap allowance scales with paper and remains physically attainable", () => {
  assert.equal(maxGap(defaults), 100);
  assert.equal(maxGap({ ...defaults, width: 10, height: 8 }), 200);
  assert.equal(maxGap({ ...defaults, width: 12, height: 12 }), 300);
  for (const layout of [...layouts, getLayout("grid-6-6")]) {
    const settings = { ...defaults, layout: layout.id, border: 40 };
    const max = maxGap(settings);
    const geometry = printGeometry({ ...settings, gap: max + 20 });
    assert.equal(geometry.gap, max * 3);
    assert(geometry.rects.every(r => r.width > 0 && r.height > 0));
  }
});
