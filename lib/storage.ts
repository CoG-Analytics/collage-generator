import { openDB } from "idb";
import type { DBSchema, IDBPDatabase } from "idb";
import type { Project, PhotoPlacement, PrintSheet, ProjectSummary, LibraryPhoto } from "./types";
import { newProject } from "./constants";
import { frameStyle, layoutFor } from "./templates";
import { visiblePhotos } from "./photos";

type SavedPhoto = (Omit<PhotoPlacement, "source"> & { sourceId: string; frame?: string; frameRotation?: number }) | null;
type SavedPrint = Omit<PrintSheet, "photos"> & { photos: SavedPhoto[] };
type Metadata = Pick<Project, "id" | "title" | "sample">;
type SavedProject = Metadata & (
  { sourceIds: string[]; prints: SavedPrint[] } |
  (SavedPrint & { sourceIds?: string[] })
);

// Old projects had one layout and a flat photo list. Respect the boundaries
// that were visible when the file was last saved, including any empty slots.
function savedPrints(saved: SavedProject): SavedPrint[] {
  if ("prints" in saved) return saved.prints;
  const { id, title, sample, sourceIds, photos, ...settings } = saved;
  const size = layoutFor(settings).slots.length;
  return Array.from({ length: Math.max(1, Math.ceil(photos.length / size)) }, (_, page) => ({
    ...settings, id: id + "-" + page, photos: photos.slice(page * size, (page + 1) * size)
  }));
}

// Before the library was separate, every source had at least one placement.
function libraryKeys(saved?: SavedProject) {
  if (!saved) return new Set<string>();
  return new Set(saved.sourceIds ?? savedPrints(saved).flatMap(sheet =>
    sheet.photos.flatMap(photo => photo ? [photo.sourceId] : [])));
}

type StoredImage = string | Blob | { type: string; bytes: ArrayBuffer };
type StoredSource = Pick<LibraryPhoto, "id" | "name" | "width" | "height"> &
  Record<"original" | "preview" | "thumbnail", StoredImage>;
type StoredSummary = Omit<ProjectSummary, "cover"> & { cover?: StoredImage };

interface Library extends DBSchema {
  projects: { key: string; value: SavedProject };
  summaries: { key: string; value: StoredSummary };
  photos: { key: [string, string]; value: StoredSource };
  settings: { key: string; value: string };
}

let connection: Promise<IDBPDatabase<Library>> | undefined;
// New project IDs have no old images to reconcile. Knowing that before a
// first save lets us submit the write transaction without an IDB round trip.
const knownProjects = new Set<string>();
// Keep only the source IDs and small cover available to the next transaction.
let savedImages: { id: string; keys: Set<string>; first?: string; cover?: StoredImage } | undefined;
// Another tab can replace or delete sources while this editor is open.
const changes = typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel("cog-studio-image-changes") : undefined;
changes?.addEventListener("message", event => {
  knownProjects.add(event.data);
  if (event.data === savedImages?.id) savedImages = undefined;
});
const db = () => connection ??= openDB<Library>("snapstitch", 1, {
  upgrade(database) {
    database.createObjectStore("projects");
    database.createObjectStore("summaries");
    database.createObjectStore("photos");
    database.createObjectStore("settings");
  }
}).then(async database => {
  for (const id of await database.getAllKeys("projects")) knownProjects.add(id);
  return database;
});

// Some WebKit stores reject File and Blob records, but allow ArrayBuffers.
// Prepare those buffers outside IDB transactions, which can expire during I/O.
// On WebKit the failure can also stall later transactions, so use the
// compatible representation from the first write there.
let useBuffers = typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc.";
// Reuse in-flight image bytes on a quick undo/redo. Weak references let the
// browser reclaim even large originals as soon as it needs the memory.
const encoded = new WeakMap<Blob, WeakRef<ArrayBuffer>>();
async function encode(image: Blob | string): Promise<StoredImage> {
  if (typeof image === "string") return image;
  const cached = encoded.get(image)?.deref();
  const bytes = cached ?? await image.arrayBuffer();
  if (!cached) encoded.set(image, new WeakRef(bytes));
  return { type: image.type, bytes };
}

function decode(image: StoredImage) {
  return typeof image === "string" || image instanceof Blob ? image : new Blob([image.bytes], { type: image.type });
}

export async function loadProject(id?: string): Promise<Project> {
  const database = await db();
  const key = id ?? await database.get("settings", "current");
  if (!key) {
    const initial = newProject();
    savedImages = { id: initial.id, keys: new Set() };
    return initial;
  }
  const tx = database.transaction(["projects", "photos"]);
  const saved = await tx.objectStore("projects").get(key);
  if (!saved) return newProject();
  let cover: StoredImage | undefined;
  const keys = libraryKeys(saved);
  const sheets = savedPrints(saved);
  const first = sheets.flatMap(sheet => sheet.photos.slice(0, layoutFor(sheet).slots.length))
    .find(photo => photo !== null)?.sourceId;
  const sources = await Promise.all([...keys].map(async sourceId => {
    const source = await tx.objectStore("photos").get([key, sourceId]);
    if (!source) throw new Error("Missing photo");
    if (sourceId === first) cover = source.thumbnail;
    return { ...source, original: decode(source.original),
      preview: decode(source.preview), thumbnail: decode(source.thumbnail) };
  }));
  const byId = new Map(sources.map(source => [source.id, source]));
  const loadSlot = (slot: SavedPhoto) => {
    if (!slot) return null;
    const { sourceId, id, crop } = slot;
    const source = byId.get(sourceId);
    if (!source) throw new Error("Missing photo");
    return { id, crop, source };
  };
  // Earlier projects stored the mask inside the placement. Lift it onto
  // its frame once, including positions hidden by a smaller layout.
  const prints = sheets.map(sheet => {
    const frameStyles = { ...sheet.frameStyles };
    const photos = sheet.photos.map((slot, index) => {
      if (slot && (slot.frame || slot.frameRotation) && !frameStyles[index]) {
        frameStyles[index] = frameStyle({ mask: slot.frame, frameRotation: slot.frameRotation });
      }
      return loadSlot(slot);
    });
    return { ...sheet, photos, frameStyles };
  });
  savedImages = { id: key, keys, first, cover };
  return { id: saved.id, title: saved.title, sample: saved.sample, sources, prints };
}

