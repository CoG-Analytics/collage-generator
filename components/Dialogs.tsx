"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Folder, ImagePlus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useCollageStore } from "@/store/useCollageStore";
import { deleteProject, listProjects, loadProject } from "@/lib/storage";
import { pictureIn } from "@/lib/photos";
import { makeId, newProject, sampleProject } from "@/lib/constants";
import { composePrint, placement, printCount, printGeometry } from "@/lib/layout";
import type { Project, ProjectSummary } from "@/lib/types";
import type { Format } from "@/lib/canvasRender";
import type { Library } from "./useLibrary";
import { IconButton, Modal, Thumb } from "./Controls";
import { Print } from "./Print";

export function DownloadDialog({ close }: { close: () => void }) {
  const { project, page } = useCollageStore();
  const total = printCount(project);
  const [all, setAll] = useState(true);
  const [format, setFormat] = useState<Format>("jpg");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const sheet = project.prints[page];
  const { width, height } = printGeometry(sheet);
  const multiple = all && total > 1;
  const count = multiple ? total : 1;
  const selected = all ? project.prints : [sheet];
  const mixed = selected.some(print => print.width !== sheet.width || print.height !== sheet.height);
  const soft = selected.reduce((sum, print) => {
    const { frames } = composePrint(print);
    return sum + frames.filter(frame => {
      const photo = pictureIn(frame);
      return photo && placement(photo, frame.rect).ppi < 150;
    }).length;
  }, 0);
  const submit = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    setProgress(1);
    try {
      const { exportProject } = await import("@/lib/canvasRender");
      await exportProject(project, format, all ? null : page, controller.signal, setProgress);
      close();
    } catch {
      if (!controller.signal.aborted) setError("Download failed. Try one print at a time or a smaller size.");
      setProgress(0);
    } finally {
      abort.current = null;
    }
  };
  return <Modal title="Download" onClose={close} className="download-dialog" locked={progress !== 0}>
    <div className="export-preview">
      <div className="export-mini" style={{ aspectRatio: width + "/" + height }}><Print sheet={sheet} /></div>
      <div>
        <strong>{mixed ? "Multiple print sizes" : sheet.width + " × " + sheet.height + " in"}</strong>
        <p>{mixed ? "" : width + " × " + height + " px · "}300 dpi</p>
      </div>
    </div>
    <fieldset disabled={!!progress}>
      <legend>Format</legend>
      <div className="segments">
        {(["jpg","png","pdf"] as const).map(type =>
          <button key={type} aria-pressed={format === type} onClick={() => setFormat(type)}>{type.toUpperCase()}</button>)}
      </div>
      {total > 1 && <label className="download-range">Prints
        <select aria-label="Prints" value={all ? "all" : "one"} onChange={event => setAll(event.target.value === "all")}>
          <option value="all">All {total} prints{format === "pdf" ? " (PDF)" : " (ZIP)"}</option>
          <option value="one">Current print ({page+1})</option>
        </select>
      </label>}
    </fieldset>
    {soft > 0 && <p className="notice">{soft === 1 ? "1 photo may print blurry." : soft + " photos may print blurry."}</p>}
    {error && <p className="danger" role="alert">{error}</p>}
    {progress ? <div className="progress-row" role="status">
      <progress max={count} value={progress} /><span>{progress} / {count}</span>
      <button className="secondary" onClick={() => abort.current?.abort()}>Cancel</button>
    </div> : <button className="primary stretch" onClick={submit}>
      Download {multiple && format !== "pdf" ? "ZIP" : format.toUpperCase()}
    </button>}
  </Modal>;
}

function ProjectCover({ entry }: { entry: ProjectSummary }) {
  return <span className="project-cover">{entry.cover ? <Thumb source={entry.cover} /> : <Folder />}</span>;
}

