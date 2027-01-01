"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Images, LayoutGrid, SlidersHorizontal, X } from "lucide-react";
import { FILE_TYPES } from "@/lib/constants";
import { readPhoto } from "@/lib/image";
import { usesBySource } from "@/lib/photos";
import { useCollageStore } from "@/store/useCollageStore";
import type { LibraryPhoto } from "@/lib/types";
import { Header, type DialogName } from "./Header";
import { Panel, type PanelView } from "./Panel";
import { PhotoDrag } from "./PhotoDrag";
import { Workspace } from "./Workspace";
import { IconButton, Modal } from "./Controls";
import { DownloadDialog, GuideDialog, ProjectsDialog } from "./Dialogs";
import { useLibrary } from "./useLibrary";
import { LayoutEditor } from "./LayoutEditor";
import { useTemplates } from "./SavedLayouts";

const tabs = { Photos: Images, Layouts: LayoutGrid, Spacing: SlidersHorizontal };

export default function Builder() {
  const library = useLibrary();
  const [message, setMessage] = useState("");
  const book = useTemplates(setMessage);
  const [editing, setEditing] = useState<{ index?: number; blank?: boolean }>();
  const editLayout = (index?: number, blank?: boolean) => setEditing({ index, blank });
  const save = library.save;
  const { project, add, select } = useCollageStore();
  const uses = useMemo(() => usesBySource(project.prints), [project.prints]);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [view, setView] = useState<PanelView>("Photos");
  const [expanded, setExpanded] = useState(false);
  const [arrival, setArrival] = useState<{ count: number }>();
  const [duplicates, setDuplicates] = useState(0);
  useEffect(() => {
    if (!duplicates) return;
    const timer = window.setTimeout(() => setDuplicates(0), 2800);
    return () => window.clearTimeout(timer);
  }, [duplicates]);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{done: number; total: number}>();
  const importing = useRef<AbortController | null>(null);
  const draggedSource = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const replace = useRef<number | undefined>(undefined);
  const openFiles = (index?: number) => {
    replace.current = index;
    input.current!.multiple = index === undefined;
    input.current!.click();
  };
  const dropFiles = useCallback(async (files: File[], index?: number) => {
    setDragging(false);
    if (!files.length || importing.current) return;
    const controller = new AbortController();
    importing.current = controller;
    const photos: LibraryPhoto[] = [];
    const errors: string[] = [];
    setProgress({done: 0, total: files.length});
    setMessage("");
    setDuplicates(0);
    try {
      for (const [i, file] of files.entries()) {
        if (controller.signal.aborted) break;
        try {
          photos.push(await readPhoto(file));
        } catch (error) {
          errors.push(file.name + " — " + (error instanceof Error ? error.message : "Can’t open file."));
        }
        setProgress({done: i + 1, total: files.length});
      }
      if (controller.signal.aborted) return;
      const count = add(photos, index);
      // Finish writing new originals before ending the import. A quick
      // undo or reload can then rely on the whole batch being available.
      if (count) await save();
      if (index === undefined && photos.length) {
        setView("Photos");
        if (count) setArrival({ count });
        setDuplicates(photos.length - count);
      }
      if (errors.length) setMessage(errors[0] + (errors.length > 1 ? " (+" + (errors.length-1) + ")" : ""));
    } finally {
      setProgress(undefined);
      importing.current = null;
    }
  }, [add, save]);

  const closeDialog = () => setDialog(null);
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (document.querySelector("dialog[open]") || (event.target as HTMLElement)?.closest("input,textarea")) return;
      const files = Array.from(event.clipboardData?.files || []);
      if (files.length) void dropFiles(files);
    };
    const key = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]") || (event.target as HTMLElement)?.closest("input,select,textarea")) return;
      const state = useCollageStore.getState();
      const command = event.metaKey || event.ctrlKey;
      if (command && ["z","y"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        if (event.shiftKey || event.key.toLowerCase() === "y") state.redo();
        else state.undo();
      } else if (event.key === "Escape") {
        if (state.mode) state.setMode(null);
        else if (state.selected !== null) select(null);
        else setExpanded(false);
      } else if ((event.target as HTMLElement)?.closest(".panel, .mobile-tabs")) {
        return;
      } else if (!state.mode && state.selected !== null && (event.key === "Backspace" || event.key === "Delete")) {
        event.preventDefault();
        state.remove(state.selected);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        state.go(state.page + (event.key === "ArrowRight" ? 1 : -1));
      }
    };
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("keydown", key);
    };
  }, [select, dropFiles]);

  if (!library.ready) return <main aria-label="Opening project" aria-busy="true" />;

  return <div className={"editor" + (expanded ? " expanded" : "")}
    onDragOver={event => {
      if (!draggedSource.current && event.dataTransfer.types.includes("Files")) {
        // A single file over a frame has its own drop highlight.
        const overFrame = event.defaultPrevented;
        event.preventDefault();
        setDragging(!overFrame && !document.querySelector("dialog[open]"));
      }
    }}
    onDragLeave={event => {
      if (!event.relatedTarget) setDragging(false);
    }}
    onDrop={event => {
      event.preventDefault();
      draggedSource.current = null;
      setDragging(false);
      if (!document.querySelector("dialog[open]")) void dropFiles(Array.from(event.dataTransfer.files));
    }}>
    <Header show={setDialog} />
    <PhotoDrag value={draggedSource}>
      <Panel book={book} editLayout={editLayout} view={view} add={() => openFiles()} uses={uses} arrival={arrival} />
      <Workspace editLayout={editLayout} add={openFiles} uses={uses} dropFiles={dropFiles}
        expanded={expanded} expand={() => setExpanded(!expanded)} />
    </PhotoDrag>
    <nav className="mobile-tabs" aria-label="Editing tools">
      {(Object.keys(tabs) as PanelView[]).map(name => {
        const Icon = tabs[name];
        return <button key={name} aria-pressed={name === view}
          onClick={() => { select(null); setView(name); }}><Icon />{name}</button>;
      })}
    </nav>
    <input type="file" hidden multiple ref={input} accept={FILE_TYPES} aria-label="Choose photos"
      onChange={event => {
        void dropFiles(Array.from(event.currentTarget.files || []), replace.current);
        event.currentTarget.value = "";
      }} />
    {dragging && <div className="file-overlay" aria-hidden="true">Add photos</div>}
    {!!duplicates && !message && !library.issue && <div className="toast" role="status">
      {duplicates === 1 ? "Photo already in library" : duplicates + " photos already in library"}
    </div>}
    {(message || library.issue) && <div className="toast" role="alert">
      <span>{message || library.issue}</span>
      <IconButton label="Dismiss" onClick={() => message ? setMessage("") : library.dismissIssue()}><X /></IconButton>
    </div>}
    {editing && <LayoutEditor {...editing} book={book} close={() => setEditing(undefined)}
      onSaveError={() => setMessage("Layout applied to this print. Couldn’t save it in Custom on this device.")} />}
    {dialog === "download" && <DownloadDialog close={closeDialog} />}
    {dialog === "projects" && <ProjectsDialog library={library} close={closeDialog} />}
    {dialog === "help" && <GuideDialog close={closeDialog} add={() => openFiles()} />}
    {progress && <Modal title="Adding photos" onClose={() => importing.current?.abort()} locked>
      <div className="progress-row" role="status">
        <progress max={progress.total} value={progress.done} />
        <span>{progress.done} / {progress.total}</span>
        <button className="secondary" disabled={progress.done === progress.total}
          onClick={() => importing.current?.abort()}>Cancel</button>
      </div>
    </Modal>}
  </div>;
}
