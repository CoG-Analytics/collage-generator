import { Zip, ZipPassThrough } from "fflate";
import { DPI } from "./constants";
import brand from "./brand.json";
import { setPrintDensity } from "./density";
import { canvasBlob, decode, downloadBlob } from "./image";
import { composePrint, layerOrder, printCount } from "./layout";
import { drawPhoto } from "./render";
import { pictureIn } from "./photos";
import type { Project } from "./types";

export type Format = "jpg" | "png" | "pdf";

export async function renderPrint(project: Project, page: number, format: "jpg" | "png", signal: AbortSignal) {
  const sheet = project.prints[page];
  const { width, height, frames } = composePrint(sheet);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Can’t create this print on your device.");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = sheet.background;
    ctx.fillRect(0, 0, width, height);
    for (const i of layerOrder(frames)) {
      const frame = frames[i];
      signal.throwIfAborted();
      const photo = pictureIn(frame);
      if (!photo) continue;
      const { image, close } = await decode(photo.source.original);
      try {
        drawPhoto(ctx, image, photo, frame.rect);
      } finally {
        close();
      }
    }
    const blob = await canvasBlob(canvas, format === "jpg" ? "image/jpeg" : "image/png");
    return setPrintDensity(new Uint8Array(await blob.arrayBuffer()), format);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function exportProject(project: Project, format: Format, onlyPage: number | null,
  signal: AbortSignal, progress: (index: number) => void) {
  const count = printCount(project);
  const pages = onlyPage === null ? Array.from({ length: count }, (_, i) => i) : [onlyPage];
  const title = project.title.replace(/[<>:"/\\|?*]/g, "-").replace(/[. ]+$/, "") || brand.name;
  const filename = (page: number) => title + (count > 1 ? "-" + String(page + 1).padStart(2, "0") : "");
  const pdf = format === "pdf" ? await (await import("pdf-lib")).PDFDocument.create() : null;
  const parts: Blob[] = [];
  const archive = !pdf && pages.length > 1 ? new Zip((err, data) => {
    if (err) throw err;
    parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
  }) : null;

  for (const [i, page] of pages.entries()) {
    signal.throwIfAborted();
    progress(i + 1);
    const data = await renderPrint(project, page, format === "png" ? "png" : "jpg", signal);
    signal.throwIfAborted();
    if (pdf) {
      const image = await pdf.embedJpg(data);
      const width = image.width * 72 / DPI, height = image.height * 72 / DPI;
      pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    } else if (archive) {
      const entry = new ZipPassThrough(filename(page) + "." + format);
      archive.add(entry);
      entry.push(data, true);
    } else {
      downloadBlob(new Blob([data], { type: format === "jpg" ? "image/jpeg" : "image/png" }), filename(page) + "." + format);
    }
  }
  if (pdf) {
    const bytes = await pdf.save();
    signal.throwIfAborted();
    downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
      (onlyPage === null ? title : filename(onlyPage)) + ".pdf");
  } else if (archive) {
    archive.end();
    downloadBlob(new Blob(parts, { type: "application/zip" }), title + ".zip");
  }
}