export async function listProjects() {
  const items = await (await db()).getAll("summaries");
  return items.map(item => ({ ...item, cover: item.cover && decode(item.cover) }))
    .sort((a, b) => b.modified - a.modified);
}

// Geometry edits and removals can be submitted immediately. IndexedDB runs
// transactions on these stores in order, even before completion is reported.
function imagePlan(project: Project) {
  const { id, sources, prints, sample } = project;
  const cached = savedImages?.id === id ? savedImages :
    knownProjects.has(id) ? undefined : { id, keys: new Set<string>() };
  const first = prints.flatMap(visiblePhotos).find(photo => photo !== null)?.source.id;
  const known = cached && sources.every(source => cached.keys.has(source.id));
  const sameImages = known && cached.keys.size === sources.length;
  const immediate = !!(known && (!first || cached.first === first)) || (sample && !knownProjects.has(id));
  return { cached, first, sameImages, immediate };
}

// Keep originals separate so dragging a photo never rewrites a whole batch.
export function saveProject(project: Project) {
  const plan = imagePlan(project);
  const done = plan.immediate ? writeProject(project, plan) : saveImagesAndProject(project, plan);
  return { immediate: plan.immediate, done };
}

async function saveImagesAndProject(project: Project, plan: ReturnType<typeof imagePlan>) {
  try {
    await writeProject(project, plan);
  } catch (error) {
    if (useBuffers || !(error instanceof DOMException) ||
        !["UnknownError","DataCloneError","AbortError"].includes(error.name)) throw error;
    useBuffers = true;
    await writeProject(project, plan);
  }
}

async function writeProject(project: Project, plan: ReturnType<typeof imagePlan>) {
  const database = await db();
  const { sources, prints, ...settings } = project;
  const { id, title } = settings;
  const incoming = new Map(sources.map(source => [source.id, source]));
  const { cached, first, sameImages, immediate } = plan;
  const prepared = new Map<string,StoredSource>();
  let cover: StoredImage | undefined = first ? incoming.get(first)?.thumbnail : undefined;
  if (immediate && cached?.first === first) {
    cover = cached?.cover;
  } else if (useBuffers && !project.sample) {
    const known = cached?.keys ?? libraryKeys(await database.get("projects", id));
    await Promise.all(sources.map(async source => {
      if (known.has(source.id)) return;
      const full = encode(source.original);
      const [original, preview, thumbnail] = await Promise.all([
        full, source.preview === source.original ? full : encode(source.preview), encode(source.thumbnail)
      ]);
      prepared.set(source.id, { ...source, original, preview, thumbnail });
    }));
    if (first && cover) cover = prepared.get(first)?.thumbnail ?? await encode(cover);
  }
  const tx = database.transaction(["projects", "summaries", "photos", "settings"], "readwrite");
  const operations: Promise<unknown>[] = [];
  if (!sameImages) {
    const existing = cached?.keys ?? libraryKeys(await tx.objectStore("projects").get(id));
    const images = tx.objectStore("photos");
    for (const key of existing) {
      if (!incoming.has(key)) operations.push(images.delete([id, key]));
    }
    for (const [key, source] of incoming) {
      if (!existing.has(key)) operations.push(images.put(prepared.get(key) ?? source, [id, key]));
    }
  }
  operations.push(
    tx.objectStore("projects").put({
      ...settings, sourceIds: [...incoming.keys()],
      prints: prints.map(sheet => ({
        ...sheet, photos: sheet.photos.map(slot => {
          if (!slot) return null;
          const { source, ...photo } = slot;
          return { ...photo, sourceId: source.id };
        })
      }))
    }, id),
    tx.objectStore("summaries").put({
      id, title, count: sources.length, cover, modified: Date.now()
    }, id),
    tx.objectStore("settings").put(id, "current"),
    tx.done
  );
  // Start committing before navigation can interrupt another event loop turn.
  tx.commit?.();
  // A quick redo after a removal must see the removed IDs as missing and put
  // their images back. New files stay serialized until their bytes are saved.
  const next = { id, keys: new Set(incoming.keys()), first, cover };
  if (immediate) savedImages = next;
  try {
    await Promise.all(operations);
  } catch (error) {
    if (savedImages === next) savedImages = undefined;
    throw error;
  }
  knownProjects.add(id);
  if (!immediate) savedImages = next;
  if (!sameImages) changes?.postMessage(id);
}

export async function deleteProject(id: string) {
  const database = await db();
  const tx = database.transaction(["projects", "summaries", "photos"], "readwrite");
  await Promise.all([
    tx.objectStore("projects").delete(id), tx.objectStore("summaries").delete(id),
    tx.objectStore("photos").delete(IDBKeyRange.bound([id, ""], [id, "\uffff"])), tx.done
  ]);
  if (savedImages?.id === id) savedImages = undefined;
  knownProjects.delete(id);
  changes?.postMessage(id);
}
