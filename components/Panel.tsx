"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Heart, ImagePlus, Pencil, Plus, ScanSearch, Trash2, X } from "lucide-react";
import { getLayout, layouts } from "@/lib/templates";
import { designFrom, templateFrom } from "@/lib/design";
import { SpacingRows } from "./SpacingRows";
import { type Uses } from "@/lib/photos";
import { isTemplate, LayoutHeart, LayoutPreview, SavedLayouts, UseLayoutSize, type TemplateBook } from "./SavedLayouts";
import type { FrameTemplate, Layout } from "@/lib/types";
import { currentPrint, useCollageStore } from "@/store/useCollageStore";
import { IconButton, Modal, Thumb } from "./Controls";
import { ContextMenu, isMenuKey, menuPosition, type MenuPosition } from "./ContextMenu";
import { PhotoDrag } from "./PhotoDrag";
import { AllUsed, PhotoFilters, usageSummary, UsedMark, usePhotoList } from "./PhotoFilters";

export type PanelView = "Photos" | "Layouts" | "Spacing";
type LayoutTools = { book: TemplateBook; editLayout: (index?: number, blank?: boolean) => void };

export function Diagram({ layout }: { layout: Layout }) {
  return <svg viewBox="0 0 72 48" className="diagram" aria-hidden="true">
    {layout.slots.map((rect, i) => <rect key={i}
      x={rect.x * 72 + 1.4} y={rect.y * 48 + 1.4} width={rect.width * 72 - 2.8}
      height={rect.height * 48 - 2.8} rx={2.4} fill="currentColor" />)}
  </svg>;
}

function LayoutPicker({ close, book, editLayout, choose, filter, setFilter }: LayoutTools & {
  filter: string; setFilter: (filter: string) => void;
  close: () => void; choose: (item: FrameTemplate) => void;
}) {
  const sheet = useCollageStore(currentPrint);
  const changeLayout = useCollageStore(state => state.changeLayout);
  const matches = (item: Layout) => filter === "All" ||
    (filter === "5+" ? item.slots.length >= 5 : item.slots.length === Number(filter));
  const filtered = filter === "Favorites" ? book.favoriteLayouts.filter(item => !isTemplate(item)) : layouts.filter(matches);
  const custom = filter === "Favorites" ? book.favoriteLayouts.filter(isTemplate) :
    filter === "Custom" ? book.templates : book.templates.filter(matches);
  return <Modal title="Layouts" className="layout-dialog" onClose={close} actions={<>
    <button className="primary create-layout" onClick={() => { close(); editLayout(undefined, true); }}>
      <Plus />Create custom
    </button>
    <IconButton label="Close" onClick={close}><X /></IconButton>
  </>}>
    <div className="filters">
      {["All", "2", "3", "4", "5+", "Favorites", "Custom"].map(name =>
        <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>
          {name === "Favorites" ? <><Heart size={16} /><span className="visually-hidden">Favorites</span></> : name}
        </button>)}
    </div>
    <div className="layout-results" key={filter}>
      {!!filtered.length && <div className="layout-catalog">
        {filtered.map(item => <div className="catalog-item" key={item.id}>
          <button title={item.name} aria-label={item.name} aria-pressed={sheet.layout === item.id}
            className="layout-option" onClick={() => { changeLayout(item.id); close(); }}><Diagram layout={item} /></button>
          <LayoutHeart book={book} item={item} />
        </div>)}
      </div>}
      {(filter === "Custom" || !!custom.length) && <SavedLayouts items={custom} book={book} choose={choose} />}
      {filter === "Favorites" && !book.favoriteLayouts.length && <p className="all-used"><Heart />No favorite layouts yet</p>}
    </div>
  </Modal>;
}

