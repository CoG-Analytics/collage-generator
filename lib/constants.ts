import { customLayout, layoutFor } from "./templates";
import type { Crop, FrameStyle, PhotoPlacement, PrintSheet, Project, Settings } from "./types";

export const DPI = 300;
export const MAX_FILE_SIZE = 50 * 1024 * 1024;
export const FILE_TYPES = ".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif";
export const SIZES = [[4, 6], [5, 7], [8, 10], [4, 4], [8, 8], [8.5, 11], [12, 12]];

export const resetCrop = (): Crop => ({
  fit: "cover", zoom: 1, x: 0, y: 0, rotation: 0, flipX: false, flipY: false,
});

export const defaults: Settings = {
  layout: "left", width: 6, height: 4, gap: 6, border: 10, background: "#ffffff"
};

export const makeId = () => crypto.randomUUID();

export function assetUrl(path: string) {
  const embedded = globalThis as typeof globalThis & { studioFiles?: Record<string, string> };
  return embedded.studioFiles?.[path] ?? (process.env.NEXT_PUBLIC_BASE_PATH || "") + path;
}

export function blankPrint(settings: Settings | PrintSheet = defaults): PrintSheet {
  const { layout, width, height, border, gap, background, photoSize } = settings;
  const custom = customLayout(settings);
  const frameStyles: Record<number, FrameStyle> = {};
  if ("photos" in settings && settings.frameStyles) {
    const count = layoutFor(settings).slots.length;
    for (const [key, style] of Object.entries(settings.frameStyles)) {
      if (+key < count) frameStyles[+key] = style;
    }
  }
  return { id: makeId(), photos: [], layout, width, height, border, gap, background,
    ...(custom && { custom }), ...(Object.keys(frameStyles).length && { frameStyles }),
    ...(photoSize && { photoSize }) };
}

export function newProject(): Project {
  return { id: makeId(), title: "Untitled project", prints: [{ ...blankPrint(), starter: true }], sources: [], sample: false };
}

const italy = [
  ["Manarola", 2000, 1333], ["Lemons", 2000, 1333], ["Beach", 2000, 1337],
  ["Flowers", 1331, 2000], ["Vespa", 1326, 2000], ["Boat", 1333, 2000],
  ["Gelato", 1333, 2000], ["Umbrellas", 2000, 1333], ["Positano", 2000, 1333],
] as const;

export function sampleProject() {
  const photos = italy.map(([name, width, height]) => {
    const id = name.toLowerCase();
    const url = "/italy/" + id + ".jpg";
    const crop = resetCrop();
    if (id === "manarola") crop.x = 0.4;
    if (id === "boat") crop.y = -0.62;
    return { id, crop, source: { id, name, width, height, original: url, preview: url, thumbnail: url } };
  });
  const prints = [0, 3, 6].map(start => ({
    ...defaults, id: "italy-" + start, photos: photos.slice(start, start + 3) as PhotoPlacement[]
  }));
  return { id: "italy", title: "Summer in Italy", sample: true, prints, sources: photos.map(photo => photo.source) };
}
