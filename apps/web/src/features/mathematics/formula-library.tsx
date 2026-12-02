"use client";

import type { NotebookPagination } from "@/features/notebook/types";
import { EquationPreview } from "./equation-preview";
import type { MathematicsNoteEntry } from "./types";

interface FormulaLibraryProps {
  rootExists: boolean;
  entries: MathematicsNoteEntry[];
  allMathNotes: MathematicsNoteEntry[];
  pagination: NotebookPagination | null;
  page: number;
  loading: boolean;
  error: string | null;
  onOpenNote: (noteId: string) => void;
  onCreateFormula: () => void;
  onCreateSpace: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}

export function FormulaLibrary({
  rootExists,
  entries,
  allMathNotes,
  pagination,
  page,
  loading,
  error,
  onOpenNote,
  onCreateFormula,
  onCreateSpace,
  onPageChange,
  onRetry,
}: FormulaLibraryProps) {
  return (
    <section className="min-w-0 bg-background">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] px-5 py-7 sm:px-8 sm:py-9">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
            Reference
          </p>
          <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight">
            Formula library
          </h2>
          <p className="mt-2 max-w-xl text-xs leading-5 text-white/40">
            Formulas are saved as notes in your Mathematics folders, with their
            expression, topic, and explanation together.
          </p>
        </div>
        <button
          type="button"
          disabled={!rootExists}
          onClick={onCreateFormula}
          className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7E] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Create formula
        </button>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-9">
        {error && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3">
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

        {!rootExists ? (
          <div className="rounded-xl border border-white/[0.07] bg-surface px-5 py-12 text-center">
            <h3 className="font-serif text-xl">Set up your Mathematics space.</h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/40">
              The formula library stores entries in your existing Notebook
              folders and notes.
            </p>
            <button
              type="button"
              onClick={onCreateSpace}
              className="mt-5 rounded-lg border border-accent/35 px-4 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.08]"
            >
              Create Mathematics space
            </button>
          </div>
        ) : loading ? (
          <p className="py-12 text-center text-xs text-white/40" role="status">
            Looking through your formula notes…
          </p>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-white/[0.07] bg-surface px-5 py-12 text-center">
            <h3 className="font-serif text-xl">No formulas saved yet.</h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/40">
              Create a formula note to store its expression, topic, and
              explanation together.
            </p>
            <button
              type="button"
              disabled={!rootExists}
              onClick={onCreateFormula}
              className="mt-5 rounded-lg border border-accent/35 px-4 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.08] disabled:opacity-40"
            >
              Create a formula
            </button>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {entries.map(({ note, document, folderName }) => {
              const related = allMathNotes
                .filter(
                  (entry) =>
                    entry.note.id !== note.id &&
                    entry.note.folderId === note.folderId,
                )
                .slice(0, 3);
              return (
                <article
                  key={note.id}
                  className="min-w-0 rounded-xl border border-white/[0.07] bg-surface p-5 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase tracking-[0.14em] text-accent/80">
                        {folderName ?? "Mathematics"}
                      </p>
                      <h3 className="mt-2 truncate font-serif text-xl">
                        {note.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenNote(note.id)}
                      className="shrink-0 rounded-md px-2.5 py-1.5 text-[10px] text-white/50 hover:bg-white/[0.05] hover:text-accent"
                    >
                      Edit
                    </button>
                  </div>
                  {document.equations[0] && (
                    <div className="mt-4">
                      <EquationPreview
                        latex={document.equations[0].latex}
                        display={document.equations[0].display}
                      />
                    </div>
                  )}
                  {document.sections.explanation && (
                    <p className="mt-4 whitespace-pre-wrap text-xs leading-6 text-white/55">
                      {document.sections.explanation}
                    </p>
                  )}
                  <div className="mt-5 border-t border-white/[0.07] pt-3">
                    <p className="text-[9px] uppercase tracking-[0.13em] text-white/30">
                      Related notes
                    </p>
                    {related.length === 0 ? (
                      <p className="mt-2 text-[10px] text-white/35">
                        No other notes in this topic yet.
                      </p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {related.map(({ note: relatedNote }) => (
                          <button
                            type="button"
                            key={relatedNote.id}
                            onClick={() => onOpenNote(relatedNote.id)}
                            className="max-w-full truncate rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-white/50 hover:border-accent/30 hover:text-[#D8C6A7]"
                          >
                            {relatedNote.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between border-t border-white/[0.07] pt-4">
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
      </div>
    </section>
  );
}
