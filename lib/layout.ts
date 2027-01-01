import { DPI } from "./constants";
import { getFrame } from "./frames";
import { frameAngle, frameStyle, frameStyleAt, gridLayout, layoutFor } from "./templates";
import type { Frame, FrameSpec, FrameStyle, FramedPhoto, PhotoPlacement, PrintSheet, Project, Rect, LayoutSettings, Settings } from "./types";

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function printCount(project: Project) {
  return project.prints.length;
}

/** Center a grid of fixed-size photos. A 90° turn is allowed to fit more. */
export function cutGrid(settings: Settings, w: number, h: number) {
  const paperW = Math.round(settings.width * DPI);
  const paperH = Math.round(settings.height * DPI);
  function fit(width: number, height: number) {
    const cols = Math.min(6, Math.floor(paperW / Math.round(width * DPI)));
    const rows = Math.min(6, Math.floor(paperH / Math.round(height * DPI)));
    return { cols, rows, count: cols * rows, width, height };
  }
  const original = fit(w, h);
  const rotated = fit(h, w);
  const best = rotated.count > original.count ? rotated : original;
  if (!best.count) return null;
  return {
    layout: gridLayout(best.cols, best.rows).id,
    photoSize: [best.width, best.height] as [number, number],
    count: best.count
  };
}

function paper(settings: LayoutSettings) {
  const width = Math.round(settings.width * DPI);
  const height = Math.round(settings.height * DPI);
  const layout = layoutFor(settings);
  const border = Math.min(Math.round(settings.border * DPI / 100), Math.floor(Math.min(width, height) / 4));
  return { width, height, layout, border, innerW: width - 2 * border, innerH: height - 2 * border };
}

// Use one physical limit for both the editor and export. A gap only consumes
// space on split axes. Leave enough room for the smallest tile on dense grids.
function gapLimit({ width, height, innerW, innerH, layout }: ReturnType<typeof paper>) {
  // Each axis spans f * (inner + gap) - gap. Reserve a tenth of
  // an inch, or a quarter of a cell when the paper is unusually small.
  const limit = (inner: number, f: number) => f >= 1 ? Infinity :
    (inner * f - Math.min(DPI / 10, Math.max(1, inner * f / 4))) / (1 - f);
  const max = Math.min(width / 4, height / 4, ...layout.slots.flatMap(slot => [
    limit(innerW, slot.width), limit(innerH, slot.height)
  ]));
  return Math.max(0, Math.floor(max * 100 / DPI + 1e-8));
}

export const maxGap = (settings: LayoutSettings) => gapLimit(paper(settings));

export function printGeometry(settings: LayoutSettings) {
  const page = paper(settings);
  const { width, height, layout, border, innerW, innerH } = page;
  if (settings.photoSize) {
    const w = Math.round(settings.photoSize[0] * DPI);
    const h = Math.round(settings.photoSize[1] * DPI);
    const columns = Math.round(1 / layout.slots[0].width);
    const rows = Math.round(1 / layout.slots[0].height);
    const left = Math.floor((width - w * columns) / 2);
    const top = Math.floor((height - h * rows) / 2);
    const rects = layout.slots.map((_, i) => ({
      x: left + i % columns * w, y: top + Math.floor(i / columns) * h, width: w, height: h
    }));
    return { width, height, rects, gap: 0, border: 0 };
  }
  const gap = Math.round(Math.min(settings.gap, gapLimit(page)) * DPI / 100);
  // Round shared edges, not widths, to avoid seams on indivisible dimensions.
  // After subdivision a half pixel can be a few floating-point digits
  // below the tie (e.g. 5/12 + 1/12). Round it like the original edge.
  const edge = (position: number, span: number) => Math.round(position * (span + gap) + 1e-8);
  const rects = layout.slots.map(slot => {
    const x = Math.min(innerW - 1, edge(slot.x,innerW));
    const y = Math.min(innerH - 1, edge(slot.y,innerH));
    return {
      x: x + border, y: y + border,
      width: Math.max(1, edge(slot.x + slot.width,innerW) - x - gap),
      height: Math.max(1, edge(slot.y + slot.height,innerH) - y - gap)
    };
  });
  return { width, height, rects, gap, border };
}

