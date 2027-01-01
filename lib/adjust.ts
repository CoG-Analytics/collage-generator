import { clamp } from "./layout";
import { boundRect, minEdge, printableArea, type Geometry } from "./design";
import type { FrameSpec, Rect } from "./types";

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type Guides = { x?: number; y?: number };

const minimumFrame = {width:minEdge, height:minEdge};

export function measure(rect: Rect, field: keyof Rect, value: number, area: Rect, locked: boolean, min = minimumFrame) {
  if (field === "x" || field === "y") return boundRect({ ...rect, [field]: value }, area, 1);
  if (!locked) return boundRect({ ...rect, [field]: Math.max(value, Math.min(rect[field],min[field])) }, area, 1);
  const maximum = Math.min(area.width / rect.width, area.height / rect.height);
  const minimum = Math.min(1, Math.max(min.width / rect.width, min.height / rect.height));
  const scale = clamp(value / rect[field], minimum, maximum);
  return boundRect({ ...rect, width: rect.width * scale, height: rect.height * scale }, area, 1);
}

// For neighboring edges target the far side of the gutter. Shared edges
// then stay shared if the user changes Gap or Border later.
function align(paper: Geometry, index: number, field: "x" | "y", start: number, length: number,
  edges: "start" | "end" | "both", tolerance: number) {
  const dimension = field === "x" ? "width" : "height";
  const area = printableArea(paper);
  const first = area[field], last = first + area[dimension];
  const mid = (first + last) / 2;
  let best = tolerance;
  let offset = 0;
  let guide: number | undefined;
  function snap(point: number, target: number) {
    const difference = target - point;
    if (Math.abs(difference) < best) {
      offset = difference;
      guide = target;
      best = Math.abs(difference);
    }
  }
  if (edges !== "end") snap(start, first);
  if (edges !== "start") snap(start + length, last);
  if (edges === "both") snap(start + length / 2, mid);
  if (edges !== "end") snap(start, Math.round(mid + paper.gap / 2));
  if (edges !== "start") snap(start + length, Math.round(mid - paper.gap / 2));
  paper.rects.forEach((r, i) => {
    if (i === index) return;
    const a = r[field], b = a + r[dimension];
    if (edges !== "end") {
      snap(start, a);
      if (b + paper.gap < last) snap(start, b + paper.gap);
    }
    if (edges !== "start") {
      snap(start + length, b);
      if (a - paper.gap > first) snap(start + length, a - paper.gap);
    }
    if (edges === "both") snap(start + length / 2, (a + b) / 2);
  });
  return { offset, guide };
}

export function adjustRect(paper: Geometry, index: number, handle: Handle | "move",
  dx: number, dy: number, tolerance: number, locked = false, min = minimumFrame): {rect: Rect; guides: Guides} {
  const r = paper.rects[index], area = printableArea(paper);
  if (handle === "move") {
    const x = align(paper, index, "x", r.x + dx, r.width, "both", tolerance);
    const y = align(paper, index, "y", r.y + dy, r.height, "both", tolerance);
    const rect = boundRect({ ...r, x: r.x + dx + x.offset, y: r.y + dy + y.offset }, area, 1);
    return { rect, guides: { x: x.guide, y: y.guide } };
  }
  const left = handle.includes("w"), top = handle.includes("n");
  const horizontal = left || handle.includes("e"), vertical = top || handle.includes("s");
  const x = horizontal ? align(paper, index, "x", r.x + (left ? dx : 0), r.width + (left ? -dx : dx),
    left ? "start" : "end", tolerance) : undefined;
  const y = vertical ? align(paper, index, "y", r.y + (top ? dy : 0), r.height + (top ? -dy : dy),
    top ? "start" : "end", tolerance) : undefined;
  const desiredW = r.width + (x ? (dx + x.offset) * (left ? -1 : 1) : 0);
  const desiredH = r.height + (y ? (dy + y.offset) * (top ? -1 : 1) : 0);
  const maxW = left ? r.x + r.width - area.x : area.x + area.width - r.x;
  const maxH = top ? r.y + r.height - area.y : area.y + area.height - r.y;
  let width = clamp(desiredW, Math.min(r.width, min.width), maxW);
  let height = clamp(desiredH, Math.min(r.height, min.height), maxH);
  if (locked) {
    const scaleX = desiredW / r.width, scaleY = desiredH / r.height;
    const factor = Math.abs(scaleX - 1) > Math.abs(scaleY - 1) ? scaleX : scaleY;
    const scale = clamp(factor, Math.min(1, Math.max(min.width / r.width, min.height / r.height)),
      Math.min(maxW / r.width, maxH / r.height));
    width = r.width * scale;
    height = r.height * scale;
  }
  const guides = { x: Math.abs(width - desiredW) < 1 ? x?.guide : undefined,
    y: Math.abs(height - desiredH) < 1 ? y?.guide : undefined };
  width = Math.round(width);
  height = Math.round(height);
  return { rect: { width, height, x: left ? r.x + r.width - width : r.x,
    y: top ? r.y + r.height - height : r.y }, guides };
}

