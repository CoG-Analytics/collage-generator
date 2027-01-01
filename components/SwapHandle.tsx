"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { GripHorizontal } from "lucide-react";
import { useCollageStore } from "@/store/useCollageStore";
import type { LibraryPhoto } from "@/lib/types";
import { Thumb } from "./Controls";
import { captureTouchDrag } from "./useCropGestures";

type Point = { x: number; y: number };

// Pointer capture keeps touch, pen and mouse drags on the same handle. Only
// an occupied slot on the same piece of paper can accept a swap.
function destination(event: PointerEvent, index: number) {
  const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-photo]");
  if (!hit || hit.closest(".paper") !== event.currentTarget.closest(".paper")) return null;
  const to = Number(hit.dataset.photo);
  return to === index ? null : to;
}

export function SwapHandle({ index, source, setTarget }: {
  index: number; source: LibraryPhoto; setTarget: (index: number | null) => void;
}) {
  const start = useRef<(Point & { id: number }) | null>(null);
  const moved = useRef(false);
  const [position, setPosition] = useState<Point>();
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !start.current) return;
      start.current = null;
      moved.current = true;
      setPosition(undefined);
      setTarget(null);
    };
    window.addEventListener("keydown", cancel);
    return () => {
      window.removeEventListener("keydown", cancel);
      if (start.current) setTarget(null);
    };
  }, [setTarget]);

  const end = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerId !== start.current?.id) return;
    start.current = null;
    setPosition(undefined);
    setTarget(null);
    if (event.type !== "pointerup" || !moved.current) return;
    const to = destination(event, index);
    if (to !== null) useCollageStore.getState().swap(index, to);
  };
  return <>
    <button className="swap-handle" ref={captureTouchDrag} aria-label="Drag to swap photos" title="Drag to swap photos"
      onPointerDown={event => {
        if (event.button !== 0 || start.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        useCollageStore.getState().select(index);
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        moved.current = false;
      }}
      onPointerMove={event => {
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        if (!moved.current && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 5) return;
        moved.current = true;
        setPosition({ x: event.clientX, y: event.clientY });
        setTarget(destination(event, index));
      }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onClick={event => {
        if (event.detail === 0 || !moved.current) {
          const state = useCollageStore.getState();
          state.select(index);
          state.setMode({ kind: "swap" });
        }
      }}>
      <GripHorizontal />
    </button>
    {position && createPortal(<span className="swap-ghost" aria-hidden="true"
      style={{ left: position.x, top: position.y }}><Thumb source={source.thumbnail} /></span>, document.body)}
  </>;
}
