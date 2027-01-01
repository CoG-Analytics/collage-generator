"use client";

import { useId, useState } from "react";
import { ChevronDown, Link2, Minus, Plus, RectangleHorizontal, Shapes, Unlink2 } from "lucide-react";
import { DPI } from "@/lib/constants";
import { getFrame } from "@/lib/frames";
import { frameAngle } from "@/lib/templates";
import { resizeCells, type DraftSlot, type gridLimits } from "@/lib/design";
import type { Rect } from "@/lib/types";
import { IconButton, Modal } from "./Controls";
import { FrameIcon, FrameLibrary, type useFrameFavorites } from "./FrameLibrary";

function objectName(slot: DraftSlot, index: number) {
  return (slot.grid ? "Grid " : "Frame ") + (index+1);
}

function frameChoice(slot: DraftSlot) {
  const first = slot.grid?.cells[0] ?? slot;
  return slot.grid?.cells.some(cell => cell.mask !== first.mask) ? null : getFrame(first.mask);
}

export function FrameButton({ slot, change }: { slot: DraftSlot; change: () => void }) {
  const style = slot.grid?.cells[0] ?? slot;
  const mask = frameChoice(slot);
  const label = mask === null ? "Mixed" : mask?.name ?? "Rectangle";
  const action = slot.grid ? "Change frames" : "Change frame";
  return <button className="frame-type" onClick={change} aria-label={action} title={action + " · " + label}>
    <span className="frame-symbol">{mask === null ? <Shapes /> : mask ? <FrameIcon frame={mask} angle={frameAngle(style)} /> :
      <span className="mask-rectangle" />}</span>
    <span className="frame-type-name">{action}</span><ChevronDown className="chevron" />
  </button>;
}

export function ChangeFrame({ frame, change, close, library }: {
  frame: DraftSlot; library: ReturnType<typeof useFrameFavorites>;
  change: (id?: string) => void; close: () => void;
}) {
  const initial = frameChoice(frame);
  const [current,setCurrent] = useState(initial);
  return <Modal title={frame.grid ? "Change frames" : "Change frame"} className="layout-masks" onClose={close}>
    <FrameLibrary initial={initial?.id} current={current} favorites={library.favorites} setCurrent={setCurrent} />
    <div className="modal-footer">
      <div className="frame-caption"><strong aria-live="polite">{current === null ? "Mixed" : current?.name ?? "Rectangle"}</strong>
        {library.favoriteButton(current ?? undefined)}
      </div>
      <button className="secondary" onClick={close}>Cancel</button>
      <button className="primary" disabled={current === null} onClick={() => { change(current?.id); close(); }}>Apply</button>
    </div>
  </Modal>;
}

export function FrameSelect({ slots, index, select }: {
  slots: DraftSlot[]; index: number; select: (i: number) => void;
}) {
  return <label className="frame-select">
    <span>{objectName(slots[index],index)}</span><ChevronDown />
    <select aria-label="Select frame" value={index} onChange={e => select(+e.target.value)}>
      {slots.map((slot,i) => <option key={i} value={i}>
        {objectName(slot,i)} · {slot.grid ? slot.grid.columns+" × "+slot.grid.rows : getFrame(slot.mask)?.name ?? "Rectangle"}
      </option>)}
    </select>
  </label>;
}

const labels = { width: "Width", height: "Height", x: "Left", y: "Top" };
type Field = keyof Rect;
function Dimension({ field, rect, set }: { field: Field; rect: Rect; set: (key: Field, px: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const value = +(rect[field] / DPI).toFixed(3);
  return <label className="frame-value">
    <span>{labels[field]}</span>
    <input aria-label={labels[field] + " in inches"} inputMode="decimal" value={text ?? value}
      onChange={e => setText(e.target.value)}
      onFocus={e => e.target.select()}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          if (e.key === "Escape") e.currentTarget.value = String(value);
          e.currentTarget.blur();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const step = (e.shiftKey ? .1 : .01) * (e.key === "ArrowUp" ? 1 : -1);
          const next = parseFloat(e.currentTarget.value.replace(",","."));
          setText(String(+Math.max(0, (Number.isFinite(next) ? next : value) + step).toFixed(3)));
        }
      }}
      onBlur={e => {
        const raw = e.target.value.trim().replace(",",".");
        const px = Math.round(Number(raw) * DPI);
        if (raw && Number.isFinite(px) && px !== rect[field] && px >= 0 &&
          (px || field === "x" || field === "y")) set(field,px);
        setText(null);
      }} />
    <span className="dimension-unit" aria-hidden="true">in</span>
  </label>;
}

export function Measurements({ rect, locked, toggle, set }: {
  rect: Rect; locked: boolean; toggle: () => void; set: (field: Field, px: number) => void;
}) {
  return <div className="frame-measures">
    <Dimension field="width" rect={rect} set={set} />
    <IconButton label="Lock proportions" aria-pressed={locked} onClick={toggle}>
      {locked ? <Link2 /> : <Unlink2 />}
    </IconButton>
    <Dimension field="height" rect={rect} set={set} />
    <Dimension field="x" rect={rect} set={set} />
    <Dimension field="y" rect={rect} set={set} />
  </div>;
}

