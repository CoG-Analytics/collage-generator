"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCollageStore } from "@/store/useCollageStore";
import { loadProject, saveProject } from "@/lib/storage";
import type { Project } from "@/lib/types";

export function useLibrary() {
  const [ready, setReady] = useState(false);
  const [issue, setIssue] = useState("");
  const pending = useRef(Promise.resolve());
  const imagesReady = useRef(Promise.resolve());
  const dirty = useRef<Project | null>(null);
  const queued = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    if (dirty.current && !queued.current) {
      // A burst of layout changes needs just the newest snapshot. Read it
      // when the writer is available, instead of queuing stale revisions.
      queued.current = true;
      pending.current = imagesReady.current.then(() => {
        queued.current = false;
        const project = dirty.current!;
        dirty.current = null;
        // Wait for original files and thumbnails to be prepared. Ordinary
        // layout, crop and frame changes can join the IDB queue immediately,
        // even when the preceding transaction has yet to report completion.
        const { immediate, done } = saveProject(project);
        const write = done.then(() => {
          if (useCollageStore.getState().project === project) setIssue("");
        }).catch(() => {
          if (useCollageStore.getState().project !== project) return;
          dirty.current = project;
          setIssue("Couldn’t save on this device. Free up space or download your prints.");
        });
        if (!immediate) imagesReady.current = write;
        return write;
      });
    }
    return pending.current;
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    const init = async () => {
      try {
        const project = await loadProject();
        if (!active) return;
        useCollageStore.getState().setProject(project);
      } catch {
        if (active) setIssue("Local storage is unavailable. Download your prints before closing.");
      }
      if (!active) return;
      setReady(true);
      unsubscribe = useCollageStore.subscribe((state, previous) => {
        if (state.project !== previous.project) {
          dirty.current = state.project;
          if (state.group) {
            clearTimeout(timer.current);
            timer.current = window.setTimeout(save, 400);
          } else void save();
        } else if (previous.group && !state.group) void save();
      });
    };
    void init();
    const flush = () => { void save(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, [save]);

  const open = async (project: Project) => {
    await save();
    if (dirty.current && !window.confirm("This project hasn’t been saved. Leave it anyway?")) return false;
    useCollageStore.getState().setProject(project);
    return true;
  };

  return { ready, issue, dismissIssue: () => setIssue(""), save, open };
}

export type Library = ReturnType<typeof useLibrary>;
