"use client";

import { useLayoutEffect, useRef, type MouseEvent, type KeyboardEvent, type ReactNode } from "react";

export type MenuPosition = { x: number; y: number; alignEnd?: boolean; above?: number };

export function menuPosition(event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) {
  event.preventDefault();
  const trigger = (event.target as Element).closest("button") ?? event.currentTarget;
  trigger.focus({ preventScroll: true });
  if ("clientX" in event && (event.clientX || event.clientY)) return { x: event.clientX, y: event.clientY };
  const rect = trigger.getBoundingClientRect();
  return { x: rect.left + 8, y: rect.bottom };
}

export const isMenuKey = (event: KeyboardEvent) =>
  event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

export function ContextMenu({ position, label, close, children }: {
  position: MenuPosition; label: string; close: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    const align = () => {
      const x = position.alignEnd ? position.x - node.offsetWidth : position.x;
      const bottom = window.innerHeight - node.offsetHeight - 8;
      const y = position.above !== undefined && position.y > bottom ? position.above - node.offsetHeight : position.y;
      node.style.left = Math.max(8, Math.min(x, window.innerWidth - node.offsetWidth - 8)) + "px";
      node.style.top = Math.max(8, Math.min(y, bottom)) + "px";
    };
    align();
    window.addEventListener("resize", align);
    return () => {
      window.removeEventListener("resize", align);
      node.close();
    };
  }, [position]);
  return <dialog ref={ref} className="context-menu" aria-label={label}
    onCancel={event => { event.stopPropagation(); event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    onContextMenu={event => { event.preventDefault(); close(); }}
    onKeyDown={event => {
      if (event.key === "Tab") { close(); return; }
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 :
        (current + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    }}>
    <div className="menu-list" role="menu" aria-label={label} onClick={event => {
      if ((event.target as HTMLElement).closest("button")) close();
    }}>{children}</div>
  </dialog>;
}
