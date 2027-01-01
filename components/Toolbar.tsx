"use client";
import { useState } from "react";
import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, FlipHorizontal2, FlipVertical2, ImagePlus, Maximize,
  MoreHorizontal, Pencil, RectangleHorizontal, RectangleVertical, RotateCcw, RotateCw,
  Scan, Image as FrameImage, Square, Trash2, Undo2, X, ZoomIn } from "lucide-react";
import { SIZES, resetCrop } from "@/lib/constants";
import { getFrame } from "@/lib/frames";
import { cutGrid } from "@/lib/layout";
import { capacity, filledSlots } from "@/lib/photos";
import { frameAngle, frameStyleAt } from "@/lib/templates";
import type { LibraryPhoto } from "@/lib/types";
import { currentPrint, useCollageStore } from "@/store/useCollageStore";
import { IconButton, Modal, Range, Thumb } from "./Controls";
import { FrameIcon } from "./FrameLibrary";
import { FramePicker } from "./FramePicker";
import { ContextMenu, type MenuPosition } from "./ContextMenu";

function SizePicker({ close }: { close: () => void }) {
  const sheet = useCollageStore(currentPrint);
  const { editPrint, changeLayout } = useCollageStore();
  const [pieces, setPieces] = useState(false);
  const [width, setWidth] = useState(String(sheet.width));
  const [height, setHeight] = useState(String(sheet.height));
  const landscape = sheet.width >= sheet.height;
  const valid = [+width, +height].every(n => n >= 1 && n <= 12);
  const fit = pieces && valid ? cutGrid(sheet, +width, +height) : null;
  const changeTab = (toPieces: boolean) => {
    setPieces(toPieces);
    const [w, h] = toPieces ? sheet.photoSize ?? [2, 3] : [sheet.width, sheet.height];
    setWidth(String(w));
    setHeight(String(h));
  };
  const apply = (w: number, h: number) => {
    if (pieces) {
      const result = cutGrid(sheet, w, h);
      if (!result) return;
      changeLayout(result.layout, result.photoSize);
    } else {
      editPrint({ width: w, height: h });
    }
    close();
  };
  return <Modal title="Print size" onClose={close} className="size-dialog">
    <div className="segments">
      <button aria-pressed={!pieces} onClick={() => changeTab(false)}>Paper size</button>
      <button aria-pressed={pieces} onClick={() => changeTab(true)}>Photo size</button>
    </div>
    <div className="sizes">
      {(pieces ? [[2, 3], [3, 4], [2, 2], [2.5, 3.5], [3, 3], [4, 4]] : SIZES).map(([short, long]) => {
        const active = Math.min(+width,+height) === short && Math.max(+width,+height) === long;
        return <button key={short+"-"+long} aria-pressed={active} disabled={pieces && !cutGrid(sheet, short, long)}
          onClick={() => pieces || !landscape ? apply(short, long) : apply(long, short)}>
          {short} × {long} in {active && <Check size={15} />}
        </button>;
      })}
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      if (valid) apply(+width, +height);
    }}>
      <h3>Custom size</h3>
      <div className="dimensions">
        <label>Width (in)<input type="number" value={width} min="1" max="12" required step="0.01"
          onChange={event => setWidth(event.target.value)} /></label>
        <X size={15} />
        <label>Height (in)<input type="number" value={height} min="1" max="12" required step="0.01"
          onChange={event => setHeight(event.target.value)} /></label>
        <button type="submit" className="primary" disabled={!valid || (pieces && !fit)}>Apply</button>
      </div>
      {!valid && <p className="notice">Choose 1 to 12 inches.</p>}
      {pieces && valid && <p className="notice">{fit ?
        fit.count + (fit.count === 1 ? " photo" : " photos") + " per " + sheet.width + " × " + sheet.height + " in print · No spacing" :
        "Too large for this paper."}</p>}
    </form>
  </Modal>;
}

