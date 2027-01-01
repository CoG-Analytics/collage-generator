"use client";

import { memo, useState, type KeyboardEvent } from "react";
import { Check, Heart, Search } from "lucide-react";
import { framePath, frames, getFrameOption, type FrameMask } from "@/lib/frames";
import { IconButton } from "./Controls";

const categories = ["All frames", "Favorites", ...new Set(frames.map(frame => frame.category))];
const featured = ["circle", "rounded", "heart", "arch", "stamp", "oval", "flower", "star", "pebble",
  "ticket", "diamond", "rosette", "leaf", "hexagon", "torn", "capsule", "cloud", "fanlight", "butterfly"];
const favoriteKey = "cog-studio-favorite-frames";

function loadFavorites(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(favoriteKey) || "[]");
    if (Array.isArray(ids)) return ids.filter(id => typeof id === "string" && getFrameOption(id));
  } catch { /* Browsing works with local storage disabled. */ }
  return [];
}

export function useFrameFavorites() {
  const [favorites, setFavorites] = useState(loadFavorites);
  function favoriteButton(current?: FrameMask) {
    if (!current || !getFrameOption(current.id)) return null;
    const liked = favorites.includes(current.id);
    const toggle = () => {
      const next = liked ? favorites.filter(id => id !== current.id) : [current.id, ...favorites];
      setFavorites(next);
      try { localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { /* Session only. */ }
    };
    return <IconButton label={"Favorite " + current.name} aria-pressed={liked}
      onClick={toggle}><Heart fill={liked ? "currentColor" : "none"} /></IconButton>;
  }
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
    const frame = getFrameOption(id);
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
function navigate(event: KeyboardEvent<HTMLDivElement>, adding: boolean) {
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
  if (!adding) next?.click();
}

// Leave the library mounted during drags. In insertion mode the palette
// handles pointer and click events, so arrows only move keyboard focus.
export const FrameLibrary = memo(function FrameLibrary({ initial, current, favorites, setCurrent, adding = false, disabled }: {
  adding?: boolean; disabled?: boolean;
  initial?: string; current?: FrameMask | null; favorites: string[]; setCurrent?: (frame?: FrameMask) => void;
}) {
  const [category, setCategory] = useState(categories[0]);
  const [query, setQuery] = useState("");
  // A favorite toggle should not reshuffle the grid under the pointer.
  const [initialFavorites] = useState(favorites);
  const items = choices(category, query, category === "Favorites" ? favorites : initialFavorites, initial);
  const [focus, setFocus] = useState(0);
  const tabStop = adding ? Math.min(focus,items.length-1) : Math.max(0, items.indexOf(current ?? undefined));

  return <div className="frame-library">
    <div className="frame-filters">
      {adding && <h3>Add frame</h3>}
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
        key={category + ":" + query} onKeyDown={e => navigate(e,adding)}>
        {items.map((frame, i) => {
          const name = frame?.name ?? "Rectangle";
          const label = adding ? "Add " + name + " frame" : name;
          return <button key={frame?.id ?? "none"} className="frame-tile" type="button"
            aria-label={label} title={label} aria-pressed={adding ? undefined : current === frame}
            data-add-frame={adding ? frame?.id ?? "" : undefined} disabled={disabled}
            tabIndex={i === tabStop ? 0 : -1} onFocus={adding ? () => setFocus(i) : undefined}
            onClick={setCurrent && (() => setCurrent(frame))}>
            {frame ? <FrameIcon frame={frame} /> : <span className="mask-rectangle" />}
            {!adding && current === frame && <Check className="frame-check" aria-hidden="true" />}
          </button>;
        })}
      </div> :
      <div className="frame-empty">
        <p role="status">{category === "Favorites" && !favorites.length ? "No favorite frames yet." : "No matching frames."}</p>
        <button className="secondary" onClick={() => { setQuery(""); setCategory(categories[0]); }}>All frames</button>
      </div>}
  </div>;
});
