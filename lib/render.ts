import { placement } from "./layout";
import { framePath } from "./frames";
import type { FramedPhoto, Rect } from "./types";

export function drawPhoto(ctx: CanvasRenderingContext2D, bitmap: CanvasImageSource, photo: FramedPhoto, slot: Rect) {
  const box = placement(photo, slot);
  const { bounds, frame } = box;
  ctx.save();
  ctx.translate(slot.x + bounds.x, slot.y + bounds.y);
  ctx.beginPath();
  ctx.rect(0, 0, bounds.width, bounds.height);
  ctx.clip();
  if (frame) {
    const transform = ctx.getTransform();
    ctx.scale(bounds.width / 100, bounds.height / 100);
    ctx.translate(50, 50);
    ctx.rotate(box.angle * Math.PI / 180);
    ctx.translate(-50, -50);
    ctx.clip(new Path2D(framePath(frame, box.maskRatio)), "evenodd");
    ctx.setTransform(transform);
  }
  ctx.translate(box.cx, box.cy);
  ctx.rotate(photo.crop.rotation * Math.PI / 180);
  ctx.scale(photo.crop.flipX ? -1 : 1, photo.crop.flipY ? -1 : 1);
  ctx.drawImage(bitmap, -box.width / 2, -box.height / 2, box.width, box.height);
  ctx.restore();
}