export interface Divider {
  axis: "x" | "y";
  before: number[];
  after: number[];
  at: number;
}

// Only join complete shared edges. A partial overlap or a free-standing
// frame must never stretch an unrelated neighbor.
export function sharedEdge(paper: Geometry, index: number, handle: Handle): Divider | undefined {
  if (handle.length !== 1) return;
  const { rects, gap } = paper;
  const horizontal = handle === "e" || handle === "w";
  const axis = horizontal ? "x" : "y", size = horizontal ? "width" : "height";
  const cross = horizontal ? "y" : "x", length = horizontal ? "height" : "width";
  const frame = rects[index];
  const at = frame[axis] + (handle === "e" || handle === "s" ? frame[size] + gap : 0);
  const ends = rects.flatMap((r,i) => r[axis]+r[size]+gap === at ? [i] : []);
  const starts = rects.flatMap((r,i) => r[axis] === at ? [i] : []);
  if (!ends.length || !starts.length) return;
  const first = (i: number) => rects[i][cross];
  const last = (i: number) => first(i) + rects[i][length];
  let lo = first(index), hi = last(index);
  const intersects = (i: number) => first(i) < hi && last(i) > lo;
  const line = [...ends,...starts];
  // A tall frame can share its edge with two or more shorter frames.
  let changed = true;
  while (changed) {
    changed = false;
    for (const i of line) if (intersects(i) && (first(i)<lo || last(i)>hi)) {
      lo = Math.min(lo,first(i));
      hi = Math.max(hi,last(i));
      changed = true;
    }
  }
  const spans = (side: number[]) => side.filter(intersects).sort((a,b) => first(a)-first(b));
  const complete = (side: number[]) => side.length && first(side[0]) === lo && last(side.at(-1)!) === hi &&
    side.every((i,k) => !k || first(i) === last(side[k-1])+gap);
  const before = spans(ends), after = spans(starts);
  return complete(before) && complete(after) ? {axis,before,after,at} : undefined;
}

export function moveDivider(paper: Geometry, divider: Divider, offset: number, tolerance: number) {
  const {axis,before,after,at} = divider;
  const size = axis === "x" ? "width" : "height";
  const free = (side: number[]) => Math.max(0,Math.min(...side.map(i => paper.rects[i][size]))-minEdge);
  const min = at - free(before), max = at + free(after);
  const area = printableArea(paper);
  const span = area[size]+paper.gap;
  const lines = [area[axis]+span/2, ...paper.rects.map(r => r[axis])];
  let next = at + offset;
  const near = lines.filter(x => x !== at && x >= min && x <= max)
    .sort((a,b) => Math.abs(next-a)-Math.abs(next-b))[0];
  if (Math.abs(next-near) < tolerance) next = near;
  const value = clamp(Math.round(next),min,max);
  return {
    amount: (value-area[axis])/span,
    guides: { [axis]: value-paper.gap/2 } as Guides
  };
}

export function resizeNeighbors<T extends FrameSpec>(slots: T[], divider: Divider, amount: number): T[] {
  const {axis,before,after} = divider;
  const size = axis === "x" ? "width" : "height";
  return slots.map((slot,i) => {
    if (before.includes(i)) return { ...slot, [size]:amount-slot[axis] };
    if (after.includes(i)) return { ...slot, [axis]:amount, [size]:slot[axis]+slot[size]-amount };
    return slot;
  });
}
