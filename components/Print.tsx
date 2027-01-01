"use client";
import { useContext, useId, useState, type CSSProperties, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { composePrint, hasCutout, maskGeometry, placement, slotStyle } from "@/lib/layout";
import { DPI } from "@/lib/constants";
import { framePath, getFrame } from "@/lib/frames";
import { pictureIn } from "@/lib/photos";
import type { Frame, FramedPhoto, PrintSheet, Rect } from "@/lib/types";
import { useCollageStore } from "@/store/useCollageStore";
import { usePhotoUrl } from "./Controls";
import { PhotoDrag } from "./PhotoDrag";
import { useCropGestures } from "./useCropGestures";
import { isMenuKey, menuPosition, type MenuPosition } from "./ContextMenu";
import { SwapHandle } from "./SwapHandle";

export function Picture({ photo, rect, small = false }: { photo: FramedPhoto; rect: Rect; small?: boolean }) {
  const { source, crop } = photo;
  const url = usePhotoUrl(small ? source.thumbnail : source.preview);
  const box = placement(photo, rect);
  const { bounds } = box;
  const image = <img src={url} alt="" draggable={false} loading={small ? "lazy" : "eager"} style={{
    width: box.width / bounds.width * 100 + "%", height: box.height / bounds.height * 100 + "%",
    left: box.cx / bounds.width * 100 + "%", top: box.cy / bounds.height * 100 + "%",
    transform: "translate(-50%,-50%) rotate(" + crop.rotation + "deg) scale(" +
      (crop.flipX ? -1 : 1) + "," + (crop.flipY ? -1 : 1) + ")"
  }} />;
  return <Masked box={box} rect={rect}>{image}</Masked>;
}

function Masked({ box, rect, children }: {
  box: ReturnType<typeof maskGeometry>; rect: Rect; children: ReactNode;
}) {
  const clip = useId();
  const { frame, bounds, angle, maskRatio } = box;
  if (!frame && angle % 180 === 0) return children;
  return <>
    {frame && <svg aria-hidden="true" className="clip-defs" width="0" height="0">
      <defs>
        <clipPath id={clip} clipPathUnits="objectBoundingBox">
          <path d={framePath(frame, maskRatio)} transform={"scale(.01) rotate(" + angle + " 50 50)"} clipRule="evenodd" />
        </clipPath>
      </defs>
    </svg>}
    <span className="photo-mask" style={{
      ...slotStyle(bounds, rect.width, rect.height), clipPath: frame ? "url(#" + clip + ")" : undefined
    }}>{children}</span>
  </>;
}

export function EmptyFrame({ frame, small, editing }: {
  frame: Frame; small?: boolean; editing?: boolean;
}) {
  return <Masked box={maskGeometry(frame, frame.rect)} rect={frame.rect}>
    <span className="placeholder">{!small && !editing && <ImagePlus />}</span>
  </Masked>;
}

interface Actions {
  offset: number;
  choose: (index: number) => void;
  picking: boolean;
  canSwap: boolean;
  showMenu: (index: number, position: MenuPosition) => void;
  dropFiles: (files: File[], index?: number) => void;
}

function Cell({ index, frame, actions, selected, setTarget }: {
  index: number; frame: Frame; actions: Actions; selected: boolean;
  setTarget: (index: number | null) => void;
}) {
  const photo = pictureIn(frame);
  const [over, setOver] = useState(false);
  const [hovered, setHovered] = useState(false);
  const draggedSource = useContext(PhotoDrag)!;
  const { place, changeCrop, finishEdit } = useCollageStore.getState();
  const gestures = useCropGestures(actions.picking ? undefined : photo, frame.rect,
    (patch, group) => changeCrop(index, patch, group), selected ? undefined : () => actions.choose(index), finishEdit);

  return <div className="slot-controls"
    onPointerEnter={event => {
      if (event.pointerType !== "touch" && !event.buttons) setHovered(true);
    }}
    onPointerLeave={() => setHovered(false)}
    onContextMenu={event => actions.showMenu(index, menuPosition(event))}
    onKeyDown={event => { if (isMenuKey(event)) actions.showMenu(index, menuPosition(event)); }}
    onDragOver={event => {
      if (!draggedSource.current && (!event.dataTransfer.types.includes("Files") ||
        Array.from(event.dataTransfer.items).filter(item => item.kind === "file").length > 1)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setOver(true);
    }}
    onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
    }}
    onDrop={event => {
      setOver(false);
      if (!draggedSource.current && event.dataTransfer.files.length !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      if (draggedSource.current) {
        const source = draggedSource.current;
        draggedSource.current = null;
        place(source, index);
      } else actions.dropFiles([event.dataTransfer.files[0]], index);
    }}>
    <button className={"cell" + (over ? " over" : "") + (actions.picking ? " swapping" : "")}
      aria-label={photo ? "Edit photo " + (actions.offset + index + 1) : "Add a photo"} aria-pressed={selected}
      aria-description={[photo?.source.name, getFrame(frame.mask)?.name].filter(Boolean).join(" · ") || undefined}
      {...gestures}
      onClick={event => {
        if (!photo || event.detail === 0 || actions.picking) actions.choose(index);
      }}>
      {photo ? <Picture photo={photo} rect={frame.rect} /> : <EmptyFrame frame={frame} />}
    </button>
    {photo && actions.canSwap && (selected || hovered) &&
      <SwapHandle index={index} source={photo.source} setTarget={setTarget} />}
  </div>;
}

export function Print({ sheet, actions, guides, selected, highlight }: {
  sheet: PrintSheet; actions?: Actions; guides?: boolean; selected?: number | null; highlight?: string;
}) {
  const [target, setTarget] = useState<number | null>(null);
  const { width, height, frames } = composePrint(sheet);
  return <div className={"print" + (actions ? " paper" : " miniature")}
    data-review={highlight ? true : undefined}
    style={{ background: sheet.background, aspectRatio: width + "/" + height }}>
    {frames.map((frame, index) => {
      const { photo, rect } = frame;
      const mask = frame.mask || frame.frameRotation ? maskGeometry(frame, rect).bounds : undefined;
      const size = mask ?? rect;
      const insets = mask && {
        "--mask-x": mask.x * 100 / rect.width + "%", "--mask-y": mask.y * 100 / rect.height + "%"
      };
      return <div className="slot" key={index}
        style={{ ...slotStyle(rect, width, height), zIndex: frame.layer, ...insets } as CSSProperties}
        data-cutout={actions && hasCutout(frame,frames) || undefined}
        data-photo={actions && photo ? index : undefined} data-swap-target={target === index || undefined}
        data-match={highlight && photo?.source.id === highlight ? true : undefined}>
        {actions ? <Cell key={photo?.id ?? index} index={index} frame={frame} actions={actions}
          selected={selected === index} setTarget={setTarget} /> :
          photo ? <Picture photo={pictureIn(frame)!} rect={rect} small /> :
            mask ? <EmptyFrame frame={frame} small /> : null}
        {guides && <div className="guides">
          <span>{+(size.width/DPI).toFixed(2)} × {+(size.height/DPI).toFixed(2)}″</span>
        </div>}
      </div>;
    })}
    {guides && <div className="safe-zone"
      style={{ inset: 100 * (DPI / 8) / height + "% " + 100 * (DPI / 8) / width + "%" }} />}
  </div>;
}
