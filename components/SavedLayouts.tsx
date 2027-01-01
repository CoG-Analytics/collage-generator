"use client";
import { useEffect, useState } from "react";
import { Bookmark, Check, Heart, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { framePath } from "@/lib/frames";
import { frameLimit } from "@/lib/design";
import { layerOrder, maskGeometry, printGeometry } from "@/lib/layout";
import { getLayout } from "@/lib/templates";
import type { FrameTemplate, Layout } from "@/lib/types";
import { currentPrint, useCollageStore } from "@/store/useCollageStore";
import { ContextMenu, isMenuKey, menuPosition, type MenuPosition } from "./ContextMenu";
import { IconButton, Modal } from "./Controls";

const key = "cog-studio-layouts-v1";
const favoriteKey = "snapstitch-favorites"; // Keep existing favorites, including legacy grid IDs.

function validLayout(item: FrameTemplate) {
  const validSize = (n: number) => Number.isFinite(n) && n >= 1 && n <= 12;
  return item && typeof item.id === "string" && typeof item.name === "string" &&
    validSize(item.width) && validSize(item.height) && Number.isFinite(item.border) && Number.isFinite(item.gap) &&
    Array.isArray(item.slots) && item.slots.length > 0 && item.slots.length <= frameLimit &&
    item.slots.every(r => r && [r.x,r.y,r.width,r.height].every(Number.isFinite) &&
      r.width > 0 && r.height > 0 && r.x >= 0 && r.y >= 0 &&
      r.x + r.width <= 1.000001 && r.y + r.height <= 1.000001);
}

function load(): FrameTemplate[] {
  const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
  return Array.isArray(raw) ? raw.filter(validLayout) : [];
}

export function isTemplate(item: Layout): item is FrameTemplate {
  return "width" in item;
}

export function useTemplates(report: (message: string) => void) {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [templates, setTemplates] = useState<FrameTemplate[]>([]);
  useEffect(() => {
    const refresh = (event?: StorageEvent) => {
      if (event?.key && event.key !== key && event.key !== favoriteKey) return;
      try {
        setTemplates(load());
        const saved: unknown = JSON.parse(localStorage.getItem(favoriteKey) ?? "[]");
        if (Array.isArray(saved)) setFavorites([...new Set(saved.filter(id => typeof id === "string"))]);
      } catch { /* Editing still works without storage. */ }
    };
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  const favoriteLayouts = favorites.flatMap<Layout>(id => {
    const item = templates.find(template => template.id === id) ?? getLayout(id);
    // A removed layout must never appear as the default preset.
    return item.id === id ? [item] : [];
  });
  const saveFavorites = (next: string[]) => {
    setFavorites(next);
    try { localStorage.setItem(favoriteKey, JSON.stringify(next)); }
    catch { report("Favorites won’t be saved on this device."); }
  };
  const write = (id: string, item?: FrameTemplate) => {
    try {
      const next = load().filter(layout => layout.id !== id);
      if (item) next.unshift(item);
      localStorage.setItem(key, JSON.stringify(next));
      setTemplates(next);
      if (!item && favorites.includes(id)) saveFavorites(favorites.filter(value => value !== id));
      return true;
    } catch { return false; }
  };
  const toggleFavorite = (item: Layout) => {
    if (favorites.includes(item.id)) {
      saveFavorites(favorites.filter(id => id !== item.id));
      return;
    }
    // Older projects may contain a custom layout saved only on a print.
    if (isTemplate(item) && !templates.some(t => t.id === item.id)) {
      const taken = templates.some(t => t.name.toLowerCase() === item.name.toLowerCase());
      const name = taken || item.name === "Custom layout" ? nextLayoutName(templates) : item.name;
      if (!write(item.id, { ...item, name })) {
        report("Couldn’t save this layout on this device.");
        return;
      }
    }
    saveFavorites([item.id, ...favorites]);
  };
  return { templates, favorites, favoriteLayouts, toggleFavorite, write };
}

export type TemplateBook = ReturnType<typeof useTemplates>;

export function nextLayoutName(templates: FrameTemplate[]) {
  const used = new Set(templates.map(item => item.name.trim().toLowerCase()));
  let n = 1;
  while (used.has("layout " + n)) n++;
  return "Layout " + n;
}

export function LayoutHeart({ item, book, current }: { item: Layout; book: TemplateBook; current?: boolean }) {
  const liked = book.favorites.includes(item.id);
  const label = current ? (liked ? "Remove from favorites" : "Favorite this layout") : "Favorite " + item.name;
  return <IconButton label={label} className="layout-heart" aria-pressed={liked} onClick={() => book.toggleFavorite(item)}>
    <Heart fill={liked ? "currentColor" : "none"} />
  </IconButton>;
}

export function LayoutPreview({ template }: { template: FrameTemplate }) {
  const { width, height, rects } = printGeometry({ ...template, custom: template,
    layout: template.id, background: "#fff" });
  return <svg aria-hidden="true" className="diagram saved-diagram" viewBox={"0 0 " + width + " " + height}>
    {layerOrder(template.slots).map(i => {
      const rect = rects[i];
      const { bounds, angle, frame, maskRatio } = maskGeometry(template.slots[i], rect);
      const x = rect.x + bounds.x, y = rect.y + bounds.y;
      const inset = Math.min(Math.min(width,height)*.014, bounds.width/5, bounds.height/5);
      return <path key={i} fill="currentColor" fillRule="evenodd" stroke="white"
        strokeWidth="1" vectorEffect="non-scaling-stroke"
        transform={"translate(" + (x+inset) + " " + (y+inset) + ") scale(" + (bounds.width-2*inset)/100 +
          " " + (bounds.height-2*inset)/100 + ") rotate(" + angle + " 50 50)"}
        d={frame ? framePath(frame,maskRatio) : "M0 0H100V100H0Z"} />;
    })}
  </svg>;
}

function RenameLayout({ template, book, close }: {
  template: FrameTemplate; book: TemplateBook; close: () => void;
}) {
  const [name,setName] = useState(template.name);
  const [error,setError] = useState(false);
  const taken = book.templates.some(t => t.id !== template.id && t.name.toLowerCase() === name.trim().toLowerCase());
  return <Modal title="Rename layout" className="save-layout" onClose={close}>
    <form onSubmit={event => {
      event.preventDefault();
      if (!name.trim() || taken) return;
      const next = { ...template, name: name.trim() };
      if (book.write(next.id, next)) close();
      else setError(true);
    }}>
      <div className="template-summary">
        <LayoutPreview template={template} />
        <div><strong>{template.width} × {template.height} in</strong>
          <p>{template.slots.length} {template.slots.length === 1 ? "frame" : "frames"}</p>
        </div>
      </div>
      <label>Layout name<input data-initial-focus onFocus={e => e.target.select()} placeholder="My layout"
        value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
      {taken && <p className="notice">This name is already in use.</p>}
      {error && <p role="alert">Couldn’t save this layout on this device.</p>}
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={close}>Cancel</button>
        <button type="submit" className="primary" disabled={!name.trim() || taken}>Rename</button>
      </div>
    </form>
  </Modal>;
}

export function UseLayoutSize({ item, apply, close }: {
  item: FrameTemplate; apply: (savedSize: boolean) => void; close: () => void;
}) {
  const sheet = useCollageStore(currentPrint);
  return <Modal title="Paper size" className="layout-size" onClose={close}>
    <button className="secondary" onClick={() => apply(false)}>
      Fit to this print <span>{sheet.width} × {sheet.height} in</span></button>
    <button className="secondary" onClick={() => apply(true)}>
      Use saved size <span>{item.width} × {item.height} in</span></button>
  </Modal>;
}

export function SavedLayouts({ book, items, choose }: { book: TemplateBook; items: FrameTemplate[]; choose: (item: FrameTemplate) => void }) {
  const sheet = useCollageStore(currentPrint);
  const [menu,setMenu] = useState<{ item: FrameTemplate; position: MenuPosition }>();
  const [deleting,setDeleting] = useState<FrameTemplate>();
  const [renaming,setRenaming] = useState<FrameTemplate>();
  const [error,setError] = useState(false);
  return <>
    <div className="saved-layouts">
      {items.map(item => <div key={item.id} className="saved-card">
        <button className="saved-choice" aria-pressed={item.id === sheet.layout} onClick={() => choose(item)}
          onContextMenu={event => setMenu({ item, position: menuPosition(event) })}
          onKeyDown={event => { if (isMenuKey(event)) setMenu({ item, position: menuPosition(event) }); }}>
          <LayoutPreview template={item} />
          <span><strong>{item.name}</strong><small>{item.width} × {item.height} in</small></span>
          {item.id === sheet.layout && <Check />}
        </button>
        <LayoutHeart book={book} item={item} />
        <IconButton label={"Manage " + item.name} onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({item, position:{ x: rect.right, y: rect.bottom, alignEnd:true }});
        }}><MoreHorizontal /></IconButton>
      </div>)}
    </div>
    {!items.length && <p className="all-used"><Bookmark />No custom layouts yet</p>}
    {menu && <ContextMenu position={menu.position} label="Layout actions" close={() => setMenu(undefined)}>
      <button role="menuitem" onClick={() => setRenaming(menu.item)}><Pencil />Rename layout</button>
      <button role="menuitem" className="danger" onClick={() => { setDeleting(menu.item); setError(false); }}>
        <Trash2 />Delete layout</button>
    </ContextMenu>}
    {renaming && <RenameLayout book={book} template={renaming} close={() => setRenaming(undefined)} />}
    {deleting && <Modal title="Delete layout?" onClose={() => setDeleting(undefined)}>
      <p>Remove “{deleting.name}” from saved layouts? Existing prints will stay the same.</p>
      {error && <p role="alert">Couldn’t remove this layout.</p>}
      <div className="modal-footer">
        <button className="secondary" onClick={() => setDeleting(undefined)}>Cancel</button>
        <button className="primary" onClick={() => {
          if (book.write(deleting.id)) setDeleting(undefined);
          else setError(true);
        }}>Delete</button>
      </div>
    </Modal>}
  </>;
}