export function PrintTools({ guides, toggleGuides, more }: {
  guides: boolean; toggleGuides: () => void; more: (position: MenuPosition) => void;
}) {
  const sheet = useCollageStore(currentPrint);
  const editPrint = useCollageStore(state => state.editPrint);
  const [sizes, setSizes] = useState(false);
  const { width, height } = sheet;
  const rotate = () => {
    const paper = { width: height, height: width };
    const current = sheet.photoSize;
    const fitted = current && cutGrid({ ...sheet, ...paper }, current[1], current[0]);
    editPrint(fitted ? { ...paper, layout: fitted.layout, photoSize: fitted.photoSize } : paper);
  };
  return <div className="toolbar print-tools" role="group" aria-label="Print settings">
    <button title="Print size" onClick={() => setSizes(true)}>
      <span className="visually-hidden">Print size </span>
      {width > height ? <RectangleHorizontal /> : width === height ? <Square /> : <RectangleVertical />}
      {Math.min(width, height)} × {Math.max(width, height)} in <ChevronDown className="chevron" />
    </button>
    <IconButton label={width >= height ? "Switch to portrait" : "Switch to landscape"}
      disabled={width === height} onClick={rotate}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="10" height="16" rx="1.8" />
        <path d="M16 3c3.2.6 5 3.4 5 6.5V13m-3.4-3.2L21 13l2.4-3.7" />
      </svg>
    </IconButton>
    <i />
    <button aria-pressed={guides} aria-label="Print guides" onClick={toggleGuides}><Scan />Guides</button>
    <IconButton label="More print tools" aria-haspopup="menu" onClick={event => {
      const target = event.currentTarget;
      target.focus({ preventScroll: true });
      const rect = target.getBoundingClientRect();
      more({ x: rect.left, y: rect.bottom + 5 });
    }}><MoreHorizontal /></IconButton>
    {sizes && <SizePicker close={() => setSizes(false)} />}
  </div>;
}

export function SourceTools({ source, count, pages }: { source: LibraryPhoto; count: number; pages: number[] }) {
  const { page, go, mode, setMode } = useCollageStore();
  const previous = pages.filter(p => p < page).at(-1) ?? pages.at(-1);
  const next = pages.find(p => p > page) ?? pages[0];
  const placing = mode?.kind === "place";
  return <div className="toolbar source-tools" role="group" aria-label="Library photo tools">
    <Thumb source={source.thumbnail} />
    {placing ? <span role="status">Choose a frame</span> : <>
      <span role="status">{count === 1 ? "1 use" : count ? count + " uses" : "Not used"}</span>
      {pages.length > 0 && (pages.length > 1 || pages[0] !== page) && <>
        {pages.length > 1 && <IconButton label="Previous print using this photo" onClick={() => go(previous!)}>
          <ChevronLeft />
        </IconButton>}
        <IconButton label="Next print using this photo" onClick={() => go(next)}><ChevronRight /></IconButton>
      </>}
      <i />
      <button onClick={() => setMode({ kind: "place", sourceId: source.id })}><ImagePlus />Place</button>
    </>}
    <i />
    <IconButton label={placing ? "Cancel placement" : "Close photo highlights"} onClick={() => setMode(null)}>
      <X />
    </IconButton>
  </div>;
}

