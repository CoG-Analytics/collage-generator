import { frameStyle, layoutFor } from "./templates";
import { composePrint } from "./layout";
import type { Frame, FramedPhoto, PhotoPlacement, PrintSheet, Project, Settings } from "./types";

export interface PhotoUse { page: number; slot: number }
export type Uses = Map<string, PhotoUse[]>;

export function capacity(sheet: Settings) {
  return layoutFor(sheet).slots.length;
}

export function onPrint(sheet: PrintSheet, index: number) {
  return Number.isInteger(index) && index >= 0 && index < capacity(sheet);
}

export function visiblePhotos(sheet: PrintSheet) {
  return sheet.photos.slice(0, capacity(sheet));
}

export function filledSlots(sheet: PrintSheet) {
  return visiblePhotos(sheet).filter((photo): photo is PhotoPlacement => !!photo);
}

export function usesBySource(prints: Project["prints"]): Uses {
  const uses: Uses = new Map();
  prints.forEach((sheet, page) => {
    visiblePhotos(sheet).forEach((photo, slot) => {
      if (!photo) return;
      const id = photo.source.id;
      const entries = uses.get(id) ?? [];
      entries.push({ page, slot });
      uses.set(id, entries);
    });
  });
  return uses;
}

export function unusedPhotos(project: Project, uses = usesBySource(project.prints)) {
  return project.sources.filter(source => !uses.has(source.id));
}

/** Only this print's visible vacancies are eligible. The same calculation
 * drives the Autofill choices and the actual edit. */
export function fillPlan(sheet: PrintSheet, unused: number) {
  const slots = capacity(sheet);
  const available = slots - filledSlots(sheet).length;
  const here = Math.min(available, unused);
  return { slots, here, extra: Math.ceil((unused - here) / slots) };
}

export function framesByPrint(uses: PhotoUse[]) {
  const matches = new Map<number, number[]>();
  for (const { page, slot } of uses) {
    const frames = matches.get(page) ?? [];
    frames.push(slot + 1);
    matches.set(page, frames);
  }
  return matches;
}

/** A frame belongs to the destination. Its incoming photo brings its own crop. */
export function withPicture(slot: PhotoPlacement, incoming: PhotoPlacement): PhotoPlacement {
  return { ...slot, source: incoming.source, crop: incoming.crop };
}

/** Only the renderer needs a combined view of the frame mask and photo crop. */
export function pictureIn(frame?: Frame): FramedPhoto | undefined {
  return frame?.photo ? { ...frame.photo, ...frameStyle(frame) } : undefined;
}

export function pictureAt(sheet: PrintSheet, index: number) {
  return pictureIn(composePrint(sheet).frames[index]);
}

export function putAt(sheet: PrintSheet, index: number, photo: PhotoPlacement) {
  const photos = sheet.photos.slice();
  while (photos.length < index) photos.push(null);
  const target = photos[index];
  photos[index] = target ? withPicture(target, photo) : photo;
  return photos;
}
