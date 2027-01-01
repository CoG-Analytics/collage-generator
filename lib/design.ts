import { DPI, makeId } from "./constants";
import { clamp, layerOrder, maskGeometry, printGeometry } from "./layout";
import { frameAngle, frameStyleAt, frameStyle, grid, customLayout, layoutFor } from "./templates";
import type { FrameGrid, GridPosition, FrameSpec, FrameStyle, FrameTemplate, LayoutSettings, PrintSheet, Rect } from "./types";

// Drafts use the same normalized rectangles as presets. A reference to the
// original slot keeps its photo and crop attached throughout edits. Never
// put this index (or image data) in a reusable template.
export type DraftCell = FrameStyle & { from?: number };
type HiddenCell = DraftCell & { position?: GridPosition };
export type DraftSlot = FrameSpec & {
  from?: number;
  grid?: { columns: number; rows: number; cells: DraftCell[]; spare?: HiddenCell[] };
};
export interface Design {
  slots: DraftSlot[];
  hidden: DraftCell[];
  /** A cleared canvas reserves earlier positions until new frames take their places. */
  blank?: boolean;
  gap: number;
  border: number;
}

export function placements(slots: DraftSlot[]): DraftCell[] {
  return slots.flatMap(slot => slot.grid?.cells ?? [slot]);
}

export function objectIndex(slots: DraftSlot[], from: number) {
  return slots.findIndex(slot => slot.grid ? slot.grid.cells.some(cell => cell.from === from) : slot.from === from);
}

export function cellCount(slot: DraftSlot) {
  return slot.grid?.cells.length ?? 1;
}

/** A group is a single object in the editor. The print and all exporters
 * still receive one ordinary frame for each photo position. */
function expand(slots: DraftSlot[]) {
  const grids: FrameGrid[] = [];
  const frames: FrameSpec[] = [];
  const layers: number[] = [];
  let next = 0;
  for (const i of layerOrder(slots)) {
    layers[i] = next;
    next += cellCount(slots[i]);
  }
  slots.forEach((slot,i) => {
    const { x,y,width,height } = slot;
    if (slot.grid) {
      const { columns, rows, cells } = slot.grid;
      grids.push({ start:frames.length, columns, rows });
      grid(columns,rows,slot).forEach((r,j) =>
        frames.push({ ...r, layer:layers[i]+j, ...frameStyle(cells[j]) }));
    } else {
      frames.push({ x,y,width,height, layer:layers[i], ...frameStyle(slot),
        ...(slot.independent && { independent:true }) });
    }
  });
  return { slots:frames, ...(grids.length && { grids }) };
}