export function PhotoTools({ close, replace, context, dismiss, editLayout }: {
  editLayout: (index: number) => void;
  close: () => void; replace: (index: number) => void; context?: MenuPosition; dismiss: () => void;
}) {
  const sheet = useCollageStore(currentPrint);
  const { selected, mode, setMode, changeCrop, finishEdit, duplicate, remove } = useCollageStore();
  const [dialog, setDialog] = useState<"more" | "frames" | null>(null);
  if (selected === null || !sheet.photos[selected]) return null;
  const { crop } = sheet.photos[selected];
  const frame = getFrame(frameStyleAt(sheet, selected).mask);
  if (mode?.kind === "swap") return <div className="toolbar swap-prompt" role="status">
    <ArrowLeftRight />Choose another photo <IconButton label="Cancel swap" onClick={() => setMode(null)}><X /></IconButton>
  </div>;
  const count = filledSlots(sheet).length;
  const canSwap = count > 1;
  const fit = crop.fit === "contain";
  const actions = [
    { label: "Replace photo", Icon: ImagePlus, run: () => replace(selected) },
    ...(context ? [
      { label: "Change frame", Icon: FrameImage, run: () => setDialog("frames") },
      ...(canSwap ? [{ label: "Swap photos", Icon: ArrowLeftRight, run: () => setMode({ kind: "swap" }) }] : [])
    ] : []),
    { label: "Move & resize", Icon: Pencil, run: () => editLayout(selected) },
    { label: count === capacity(sheet) ? "Duplicate on new print" : "Duplicate", Icon: Copy, run: () => duplicate(selected) },
    { label: "Flip horizontally", Icon: FlipHorizontal2, run: () => changeCrop(selected, { flipX: !crop.flipX }) },
    { label: "Flip vertically", Icon: FlipVertical2, run: () => changeCrop(selected, { flipY: !crop.flipY }) },
    { label: "Rotate left", Icon: RotateCcw, run: () => changeCrop(selected, { rotation: (crop.rotation+270)%360 }) },
    ...(context ? [{ label: "Rotate right", Icon: RotateCw, run: () => changeCrop(selected, { rotation: (crop.rotation+90)%360 }) }] : []),
    { label: "Reset crop", Icon: Undo2, run: () => changeCrop(selected, resetCrop()) },
    { label: "Remove photo", Icon: Trash2, run: () => remove(selected), danger: true },
  ].map(({ label, Icon, run, danger }) =>
    <button key={label} role={context ? "menuitem" : undefined} className={danger ? "danger" : undefined}
      onClick={run}><Icon />{label}</button>
  );
  return <>
    <div role="group" aria-label="Photo tools" className="toolbar photo-tools">
      <ZoomIn className="zoom-icon" />
      <Range label="Photo zoom" min={1} max={5} step={0.01} value={crop.zoom} done={finishEdit}
        change={zoom => changeCrop(selected, { zoom }, "zoom")} />
      <i />
      <IconButton label="Rotate left" className="wide-tool" onClick={() => changeCrop(selected, { rotation: (crop.rotation+270)%360 })}>
        <RotateCcw />
      </IconButton>
      <IconButton label="Rotate right" onClick={() => changeCrop(selected, { rotation: (crop.rotation+90)%360 })}>
        <RotateCw />
      </IconButton>
      <button aria-label="Fit photo" title={fit ? "Fill frame" : "Fit entire photo"} className="fit-control" aria-pressed={fit}
        onClick={() => changeCrop(selected, { fit: fit ? "cover" : "contain", zoom: 1, x: 0, y: 0 })}>
        <Maximize /> <span>Fit</span>
      </button>
      <button className="frame-control" aria-haspopup="dialog" aria-expanded={dialog === "frames"}
        aria-label="Change frame" title={frame ? "Change frame · " + frame.name : "Change frame"} onClick={event => {
          // A pointer click in WebKit can otherwise leave the dialog with no return target.
          event.currentTarget.focus({ preventScroll: true });
          setDialog("frames");
        }}>
        {frame ? <span className="active-frame"><FrameIcon frame={frame} angle={frameAngle(frameStyleAt(sheet, selected))} /></span> : <FrameImage />}
        Frame
      </button>
      <IconButton label="Swap photos" disabled={!canSwap} onClick={() => setMode({ kind: "swap" })}><ArrowLeftRight /></IconButton>
      <IconButton label="More photo tools" onClick={() => setDialog("more")}><MoreHorizontal /></IconButton>
      <i />
      <IconButton label="Done editing" className="done-edit" onClick={close}><Check /></IconButton>
    </div>
    {dialog === "frames" && <FramePicker index={selected} close={() => setDialog(null)} />}
    {context && <ContextMenu label="Photo actions" position={context} close={dismiss}>{actions}</ContextMenu>}
    {dialog === "more" && <Modal title="Photo" className="more-dialog" onClose={() => setDialog(null)}>
      <div className="menu-list" onClick={() => setDialog(null)}>{actions}</div>
    </Modal>}
  </>;
}
