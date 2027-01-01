import type { FrameStyle, Layout, PrintSheet, Rect, LayoutSettings } from "./types";

export function grid(columns: number, rows: number, area: Rect = { x: 0, y: 0, width: 1, height: 1 }): Rect[] {
  const width = area.width / columns;
  const height = area.height / rows;
  return Array.from({ length: columns * rows }, (_, index) => ({
    x: area.x + (index % columns) * width,
    y: area.y + Math.floor(index / columns) * height,
    width, height
  }));
}

const left = { x: 0, y: 0, width: 0.5, height: 1 };
const right = { ...left, x: 0.5 };
const top = { x: 0, y: 0, width: 1, height: 0.5 };
const bottom = { ...top, y: 0.5 };

function layout(id: string, name: string, slots: Rect[]): Layout {
  return { id, name, slots };
}

export const layouts = [
  layout("pair", "Side by side", grid(2, 1)),
  layout("stack", "Two rows", grid(1, 2)),
  layout("left", "Large left", [left, ...grid(1, 2, right)]),
  layout("grid", "Four photos", grid(2, 2)),
  layout("thirds", "Three columns", grid(3, 1)),
  layout("top", "Large top", [top, ...grid(2, 1, bottom)]),
  layout("feature", "One over three", [top, ...grid(3, 1, bottom)]),
  layout("six", "Six photos", grid(3, 2)),
  layout("single", "Full print", grid(1, 1)),
  layout("right", "Large right", [...grid(1, 2, left), right]),
  layout("bottom", "Large bottom", [...grid(2, 1, top), bottom]),
  layout("thirdRows", "Three rows", grid(1, 3)),
  layout("strips", "Four columns", grid(4, 1)),
  layout("fourRows", "Four rows", grid(1, 4)),
  layout("tall", "One beside three", [left, ...grid(1, 3, right)]),
  layout("five", "Two over three", [...grid(2, 1, top), ...grid(3, 1, bottom)]),
  layout("quilt", "One beside four", [left, ...grid(2, 2, right)]),
  layout("sixTall", "Two by three", grid(2, 3)),
  layout("seven", "Three over four", [...grid(3, 1, top), ...grid(4, 1, bottom)]),
  layout("eight", "Four by two", grid(4, 2)),
  layout("nine", "Nine photos", grid(3, 3)),
  layout("twelve", "Twelve photos", grid(4, 3)),
];

/** Custom grids are serialized in favorites just like the fixed layouts. */
export function getLayout(id: string): Layout {
  const parsed = /^grid-([1-6])-([1-6])$/.exec(id);
  if (parsed) return layout(id, parsed[1] + " × " + parsed[2], grid(+parsed[1], +parsed[2]));
  return layouts.find(candidate => candidate.id === id) ?? layouts[0];
}

export function customLayout(sheet: LayoutSettings) {
  return sheet.layout === sheet.custom?.id ? sheet.custom : undefined;
}

export function layoutFor(sheet: LayoutSettings): Layout {
  return customLayout(sheet) ?? getLayout(sheet.layout);
}

/** A frame can exist, with a mask, long before a photo is placed in it. */
export function frameStyleAt(sheet: PrintSheet, index: number): FrameStyle {
  return sheet.frameStyles?.[index] ?? customLayout(sheet)?.slots[index] ?? {};
}

export function frameStyle({ mask, stretched, frameRotation, maskRotation }: FrameStyle): FrameStyle {
  return { ...(mask && { mask }), ...(mask && stretched && { stretched: true }),
    ...(frameRotation && { frameRotation }), ...(maskRotation && { maskRotation }) };
}

/** Changing the mask leaves the destination's layout rotation alone. */
export function withMask(style: FrameStyle, mask?: string): FrameStyle {
  return frameStyle({ ...style, mask, stretched: mask === style.mask && style.stretched });
}

export function frameAngle(style: FrameStyle) {
  return ((style.frameRotation ?? 0) + (style.maskRotation ?? 0)) % 360;
}

export function gridLayout(columns: number, rows: number): Layout {
  // Reuse the preset (and its saved favorite) for equivalent custom grids.
  return layouts.find(item => item.slots.length === columns * rows &&
    item.slots.every(slot => slot.width === 1 / columns && slot.height === 1 / rows))
    ?? getLayout("grid-" + columns + "-" + rows);
}
