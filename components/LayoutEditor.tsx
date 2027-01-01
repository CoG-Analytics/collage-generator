"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, Copy, Grid2X2, Pencil,
  Redo2, RotateCw, Shapes, Trash2, Undo2, Ungroup, X } from "lucide-react";
import { measure } from "@/lib/adjust";
import { DPI, makeId } from "@/lib/constants";
import { blankDesign, cellCount, changeLayer, changeMask, designFrom, designGeometry, draftSettings,
  duplicateObject, frameLimit, gridDesign, gridFrame, gridLimits, minimumSize, newSlot, objectIndex, positionedFrame,
  printableArea, removeSlot, rotateObject, templateFrom, toSlot, ungroup, type Design, type DraftSlot } from "@/lib/design";
import { layerNeighbors, printGeometry } from "@/lib/layout";
import type { Rect } from "@/lib/types";
import { currentPrint, useCollageStore } from "@/store/useCollageStore";
import { IconButton, Modal } from "./Controls";
import { ContextMenu, type MenuPosition } from "./ContextMenu";
import { LayoutCanvas } from "./LayoutCanvas";
import { FramePalette } from "./FramePalette";
import { useFrameFavorites } from "./FrameLibrary";
import { FrameButton, FrameSelect, Measurements, ChangeFrame, GridChoice, GridCounts } from "./LayoutControls";
import { nextLayoutName, type TemplateBook } from "./SavedLayouts";
import { SpacingRows } from "./SpacingRows";

type Selection = number | null;
interface Step { draft: Design; selected: Selection }
interface History { past: Step[]; active: Step; future: Step[]; group?: string }
type Dialog = "frame" | "grid" | null;

function start(draft: Design, selected: Selection): History {
  return { past: [], active: { draft, selected }, future: [] };
}

