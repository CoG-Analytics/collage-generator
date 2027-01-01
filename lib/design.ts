import { DPI, makeId } from "./constants";
import { clamp, maskGeometry, printGeometry } from "./layout";
import { frameAngle, frameStyleAt, frameStyle, gridLayout, layoutFor } from "./templates";
import type { FrameSpec, FrameStyle, FrameTemplate, PrintSheet, Rect } from "./types";

// Drafts use the same normalized rectangles as presets. A reference to the
// original slot keeps its photo and crop attached throughout edits. Never
// put this index (or image data) in a reusable template.
export type DraftSlot = FrameSpec & { from?: number };
export interface Design {
  slots: DraftSlot[];
  hidden: (FrameStyle & { from?: number })[];
  /** A cleared canvas reserves earlier positions until new frames take their places. */
  blank?: boolean;
  gap: number;
  border: number;
}
export type Geometry = ReturnType<typeof printGeometry>;
export const frameLimit = 100;
export const minEdge = Math.round(.1 * DPI);

/** Numeric measurements and selection handles follow the visible mask,
 * even when a circle or letter is centered in a larger grid cell. */
export function frameGeometry(paper: Geometry, slots: FrameStyle[]): Geometry {
  const rects = paper.rects.map((r,i) => {
    const { bounds } = maskGeometry(slots[i], r);
    if (!bounds.x && !bounds.y) return r;
    return { x: r.x + bounds.x, y: r.y + bounds.y, width: bounds.width, height: bounds.height };
  });
  return { ...paper, rects };
}

export function printableArea({ width, height, border }: Geometry): Rect {
  return { x: border, y: border, width: width - border * 2, height: height - border * 2 };
}

// Invert printGeometry at the actual output resolution. Both edges of a
// shared split resolve to exactly the same coordinate before spacing.
export function toSlot(r: Rect, paper: Geometry): Rect {
  const { x, y, width, height } = printableArea(paper);
  const { gap } = paper;
  return {
    x: (r.x - x) / (width + gap), y: (r.y - y) / (height + gap),
    width: (r.width + gap) / (width + gap), height: (r.height + gap) / (height + gap)
  };
}

/** A manual resize sets the dimensions of the visible frame. Fold in its
 * orientation so rendering does not re-fit a quarter turn a second time. */
export function positionedFrame(style: FrameStyle, rect: Rect, resized = true): FrameSpec {
  return { ...rect, mask: style.mask, maskRotation: frameAngle(style), frameRotation: 0,
    stretched: !!style.mask && (resized || style.stretched) };
}

export function designFrom(sheet: PrintSheet): Design {
  const layout = layoutFor(sheet);
  const paper = printGeometry(sheet);
  const assignment = (from: number) => ({ from, ...frameStyle(frameStyleAt(sheet, from)) });
  const slots = layout.slots.map(({x, y, width, height, layer}, i) => ({
    ...(sheet.photoSize ? toSlot(paper.rects[i], paper) : { x, y, width, height }),
    layer: layer ?? i, ...assignment(i)
  }));
  const end = Math.max(sheet.photos.length, ...Object.keys(sheet.frameStyles ?? {}).map(key => +key + 1));
  const hidden = Array.from({length: Math.max(0, end - slots.length)}, (_, i) => assignment(i + slots.length));
  return { slots, hidden, gap: paper.gap * 100 / DPI, border: paper.border * 100 / DPI };
}

export function templateFrom(sheet: PrintSheet, design: Design, name = "Custom layout", id = makeId()): FrameTemplate {
  return {
    id, name, width: sheet.width, height: sheet.height, gap: design.gap, border: design.border,
    slots: design.slots.map(({x, y, width, height, layer, ...style}) => ({
      x, y, width, height, layer, ...frameStyle(style)
    }))
  };
}

export function draftSettings(sheet: PrintSheet, draft: Design) {
  return { ...sheet, gap: draft.gap, border: draft.border, photoSize: undefined, layout: "draft",
    custom: { id: "draft", name: "", width: sheet.width, height: sheet.height,
      gap: draft.gap, border: draft.border, slots: draft.slots } };
}

/** Choosing a template keeps photo positions by index. Direct editing keeps
 * a frame's picture with that frame, even if a different frame is removed. */
export function applyDesign(sheet: PrintSheet, custom: FrameTemplate, draft?: Design) {
  const count = custom.slots.length;
  const positions = draft && assignments(draft);
  const photos = positions ? positions.map(({from}) =>
    from === undefined ? null : sheet.photos[from] ?? null) : sheet.photos.slice();
  const frameStyles: Record<number, FrameStyle> = {};
  const hidden = positions?.slice(count) ?? designTail(sheet, count);
  hidden.forEach((style, i) => {
    const index = i + count;
    if (style.mask || style.frameRotation || style.maskRotation) frameStyles[index] = frameStyle(style);
  });
  while (photos.at(-1) === null) photos.pop();
  return { layout: custom.id, custom, photos, frameStyles, photoSize: undefined,
    gap: custom.gap, border: custom.border };
}

function designTail(sheet: PrintSheet, start: number) {
  const end = Math.max(layoutFor(sheet).slots.length, ...Object.keys(sheet.frameStyles ?? {}).map(key => +key + 1));
  return Array.from({length: Math.max(0, end - start)}, (_, i) => frameStyleAt(sheet, i + start));
}

// When starting blank, a newly drawn frame explicitly replaces that
// position. Do not append the same old photos behind the new layout.
function assignments({ slots, hidden, blank }: Design) {
  return [...slots, ...(blank ? hidden.slice(slots.length) : hidden)];
}