function Layouts({ book, editLayout }: LayoutTools) {
  const sheet = useCollageStore(currentPrint);
  const changeLayout = useCollageStore(state => state.changeLayout);
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState("All");
  const apply = useCollageStore(state => state.applyTemplate);
  const [sizeChoice, setSizeChoice] = useState<FrameTemplate>();
  const choose = (item: FrameTemplate) => {
    if (item.width === sheet.width && item.height === sheet.height) {
      apply(item);
      setAll(false);
    } else setSizeChoice(item);
  };
  const last = sheet.custom;
  const saved = book.templates.find(item => item.id === last?.id);
  const special = last && last.id === sheet.layout ?
    templateFrom(sheet, designFrom(sheet), saved?.name ?? last.name, last.id) : saved ?? last ?? book.templates[0];
  const current = special?.id === sheet.layout ? special : getLayout(sheet.layout);
  const choices = new Map<string,Layout>();
  for (const item of [...book.favoriteLayouts, ...layouts]) choices.set(item.id,item);
  const visible = [...choices.values()].slice(0,8);
  if (special && !visible.some(item => item.id === special.id)) visible[7] = special;
  const selected = visible.findIndex(item => item.id === current.id);
  const fallback = visible.at(-1)?.id === special?.id ? 6 : 7;
  visible[selected < 0 ? fallback : selected] = current;
  return <>
    <section className="layouts-panel">
      <div className="section-title">
        <h2>Layout</h2>
        <LayoutHeart book={book} item={current} current />
        <button className="edit-layout" aria-label="Edit layout" onClick={() => editLayout()}><Pencil />Edit</button>
        <button className="all-layouts" onClick={() => setAll(true)}>View all <ChevronRight size={15} /></button>
      </div>
      <div className="layout-palette">
        {visible.map(item =>
          <button title={item.name} aria-label={item.name} key={item.id}
            className="layout-option" aria-pressed={sheet.layout === item.id}
            onClick={() => {
              if (!isTemplate(item)) changeLayout(item.id);
              else if (sheet.layout === item.id) editLayout();
              else choose(item);
            }}>
            {isTemplate(item) ? <LayoutPreview template={item} /> : <Diagram layout={item} />}
          </button>)}
      </div>
    </section>
    {all && <LayoutPicker filter={filter} setFilter={setFilter} close={() => setAll(false)}
      book={book} editLayout={editLayout} choose={choose} />}
    {sizeChoice && <UseLayoutSize item={sizeChoice} close={() => setSizeChoice(undefined)} apply={savedSize => {
      apply(sizeChoice, undefined, savedSize); setSizeChoice(undefined); setAll(false);
    }} />}
  </>;
}

const colors = ["#ffffff","#f5eadb","#f9c6bc","#efd98f","#a8c8b7","#a7c9eb","#bcb0e7","#242321"];

function Spacing() {
  const { editPrint, finishEdit } = useCollageStore();
  const sheet = useCollageStore(currentPrint);
  const [showColors, setShowColors] = useState(false);
  return <section className="spacing-panel">
    <div className="section-title">
      <h2>Spacing</h2>
      <button aria-label="Background color" title="Background color"
        className="background-color" onClick={() => setShowColors(true)}>
        <span style={{backgroundColor: sheet.background}} />Color
      </button>
    </div>
    <SpacingRows sheet={sheet} done={finishEdit} change={(field, value, group) =>
      editPrint({ [field]: value }, { group: group ? field : undefined })} />
    {showColors && <Modal title="Background color" onClose={() => setShowColors(false)} className="color-dialog">
      <div className="swatches">
        {colors.map((color, i) => <button key={color}
          aria-label={["White","Ivory","Peach","Yellow","Sage","Blue","Lilac","Black"][i]}
          style={{ backgroundColor: color, color: i === 7 ? "white" : "" }}
          onClick={() => editPrint({ background: color })} aria-pressed={color === sheet.background}>
          {color === sheet.background && <Check size={18} />}
        </button>)}
      </div>
      <div className="modal-footer">
        <label className="custom-color"><input type="color" value={sheet.background}
          onChange={event => editPrint({ background: event.target.value }, { group: "color" })}
          onBlur={finishEdit} /> Custom color</label>
        <button className="primary" onClick={() => setShowColors(false)}>Done</button>
      </div>
    </Modal>}
  </section>;
}

