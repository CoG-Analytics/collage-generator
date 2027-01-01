"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { X } from "lucide-react";
import { assetUrl } from "@/lib/constants";

export function IconButton({ label, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={"icon-button " + className} title={label} aria-label={label} {...props} />;
}

export function Modal({ title, onClose, children, className = "", locked = false, closeOnBackdrop = true, heading, actions }: {
  heading?: ReactNode; actions?: ReactNode;
  title: string; onClose: () => void; children: ReactNode; className?: string; locked?: boolean; closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close before React detaches the dialog so native focus returns to its trigger.
  useLayoutEffect(() => {
    const node = ref.current!;
    const initial = node.querySelector<HTMLElement>("[data-initial-focus]");
    // Set the native target before opening to avoid briefly focusing text inputs on touch screens.
    initial?.setAttribute("autofocus", "");
    node.showModal();
    initial?.focus({ preventScroll: true });
    return () => node.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className={"modal " + className} onCancel={event => {
      // React bubbles cancel through nested dialogs. Escape dismisses just the top one.
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      event.preventDefault();
      if (!locked) onClose();
    }} onClick={event => {
      if (event.target === event.currentTarget && !locked && closeOnBackdrop) onClose();
    }}>
      <div className="modal-body">
        <div className="modal-header">
          {heading ?? <h2>{title}</h2>}
          {actions ?? (!locked && <IconButton label="Close" onClick={onClose}><X /></IconButton>)}
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function usePhotoUrl(source?: string | Blob) {
  const [asset, setAsset] = useState<{ source: Blob; url: string }>();
  useEffect(() => {
    if (!source || typeof source === "string") return;
    const url = URL.createObjectURL(source);
    setAsset({ source, url });
    return () => URL.revokeObjectURL(url);
  }, [source]);

  return typeof source === "string" ? assetUrl(source) : source && asset?.source === source ? asset.url : undefined;
}

export function Thumb({ source, alt = "" }: { source?: string | Blob; alt?: string }) {
  const url = usePhotoUrl(source);
  return url ? <img alt={alt} src={url} draggable={false} loading="lazy" /> : null;
}

export function Range({ label, min, max, value, change, done, step = 1 }: {
  label: string; min: number; max: number; value: number; change: (n: number) => void; done?: () => void; step?: number;
}) {
  return (
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      style={{ backgroundSize: 100 * (value - min) / (max - min || 1) + "% 100%" }}
      onChange={event => change(event.currentTarget.valueAsNumber)}
      onPointerUp={done} onPointerCancel={done} onKeyUp={done} onBlur={done} />
  );
}
