"use client";

import { useState } from "react";
import type { NotebookFolder, NotebookNote } from "@/features/notebook/types";
import { EquationPreview } from "./equation-preview";
import {
  mathematicsNoteTitle,
  mathematicsSectionLabels,
  mathematicsSectionsByKind,
  type MathematicsDocument,
  type MathematicsNoteKind,
  type MathematicsSection,
} from "./mathematics-content";

interface MathematicsEditorProps {
  note: NotebookNote | null;
  rootFolderId: string;
  folders: NotebookFolder[];
  folderId: string;
  title: string;
  document: MathematicsDocument;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
  deleting: boolean;
  error: string | null;
  onTitleChange: (value: string) => void;
  onTopicChange: (folderId: string) => void;
  onKindChange: (kind: MathematicsNoteKind) => void;
  onSectionChange: (section: MathematicsSection, value: string) => void;
  onEquationChange: (
    index: number,
    property: "latex" | "display",
    value: string | boolean,
  ) => void;
  onAddEquation: () => void;
  onRemoveEquation: (index: number) => void;
  onSave: () => void;
  onDelete: () => void;
  onBack: () => void;
  onCreateNote: () => void;
}

const kindLabels: Record<MathematicsNoteKind, string> = {
  derivation: "Derivation",
  formula: "Formula",
  "worked-example": "Worked example",
  practice: "Practice note",
  explanation: "Concept note",
};

function folderLabel(
  folder: NotebookFolder,
  folders: NotebookFolder[],
): string {
  const ancestors: string[] = [folder.name];
  let parentId = folder.parentId;
  const visited = new Set<string>();
  while (parentId) {
    if (visited.has(parentId)) break;
    visited.add(parentId);
    const parent = folders.find((item) => item.id === parentId);
    if (!parent) break;
    ancestors.unshift(parent.name);
    parentId = parent.parentId;
  }
  return ancestors.join(" / ");
}

