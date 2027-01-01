"use client";

import { useState } from "react";
import { Check, ChevronDown, FilePlus2, LayoutGrid, WandSparkles } from "lucide-react";
import { fillPlan, unusedPhotos, type Uses } from "@/lib/photos";
import { currentPrint, useCollageStore } from "@/store/useCollageStore";
import { ContextMenu, type MenuPosition } from "./ContextMenu";

export function usePhotoList(uses: Uses) {
  const project = useCollageStore(state => state.project);
  const unusedOnly = useCollageStore(state => state.unusedOnly);
  return unusedOnly ? unusedPhotos(project, uses) : project.sources;
}

export function PhotoFilters({ uses, autofill = false }: { uses: Uses; autofill?: boolean }) {
  const { project, mode, setMode, unusedOnly, filterPhotos } = useCollageStore();
  const total = project.sources.length;
  const unused = total - uses.size;
  const filter = (value: boolean) => {
    filterPhotos(value);
    if (value && mode?.kind === "uses" && uses.has(mode.sourceId)) setMode(null);
  };
  return <div className="photo-filters">
    <div className="photo-segments" role="group" aria-label="Filter photos">
      <button aria-pressed={!unusedOnly}
        onClick={() => filter(false)}>All <span>{total}</span></button>
      <button aria-pressed={unusedOnly}
        onClick={() => filter(true)}>Unused <span>{unused}</span></button>
    </div>
    {autofill && <Autofill unused={unused} />}
  </div>;
}

export function AllUsed() {
  return <div className="all-used" role="status"><Check />All photos used</div>;
}

export function usageSummary(count: number) {
  return count === 1 ? "Used once" : count ? "Used " + count + " times" : "Not used";
}

export function UsedMark({ count }: { count: number }) {
  if (!count) return null;
  return count === 1 ? <span className="used-mark" aria-hidden="true"><Check /></span> :
    <span className="usage-badge" aria-hidden="true">×{count}</span>;
}

function Autofill({ unused }: { unused: number }) {
  const sheet = useCollageStore(currentPrint);
  const fill = useCollageStore(state => state.autofill);
  const [menu, setMenu] = useState<MenuPosition>();
  const { here, extra } = fillPlan(sheet, unused);
  const printCount = extra + (extra === 1 ? " print" : " prints");
  const photoCount = (count: number) => count + (count === 1 ? " unused photo" : " unused photos");
  return <>
    <button className="autofill" disabled={!unused} title={unused ? "Fill empty frames with unused photos" : "No unused photos"}
      aria-haspopup={extra ? "menu" : undefined} aria-expanded={extra ? !!menu : undefined}
      onClick={event => {
        if (!extra) return fill("current");
        event.currentTarget.focus({ preventScroll: true });
        const rect = event.currentTarget.getBoundingClientRect();
        setMenu({ x: rect.right, y: rect.bottom + 4, alignEnd: true, above: rect.top - 4 });
      }}>
      <WandSparkles />Autofill{extra > 0 && <ChevronDown className="chevron" />}
    </button>
    {menu && <ContextMenu position={menu} label="Autofill" close={() => setMenu(undefined)}>
      {here > 0 && <button role="menuitem" className="fill-option" onClick={() => fill("current")}>
        <LayoutGrid /><span>Fill this print<small>{photoCount(here)}</small></span>
      </button>}
      <button role="menuitem" className="fill-option" onClick={() => fill("extend")}>
        <FilePlus2 /><span>{here ? "Fill & add " : "Add "}{printCount}<small>{photoCount(unused)}</small></span>
      </button>
    </ContextMenu>}
  </>;
}