function GridCount({ axis, value, min, max, change }: {
  axis: "column" | "row"; value: number; min: number; max: number; change: (value: number) => void;
}) {
  const id = useId();
  const [entry,setEntry] = useState<string | null>(null);
  const step = (amount: number, start = value) => {
    const next = (Number.isInteger(start) && start >= min && start <= max ? start : value) + amount;
    if (next < min || next > max) return;
    setEntry(null);
    if (next !== value) change(next);
  };
  return <div className="grid-count">
    <label htmlFor={id}>{axis === "column" ? "Columns" : "Rows"}</label>
    <div className="grid-stepper">
      <IconButton label={"Remove " + axis} disabled={value <= min} onClick={() => step(-1)}><Minus /></IconButton>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} value={entry ?? value}
        onFocus={e => e.target.select()} onChange={e => setEntry(e.target.value)}
        onKeyDown={e => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            step(e.key === "ArrowUp" ? 1 : -1,e.currentTarget.valueAsNumber);
          } else if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            if (e.key === "Escape") e.currentTarget.value = String(value);
            e.currentTarget.blur();
          }
        }}
        onBlur={e => {
          const next = e.currentTarget.valueAsNumber;
          setEntry(null);
          if (Number.isInteger(next) && next >= min && next <= max && next !== value) change(next);
        }} />
      <IconButton label={"Add " + axis} disabled={value >= max} onClick={() => step(1)}><Plus /></IconButton>
    </div>
  </div>;
}

export function GridCounts({ grid, limits, maxCount, change }: {
  grid: NonNullable<DraftSlot["grid"]>; limits: ReturnType<typeof gridLimits>; maxCount: number;
  change: (columns: number, rows: number) => void;
}) {
  const {columns,rows} = grid;
  return <div className="grid-counts" role="group" aria-label="Grid dimensions">
    <GridCount axis="column" value={columns} min={rows === 1 ? 2 : 1}
      max={Math.min(limits.columns,Math.floor(maxCount / rows))} change={value => change(value,rows)} />
    <GridCount axis="row" value={rows} min={columns === 1 ? 2 : 1}
      max={Math.min(limits.rows,Math.floor(maxCount / columns))} change={value => change(columns,value)} />
  </div>;
}

const columnsText = (n: number) => n === 1 ? "1 column" : n + " columns";
const rowsText = (n: number) => n === 1 ? "1 row" : n + " rows";
export function GridChoice({ limits, frame, maxCount, change, blank, close }: {
  frame?: DraftSlot; limits?: ReturnType<typeof gridLimits>; maxCount: number;
  change: (columns: number, rows: number, whole: boolean) => void;
  blank?: () => void; close: () => void;
}) {
  const canDivide = !!limits && limits.columns * limits.rows > 1 && maxCount > 1;
  const [whole,setWhole] = useState(!frame);
  const available = (x: number, y: number) => x > 0 && y > 0 && x <= 6 && y <= 6 &&
    (whole || (x*y > 1 && x*y <= maxCount && !!limits && x<=limits.columns && y<=limits.rows));
  const group = frame?.grid;
  const [[cols,rows],setSize] = useState(group && available(group.columns,group.rows) ?
    [group.columns,group.rows] : available(2,1) ? [2,1] : [1,2]);
  const preview = !whole && group ? resizeCells(group,cols,rows).cells : undefined;
  return <Modal title="Grid" className="grid-choice" onClose={close}>
    {frame && <div className="grid-scope" role="group" aria-label="Apply grid to">
      <button aria-pressed={!whole} disabled={!canDivide} onClick={() => {
        setWhole(false);
        setSize(group ? [group.columns,group.rows] : limits!.columns > 1 ? [2,1] : [1,2]);
      }}>{group ? "Selected grid" : "Selected frame"}</button>
      <button aria-pressed={whole} onClick={() => { setWhole(true); setSize([2,1]); }}>Whole layout</button>
    </div>}
    <div className="grid-map" role="group" aria-label="Grid size">
      {Array.from({length:36}, (_, i) => {
        const x=i%6+1, y=Math.floor(i/6)+1;
        const label = columnsText(x) + ", " + rowsText(y);
        const style = whole ? undefined : preview?.[(y-1)*cols+x-1] ?? frame;
        const mask = getFrame(style?.mask);
        return <button key={i} title={label} aria-label={label} data-fill={x<=cols && y<=rows}
          disabled={!available(x,y)}
          data-initial-focus={x === cols && y === rows || undefined}
          tabIndex={x === cols && y === rows ? 0 : -1}
          onPointerEnter={e => { if (e.pointerType !== "touch" && available(x,y)) setSize([x,y]); }}
          onFocus={() => setSize([x,y])}
          onKeyDown={e => {
            const moves: Record<string, [number,number]> = {
              ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowDown:[0,1], ArrowUp:[0,-1]
            };
            if (!moves[e.key]) return;
            e.preventDefault();
            const [dx,dy] = moves[e.key];
            let col=x+dx, row=y+dy;
            if (!whole && col===1 && row===1) { col=dx ? 1 : 2; row=dy ? 1 : 2; }
            if (dy && row>1) while (col>1 && !available(col,row)) col--;
            if (dx && col>1) while (row>1 && !available(col,row)) row--;
            if (available(col,row)) (e.currentTarget.parentElement!.children[(row-1)*6+col-1] as HTMLButtonElement).focus();
          }}
          onClick={() => change(x,y,whole)}>
          {style && mask && x<=cols && y<=rows && <span><FrameIcon frame={mask} angle={frameAngle(style)} /></span>}
        </button>;
      })}
    </div>
    <div className="grid-summary">
      <strong>{columnsText(cols)} × {rowsText(rows)}</strong>
      {whole && blank && <button onClick={blank}><RectangleHorizontal />Start blank</button>}
    </div>
  </Modal>;
}
