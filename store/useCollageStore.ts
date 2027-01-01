"use client";

import { create } from "zustand";
import { blankPrint, makeId, newProject, resetCrop } from "@/lib/constants";
import { customLayout, frameStyleAt, frameStyle, getLayout, withMask } from "@/lib/templates";
import { applyDesign, designFrom, placements, templateFrom, type Design } from "@/lib/design";
import { clamp } from "@/lib/layout";
import { getFrameOption } from "@/lib/frames";
import { capacity, fillPlan, onPrint, putAt, unusedPhotos, visiblePhotos, withPicture } from "@/lib/photos";
import type { Crop, FrameTemplate, PhotoPlacement, PrintSheet, Project, LibraryPhoto } from "@/lib/types";

interface Snapshot {
  project: Project;
  page: number;
  /** A slot on the current print, never a project-wide photo index. */
  selected: number | null;
}

type Mode = { kind: "uses" | "place"; sourceId: string } | { kind: "swap" } | null;
type Options = { page?: number; selected?: number | null; group?: string; keepMode?: boolean };
type FrameOptions = { all?: boolean; crop?: Crop };

interface Editor extends Snapshot {
  unusedOnly: boolean;
  filterPhotos: (unusedOnly: boolean) => void;
  mode: Mode;
  setMode: (mode: Mode) => void;
  past: Snapshot[];
  future: Snapshot[];
  group?: string;
  setProject: (project: Project) => void;
  commit: (patch: Partial<Project>, options?: Options) => void;
  editPrint: (patch: Partial<PrintSheet>, options?: Omit<Options, "page">) => void;
  addPrint: () => void;
  duplicatePrint: (page: number) => void;
  deletePrint: (page: number) => void;
  undo: () => void;
  redo: () => void;
  go: (page: number) => void;
  select: (index: number | null) => void;
  finishEdit: () => void;
  add: (photos: LibraryPhoto[], replace?: number) => number;
  autofill: (scope: "current" | "extend") => void;
  place: (sourceId: string, index: number) => void;
  removeSource: (sourceId: string) => void;
  changeLayout: (id: string, photoSize?: [number, number]) => void;
  applyTemplate: (template: FrameTemplate, draft?: Design, paperSize?: boolean) => void;
  changeCrop: (index: number, patch: Partial<Crop>, group?: string) => void;
  setFrame: (index: number, frame?: string, options?: FrameOptions) => void;
  swap: (from: number, to: number) => void;
  remove: (index: number) => void;
  duplicate: (index: number) => void;
}

const snapshot = ({ project, page, selected }: Editor): Snapshot => ({ project, page, selected });
export const currentPrint = ({ project, page }: Snapshot) => project.prints[page];
const initial = (project: Project) => ({
  project, page: 0, selected: null, mode: null, unusedOnly: false, past: [], future: [], group: undefined
});

function replacePrint(project: Project, page: number, sheet: PrintSheet) {
  const prints = project.prints.slice();
  prints[page] = sheet;
  return prints;
}

// Keep a personal copy of the example as soon as it contains the user's work.
const personalize = (project: Project) => project.sample ? { id: makeId(), sample: false } : {};

const newPlacement = (source: LibraryPhoto): PhotoPlacement => ({ id: makeId(), source, crop: resetCrop() });

