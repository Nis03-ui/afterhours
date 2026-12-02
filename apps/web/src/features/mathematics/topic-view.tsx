"use client";

import type { NotebookFolder } from "@/features/notebook/types";
import type { NotebookPagination } from "@/features/notebook/types";
import { EquationPreview } from "./equation-preview";
import type { MathematicsNoteKind } from "./mathematics-content";
import type { MathematicsNoteEntry } from "./types";

interface TopicViewProps {
  folder: NotebookFolder | null;
  childFolders: NotebookFolder[];
  entries: MathematicsNoteEntry[];
  pagination: NotebookPagination | null;
  page: number;
  loading: boolean;
  error: string | null;
  onSelectFolder: (folderId: string) => void;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (kind: MathematicsNoteKind) => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}

export function TopicView({
  folder,
  childFolders,
  entries,
  pagination,
  page,
  loading,
  error,
  onSelectFolder,
  onOpenNote,
  onCreateNote,
  onPageChange,
  onRetry,
}: TopicViewProps) {
  return (
    <section className="min-w-0 bg-background">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] px-5 py-7 sm:px-8 sm:py-9">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
            Subject / topic
          </p>
          <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight">
            {folder?.name ?? "Select a topic"}
          </h2>
          <p className="mt-2 max-w-xl text-xs leading-5 text-white/40">
            Notes in this topic use the existing Notebook persistence model.
            Select a child topic to study its notes.
          </p>
        </div>
        {folder && (
          <button
            type="button"
            onClick={() => onCreateNote("explanation")}
            className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7E]"
          >
            New note
          </button>
        )}
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-5 py-7 sm:px-8 sm:py-9">
        {childFolders.length > 0 && (
          <section>
            <h3 className="font-serif text-xl">Topics</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {childFolders.map((child) => (
                <button
                  type="button"
                  key={child.id}
                  onClick={() => onSelectFolder(child.id)}
                  className="rounded-full border border-white/[0.1] px-3 py-1.5 text-[10px] text-white/55 hover:border-accent/35 hover:text-[#D8C6A7]"
                >
                  {child.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="flex items-end justify-between gap-4">
            <h3 className="font-serif text-xl">Notes</h3>
            {folder && (
              <button
                type="button"
                onClick={() => onCreateNote("derivation")}
                className="text-[10px] text-[#D8C6A7] hover:text-accent"
              >
                + Derivation
              </button>
            )}
          </div>
          {error && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3">
              <p className="text-xs text-[#E1B7AE]" role="alert">
                {error}
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="text-[10px] text-white/60 underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          )}
          {loading ? (
            <p className="mt-4 text-xs text-white/40" role="status">
              Loading topic notes…
            </p>
          ) : entries.length === 0 ? (
            <p className="mt-4 rounded-lg border border-white/[0.07] px-4 py-6 text-xs text-white/40">
              No notes in this topic yet. Start with an explanation, derivation,
              or worked example.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {entries.map(({ note, document }) => {
                const summary =
                  document.sections.explanation ||
                  document.sections.question ||
                  document.sections.derivation ||
                  document.sections.example;
                return (
                  <button
                    type="button"
                    key={note.id}
                    onClick={() => onOpenNote(note.id)}
                    className="min-w-0 rounded-xl border border-white/[0.07] bg-surface p-4 text-left transition-colors hover:border-accent/30"
                  >
                    <span className="text-[9px] uppercase tracking-[0.13em] text-accent/80">
                      {document.kind.replace(/-/g, " ")}
                    </span>
                    <span className="mt-2 block truncate font-serif text-lg">
                      {note.title}
                    </span>
                    {summary && (
                      <span className="mt-2 line-clamp-3 block whitespace-pre-wrap text-[10px] leading-5 text-white/40">
                        {summary}
                      </span>
                    )}
                    {document.equations[0] && (
                      <span className="mt-3 block">
                        <EquationPreview
                          latex={document.equations[0].latex}
                          display={document.equations[0].display}
                        />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {pagination && pagination.totalPages > 1 && (
            <div className="mt-5 flex items-center justify-between border-t border-white/[0.07] pt-4">
              <span className="text-[10px] text-white/35">
                Page {page} of {pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                  className="rounded-md border border-white/[0.08] px-3 py-1.5 text-[10px] disabled:opacity-30"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => onPageChange(page + 1)}
                  className="rounded-md border border-white/[0.08] px-3 py-1.5 text-[10px] disabled:opacity-30"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