// Older templates have no groups. Never infer one from aligned edges.
function restoreGroups(slots: DraftSlot[], grids?: FrameGrid[]) {
  if (!Array.isArray(grids) || !grids.length) return slots;
  const lookup = new Map(grids.filter(g => g && validGrid(g.columns,g.rows)).map(g => [g.start,g]));
  const objects: DraftSlot[] = [];
  for (let i=0; i<slots.length; i++) {
    const group = lookup.get(i);
    const first = slots[i];
    const count = group && group.columns * group.rows;
    if (!group || !count || count < 2 || i + count > slots.length) {
      objects.push(first);
      continue;
    }
    const { columns,rows } = group;
    const box = { x:first.x, y:first.y, width:first.width*columns, height:first.height*rows };
    const matches = grid(columns,rows,box).every((r,j) => {
      const cell = slots[i+j];
      return Math.abs(cell.x-r.x) < 1e-8 && Math.abs(cell.y-r.y) < 1e-8 &&
        Math.abs(cell.width-r.width) < 1e-8 && Math.abs(cell.height-r.height) < 1e-8 &&
        cell.layer === first.layer! + j;
    });
    if (!matches) { objects.push(first); continue; }
    const cells = slots.slice(i,i+count).map(s => ({from:s.from, ...frameStyle(s)}));
    objects.push({ ...box, layer:first.layer, grid:{columns,rows,cells} });
    i += count - 1;
  }
  layerOrder(objects).forEach((index,layer) => { objects[index].layer = layer; });
  return objects;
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
  const frames = layout.slots.map(({x, y, width, height, layer, independent}, i) => ({
    ...(sheet.photoSize ? toSlot(paper.rects[i], paper) : { x, y, width, height }),
    layer: layer ?? i, ...(independent && {independent}), ...assignment(i)
  }));
  const end = Math.max(sheet.photos.length, ...Object.keys(sheet.frameStyles ?? {}).map(key => +key + 1));
  const hidden = Array.from({length: Math.max(0, end - frames.length)}, (_, i) => assignment(i + frames.length));
  const slots = restoreGroups(frames, customLayout(sheet)?.grids);
  // The print stores reduced grids' hidden positions first, in object order.
  // These reservations never travel with a layout into another print.
  slots.forEach((slot,i) => {
    const reserved = sheet.gridReserves?.[i];
    if (!slot.grid || !reserved) return;
    if (Array.isArray(reserved)) {
      slot.grid.spare = hidden.splice(0,reserved.length).map((cell,j) =>
        ({...cell,position:reserved[j] ?? undefined}));
    } else if (Number.isInteger(reserved) && reserved > 0) {
      slot.grid.spare = hidden.splice(0,reserved);
    }
  });
  return { slots, hidden, gap: paper.gap * 100 / DPI, border: paper.border * 100 / DPI };
}

type PageSize = Pick<LayoutSettings,"width" | "height">;

export function templateFrom({ width,height }: PageSize, design: Design, name = "Custom layout", id = makeId()): FrameTemplate {
  return { id, name, width, height, gap:design.gap, border:design.border, ...expand(design.slots) };
}

export function draftSettings({ width,height }: PageSize, draft: Design): LayoutSettings {
  return { width, height, gap:draft.gap, border:draft.border, layout:"draft",
    custom:templateFrom({width,height},draft,"","draft") };
}

/** Derive the handles from the *same* rounded edges as the resulting print. */
export function designGeometry(size: PageSize, draft: Design) {
  const settings = draftSettings(size,draft);
  const flat = printGeometry(settings);
  let start = 0;
  const parts = draft.slots.map(slot => {
    const first = start;
    start += cellCount(slot);
    return flat.rects.slice(first,start);
  });
  const rects = parts.map(rects => {
    if (rects.length === 1) return rects[0];
    const {x,y} = rects[0], last = rects.at(-1)!;
    return { x,y,width:last.x+last.width-x, height:last.y+last.height-y };
  });
  const paper = {...flat,rects};
  return { settings,paper,parts,visible:frameGeometry(paper,draft.slots) };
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
  const reserves = draft?.slots.map(slot => {
    const spare = slot.grid?.spare;
    if (!spare?.length) return 0;
    return spare.some(cell => cell.position) ? spare.map(cell => cell.position ?? null) : spare.length;
  });
  const gridReserves = reserves?.some(Boolean) ? reserves : undefined;
  return { layout: custom.id, custom, photos, frameStyles, gridReserves, photoSize: undefined,
    gap: custom.gap, border: custom.border };
}

function designTail(sheet: PrintSheet, start: number) {
  const end = Math.max(layoutFor(sheet).slots.length, ...Object.keys(sheet.frameStyles ?? {}).map(key => +key + 1));
  return Array.from({length: Math.max(0, end - start)}, (_, i) => frameStyleAt(sheet, i + start));
}

// When starting blank, a newly drawn frame explicitly replaces that
// position. Do not append the same old photos behind the new layout.
function assignments({ slots, hidden, blank }: Design) {
  const visible = placements(slots);
  const spare = slots.flatMap(slot => slot.grid?.spare ?? []);
  return [...visible, ...spare, ...hidden.slice(blank ? visible.length + spare.length : 0)];
}

export function blankDesign(design: Design): Design {
  return { ...design, slots: [], hidden: assignments(design), blank: true };
}