export function LayoutEditor({ index, blank, book, close, onSaveError }: {
  index?: number; blank?: boolean; book: TemplateBook; close: () => void; onSaveError: () => void;
}) {
  const sheet = useCollageStore(currentPrint);
  const { selected: position, applyTemplate } = useCollageStore();
  const board = useRef<HTMLDivElement>(null);
  const library = useFrameFavorites();
  const [history, setHistory] = useState(() => {
    const initial = designFrom(sheet);
    const object = objectIndex(initial.slots,index ?? position ?? 0);
    return start(blank ? blankDesign(initial) : initial, blank || object < 0 ? null : object);
  });
  const { active, past, future } = history;
  const [preview,setPreview] = useState<Design | null>(null);
  const [dialog,setDialog] = useState<Dialog>(null);
  const [identity] = useState(() => {
    const original = !blank && sheet.custom?.id === sheet.layout ? sheet.custom : undefined;
    const saved = book.templates.find(item => item.id === original?.id);
    return { id: saved?.id ?? makeId(), name: saved?.name ?? nextLayoutName(book.templates),
      unsaved: !saved };
  });
  const [name, setName] = useState(identity.name);
  const title = useRef<HTMLInputElement>(null);
  const beforeEdit = useRef(identity.name);
  const changed = !!past.length || name.trim() !== identity.name;
  const [menu,setMenu] = useState<MenuPosition>();
  const [locked,setLocked] = useState(false);
  const draft = preview ?? active.draft;
  const { selected } = active;
  const { slots } = draft;
  const {settings,paper,parts,visible} = designGeometry(sheet,draft);
  const area = printableArea(paper);
  const count = slots.length;
  const selectedFrame = selected === null ? undefined : slots[selected];
  const grid = selectedFrame?.grid;
  const subject = grid ? "grid" : "frame";
  const rect = selected === null ? undefined : visible.rects[selected];
  const { behind, ahead } = selected === null ? {} : layerNeighbors(slots,visible.rects,selected);
  const overlaps = behind !== undefined || ahead !== undefined;
  const remaining = frameLimit - parts.flat().length;
  const limits = rect && gridLimits(rect,paper.gap);
  const maxCount = remaining + (selectedFrame ? cellCount(selectedFrame) : 0);
  const canGrid = !selectedFrame || (!!limits && limits.columns*limits.rows > 1 && (!!grid || remaining > 0));
  const canDuplicate = !!selectedFrame && remaining >= cellCount(selectedFrame);
  const canRotate = !grid || !!limits && grid.rows <= limits.columns && grid.columns <= limits.rows;
  const select = (selected: Selection) => setHistory(s =>
    s.active.selected === selected ? s : {...s, group:undefined, active:{...s.active,selected}});
  const change = (next: Design, selection: Selection = selected, group?: string) => {
    const resolved = printGeometry(draftSettings(sheet,next));
    const normalized = { ...next, gap: resolved.gap * 100 / DPI, border: resolved.border * 100 / DPI };
    setHistory(s => ({
      past: group && s.group === group ? s.past : [...s.past.slice(-49),s.active],
      active:{draft:normalized,selected:selection}, future:[], group
    }));
  };
  const undo = () => setHistory(s => s.past.length ? {
    active:s.past.at(-1)!, past:s.past.slice(0,-1), future:[...s.future,s.active]
  } : s);
  const redo = () => setHistory(s => s.future.length ? {
    active:s.future.at(-1)!, past:[...s.past,s.active], future:s.future.slice(0,-1)
  } : s);
  const update = (patch: Partial<DraftSlot>, group?: string) => {
    if (selected === null) return;
    const next = slots.slice();
    next[selected] = {...next[selected], ...patch};
    change({...draft, slots:next}, selected, group);
  };
  const setField = (field: keyof Rect, value: number, group?: string) => {
    if (!rect || !selectedFrame) return;
    const next = measure(rect,field,value,area,locked,minimumSize(selectedFrame,paper.gap));
    if (next.x !== rect.x || next.y !== rect.y || next.width !== rect.width || next.height !== rect.height)
      update(positionedFrame(selectedFrame,toSlot(next,paper),field === "width" || field === "height"), group);
  };
  const setMask = (mask?: string) => {
    if (!selectedFrame) return;
    const next = changeMask(selectedFrame,mask);
    if (next !== selectedFrame) update(next);
  };
  const turn = () => {
    if (selectedFrame) update(rotateObject(selectedFrame));
  };
  const add = (mask?: string, rect?: Rect) => {
    if (remaining < 1) return;
    const slot = { ...(rect ? toSlot(rect,paper) : newSlot(visible)), mask, layer:count };
    change({...draft, slots:[...slots,slot]}, count);
  };
  const duplicate = () => {
    if (selected === null || !selectedFrame || !canDuplicate) return;
    const slot = duplicateObject(selectedFrame,newSlot(visible,selected),count);
    change({...draft, slots:[...slots,slot]}, count);
  };
  const release = () => {
    if (grid && selected !== null) change(ungroup(draft,selected));
  };
  const remove = () => {
    if (selected === null) return;
    change({...draft,slots:removeSlot(slots, selected)},count>1 ? Math.min(count-2,selected) : null);
  };
  const layerTo = (layer?: number) => {
    if (selected === null || layer === undefined) return;
    const next = changeLayer(slots,selected,layer);
    if (next !== slots) change({...draft,slots:next});
  };
  const resizeGrid = (columns: number, rows: number) => {
    if (selected === null) return;
    const next = gridFrame(draft,selected,columns,rows,paper);
    if (next !== draft) change(next);
  };
  const chooseGrid = (columns: number, rows: number, whole: boolean) => {
    if (whole) change(gridDesign(draft,columns,rows),0);
    else resizeGrid(columns,rows);
    setDialog(null);
  };
  const save = () => {
    if (!count || preview) return;
    const label = name.trim() || identity.name;
    if (book.templates.some(t => t.id !== identity.id && t.name.toLowerCase() === label.toLowerCase())) {
      title.current?.setCustomValidity("This name is already in use.");
      title.current?.reportValidity();
      title.current?.select();
      return;
    }
    if (changed || blank || identity.unsaved) {
      const template = templateFrom(sheet, draft, label, identity.id);
      if (!book.write(template.id,template)) onSaveError();
      applyTemplate(template, draft);
    }
    close();
  };
  const showMenu = (i: number, position: MenuPosition) => { select(i); setMenu(position); };
  const finishGroup = () => setHistory(s => s.group ? {...s,group:undefined} : s);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.defaultPrevented || dialog || menu || target.closest("input,select,textarea") || preview) return;
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case "z": e.preventDefault(); if (e.shiftKey) redo(); else undo(); break;
          case "y": e.preventDefault(); redo(); break;
          case "d": e.preventDefault(); duplicate(); break;
        }
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault(); remove();
      } else if (e.key.startsWith("Arrow") && rect) {
        const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
        const direction = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
        const field = horizontal ? "x" : "y";
        e.preventDefault();
        setField(field,rect[field]+direction*(e.shiftKey ? 30 : 3),"nudge");
      }
    };
    window.addEventListener("keydown",key);
    window.addEventListener("keyup",finishGroup);
    return () => {
      window.removeEventListener("keydown",key);
      window.removeEventListener("keyup",finishGroup);
    };
  });

  return <Modal title="Edit layout" className="layout-studio" closeOnBackdrop={!changed} onClose={close}
    heading={<label className="layout-name">
      <span aria-hidden="true">{name || identity.name}</span>
      <input ref={title} size={1} type="text" aria-label="Layout name" maxLength={60} value={name}
        onFocus={e => { beforeEdit.current = name; e.target.select(); }}
        onChange={e => { e.target.setCustomValidity(""); setName(e.target.value); }}
        onBlur={e => setName(e.target.value.trim() || identity.name)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.blur();
          if (e.key === "Escape") { e.currentTarget.setCustomValidity(""); setName(beforeEdit.current); }
        }} />
      <Pencil aria-hidden="true" />
    </label>} actions={<>
    <span className="paper-size">{sheet.width} × {sheet.height} in</span>
    <div className="draft-history">
      <IconButton label="Undo" disabled={!past.length || !!preview} onClick={undo}><Undo2 /></IconButton>
      <IconButton label="Redo" disabled={!future.length || !!preview} onClick={redo}><Redo2 /></IconButton>
    </div>
    <button className="cancel-design" aria-label="Cancel" onClick={close}><X /><span>Cancel</span></button>
    <button className="primary apply-design" disabled={!count || !!preview} onClick={save}>Done</button>
  </>}>
    <div className="design-workarea">
      <aside className="frame-inspector" aria-label="Layout settings">
        <FramePalette board={board} paper={visible} full={remaining <= 0} add={add} favorites={library.favorites} />
        {selected !== null && selectedFrame && rect ? <>
          <section className="frame-properties">
            <div className="inspector-heading">
              <FrameSelect slots={slots} index={selected} select={select} />
              {grid && <button className="release-grid" onClick={release}><Ungroup />Separate frames</button>}
            </div>
            {grid && limits && <GridCounts grid={grid} limits={limits} maxCount={maxCount} change={resizeGrid} />}
            <Measurements rect={rect} locked={locked} toggle={() => setLocked(!locked)} set={setField} />
          </section>
          {overlaps && <section className="frame-order">
            <button disabled={behind === undefined} onClick={() => layerTo(behind)}><ArrowDownToLine />Send backward</button>
            <button disabled={ahead === undefined} onClick={() => layerTo(ahead)}><ArrowUpToLine />Bring forward</button>
          </section>}
        </> : count > 0 && <section className="frame-count">
          <button className="secondary" onClick={() => select(0)}>Select frame</button>
        </section>}
        <section className="spacing-panel">
          <h3>Spacing</h3>
          <SpacingRows sheet={settings} change={(field,value,group) =>
            change({...draft,[field]:value},selected,group ? field : undefined)} done={finishGroup} />
        </section>
      </aside>
      <div className="design-main">
        <div className="toolbar design-tools" role="group" aria-label="Layout tools">
          <button data-initial-focus disabled={!canGrid} onClick={() => setDialog("grid")}>
            <Grid2X2 />Grid<ChevronDown className="chevron" />
          </button>
          {selectedFrame && <>
            <i />
            <FrameButton slot={selectedFrame} change={() => setDialog("frame")} />
            <i />
            <IconButton label={"Rotate " + subject} disabled={!canRotate} onClick={turn}><RotateCw /></IconButton>
            <IconButton label={"Duplicate " + subject} disabled={!canDuplicate} onClick={duplicate}><Copy /></IconButton>
            <IconButton label={"Delete " + subject} onClick={remove}><Trash2 /></IconButton>
          </>}
        </div>
        <LayoutCanvas board={board} parts={parts} draft={draft} paper={paper} selected={selected} select={select}
          locked={locked} visible={visible} preview={setPreview} commit={change} showMenu={showMenu} />
      </div>
    </div>
    {menu && <ContextMenu position={menu} label="Frame actions" close={() => setMenu(undefined)}>
      <button role="menuitem" onClick={() => setDialog("frame")}><Shapes />{grid ? "Change frames" : "Change frame"}</button>
      <button role="menuitem" disabled={!canRotate} onClick={turn}><RotateCw />Rotate {subject}</button>
      <button role="menuitem" disabled={!canGrid} onClick={() => setDialog("grid")}><Grid2X2 />Grid</button>
      {grid && <button role="menuitem" onClick={release}><Ungroup />Separate frames</button>}
      <button role="menuitem" disabled={!canDuplicate} onClick={duplicate}><Copy />Duplicate {subject}</button>
      {behind !== undefined && <button role="menuitem" onClick={() => layerTo(behind)}><ArrowDownToLine />Send backward</button>}
      {ahead !== undefined && <button role="menuitem" onClick={() => layerTo(ahead)}><ArrowUpToLine />Bring forward</button>}
      <button className="danger" role="menuitem" onClick={remove}><Trash2 />Delete {subject}</button>
    </ContextMenu>}
    {dialog === "frame" && selectedFrame && <ChangeFrame frame={selectedFrame}
      library={library} change={setMask} close={() => setDialog(null)} />}
    {dialog === "grid" && <GridChoice frame={selectedFrame} limits={limits}
      maxCount={maxCount} change={chooseGrid}
      blank={count ? () => { change(blankDesign(draft),null); setDialog(null); } : undefined}
      close={() => setDialog(null)} />}
  </Modal>;
}