export const useCollageStore = create<Editor>((set, get) => ({
  ...initial(newProject()),

  setProject: project => set(initial(project)),
  filterPhotos: unusedOnly => set({ unusedOnly }),
  setMode: mode => set({ mode, group: undefined }),
  commit: (patch, options = {}) => set(state => {
    const project = { ...state.project, ...patch };
    const page = clamp(options.page ?? state.page, 0, project.prints.length - 1);
    const sheet = project.prints[page];
    const slot = options.selected === undefined ? state.selected : options.selected;
    const selected = slot !== null && onPrint(sheet, slot) && sheet.photos[slot] ? slot : null;
    const merged = options.group && options.group === state.group;
    const past = merged ? state.past : [...state.past.slice(-49), snapshot(state)];
    return { project, page, selected, past, future: [], group: options.group, mode: options.keepMode ? state.mode : null };
  }),
  editPrint: (patch, options) => {
    const { project, page, commit } = get();
    const sheet = { ...project.prints[page], ...patch };
    delete sheet.starter;
    if (!sheet.custom) delete sheet.custom;
    if (!sheet.gridReserves) delete sheet.gridReserves;
    if (!sheet.frameStyles || !Object.keys(sheet.frameStyles).length) delete sheet.frameStyles;
    if (patch.photoSize === undefined && ["border", "gap", "layout", "width", "height"].some(key => key in patch)) {
      delete sheet.photoSize;
    }
    commit({ prints: replacePrint(project, page, sheet) }, options);
  },
  addPrint: () => {
    const { project, page, commit } = get();
    const sheet = blankPrint(project.prints[page]);
    commit({ ...personalize(project), prints: [...project.prints, sheet] },
      { page: project.prints.length, selected: null });
  },
  duplicatePrint: page => {
    const { project, commit } = get();
    const sheet = project.prints[page];
    if (!sheet) return;
    const copy = { ...sheet, id: makeId(),
      photos: sheet.photos.map(photo => photo && { ...photo, id: makeId() }) };
    delete copy.starter;
    const prints = project.prints.slice();
    prints.splice(page + 1, 0, copy);
    commit({ ...personalize(project), prints }, { page: page + 1, selected: null });
  },
  deletePrint: index => {
    const { project, page, selected, commit } = get();
    if (project.prints.length < 2 || !project.prints[index]) return;
    const prints = project.prints.filter((_, i) => i !== index);
    commit({ prints }, { page: page - Number(index < page), selected: page === index ? null : selected });
  },
  undo: () => set(state => {
    const last = state.past.at(-1);
    if (!last) return state;
    return { ...last, past: state.past.slice(0, -1), future: [...state.future, snapshot(state)], group: undefined, mode: null };
  }),
  redo: () => set(state => {
    const last = state.future.at(-1);
    if (!last) return state;
    return { ...last, future: state.future.slice(0, -1), past: [...state.past, snapshot(state)], group: undefined, mode: null };
  }),
  go: page => set(state => ({
    page: clamp(page, 0, state.project.prints.length - 1), selected: null, group: undefined,
    mode: state.mode?.kind === "swap" ? null : state.mode
  })),
  select: index => set(state => {
    const sheet = currentPrint(state);
    if (index !== null && (!sheet.photos[index] || !onPrint(sheet, index))) return state;
    return { selected: index, group: undefined, mode: null };
  }),
  finishEdit: () => set({ group: undefined }),

  add: (incoming, replace) => {
    if (!incoming.length) return 0;
    const { project, page, commit, select } = get();
    if (replace === undefined) {
      // Adding to Photos never edits the paper, even in the sample project.
      const sources = new Map(project.sources.map(source => [source.id, source]));
      for (const source of incoming) {
        if (!sources.has(source.id)) sources.set(source.id, source);
      }
      const added = sources.size - project.sources.length;
      if (added) commit({ ...personalize(project), sources: [...sources.values()] }, { keepMode: true });
      return added;
    }

    // Only a file explicitly directed at a frame is placed on the print.
    const active = project.prints[page];
    if (incoming.length !== 1 || !onPrint(active, replace)) return 0;
    const incomingPhoto = incoming[0];
    if (active.photos[replace]?.source.id === incomingPhoto.id) {
      select(replace);
      return 0;
    }
    const existing = project.sources.find(source => source.id === incomingPhoto.id);
    const photos = putAt(active, replace, newPlacement(existing ?? incomingPhoto));
    const placed = { ...active, photos };
    delete placed.starter;
    commit({
      ...personalize(project),
      sources: existing ? project.sources : [...project.sources, incomingPhoto],
      prints: replacePrint(project, page, placed)
    }, { selected: replace });
    return existing ? 0 : 1;
  },
  autofill: scope => {
    const { project, page, commit } = get();
    const sheet = project.prints[page];
    const unused = unusedPhotos(project);
    const { slots, here, extra } = fillPlan(sheet, unused.length);
    const append = scope === "extend" && extra > 0;
    if (!here && !append) return;
    const prints = project.prints.slice();
    // A separate template can be prepared before the first fill. Retire only
    // the untouched starter, never an intentional blank or cached placement.
    const retireStarter = page > 0 && prints[0].starter &&
      prints.every((print, i) => i === page || !print.photos.length);
    if (here) {
      const photos = sheet.photos.slice();
      let next = 0;
      for (let i = 0; i < slots && next < here; i++) {
        if (!photos[i]) photos[i] = newPlacement(unused[next++]);
      }
      prints[page] = { ...sheet, photos };
      delete prints[page].starter;
    }
    if (append) {
      for (let i = here; i < unused.length; i += slots) {
        const next = blankPrint(sheet);
        next.photos = unused.slice(i, i + slots).map(newPlacement);
        prints.push(next);
      }
    }
    // Keep the template in view unless the user explicitly created a new
    // batch from a full print. Retiring the starter is part of the same undo.
    const target = here ? page : project.prints.length;
    if (retireStarter) prints.shift();
    commit({ ...(append && personalize(project)), prints }, {
      page: retireStarter ? target - 1 : target, selected: here ? undefined : null
    });
  },
  place: (sourceId, index) => {
    const { project, select, editPrint } = get();
    const sheet = currentPrint(get());
    const source = project.sources.find(item => item.id === sourceId);
    if (!source || !onPrint(sheet, index)) return;
    if (sheet.photos[index]?.source.id === sourceId) return select(index);
    const photo = newPlacement(source);
    editPrint({ photos: putAt(sheet, index, photo) }, { selected: index });
  },
  changeLayout: (layout, photoSize) => {
    const sheet = currentPrint(get());
    if (getLayout(layout).id !== layout) return;
    const styled = Object.values(sheet.frameStyles ?? {}).some(style => style.mask || style.frameRotation || style.maskRotation);
    if (layout === sheet.layout && !styled && !photoSize && !sheet.photoSize) return;
    // Keep the previous arrangement as a local choice. Only the placements
    // (including hidden crops) follow the print into a rectangular preset.
    const active = customLayout(sheet);
    const custom = active ? templateFrom(sheet, designFrom(sheet), active.name, active.id) :
      sheet.custom ?? (styled ? templateFrom(sheet,designFrom(sheet)) : undefined);
    get().editPrint({ layout, custom, frameStyles: undefined, gridReserves: undefined, photoSize,
      ...(photoSize && { border: 0, gap: 0 }) }, { selected: null });
  },
  applyTemplate: (template, draft, paperSize) => {
    if (!template.slots.length) return;
    const { editPrint, selected } = get();
    const sheet = currentPrint(get());
    const patch = applyDesign(sheet, template, draft);
    const index = draft ? placements(draft.slots).findIndex(slot => slot.from === selected) : -1;
    editPrint({ ...patch, ...(paperSize && { width: template.width, height: template.height }) },
      { selected: index < 0 ? null : index });
  },
  changeCrop: (index, patch, group) => {
    const sheet = currentPrint(get());
    const target = sheet.photos[index];
    if (!target || !onPrint(sheet, index) ||
      (Object.keys(patch) as (keyof Crop)[]).every(key => patch[key] === target.crop[key])) return;
    const photos = sheet.photos.slice();
    photos[index] = { ...target, crop: { ...target.crop, ...patch } };
    get().editPrint({ photos }, { group });
  },
  setFrame: (index, mask, { all, crop } = {}) => {
    const { project, page, commit } = get();
    const active = project.prints[page];
    if (!onPrint(active, index)) return;
    // An older print can keep its original mask while the photo is cropped.
    if (mask !== undefined && !getFrameOption(mask) && (all || mask !== frameStyleAt(active,index).mask)) return;
    const prints = project.prints.map((sheet, p) => {
      if (!all && p !== page) return sheet;
      const frameStyles = { ...sheet.frameStyles };
      let changed = false;
      const limit = capacity(sheet);
      for (let i = 0; i < limit; i++) {
        const target = p === page && i === index;
        if (!target && !(all && sheet.photos[i])) continue;
        const previous = frameStyleAt(sheet, i);
        if (mask === previous.mask) continue;
        frameStyles[i] = withMask(previous,mask);
        changed = true;
      }
      let photos = sheet.photos;
      const selected = photos[index];
      if (p === page && selected && crop && crop !== selected.crop) {
        photos = photos.slice();
        photos[index] = { ...selected, crop };
        changed = true;
      }
      return changed ? { ...sheet, photos, frameStyles, starter: undefined } : sheet;
    });
    if (prints.some((sheet, i) => sheet !== project.prints[i])) commit({ prints });
  },
  swap: (from, to) => {
    const sheet = currentPrint(get());
    if (from === to || !onPrint(sheet, from) || !onPrint(sheet, to)) return;
    const a = sheet.photos[from], b = sheet.photos[to];
    if (!a || !b) return;
    const photos = sheet.photos.slice();
    photos[from] = withPicture(a, b);
    photos[to] = withPicture(b, a);
    get().editPrint({ photos }, { selected: to });
  },
  remove: index => {
    const sheet = currentPrint(get());
    if (!sheet.photos[index] || !onPrint(sheet, index)) return;
    const photos = sheet.photos.slice();
    photos[index] = null;
    get().editPrint({ photos }, { selected: null });
  },
  removeSource: sourceId => {
    const { project, commit } = get();
    if (project.prints.some(sheet => visiblePhotos(sheet).some(photo => photo?.source.id === sourceId))) return;
    const sources = project.sources.filter(source => source.id !== sourceId);
    if (sources.length === project.sources.length) return;
    // An explicit library removal also clears any dormant references. Undo
    // restores the original and its cached edits as a single operation.
    const prints = project.prints.map(sheet => sheet.photos.some(photo => photo?.source.id === sourceId)
      ? { ...sheet, photos: sheet.photos.map(photo => photo?.source.id === sourceId ? null : photo) } : sheet);
    commit({ sources, prints });
  },
  duplicate: index => {
    const { project, commit, editPrint } = get();
    const sheet = currentPrint(get());
    const photo = sheet.photos[index];
    if (!photo || !onPrint(sheet, index)) return;
    const copy = { ...photo, id: makeId() };
    const size = capacity(sheet);
    let to = 0;
    while (to < size && sheet.photos[to]) to++;
    if (to === size) {
      const next = blankPrint(sheet);
      next.photos = [copy];
      commit({ prints: [...project.prints, next] });
    } else {
      const photos = putAt(sheet, to, copy);
      const copyStyle = !customLayout(sheet) && !sheet.frameStyles?.[to];
      const frameStyles = copyStyle ? { ...sheet.frameStyles, [to]: frameStyle(frameStyleAt(sheet, index)) } : sheet.frameStyles;
      editPrint({ photos, frameStyles }, { selected: to });
    }
  }
}));
