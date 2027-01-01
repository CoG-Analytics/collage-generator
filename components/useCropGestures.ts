"use client";

import { useRef, type PointerEvent, type KeyboardEvent } from "react";
import { clamp, placement } from "@/lib/layout";
import type { Crop, FramedPhoto, Rect } from "@/lib/types";

type Point = { x: number; y: number };

// A fast touch drag can start a browser fling that consumes the next tap,
// even with touch-action: none. Only these two drag surfaces own touch moves.
export function captureTouchDrag(element: HTMLElement | null) {
  if (!element) return;
  const preventScroll = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
  };
  element.addEventListener("touchmove", preventScroll, { passive: false });
  return () => element.removeEventListener("touchmove", preventScroll);
}

function distance(points: Map<number, Point>) {
  const [a,b] = [...points.values()];
  return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0;
}

export function useCropGestures(photo: FramedPhoto | undefined, rect: Rect,
  change: (patch: Partial<Crop>, group: string) => void, select?: () => void, finish?: () => void) {
  const points = useRef(new Map<number, Point>());
  const start = useRef<{ point: Point; crop: Crop; distance: number; moving?: boolean } | null>(null);
  const down = (event: PointerEvent<HTMLElement>) => {
    if (!photo || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (points.current.size === 0) select?.();
    const point = { x: event.clientX, y: event.clientY };
    points.current.set(event.pointerId, point);
    start.current = { point, crop: photo.crop, distance: distance(points.current) };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const first = start.current;
    if (!first || !photo || !points.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    points.current.set(event.pointerId, point);
    if (points.current.size > 1 && first.distance) {
      const zoom = clamp(first.crop.zoom * distance(points.current) / first.distance, 1, 5);
      if (zoom !== photo.crop.zoom) change({ zoom }, "pan");
      return;
    }
    // Small pointer movements during a click should only select the photo.
    if (!first.moving && Math.hypot(point.x - first.point.x, point.y - first.point.y) < 4) return;
    first.moving = true;
    const scale = event.currentTarget.getBoundingClientRect().width / rect.width;
    const { travelX, travelY } = placement(photo, rect);
    const x = travelX > 0.01 ? clamp(first.crop.x + (point.x - first.point.x) / scale / travelX, -1, 1) : first.crop.x;
    const y = travelY > 0.01 ? clamp(first.crop.y + (point.y - first.point.y) / scale / travelY, -1, 1) : first.crop.y;
    if (x !== photo.crop.x || y !== photo.crop.y) change({ x, y }, "pan");
  };
  const up = (event: PointerEvent<HTMLElement>) => {
    if (!points.current.delete(event.pointerId) || !photo) return;
    const [point] = points.current.values();
    start.current = point ? { point, crop: photo.crop, distance: 0 } : null;
    if (!point) finish?.();
  };
  const keydown = (event: KeyboardEvent<HTMLElement>) => {
    if (!photo || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    event.stopPropagation();
    select?.();
    const { x, y } = photo.crop;
    const { travelX, travelY } = placement(photo, rect);
    const step = event.shiftKey ? 0.2 : 0.05;
    const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
    const nextX = travelX > 0.01 ? clamp(x + dx, -1, 1) : x;
    const nextY = travelY > 0.01 ? clamp(y + dy, -1, 1) : y;
    if (nextX !== x || nextY !== y) change({ x: nextX, y: nextY }, "keys");
  };
  return {
    ref: photo ? captureTouchDrag : undefined,
    onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up,
    onLostPointerCapture: up, onKeyDown: keydown, onKeyUp: finish
  };
}