export function Panel({ view, add, uses, arrival, book, editLayout }: LayoutTools & {
  view: PanelView; add: () => void; uses: Uses; arrival?: { count: number };
}) {
  const { project, page, selected, mode, setMode, removeSource, unusedOnly } = useCollageStore();
  const sources = usePhotoList(uses);
  const grid = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    // On phones the panel scrolls instead of the grid.
    panel.current?.scrollTo({ top: 0 });
  }, [unusedOnly]);
  useEffect(() => {
    // Reveal the beginning of a new batch without moving the print. Filtering,
    // undoing or placing photos should never jump the library to the end.
    const list = grid.current;
    if (arrival && list) list.children[list.children.length - arrival.count]?.scrollIntoView({ block: "nearest" });
  }, [arrival]);
  const draggedSource = useContext(PhotoDrag)!;
  const [menu, setMenu] = useState<{ sourceId: string; position: MenuPosition }>();
  const inspecting = mode?.kind === "uses" ? mode.sourceId : null;
  const active = menu?.sourceId ?? (mode && mode.kind !== "swap" ? mode.sourceId :
    selected !== null ? project.prints[page].photos[selected]?.source.id : null);
  const inspect = (sourceId: string) => setMode(inspecting === sourceId ? null : { kind: "uses", sourceId });
  return <aside className="panel" data-view={view} ref={panel}>
    <section className="photos-panel">
      <div className="photos-header">
        <div className="section-title">
          <h2>Photos</h2>
          <button className="add-photos" onClick={add}><Plus /> Add photos</button>
        </div>
        {project.sources.length > 0 && <PhotoFilters uses={uses} autofill />}
      </div>
      {!project.sources.length ? <button className="drop-area" onClick={add}><ImagePlus />Drop photos here</button>
        : !sources.length ? <AllUsed /> : <div className="photo-grid" ref={grid} key={String(unusedOnly)}>
        {sources.map((source, index) => {
          const count = uses.get(source.id)?.length ?? 0;
          const summary = usageSummary(count);
          return <div className="photo-tile" key={source.id} data-active={active === source.id}
            onDragStart={event => {
              draggedSource.current = source.id;
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData("application/x-cog-design-studio-source", source.id);
            }}
            onDragEnd={() => { draggedSource.current = null; }}
            onContextMenu={event => setMenu({ sourceId: source.id, position: menuPosition(event) })}
            onKeyDown={event => {
              if (isMenuKey(event)) setMenu({ sourceId: source.id, position: menuPosition(event) });
              if (!event.key.startsWith("Arrow")) return;
              event.stopPropagation();
              event.preventDefault();
              const grid = event.currentTarget.parentElement!;
              const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
              const step = event.key === "ArrowDown" ? columns : event.key === "ArrowUp" ? -columns :
                event.key === "ArrowLeft" ? -1 : 1;
              const next = index + step;
              grid.children[next]?.querySelector<HTMLButtonElement>(".thumb")?.focus();
              if (inspecting && sources[next]) setMode({ kind: "uses", sourceId: sources[next].id });
            }}>
            <button className="thumb" title={source.name + " · " + summary}
              aria-label={"Select photo " + (index + 1)} aria-description={source.name + ". " + summary}
              draggable aria-pressed={active === source.id} onClick={() => inspect(source.id)}>
              <Thumb source={source.thumbnail} />
              {count === 1 && <UsedMark count={count} />}
            </button>
            {count > 1 && <button className="usage-badge" draggable aria-pressed={inspecting === source.id}
              aria-label={"Show " + count + " uses of " + source.name} title={summary + " · Show frames"}
              onClick={() => inspect(source.id)}>×{count}</button>}
            {count === 0 && <IconButton className="remove-thumb" label={"Remove " + source.name + " from library"}
              onClick={() => removeSource(source.id)}><X /></IconButton>}
          </div>;
        })}
      </div>}
      {menu && <ContextMenu label="Library photo" position={menu.position} close={() => setMenu(undefined)}>
        <button role="menuitem" onClick={() => setMode({ kind: "place", sourceId: menu.sourceId })}>
          <ImagePlus /> Place on print
        </button>
        {uses.has(menu.sourceId) ?
          <button role="menuitem" onClick={() => setMode({ kind: "uses", sourceId: menu.sourceId })}>
            <ScanSearch /> Show uses
          </button> :
          <button role="menuitem" className="danger" onClick={() => removeSource(menu.sourceId)}>
            <Trash2 /> Remove from library
          </button>}
      </ContextMenu>}
    </section>
    <Layouts book={book} editLayout={editLayout} />
    <Spacing />
  </aside>;
}
