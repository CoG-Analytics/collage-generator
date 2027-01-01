"use client";
import { useState } from "react";
import { maxGap } from "@/lib/layout";
import { layoutFor } from "@/lib/templates";
import type { LayoutSettings } from "@/lib/types";
import { Range } from "./Controls";

function Inches({ name, value, max, change }: { name: string; value: number; max: number; change: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const label = name + " in inches";
  return <label className="spacing-value" title={label}>
    <input aria-label={label} inputMode="decimal" value={text ?? value / 100}
      onChange={event => setText(event.target.value)}
      onFocus={event => event.target.select()}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.value = String(value / 100);
          event.currentTarget.blur();
        }
      }}
      onBlur={event => {
        const inches = Number(event.target.value.replace(",", "."));
        const next = Math.max(0, Math.min(max, Math.round(inches * 100)));
        if (Number.isFinite(next) && next !== value) change(next);
        setText(null);
      }} />
    <span aria-hidden>″</span>
  </label>;
}

export function SpacingRows({ sheet, change, done }: {
  sheet: LayoutSettings; change: (field: "gap" | "border", value: number, group: boolean) => void; done: () => void;
}) {
  return (["gap", "border"] as const).map(field => {
      const name = field === "gap" ? "Gap" : "Border";
      const max = field === "gap" ? maxGap(sheet) : Math.min(40, Math.floor(Math.min(sheet.width,sheet.height) * 25));
      const value = Math.min(sheet[field], max);
      return <fieldset className="spacing-row" key={field} disabled={field === "gap" && (!max || layoutFor(sheet).slots.length <= 1)}>
        <span>{name}</span>
        <Range label={name} min={0} max={max} value={value}
          change={val => change(field, val, true)} done={done} />
        <Inches name={name} value={value} max={max} change={val => change(field, val, false)} />
      </fieldset>;
    });
}
