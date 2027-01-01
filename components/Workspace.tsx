"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Copy, Expand, FilePlus2, ImagePlus, Pencil, Minus, Plus, Shrink, Trash2, Upload } from "lucide-react";
import { useCollageStore } from "@/store/useCollageStore";
import { printCount } from "@/lib/layout";
import { capacity, filledSlots, framesByPrint, type Uses } from "@/lib/photos";
import { IconButton, Modal, Thumb } from "./Controls";
import { Print } from "./Print";
import { PhotoTools, PrintTools, SourceTools } from "./Toolbar";
import { ContextMenu, isMenuKey, menuPosition, type MenuPosition } from "./ContextMenu";
import { AllUsed, PhotoFilters, usageSummary, UsedMark, usePhotoList } from "./PhotoFilters";

interface WorkspaceProps {
  add: (index?: number) => void;
  uses: Uses;
  dropFiles: (files: File[], index?: number) => void;
  editLayout: (index?: number) => void;
  expanded: boolean;
  expand: () => void;
}

export function Workspace({ add, uses, dropFiles, expanded, expand, editLayout }: WorkspaceProps) {
  const { project, page, go, selected, select, mode, setMode, swap, place, addPrint, duplicatePrint, deletePrint } = useCollageStore();
  const sheet = project.prints[page];
  const offset = project.prints.slice(0, page).reduce((start, previous) => start + capacity(previous), 0);
  const count = printCount(project);
  const source = mode && mode.kind !== "swap" ? project.sources.find(item => item.id === mode.sourceId) : undefined;
  const slots = source ? uses.get(source.id) ?? [] : [];
  const highlight = mode?.kind === "uses" && slots.length ? source?.id : undefined;
  const matches = framesByPrint(slots);
  const describePrint = (i: number) => {
    const frames = matches.get(i);
    if (!highlight || !frames || !source) return;
    return source.name + (frames.length === 1 ? " · Frame " : " · Frames ") + frames.join(", ");
  };
  const [context, setContext] = useState<{ index: number; position: MenuPosition }>();
  const [printMenu, setPrintMenu] = useState<{ page: number; position: MenuPosition }>();
  const [picker, setPicker] = useState<number>();
  const choices = usePhotoList(uses);
  const pick = (index: number) => project.sources.length ? setPicker(index) : add(index);
  const close = () => mode ? setMode(null) : select(null);
  const choose = (index: number) => {
    if (mode?.kind === "place") place(mode.sourceId, index);
    else if (mode?.kind === "swap" && selected !== null) {
      if (index === selected) setMode(null);
      else if (sheet.photos[index]) swap(selected, index);
    } else if (sheet.photos[index]) select(index);
    else pick(index);
  };
  const showMenu = (index: number, position: MenuPosition) => {
    select(sheet.photos[index] ? index : null);
    setContext({ index, position });
  };
  const [guides, setGuides] = useState(false);
  const [zoom, setZoom] = useState(100);
  const viewport = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const ratio = sheet.width/sheet.height;
  const layoutStyle = { "--ratio": ratio, "--zoom": zoom/100 } as CSSProperties;
  useEffect(() => {
    const node = viewport.current!;
    node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
    node.scrollTop = (node.scrollHeight - node.clientHeight) / 2;
  }, [zoom, ratio, page, expanded]);

  useEffect(() => {
    const container = strip.current!;
    const target = container.children[page] as HTMLElement;
    if (!target) return;
    container.scrollLeft = target.offsetLeft - container.offsetLeft + (target.offsetWidth - container.clientWidth) / 2;
  }, [page, count, ratio, expanded]);

  return <main className="workspace" style={layoutStyle} aria-label="Print editor">
    <div className="tool-area">
      {source ? <SourceTools source={source} count={slots.length} pages={[...matches.keys()]} /> :
        selected !== null ?
        <PhotoTools editLayout={editLayout} close={close} replace={pick} context={context?.position} dismiss={() => setContext(undefined)} /> :
        <PrintTools guides={guides} toggleGuides={() => setGuides(!guides)}
          more={position => setPrintMenu({ page, position })} />}
    </div>
    <div className="stage" ref={viewport} onPointerDown={event => {
      if (event.button === 0 && !(event.target as HTMLElement).closest(".cell,.swap-handle")) close();
    }}>
      <div className="stage-bounds">
        <div className="sheet">
          <Print key={sheet.id} sheet={sheet} selected={source ? null : selected} guides={guides}
            highlight={matches.has(page) ? highlight : undefined}
            actions={{ offset, choose, showMenu, dropFiles, picking: mode?.kind === "swap" || mode?.kind === "place",
              canSwap: !mode && filledSlots(sheet).length > 1 }} />
        </div>
      </div>
    </div>
    <div className="filmstrip">
      <div className="page-nav">
        <IconButton label="Previous print" onClick={() => go(page-1)} disabled={!page}><ChevronLeft /></IconButton>
        <span aria-live="polite"><span className="print-label">Print </span>{page + 1} <span className="of">of</span> {count}</span>
        <IconButton label="Next print" onClick={() => go(page+1)} disabled={page + 1 >= count}><ChevronRight /></IconButton>
        <IconButton label="Delete print" title={"Delete print " + (page + 1)} className="delete-print"
          aria-description={"Print " + (page + 1)} disabled={count === 1} onClick={() => deletePrint(page)}>
          <Trash2 />
        </IconButton>
      </div>
      <div className="print-tray">
        <div className="page-list" ref={strip}>
          {project.prints.map((print, i) =>
            <button key={print.id} aria-current={page === i ? "page" : undefined} aria-label={"Print " + (i+1)}
              aria-description={describePrint(i)} style={{ "--ratio": print.width / print.height } as CSSProperties}
              title={"Print " + (i+1)}
              onContextMenu={event => setPrintMenu({ page: i, position: menuPosition(event) })}
              onKeyDown={event => {
                if (isMenuKey(event)) setPrintMenu({ page: i, position: menuPosition(event) });
              }}
              onClick={() => go(i)}>
              <Print sheet={print} highlight={highlight} />
            </button>)}
        </div>
        <button className="add-print" aria-label="Add print" title="Add print" onClick={addPrint}>
          <FilePlus2 /><span>Add print</span>
        </button>
      </div>
      <div className="view-controls">
        <IconButton label="Zoom out" disabled={zoom === 50} onClick={() => setZoom(zoom-10)}><Minus /></IconButton>
        <button className="zoom-number" title="Fit to window" onClick={() => setZoom(100)}>
          <span className="visually-hidden">Fit to window </span>{zoom}%
        </button>
        <IconButton label="Zoom in" disabled={zoom === 200} onClick={() => setZoom(zoom+10)}><Plus /></IconButton>
        <i />
        <IconButton label={expanded ? "Show sidebar" : "Expand workspace"} onClick={expand}>
          {expanded ? <Shrink /> : <Expand />}
        </IconButton>
      </div>
    </div>
    {printMenu && <ContextMenu label={"Print " + (printMenu.page+1) + " actions"} position={printMenu.position}
      close={() => setPrintMenu(undefined)}>
      {printMenu.page === page && <button role="menuitem" onClick={addPrint}><FilePlus2 />Add print</button>}
      {printMenu.page === page && <button role="menuitem" onClick={() => editLayout()}><Pencil />Edit layout</button>}
      <button role="menuitem" onClick={() => duplicatePrint(printMenu.page)}><Copy />Duplicate print</button>
      {count > 1 && <button role="menuitem" className="danger" onClick={() => deletePrint(printMenu.page)}>
        <Trash2 />Delete print
      </button>}
    </ContextMenu>}
    {context && !sheet.photos[context.index] && <ContextMenu label="Empty frame" position={context.position}
      close={() => setContext(undefined)}>
      {project.sources.length > 0 && <button role="menuitem" onClick={() => pick(context.index)}>
        <ImagePlus />Choose photo
      </button>}
      <button role="menuitem" onClick={() => add(context.index)}><Upload />From device</button>
      <button role="menuitem" onClick={() => editLayout(context.index)}><Pencil />Edit frame</button>
    </ContextMenu>}
    {picker !== undefined && <Modal title={sheet.photos[picker] ? "Replace photo" : "Add photo"}
      className="replace-dialog" onClose={() => setPicker(undefined)}>
      <button className="secondary stretch" onClick={() => { add(picker); setPicker(undefined); }}>
        <Upload />From device
      </button>
      <PhotoFilters uses={uses} />
      {!choices.length ? <AllUsed /> : <div className="replace-grid" key={choices.length}>
        {choices.map(item => {
          const count = uses.get(item.id)?.length ?? 0;
          const summary = usageSummary(count);
            const name = "Use " + item.name + (count > 1 ? ", already used " + count + " times" : "");
            return <button key={item.id} title={item.name + " · " + summary} aria-label={name}
              aria-description={count > 1 ? undefined : summary}
            aria-pressed={sheet.photos[picker]?.source.id === item.id} onClick={() => {
              place(item.id, picker);
              setPicker(undefined);
            }}>
            <Thumb source={item.thumbnail} />
            <UsedMark count={count} />
          </button>;
        })}
      </div>}
    </Modal>}
  </main>;
}