export function MathematicsEditor({
  note,
  rootFolderId,
  folders,
  folderId,
  title,
  document,
  dirty,
  loading,
  saving,
  deleting,
  error,
  onTitleChange,
  onTopicChange,
  onKindChange,
  onSectionChange,
  onEquationChange,
  onAddEquation,
  onRemoveEquation,
  onSave,
  onDelete,
  onBack,
  onCreateNote,
}: MathematicsEditorProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (loading) {
    return (
      <section className="flex min-h-[65vh] items-center justify-center bg-background">
        <p className="text-xs text-white/40" role="status">
          Opening your mathematics note…
        </p>
      </section>
    );
  }

  if (!note) {
    return (
      <section className="flex min-h-[65vh] flex-col items-center justify-center bg-background px-6 text-center">
        <p className="text-[9px] uppercase tracking-[0.18em] text-accent">
          Mathematics workspace
        </p>
        <h2 className="mt-3 font-serif text-2xl">Choose a note to study.</h2>
        <p className="mt-2 max-w-sm text-xs leading-5 text-white/40">
          Open a note from your dashboard, formula library, practice area, or
          topic.
        </p>
        {error && (
          <p role="alert" className="mt-4 text-xs text-[#E1B7AE]">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={onCreateNote}
          className="mt-5 rounded-lg border border-accent/35 px-4 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.08]"
        >
          Create a derivation
        </button>
      </section>
    );
  }

  const visibleSections = mathematicsSectionsByKind[document.kind];

  return (
    <section className="min-w-0 bg-background">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 sm:px-7">
        <button
          type="button"
          onClick={onBack}
          disabled={saving || deleting}
          className="rounded-md px-2 py-1.5 text-xs text-white/45 hover:bg-white/[0.04] hover:text-foreground disabled:opacity-40"
        >
          ← Workspace
        </button>
        <div className="flex items-center gap-3">
          <span
            aria-live="polite"
            className={`text-[10px] ${
              saving ? "text-accent" : dirty ? "text-white/45" : "text-white/30"
            }`}
          >
            {saving ? "Saving…" : dirty ? "Unsaved changes" : "Saved"}
          </span>
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || saving || deleting || !title.trim()}
            className="rounded-md bg-accent px-3.5 py-2 text-[11px] font-medium text-[#1B1B1A] hover:bg-[#C8AA7E] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-5 py-7 sm:px-8 sm:py-10">
        {error && (
          <p
            className="mb-5 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2.5 text-xs text-[#E1B7AE]"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="min-w-0">
            <span className="sr-only">Note title</span>
            <input
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              maxLength={200}
              disabled={saving || deleting}
              placeholder={mathematicsNoteTitle(document.kind)}
              className="w-full border-0 bg-transparent font-serif text-3xl tracking-tight outline-none placeholder:text-white/20 sm:text-4xl"
            />
          </label>
          <label className="flex items-center gap-2 text-[10px] text-white/40">
            Type
            <select
              value={document.kind}
              disabled={saving || deleting}
              onChange={(event) =>
                onKindChange(event.target.value as MathematicsNoteKind)
              }
              className="max-w-40 rounded-md border border-white/[0.1] bg-surface px-2 py-2 text-[10px] text-white/75 outline-none focus:border-accent/50"
            >
              {Object.entries(kindLabels).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-[10px] text-white/40">
            Topic
            <select
              value={folderId}
              disabled={saving || deleting}
              onChange={(event) => onTopicChange(event.target.value)}
              className="max-w-48 rounded-md border border-white/[0.1] bg-surface px-2 py-2 text-[10px] text-white/75 outline-none focus:border-accent/50"
            >
              <option value={rootFolderId}>Mathematics</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folderLabel(folder, folders)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-8 space-y-7">
          {visibleSections.map((section) => (
            <section key={section}>
              <label
                htmlFor={`math-section-${section}`}
                className="text-[9px] uppercase tracking-[0.16em] text-white/40"
              >
                {mathematicsSectionLabels[section]}
              </label>
              <textarea
                id={`math-section-${section}`}
                value={document.sections[section]}
                onChange={(event) =>
                  onSectionChange(section, event.target.value)
                }
                disabled={saving || deleting}
                maxLength={200_000}
                rows={section === "derivation" || section === "solution" ? 7 : 4}
                placeholder={`Write your ${mathematicsSectionLabels[section].toLowerCase()}…`}
                className="mt-2 w-full resize-y rounded-lg border border-white/[0.07] bg-surface px-4 py-3 text-sm leading-6 text-white/75 outline-none placeholder:text-white/20 focus:border-accent/35 disabled:opacity-50"
              />
            </section>
          ))}
        </div>

        <section className="mt-8 rounded-xl border border-white/[0.07] bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[9px] uppercase tracking-[0.16em] text-white/40">
                Mathematical notation
              </p>
              <h3 className="mt-1 font-serif text-lg">Equations</h3>
              <p className="mt-1 text-[10px] text-white/35">
                Enter LaTeX. Preview is rendered locally with KaTeX.
              </p>
            </div>
            <button
              type="button"
              onClick={onAddEquation}
              disabled={saving || deleting}
              className="rounded-md border border-accent/30 px-3 py-2 text-[10px] text-[#D8C6A7] hover:bg-accent/[0.07] disabled:opacity-40"
            >
              Add equation
            </button>
          </div>

          {document.equations.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-white/[0.1] px-3 py-4 text-xs text-white/35">
              No equations added. You can save the note as text, or add LaTeX
              when useful.
            </p>
          ) : (
            <div className="mt-4 space-y-5">
              {document.equations.map((equation, index) => (
                <div
                  key={index}
                  className="rounded-lg border border-white/[0.06] bg-[#202226] p-3 sm:p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-[10px] text-white/45">
                      <input
                        type="checkbox"
                        checked={equation.display}
                        disabled={saving || deleting}
                        onChange={(event) =>
                          onEquationChange(
                            index,
                            "display",
                            event.target.checked,
                          )
                        }
                        className="accent-[#B89B70]"
                      />
                      Display equation
                    </label>
                    <button
                      type="button"
                      disabled={saving || deleting}
                      onClick={() => onRemoveEquation(index)}
                      className="text-[10px] text-white/35 hover:text-[#E1B7AE] disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                  <label className="mt-3 block">
                    <span className="sr-only">LaTeX expression</span>
                    <textarea
                      value={equation.latex}
                      onChange={(event) =>
                        onEquationChange(index, "latex", event.target.value)
                      }
                      disabled={saving || deleting}
                      maxLength={10_000}
                      rows={2}
                      placeholder="e.g. \int_0^1 x\,dx"
                      className="w-full resize-y rounded-md border border-white/[0.08] bg-[#191B1F] px-3 py-2 font-mono text-xs leading-5 text-white/75 outline-none placeholder:text-white/20 focus:border-accent/35 disabled:opacity-50"
                    />
                  </label>
                  <div className="mt-3">
                    <EquationPreview
                      latex={equation.latex}
                      display={equation.display}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
          <p className="text-[10px] text-white/30">
            {document.equations.length} equation
            {document.equations.length === 1 ? "" : "s"} ·{" "}
            {note.updatedAt
              ? `Edited ${new Intl.DateTimeFormat(undefined, {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                }).format(new Date(note.updatedAt))}`
              : "New note"}
          </p>
          <button
            type="button"
            disabled={saving || deleting}
            onClick={() => setConfirmDelete(true)}
            className="rounded-md px-2 py-1.5 text-[10px] text-white/35 hover:text-[#E1B7AE] disabled:opacity-40"
          >
            Delete note
          </button>
        </footer>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 px-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="math-delete-title"
            className="w-full max-w-sm rounded-xl border border-white/[0.1] bg-surface p-6 shadow-2xl"
          >
            <h2 id="math-delete-title" className="font-serif text-xl">
              Delete this note?
            </h2>
            <p className="mt-2 text-xs leading-5 text-white/45">
              It will be removed from active notes in Notebook and Mathematics.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="rounded-md px-3 py-2 text-xs text-white/55 hover:text-foreground disabled:opacity-40"
              >
                Keep note
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={onDelete}
                className="rounded-md bg-[#A95F56] px-3 py-2 text-xs text-white hover:bg-[#B96A60] disabled:opacity-40"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
