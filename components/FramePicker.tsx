"use client";

import { memo, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { Check, Heart, Search, ZoomIn } from "lucide-react";
import { framePath, frames, getFrame, type FrameMask } from "@/lib/frames";
import { composePrint } from "@/lib/layout";
import type { FramedPhoto, Rect } from "@/lib/types";
import { filledSlots } from "@/lib/photos";
import { withMask } from "@/lib/templates";
import { useCollageStore } from "@/store/useCollageStore";
import { IconButton, Modal, Range } from "./Controls";
import { Picture } from "./Print";
import { useCropGestures } from "./useCropGestures";

const categories = ["All frames", "Favorites", ...new Set(frames.map(frame => frame.category))];
const featured = ["circle", "rounded", "heart", "arch", "stamp", "oval", "flower", "star", "pebble",
  "ticket", "diamond", "rosette", "leaf", "hexagon", "torn", "capsule", "cloud", "fanlight", "butterfly"];
const favoriteKey = "cog-studio-favorite-frames";

function loadFavorites(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(favoriteKey) || "[]");
    if (Array.isArray(ids)) return ids.filter(id => typeof id === "string" && getFrame(id));
  } catch { /* Browsing works with local storage disabled. */ }
  return [];
}

export function useFrameFavorites(current?: FrameMask) {
  const [favorites, setFavorites] = useState(loadFavorites);
  const liked = !!current && favorites.includes(current.id);
  const toggle = () => {
    if (!current) return;
    const next = liked ? favorites.filter(id => id !== current.id) : [current.id, ...favorites];
    setFavorites(next);
    try { localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { /* Session only. */ }
  };
  const favoriteButton = current && <IconButton label={"Favorite " + current.name} aria-pressed={liked}
    onClick={toggle}><Heart fill={liked ? "currentColor" : "none"} /></IconButton>;
  return { favorites, favoriteButton };
}

function choices(category: string, query: string, favorites: string[], initial?: string) {
  const search = query.trim().toLowerCase();
  const words = search.split(/[\s-]+/).filter(word => !/^(frames?|masks?|shapes?)$/.test(word));
  const all = category === "All frames";
  const candidates = category === "Favorites" ? favorites :
    all ? [...(initial ? [initial] : []), ...favorites, ...featured, ...frames.map(frame => frame.id)] :
      frames.filter(frame => frame.category === category).map(frame => frame.id);
  const result: (FrameMask | undefined)[] = [];
  if (all && (!search || ["none", "no frame", "rectangle", "remove", "clear"].includes(search))) result.push(undefined);
  for (const id of new Set(candidates)) {
    const frame = getFrame(id);
    if (!frame) continue;
    const text = [frame.name, frame.category, frame.keywords].join(" ").toLowerCase();
    if (frame.id === "type-" + search || frame.name.toLowerCase() === search) result.unshift(frame);
    else if (words.every(word => text.includes(word) || (word.length > 3 && word.endsWith("s") &&
      text.includes(word.slice(0, -1))))) result.push(frame);
  }
  return result;
}

export function FrameIcon({ frame, angle = 0 }: { frame: FrameMask; angle?: number }) {
  const ratio = frame.aspect || 4 / 3;
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"
    style={{ width: Math.min(1, ratio) * 100 + "%", height: Math.min(1, 1 / ratio) * 100 + "%",
      rotate: angle + "deg" }}>
    <path d={framePath(frame)} fill="currentColor" fillRule="evenodd" />
  </svg>;
}

// Keep the entire library a single tab stop. Arrows move in the visible grid.
function navigate(event: KeyboardEvent<HTMLDivElement>) {
  const grid = event.currentTarget;
  const index = Array.prototype.indexOf.call(grid.children, event.target);
  if (index < 0) return;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const destinations: Record<string, number> = {
    ArrowRight: index + 1, ArrowLeft: index - 1, ArrowUp: index - columns, ArrowDown: index + columns,
    Home: 0, End: grid.children.length - 1
  };
  if (!Object.hasOwn(destinations, event.key)) return;
  event.preventDefault();
  const next = grid.children[destinations[event.key]] as HTMLButtonElement | undefined;
  next?.focus();
  next?.click();
}

// Panning a photo should not redraw the entire library on every pointer event.
export const FrameLibrary = memo(function FrameLibrary({ initial, current, favorites, setCurrent }: {
  initial?: string; current?: FrameMask; favorites: string[]; setCurrent: (frame?: FrameMask) => void;
}) {
  const [category, setCategory] = useState(categories[0]);
  const [query, setQuery] = useState("");
  // A favorite toggle should not reshuffle the grid under the pointer.
  const [initialFavorites] = useState(favorites);
  const items = choices(category, query, category === "Favorites" ? favorites : initialFavorites, initial);
  const tabStop = Math.max(0, items.indexOf(current));

  return <div className="frame-library">
    <div className="frame-filters">
      <label className="frame-search">
        <Search aria-hidden="true" />
        <input type="search" placeholder="Search frames" aria-label="Search frames" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      <select aria-label="Frame category" value={category} onChange={event => {
        setCategory(event.target.value);
        setQuery("");
      }}>
        {categories.map(name => <option key={name}>{name}</option>)}
      </select>
    </div>
    {items.length > 0 ?
      <div className="frame-grid" role="group" aria-label="Frame choices"
        key={category + ":" + query} onKeyDown={navigate}>
        {items.map((frame, i) => {
          const name = frame?.name ?? "Rectangle";
          return <button key={frame?.id ?? "none"} className="frame-tile" type="button"
            aria-label={name} title={name} aria-pressed={current === frame} tabIndex={i === tabStop ? 0 : -1}
            onClick={() => setCurrent(frame)}>
            {frame ? <FrameIcon frame={frame} /> : <span className="mask-rectangle" />}
            {current === frame && <Check className="frame-check" aria-hidden="true" />}
          </button>;
        })}
      </div> :
      <div className="frame-empty">
        <p role="status">{category === "Favorites" && !favorites.length ? "No favorite frames yet." : "No matching frames."}</p>
        <button className="secondary" onClick={() => { setQuery(""); setCategory(categories[0]); }}>All frames</button>
      </div>}
  </div>;
});

export function FrameStage({ photo, rect, background, gestures }: {
  photo: FramedPhoto; rect: Rect; background: string; gestures?: ReturnType<typeof useCropGestures>;
}) {
  return <div className="frame-stage" style={{ "--frame-ratio": rect.width / rect.height } as CSSProperties}>
    <div className="slot" style={{ backgroundColor: background }}
      role={gestures ? "group" : undefined} tabIndex={gestures ? 0 : undefined}
      aria-label={gestures ? "Position photo" : undefined} {...gestures}>
      <Picture photo={photo} rect={rect} />
    </div>
  </div>;
}

export function FramePicker({ index, close }: { index: number; close: () => void }) {
  const { project, page, setFrame } = useCollageStore();
  const sheet = project.prints[page];
  const frame = composePrint(sheet).frames[index];
  const photo = frame.photo!;
  const count = project.prints.reduce((sum, print) => sum + filledSlots(print).length, 0);
  const [current, setCurrent] = useState(getFrame(frame.mask));
  const [crop, setCrop] = useState(photo.crop);
  const preview = { ...photo, crop, ...withMask(frame,current?.id) };
  const gestures = useCropGestures(preview, frame.rect, patch => setCrop(value => ({ ...value, ...patch })));
  const [all, setAll] = useState(false);
  const { favorites, favoriteButton } = useFrameFavorites(current);
  const apply = () => {
    setFrame(index, current?.id, { all, crop });
    close();
  };

  return <Modal title="Change frame" className="frame-dialog" onClose={close}>
    <div className="frame-content">
      <div className="frame-preview">
        <FrameStage photo={preview} rect={frame.rect} background={sheet.background} gestures={gestures} />
        <div className="frame-caption">
          <strong aria-live="polite">{current?.name ?? "Rectangle"}</strong>
          {favoriteButton}
          <ZoomIn aria-hidden="true" />
          <Range label="Frame zoom" min={1} max={5} step={0.01} value={crop.zoom}
            change={zoom => setCrop(value => ({ ...value, zoom }))} />
        </div>
      </div>
      <FrameLibrary initial={frame.mask} current={current} favorites={favorites} setCurrent={setCurrent} />
    </div>
    <div className="modal-footer">
      {count > 1 && <label className="frame-all">
        <input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />
        Apply to all {count} photos
      </label>}
      <button className="secondary" onClick={close}>Cancel</button>
      <button className="primary" onClick={apply}>Apply</button>
    </div>
  </Modal>;
}
