"use client";

import { useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { ArrowLeftRight, ArrowUpDown } from "lucide-react";
import { adjustRect, moveDivider, sharedEdge, resizeNeighbors, type Divider, type Guides, type Handle } from "@/lib/adjust";
import { type Design, type Geometry, minimumSize, positionedFrame, toSlot } from "@/lib/design";
import { DPI } from "@/lib/constants";
import { getFrame } from "@/lib/frames";
import { hasCutout, slotStyle } from "@/lib/layout";
import { frameStyle } from "@/lib/templates";
import type { Rect } from "@/lib/types";
import { isMenuKey, menuPosition, type MenuPosition } from "./ContextMenu";
import { EmptyFrame } from "./FrameView";
import { captureTouchDrag } from "./useCropGestures";

const handles: Handle[] = ["nw","n","ne","e","se","s","sw","w"];
const inches = (px: number) => +(px/DPI).toFixed(2);

interface Drag {
  id: number;
  index: number;
  handle: Handle | "move";
  startX: number;
  startY: number;
  paper: Geometry;
  scale: number;
  draft: Design;
  moved?: boolean;
  divider?: Divider;
}

interface CanvasProps {
  board: RefObject<HTMLDivElement | null>;
  parts: Rect[][];
  draft: Design;
  paper: Geometry;
  visible: Geometry;
  selected: number | null;
  locked: boolean;
  select: (index: number | null) => void;
  showMenu: (index: number, position: MenuPosition) => void;
  preview: (draft: Design | null) => void;
  commit: (draft: Design, index: number) => void;
}

export function LayoutCanvas({ board, parts, draft, paper, visible, selected, locked, select, showMenu, preview, commit }: CanvasProps) {
  const {width, height, rects} = paper;
  const frames = draft.slots.map((slot,i) => ({rect:rects[i],layer:slot.layer ?? i,...frameStyle(slot)}));
  const gesture = useRef<Drag | null>(null);
  const [guides, setGuides] = useState<Guides>();
  const dividerFor = (edge: Handle) => {
    if (selected === null || locked || visible.rects[selected] !== rects[selected] ||
      getFrame(draft.slots[selected].mask)?.aspect) return;
    const divider = sharedEdge(visible,selected,edge);
    if (divider && [...divider.before,...divider.after].every(i =>
      !draft.slots[i].grid && !draft.slots[i].independent)) return divider;
  };
  const begin = (e: PointerEvent, index: number, handle: Drag["handle"]) => {
    const node = board.current;
    if (!node || e.button !== 0 || !e.isPrimary || gesture.current) return;
    select(index);
    e.currentTarget.setPointerCapture(e.pointerId);
    const divider = handle === "move" ? undefined : dividerFor(handle);
    gesture.current = { id:e.pointerId, index, handle, startX:e.clientX, startY:e.clientY,
      divider, paper:divider ? paper : visible, draft, scale: node.getBoundingClientRect().width / width };
  };
  const cancel = () => {
    gesture.current = null;
    setGuides(undefined);
    preview(null);
  };
  const drag = (e: PointerEvent, end = false) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
    if (!g.moved && Math.hypot(dx,dy) < 3) {
      if (end) cancel();
      return;
    }
    g.moved = true;
    if (g.divider) {
      const offset = (g.divider.axis === "x" ? dx : dy)/g.scale;
      const move = moveDivider(g.paper, g.divider,offset,e.altKey ? 0 : 5/g.scale);
      const next = { ...g.draft, slots:resizeNeighbors(g.draft.slots,g.divider,move.amount) };
      if (end) { cancel(); commit(next,g.index); }
      else { setGuides(move.guides); preview(next); }
      return;
    }
    const {rect,guides} = adjustRect(g.paper,g.index,g.handle,dx/g.scale,dy/g.scale,
      e.altKey ? 0 : 5/g.scale,locked || e.shiftKey,minimumSize(g.draft.slots[g.index],g.paper.gap));
    const slots = g.draft.slots.slice();
    slots[g.index] = { ...slots[g.index], ...positionedFrame(slots[g.index],toSlot(rect,g.paper),g.handle !== "move") };
    const next = { ...g.draft, slots };
    if (end) {
      cancel();
      const start = g.paper.rects[g.index];
      if (start.x !== rect.x || start.y !== rect.y || start.width !== rect.width || start.height !== rect.height)
        commit(next,g.index);
    } else {
      setGuides(guides);
      preview(next);
    }
  };

  const active = selected !== null ? visible.rects[selected] : undefined;
  const position = (r: Rect) => slotStyle(r,width,height);
  return <div className="design-stage" onPointerDown={e => {
    if (e.target === e.currentTarget && e.button === 0) select(null);
  }}>
    <div className="design-paper" ref={board} data-moving={!!guides || undefined}
      style={{"--ratio":width/height} as CSSProperties}
      onPointerDown={e => { if (e.target === e.currentTarget && e.button === 0) select(null); }}
      onPointerMove={e => drag(e)} onPointerUp={e => drag(e,true)}
      onPointerCancel={e => { if (e.pointerId === gesture.current?.id) cancel(); }}
      onLostPointerCapture={e => { if (e.pointerId === gesture.current?.id) cancel(); }}>
      {frames.map((frame,i) => {
        const group = draft.slots[i].grid;
        return <button className="design-target" key={i} data-index={i} data-grid={group ? group.columns+"x"+group.rows : undefined}
          aria-label={(group ? "Grid " : "Frame ") + (i+1)}
          data-cutout={hasCutout(frame,frames) || undefined}
          aria-description={inches(visible.rects[i].width) + " × " + inches(visible.rects[i].height) + " in" + (group ? " · " + group.columns + " × " + group.rows : "")}
          aria-pressed={selected === i} style={{...position(frame.rect), zIndex:frame.layer}}
          ref={captureTouchDrag}
          onPointerDown={e => begin(e,i,"move")}
          onClick={() => select(i)}
          onKeyDown={e => {
            if (isMenuKey(e)) showMenu(i,menuPosition(e));
          }}
          onContextMenu={e => showMenu(i,menuPosition(e))}>
          {parts[i].map((part,j) => {
            const { x,y,width,height } = frame.rect;
            const box = {...part,x:part.x-x,y:part.y-y};
            return <span className="slot" key={j} style={slotStyle(box,width,height)}>
              <EmptyFrame frame={group ? {rect:part,...frameStyle(group.cells[j])} : frame} editing />
            </span>;
          })}
        </button>;
      })}
      {active && selected !== null && <div className="frame-selection" style={position(active)}>
        {handles.map(handle => {
          const divider = dividerFor(handle);
          return <span key={handle} aria-hidden="true" data-edge={handle}
            className={"edit-handle handle-" + handle} ref={captureTouchDrag}
            title={divider ? "Resize adjoining frames" : "Resize frame"} data-shared={divider?.axis}
            style={{cursor:handle+"-resize"}} onPointerDown={e => begin(e,selected,handle)}>
            {divider && (divider.axis === "x" ? <ArrowLeftRight /> : <ArrowUpDown />)}
          </span>;
        })}
        {guides && <span className="live-size">{inches(active.width)} × {inches(active.height)}″</span>}
      </div>}
      {guides?.x !== undefined && <div aria-hidden="true" className="snap-line snap-x" style={{left:100*guides.x/width+"%"}} />}
      {guides?.y !== undefined && <div aria-hidden="true" className="snap-line snap-y" style={{top:100*guides.y/height+"%"}} />}
    </div>
  </div>;
}
