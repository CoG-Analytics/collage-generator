import { assetUrl, MAX_FILE_SIZE } from "./constants";
import type { LibraryPhoto } from "./types";

export function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality = 0.96) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("This print is too large for your device.")), mime, quality
  ));
}

export async function decode(source: Blob | string) {
  let blob = source;
  if (typeof blob === "string") {
    const response = await fetch(assetUrl(blob));
    if (!response.ok) throw new Error("Photo unavailable.");
    blob = await response.blob();
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { image: bitmap, close: () => bitmap.close() };
    } catch {
      // Some browsers only decode the format via HTMLImageElement.
    }
  }
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { image, close: () => image.removeAttribute("src") };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function preview(image: HTMLImageElement | ImageBitmap, max: number) {
  const factor = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * factor));
  canvas.height = Math.max(1, Math.round(image.height * factor));
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create preview.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvasBlob(canvas, "image/webp", 0.91);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function readPhoto(file: File): Promise<LibraryPhoto> {
  if (file.size > MAX_FILE_SIZE) throw new Error("Choose a file under 50 MB.");
  const heic = /\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type);
  if (!heic && !/\.(jpe?g|png|webp)$/i.test(file.name) && !/^image\/(jpeg|png|webp)$/i.test(file.type))
    throw new Error("Choose a JPG, PNG, WebP, HEIC or HEIF photo.");

  // Recognize a re-import even if the file was renamed. Copies still get their
  // own placement IDs and crops. The comparison stays entirely on the device.
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sourceId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  let original: Blob = file;
  let decoded;
  try {
    decoded = await decode(original);
  } catch {
    if (!heic) throw new Error("Couldn’t open this photo.");
    try {
      const { heicTo } = await import("heic-to/next");
      original = await heicTo({ blob: file, type: "image/jpeg", quality: 0.98 });
      decoded = await decode(original);
    } catch {
      throw new Error("Couldn’t convert this photo. Try a JPEG copy.");
    }
  }
  const { image, close } = decoded;
  try {
    const thumbnail = await preview(image, 240);
    const medium = Math.max(image.width, image.height) > 1440 ? await preview(image, 1440) : original;
    return { id: sourceId, original, name: file.name, thumbnail, preview: medium,
      width: image.width, height: image.height };
  } finally {
    close();
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = filename;
  a.href = url;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
