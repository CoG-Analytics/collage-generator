"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { droppedRect, type Geometry } from "@/lib/design";
import { getFrame } from "@/lib/frames";
import { slotStyle } from "@/lib/layout";
import type { Rect } from "@/lib/types";
import { FrameIcon, FrameLibrary } from "./FrameLibrary";
import { EmptyFrame } from "./FrameView";

interface Drag {
  pointer: number;
  x: number;
  y: number;
  mask?: string;
}

interface Preview {
  board: HTMLDivElement;
  x: number;
  y: number;
  mask?: string;
  rect?: Rect;
}

export function FramePalette({ board, paper, add, full, favorites }: {
  board: RefObject<HTMLDivElement | null>; paper: Geometry;
  add: (mask?: string, rect?: Rect) => void; full: boolean; favorites: string[];
}) {
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [preview,setPreview] = useState<Preview>();

  const cancel = () => {
    drag.current = null;
    setPreview(undefined);
  };
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (!drag.current || e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      moved.current = true;
      cancel();
    }
    window.addEventListener("keydown",escape,true);
    window.addEventListener("blur",cancel);
    return () => {
      window.removeEventListener("keydown",escape,true);
      window.removeEventListener("blur",cancel);
    };
  },[]);

  function begin(e: PointerEvent) {
    const button = (e.target as Element).closest<HTMLButtonElement>("[data-add-frame]");
    if (!button || full || e.button !== 0 || !e.isPrimary || drag.current) return;
    moved.current = false;
    button.setPointerCapture(e.pointerId);
    drag.current = { pointer:e.pointerId, x:e.clientX, y:e.clientY, mask:button.dataset.addFrame || undefined };
  }
  function move(e: PointerEvent, drop = false) {
    const start = drag.current;
    const node = board.current;
    if (!start || !node || start.pointer !== e.pointerId) return;
    const { clientX:x,clientY:y } = e;
    if (!moved.current && Math.hypot(x-start.x,y-start.y) < (e.pointerType === "touch" ? 9 : 4)) {
      if (drop) cancel();
      return;
    }
    moved.current = true;
    const box = node.getBoundingClientRect();
    const { mask } = start;
    const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    const rect = inside ? droppedRect(paper,(x-box.left)*paper.width/box.width,
      (y-box.top)*paper.height/box.height,getFrame(mask)?.aspect) : undefined;
    if (drop) {
      cancel();
      if (rect) add(mask,rect);
    } else setPreview({board:node,x,y,mask,rect});
  }

  const frame = getFrame(preview?.mask);
  return <section className="frame-palette" aria-label="Add frames"
    onPointerDown={begin} onPointerMove={e => move(e)} onPointerUp={e => move(e,true)}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClick={e => {
      const button = (e.target as Element).closest<HTMLButtonElement>("[data-add-frame]");
      if (button && (!moved.current || !e.detail)) add(button.dataset.addFrame || undefined);
    }}>
    <FrameLibrary adding disabled={full} favorites={favorites} />
    {preview && (preview.rect ? createPortal(
      <span aria-hidden="true" className="slot frame-drop" style={slotStyle(preview.rect,paper.width,paper.height)}>
        <EmptyFrame frame={{rect:preview.rect,mask:preview.mask}} editing />
      </span>,preview.board) :
      <span className="frame-ghost" aria-hidden="true" style={{left:preview.x,top:preview.y}}>
        {frame ? <FrameIcon frame={frame} /> : <span className="mask-rectangle" />}
      </span>)}
  </section>;
}
