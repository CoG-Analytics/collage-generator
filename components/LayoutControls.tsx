"use client";

import { useState } from "react";
import { ChevronDown, Link2, MoreHorizontal, RectangleHorizontal, Unlink2 } from "lucide-react";
import { DPI } from "@/lib/constants";
import { getFrame } from "@/lib/frames";
import { frameAngle, withMask } from "@/lib/templates";
import { type DraftSlot, type tileLimits } from "@/lib/design";
import type { PhotoPlacement, Rect } from "@/lib/types";
import { IconButton, Modal } from "./Controls";
import { FrameIcon, FrameLibrary, FrameStage, useFrameFavorites } from "./FramePicker";

export function FrameOptions({ value, change, more }: {
  value?: string; change: (id?: string) => void; more: () => void;
}) {
  const choices = [undefined,"circle","rounded","arch","heart"];
  if (value && getFrame(value) && !choices.includes(value)) choices[4] = value;
  return <div className="frame-options" role="group" aria-label="Frame types">
    {choices.map(id => {
      const frame = getFrame(id);
      const name = frame?.name ?? "Rectangle";
      return <button key={name} aria-label={name} title={name} aria-pressed={value === id}
        onClick={() => change(id)}>
        {frame ? <FrameIcon frame={frame} /> : <span className="mask-rectangle" />}
      </button>;
    })}
    <IconButton label="More frames" onClick={more}><MoreHorizontal /></IconButton>
  </div>;
}

export function ChangeFrame({ frame, photo, rect, background, change, close }: {
  frame: DraftSlot; photo?: PhotoPlacement | null; rect: Rect; background: string;
  change: (id?: string) => void; close: () => void;
}) {
  const [current,setCurrent] = useState(getFrame(frame.mask));
  const { favorites, favoriteButton } = useFrameFavorites(current);
  const library = <FrameLibrary initial={frame.mask} current={current} favorites={favorites} setCurrent={setCurrent} />;
  const preview = photo && { ...photo, ...withMask(frame,current?.id) };
  return <Modal title="Change frame" className={"layout-masks" + (preview ? " with-preview" : "")} onClose={close}>
    {preview ? <div className="frame-content">
      <FrameStage photo={preview} rect={rect} background={background} />
      {library}
    </div> : library}
    <div className="modal-footer">
      <div className="frame-caption"><strong aria-live="polite">{current?.name ?? "Rectangle"}</strong>
        {favoriteButton}
      </div>
      <button className="secondary" onClick={close}>Cancel</button>
      <button className="primary" onClick={() => { change(current?.id); close(); }}>Apply</button>
    </div>
  </Modal>;
}

export function FrameSelect({ slots, index, select }: {
  slots: DraftSlot[]; index: number; select: (i: number) => void;
}) {
  return <label className="frame-select">
    <span>Frame {index + 1}</span><ChevronDown />
    <select aria-label="Select frame" value={index} onChange={e => select(+e.target.value)}>
      {slots.map((slot,i) => <option key={i} value={i}>
        Frame {i+1} · {getFrame(slot.mask)?.name ?? "Rectangle"}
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

const columnsText = (n: number) => n === 1 ? "1 column" : n + " columns";
const rowsText = (n: number) => n === 1 ? "1 row" : n + " rows";
export function GridChoice({ limits, frame, maxCount, change, blank, close }: {
  frame?: DraftSlot; limits?: ReturnType<typeof tileLimits>; maxCount: number; change: (columns: number, rows: number) => void;
  blank: () => void; close: () => void;
}) {
  const tile = !!limits;
  const mask = getFrame(frame?.mask);
  const available = (x: number, y: number) => x * y <= maxCount && x > 0 && y > 0 &&
    x <= (limits?.columns ?? 6) && y <= (limits?.rows ?? 6) && (!tile || x * y > 1);
  const [[cols,rows],setSize] = useState(available(2,1) ? [2,1] : [1,2]);
  return <Modal title={tile ? "Tile frame" : "Grid"} className="grid-choice" onClose={close}>
    <div className="grid-map" role="group" aria-label="Grid size">
      {Array.from({length:36}, (_, i) => {
        const x=i%6+1, y=Math.floor(i/6)+1;
        const label = columnsText(x) + ", " + rowsText(y);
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
            // A tile cannot have just one cell. Step around the disabled corner.
            if (tile && col===1 && row===1) { col=dx ? 1 : 2; row=dy ? 1 : 2; }
            if (dy && row>1) while (col>1 && !available(col,row)) col--;
            if (dx && col>1) while (row>1 && !available(col,row)) row--;
            if (available(col,row)) (e.currentTarget.parentElement!.children[(row-1)*6+col-1] as HTMLButtonElement).focus();
          }}
          onClick={() => change(x,y)}>
          {frame && mask && x<=cols && y<=rows && <span><FrameIcon frame={mask} angle={frameAngle(frame)} /></span>}
        </button>;
      })}
    </div>
    <strong>{columnsText(cols)} × {rowsText(rows)}</strong>
    {!tile && <button className="secondary" onClick={blank}><RectangleHorizontal />Start blank</button>}
  </Modal>;
}