export function composeFrame(rect: Rect, style: FrameStyle, layer: number, photo?: PhotoPlacement | null): Frame {
  return { rect, layer, ...frameStyle(style), photo: photo ?? null };
}

/** Resolve the visible print once for the canvas, thumbnails and exports.
 * Positions beyond the layout stay on the sheet for later, outside this list. */
export function composePrint(sheet: PrintSheet) {
  const {rects, ...paper} = printGeometry(sheet);
  const {slots} = layoutFor(sheet);
  const frames = rects.map((rect, i) =>
    composeFrame(rect, frameStyleAt(sheet,i), slots[i].layer ?? i, sheet.photos[i]));
  return { ...paper, frames };
}

export function layerOrder(slots: Pick<FrameSpec,"layer">[]) {
  return slots.map((_,i) => i).sort((a,b) => (slots[a].layer ?? a) - (slots[b].layer ?? b));
}

function intersects(a: Rect, b: Rect) {
  return a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height;
}

/** Find the next visible stacking change, skipping unrelated frames. */
export function layerNeighbors(slots: FrameSpec[], rects: Rect[], index: number) {
  const r = rects[index];
  const layer = slots[index].layer ?? index;
  let behind: number | undefined, ahead: number | undefined;
  rects.forEach((other, i) => {
    if (i === index || !intersects(r,other)) return;
    const z = slots[i].layer ?? i;
    if (z < layer && (behind === undefined || z > behind)) behind = z;
    if (z > layer && (ahead === undefined || z < ahead)) ahead = z;
  });
  return { behind, ahead };
}

/** Transparent corners in overlapping frames belong to the visible frame beneath. */
export function hasCutout(frame: Omit<Frame,"photo">, frames: Pick<Frame,"rect" | "layer">[]) {
  return (!!frame.mask || !!((frame.frameRotation ?? 0) % 180)) &&
    frames.some(other => other.layer < frame.layer && intersects(other.rect,frame.rect));
}

export function maskGeometry(style: FrameStyle, slot: Rect) {
  // Rotate the original silhouette and fit it inside this cell. In particular,
  // a landscape rectangle becomes portrait without moving any adjacent cell.
  const frame = getFrame(style.mask);
  const angle = frameAngle(style);
  const preferred = !style.stretched && frame?.aspect;
  const aspect = preferred ? (angle % 180 ? 1 / preferred : preferred) :
    (style.frameRotation ?? 0) % 180 ? slot.height / slot.width : undefined;
  const width = aspect ? Math.min(slot.width, slot.height * aspect) : slot.width;
  const height = aspect ? Math.min(slot.height, slot.width / aspect) : slot.height;
  const bounds = { x: (slot.width - width) / 2, y: (slot.height - height) / 2, width, height };
  const maskRatio = preferred || (angle % 180 ? height / width : width / height);
  return { frame, bounds, angle, maskRatio };
}

export function placement(photo: FramedPhoto, slot: Rect) {
  const { crop, source } = photo;
  const { frame, bounds, angle, maskRatio } = maskGeometry(photo, slot);
  const { width, height } = bounds;
  const swapped = crop.rotation % 180 !== 0;
  const sourceW = swapped ? source.height : source.width;
  const sourceH = swapped ? source.width : source.height;
  const fit = crop.fit === "cover" ? Math.max : Math.min;
  const scale = fit(width / sourceW, height / sourceH) * crop.zoom;
  const travelX = Math.abs(sourceW * scale - width) / 2;
  const travelY = Math.abs(sourceH * scale - height) / 2;
  return {
    frame, bounds, angle, maskRatio,
    width: source.width * scale, height: source.height * scale,
    cx: width / 2 + travelX * crop.x,
    cy: height / 2 + travelY * crop.y,
    travelX, travelY,
    ppi: Math.round(DPI / scale)
  };
}

export function slotStyle(rect: Rect, width: number, height: number) {
  return {
    left: (100 * rect.x / width) + "%", top: (100 * rect.y / height) + "%",
    width: (100 * rect.width / width) + "%", height: (100 * rect.height / height) + "%"
  };
}