export function blankDesign(design: Design): Design {
  return { ...design, slots: [], hidden: assignments(design), blank: true };
}

export function gridDesign(design: Design, columns: number, rows: number): Design {
  const layout = gridLayout(columns, rows);
  const previous = assignments(design);
  const slots = layout.slots.map((rect, i) => ({ ...rect, layer: i, from: previous[i]?.from,
    ...frameStyle(design.blank ? {} : previous[i] ?? {}) }));
  return { ...design, slots, hidden: previous.slice(slots.length), blank: false };
}

export function changeLayer(slots: DraftSlot[], index: number, next: number) {
  const layer = slots[index].layer ?? index;
  if (next === layer || next < 0 || next >= slots.length) return slots;
  return slots.map((slot, i) => {
    const current = slot.layer ?? i;
    if (i === index) return { ...slot, layer: next };
    if (current > layer && current <= next) return { ...slot, layer: current - 1 };
    if (current < layer && current >= next) return { ...slot, layer: current + 1 };
    return slot;
  });
}

export function removeSlot(slots: DraftSlot[], index: number) {
  const layer = slots[index].layer ?? index;
  return slots.map((slot, i) => {
    const z = slot.layer ?? i;
    return z > layer ? { ...slot, layer: z - 1 } : slot;
  }).filter((_, i) => i !== index);
}

export function tileLimits(rect: Rect, gap: number) {
  const count = (length: number) => Math.max(1, Math.min(6, Math.floor((length + gap) / (minEdge + gap))));
  return { columns: count(rect.width), rows: count(rect.height) };
}

// Tile the visible frame, including a rotated or inset mask, in place. Keep
// normalized edges for a full cell so shared dividers survive paper changes.
export function tileFrame(slots: DraftSlot[], index: number, cols: number, rows: number, paper: Geometry) {
  const slot = slots[index];
  const count = cols * rows;
  if (!slot || !Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 ||
    count < 2 || slots.length + count - 1 > frameLimit) return slots;
  const visible = frameGeometry(paper, slots).rects[index];
  const limit = tileLimits(visible, paper.gap);
  if (cols > limit.columns || rows > limit.rows) return slots;
  const box = visible === paper.rects[index] ? slot : toSlot(visible, paper);
  const layer = slot.layer ?? index;
  const tiles = gridLayout(cols, rows).slots.map((child, i) => ({
    ...positionedFrame(slot, {
      x: box.x + box.width * child.x, y: box.y + box.height * child.y,
      width: box.width * child.width, height: box.height * child.height
    }),
    layer: layer + i, from: i ? undefined : slot.from
  }));
  const next = slots.map((other, i) => {
    const z = other.layer ?? i;
    return z > layer ? { ...other, layer: z + count - 1 } : other;
  });
  next.splice(index, 1, ...tiles);
  return next;
}

export function boundRect(rect: Rect, area: Rect, minimum = minEdge): Rect {
  const width = clamp(Math.round(rect.width), Math.min(area.width, minimum), area.width);
  const height = clamp(Math.round(rect.height), Math.min(area.height, minimum), area.height);
  return { width, height,
    x: clamp(Math.round(rect.x), area.x, area.x + area.width - width),
    y: clamp(Math.round(rect.y), area.y, area.y + area.height - height) };
}

// Favor open space and nearby alignment. If a layout covers the whole print,
// an offset rectangle on top remains visible and can be moved immediately.
export function newSlot(paper: Geometry, duplicate?: number) {
  const area = printableArea(paper);
  const original = duplicate === undefined ? undefined : paper.rects[duplicate];
  if (!original && !paper.rects.length) return { x: 0, y: 0, width: 1, height: 1 };
  const width = original?.width ?? Math.round((area.width - paper.gap * 2) / 3);
  const height = original?.height ?? Math.round((area.height - paper.gap) / 2);
  const offset = Math.round(.16 * DPI);
  const candidate = boundRect({ x: original ? original.x + offset : (paper.width - width) / 2,
    y: original ? original.y + offset : (paper.height - height) / 2, width, height }, area);
  const xs = [candidate.x, area.x, area.x + area.width - candidate.width];
  const ys = [candidate.y, area.y, area.y + area.height - candidate.height];
  for (const r of paper.rects) {
    xs.push(r.x + r.width + paper.gap, r.x, r.x - paper.gap - candidate.width);
    ys.push(r.y + r.height + paper.gap, r.y, r.y - paper.gap - candidate.height);
  }
  for (const y of new Set(ys)) for (const x of new Set(xs)) {
    if (x < area.x || y < area.y || x + candidate.width > area.x + area.width ||
      y + candidate.height > area.y + area.height) continue;
    if (paper.rects.every(r => x >= r.x + r.width + paper.gap || y >= r.y + r.height + paper.gap ||
      x + candidate.width + paper.gap <= r.x || y + candidate.height + paper.gap <= r.y)) {
      return toSlot({ ...candidate, x, y }, paper);
    }
  }
  // When the page is full, cascade additions instead of hiding the last one.
  const occupied = (rect: Rect) => paper.rects.some(r => r.x === rect.x && r.y === rect.y &&
    r.width === rect.width && r.height === rect.height);
  if (occupied(candidate)) {
    for (let step = 1; step <= paper.rects.length; step++) {
      for (const direction of [1,-1]) {
        const delta = step * offset * direction;
        const next = boundRect({ ...candidate, x: candidate.x + delta, y: candidate.y + delta },area);
        if (!occupied(next)) return toSlot(next,paper);
      }
    }
  }
  return toSlot(candidate, paper);
}
