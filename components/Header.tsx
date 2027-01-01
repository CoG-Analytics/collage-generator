"use client";
import { useState } from "react";
import { CircleHelp, Download, FolderOpen, Pencil, Redo2, Undo2 } from "lucide-react";
import { useCollageStore } from "@/store/useCollageStore";
import { assetUrl } from "@/lib/constants";
import { filledSlots } from "@/lib/photos";
import brand from "@/lib/brand.json";
import { IconButton } from "./Controls";

export type DialogName = "projects" | "download" | "help";

export function Header({ show }: { show: (dialog: DialogName) => void }) {
  const { project, commit, undo, redo, past, future } = useCollageStore();
  const [editing, setEditing] = useState(false);
  const name = editing ? <form className="editing-name" onSubmit={event => {
    event.preventDefault();
    event.currentTarget.querySelector("input")?.blur();
  }}>
    <input autoFocus maxLength={60} aria-label="Project name" defaultValue={project.title}
      onFocus={event => event.target.select()}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.currentTarget.value = project.title;
          event.currentTarget.blur();
        }
      }}
      onBlur={event => {
        const title = event.currentTarget.value.trim();
        if (title && title !== project.title) commit({ title });
        setEditing(false);
      }} />
  </form> :
    <button className="project-name" title="Rename project" onClick={() => setEditing(true)}>
      <span>{project.title}</span><Pencil /></button>;
  return <header className="app-header">
    <div className="header-left">
      <h1 className="brand">
        <img src={assetUrl(brand.mark)} width="80" height="44" alt="CoG" />
        <span>Design Studio</span>
      </h1>
      <i />
      <button className="projects-button" title="Projects" aria-label="Projects" onClick={() => show("projects")}>
        <FolderOpen /> <span>Projects</span>
      </button>
    </div>
    <div className="header-center">{name}</div>
    <div className="header-right">
      <IconButton label="Undo" disabled={!past.length} onClick={undo}><Undo2 /></IconButton>
      <IconButton label="Redo" disabled={!future.length} onClick={redo}><Redo2 /></IconButton>
      <i />
      <IconButton label="Quick tour" onClick={() => show("help")}><CircleHelp /></IconButton>
      <button className="primary download" aria-label="Download" disabled={!project.prints.some(sheet => filledSlots(sheet).length)}
        onClick={() => show("download")}><Download /> <span>Download</span></button>
    </div>
  </header>;
}