export function ProjectsDialog({ library, close }: { library: Library; close: () => void }) {
  const project = useCollageStore(s => s.project);
  const commit = useCollageStore(s => s.commit);
  const [entries, setEntries] = useState<ProjectSummary[]>([]);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummary>();
  useEffect(() => {
    library.save().then(listProjects).then(setEntries).catch(() => setError("Couldn’t open local projects."));
  }, [library.save]);
  const run = async (fn: () => Promise<void>) => {
    setWorking(true);
    try { await fn(); }
    catch { setError("Couldn’t update local projects."); }
    finally { setWorking(false); }
  };
  const open = async (next: Project) => {
    if (await library.open(next)) close();
  };
  const remove = async (entry: ProjectSummary) => {
    await deleteProject(entry.id);
    if (entry.id === project.id) {
      await open(newProject());
    } else {
      setEntries(entries.filter(item => item.id !== entry.id));
      setDeleting(undefined);
    }
  };
  const copy = async () => {
    const next = { ...project, id: makeId(), sample: false, title: project.title.slice(0, 51) + " copy" };
    await open(next);
  };

  if (deleting) return <Modal title="Delete project?" onClose={() => setDeleting(undefined)} locked={working}>
    <p>Remove “{deleting.title}” and its photos from this browser?</p>
    <div className="modal-footer">
      <button className="secondary" onClick={() => setDeleting(undefined)}>Cancel</button>
      <button className="primary" disabled={working} onClick={() => run(() => remove(deleting))}>Delete</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </Modal>;

  return <Modal title="Projects" onClose={close} className="projects-dialog" locked={working}>
    <fieldset disabled={working}>
      <label className="mobile-name">Project name
        <input maxLength={60} defaultValue={project.title}
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          onBlur={event => {
            const title = event.target.value.trim() || project.title;
            event.target.value = title;
            if (title === project.title) return;
            commit({ title });
            setEntries(entries.map(entry => entry.id === project.id ? { ...entry, title } : entry));
          }} />
      </label>
      <div className="project-actions">
        <button className="primary" onClick={() => run(() => open(newProject()))}><Plus /> New project</button>
        <button className="secondary" onClick={() => run(copy)}><Copy /> Make a copy</button>
      </div>
      <h3>Saved in this browser</h3>
      <div className="project-list">
        {entries.filter(entry => entry.id !== "italy").map(entry => <div className="project-line" key={entry.id}>
          <button onClick={() => entry.id === project.id ? close() : run(async () => open(await loadProject(entry.id)))}>
            <ProjectCover entry={entry} />
            <span className="project-info"><strong>{entry.title}</strong><span>{entry.count} {entry.count === 1 ? "photo" : "photos"}</span></span>
            {entry.id === project.id && <Check size={17} />}
          </button>
          <IconButton label={"Delete " + entry.title} onClick={() => setDeleting(entry)}><Trash2 /></IconButton>
        </div>)}
        {!entries.some(entry => entry.id !== "italy") && <p className="notice">No saved projects yet.</p>}
      </div>
      <button className="restore" onClick={() => run(() => open(sampleProject()))}>
        <RotateCcw size={16} /> Open sample project
      </button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </Modal>;
}

const steps = [
  ["Add photos", "Drag a photo into a frame. Choose Unused to see what’s left."],
  ["Choose a layout", "Pick a preset or use Edit to arrange frames. Autofill places unused photos."],
  ["Adjust a photo", "Select a photo to zoom, rotate or change its frame. Drag to reposition it."],
  ["Download", "Choose a ZIP for individual prints or a PDF for printing at home."],
];

export function GuideDialog({ close, add }: { close: () => void; add: () => void }) {
  const [step, setStep] = useState(0);
  const sample = sampleProject();
  if (step === 2) Object.assign(sample.prints[0], { frameStyles: { 0: { mask: "arch" } } });
  return <Modal title="Quick tour" onClose={close} className="guide-dialog">
    <div className={"tour-image tour-" + step}>
      {step === 0 ? sample.sources.slice(0,3).map(source => <Thumb source={source.thumbnail} key={source.id} />) :
        step === 3 ? sample.prints.map(sheet => <Print key={sheet.id} sheet={sheet} />) :
          <Print sheet={{...sample.prints[0], layout: step === 1 ? "grid" : "left"}} />}
    </div>
    <h3>{steps[step][0]}</h3>
    <p>{steps[step][1]}</p>
    <div className="modal-footer">
      <IconButton label="Previous tip" disabled={!step} onClick={() => setStep(step - 1)}><ChevronLeft /></IconButton>
      <span>{step+1} / {steps.length}</span>
      {step < steps.length - 1 ? <button className="primary" onClick={() => setStep(step + 1)}>Next <ChevronRight /></button> :
        <button className="primary" onClick={() => { close(); add(); }}><ImagePlus /> Add photos</button>}
    </div>
  </Modal>;
}