export function gridDesign(design: Design, columns: number, rows: number): Design {
  if (!validGrid(columns,rows)) return design;
  const previous = assignments(design);
  const cell = (i: number) => ({ from:previous[i]?.from, ...frameStyle(design.blank ? {} : previous[i] ?? {}) });
  const cells = Array.from({length:columns*rows},(_,i) => cell(i));
  const box = { x:0, y:0, width:1, height:1, layer:0 };
  if (cells.length === 1) return { ...design,slots:[{...box,...cells[0]}],hidden:previous.slice(1),blank:false };
  const spare = previous.slice(cells.length,36).map(position => ({from:position.from,...frameStyle(position)}));
  return { ...design, slots:[{...box,grid:{columns,rows,cells,spare}}], hidden:previous.slice(36), blank:false };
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

function validGrid(columns: number, rows: number) {
  return [columns,rows].every(n => Number.isInteger(n) && n > 0 && n <= 6);
}

export function gridLimits(rect: Rect, gap: number) {
  // A rotated mask can be thinner than the minimum draggable edge. It
  // cannot become a cell without changing spacing on the whole print.
  if (Math.min(rect.width,rect.height) < minEdge) return { columns:1, rows:1 };
  const count = (length: number) => Math.min(6, Math.floor((length + gap) / (minEdge + gap)));
  return { columns: count(rect.width), rows: count(rect.height) };
}

export function minimumSize(slot: DraftSlot, gap: number) {
  const {columns=1,rows=1} = slot.grid ?? {};
  return {width:columns*(minEdge+gap)-gap, height:rows*(minEdge+gap)-gap};
}

type CellGrid = NonNullable<DraftSlot["grid"]>;

/** A single-axis change adds or removes cells at the right or bottom.
 * Choosing a different arrangement on both axes reflows the positions
 * in order, just like changing a preset. */
export function resizeCells(group: CellGrid, columns: number, rows: number): CellGrid {
  if (columns === group.columns && rows === group.rows) return group;
  const style = frameStyle(group.cells[0]);
  if (columns !== group.columns && rows !== group.rows) {
    const previous = [...group.cells, ...(group.spare ?? []).map(cell => ({from:cell.from,...frameStyle(cell)}))];
    const cells = Array.from({length:columns*rows},(_,i) => previous[i] ?? {...style});
    return {columns,rows,cells,spare:previous.slice(cells.length)};
  }

  const spare = (group.spare ?? []).slice();
  group.cells.forEach((cell,i) => {
    const row = Math.floor(i/group.columns), column = i%group.columns;
    if (row >= rows || column >= columns) spare.push({...cell,position:{row,column}});
  });
  const cells = Array.from({length:columns*rows},(_,i) => {
    const row = Math.floor(i/columns), column = i%columns;
    if (row < group.rows && column < group.columns) return group.cells[row*group.columns+column];
    let at = spare.findIndex(cell => cell.position?.row === row && cell.position.column === column);
    // Grids saved before positions were recorded only have an ordered reserve.
    if (at < 0) at = spare.findIndex(cell => !cell.position);
    if (at < 0) return {...style};
    const [cell] = spare.splice(at,1);
    return {from:cell.from,...frameStyle(cell)};
  });
  return {columns,rows,cells,spare};
}

// The initial box follows the visible silhouette, including a rotated or
// inset mask. Keep a full cell's normalized edges exact at all paper sizes.
export function gridFrame(design: Design, index: number, columns: number, rows: number, paper: Geometry) {
  const slot = design.slots[index];
  const count = columns*rows;
  if (!slot || !validGrid(columns,rows) || count < 2 ||
    placements(design.slots).length - cellCount(slot) + count > frameLimit ||
    (slot.grid?.columns === columns && slot.grid.rows === rows)) return design;
  const visible = frameGeometry(paper,design.slots).rects[index];
  const limit = gridLimits(visible,paper.gap);
  if (columns > limit.columns || rows > limit.rows) return design;
  const {x,y,width,height} = visible === paper.rects[index] ? slot : toSlot(visible,paper);
  const first = {from:slot.from,...frameStyle({mask:slot.mask,maskRotation:frameAngle(slot),stretched:!!slot.mask})};
  const source = slot.grid ?? {columns:1,rows:1,cells:[first]};
  const slots = design.slots.slice();
  slots[index] = { x,y,width,height,layer:slot.layer,grid:resizeCells(source,columns,rows) };
  return { ...design, slots };
}

export function ungroup(design: Design, index: number): Design {
  const slot = design.slots[index];
  if (!slot?.grid) return design;
  const {columns,rows,cells,spare=[]} = slot.grid;
  const layer = slot.layer ?? index;
  const children = grid(columns,rows,slot).map((rect,i) =>
    ({ ...rect,...cells[i],layer:layer+i,independent:true }));
  const slots = design.slots.flatMap((other,i): DraftSlot[] => {
    if (i === index) return children;
    const z = other.layer ?? i;
    return [z > layer ? {...other,layer:z+cells.length-1} : other];
  });
  return { ...design,slots,hidden:[...spare,...design.hidden] };
}

export function changeMask(slot: DraftSlot, mask?: string): DraftSlot {
  if (!slot.grid) return slot.mask === mask ? slot : {...slot, mask, stretched:false};
  const {grid} = slot;
  if (grid.cells.every(cell => cell.mask === mask)) return slot;
  const replace = (cell: DraftCell) => ({...cell,mask,stretched:!!mask});
  return {...slot,grid:{...grid,cells:grid.cells.map(replace),spare:grid.spare?.map(replace)}};
}

export function rotateObject(slot: DraftSlot): DraftSlot {
  if (!slot.grid) return {...slot, frameRotation:((slot.frameRotation ?? 0)+90)%360};
  const { columns,rows,cells,spare } = slot.grid;
  const turn = (cell: DraftCell) =>
    ({ ...cell, frameRotation:0, maskRotation:(frameAngle(cell)+90)%360, stretched:!!cell.mask });
  const rotated = cells.map((_,i) => turn(cells[(rows-1-i%rows)*columns+Math.floor(i/rows)]));
  const hidden = spare?.map(cell => {
    if (!cell.position) return cell;
    const {row,column} = cell.position;
    // The editor only grows to the right or down. A removed bottom row
    // becomes the next column to restore, outside the visible block.
    return {...turn(cell),position:{row:column,column:row < rows ? rows-1-row : row}};
  });
  return {...slot,grid:{columns:rows,rows:columns,cells:rotated,spare:hidden}};
}

export function duplicateObject(slot: DraftSlot, rect: Rect, layer: number): DraftSlot {
  if (!slot.grid) return { ...positionedFrame(slot,rect,false),layer,independent:slot.independent };
  const {columns,rows,cells} = slot.grid;
  return {...rect,layer,grid:{columns,rows,cells:cells.map(frameStyle)}};
}

export function boundRect(rect: Rect, area: Rect, minimum = minEdge): Rect {
  const width = clamp(Math.round(rect.width), Math.min(area.width, minimum), area.width);
  const height = clamp(Math.round(rect.height), Math.min(area.height, minimum), area.height);
  return { width, height,
    x: clamp(Math.round(rect.x), area.x, area.x + area.width - width),
    y: clamp(Math.round(rect.y), area.y, area.y + area.height - height) };
}

/** Center a dragged frame at the pointer. On the first drop it still
 * needs room to move, even if the rest of the paper is empty. */
export function droppedRect(paper: Geometry, x: number, y: number, aspect?: number): Rect {
  const area = printableArea(paper);
  const w = Math.max(minEdge,(area.width - 2*paper.gap)/3);
  const h = Math.max(minEdge,(area.height - paper.gap)/2);
  const width = aspect ? Math.min(w,h*aspect) : w;
  const height = aspect ? Math.min(h,w/aspect) : h;
  return boundRect({x:x-width/2,y:y-height/2,width,height},area);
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
