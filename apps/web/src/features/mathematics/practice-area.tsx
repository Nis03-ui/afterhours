"use client";

import type { NotebookPagination } from "@/features/notebook/types";
import { EquationPreview } from "./equation-preview";
import {
  mathematicsSectionLabels,
  mathematicsSectionsByKind,
} from "./mathematics-content";
import type { MathematicsNoteEntry } from "./types";

interface PracticeAreaProps {
  rootExists: boolean;
  entries: MathematicsNoteEntry[];
  pagination: NotebookPagination | null;
  page: number;
  loading: boolean;
  error: string | null;
  onOpenNote: (noteId: string) => void;
  onCreatePractice: () => void;
  onCreateSpace: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}

export function PracticeArea({
  rootExists,
  entries,
  pagination,
  page,
  loading,
  error,
  onOpenNote,
  onCreatePractice,
  onCreateSpace,
  onPageChange,
  onRetry,
}: PracticeAreaProps) {
  return (
    <section className="min-w-0 bg-background">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] px-5 py-7 sm:px-8 sm:py-9">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
            Active learning
          </p>
          <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight">
            Practice
          </h2>
          <p className="mt-2 max-w-xl text-xs leading-5 text-white/40">
            Store questions, worked solutions, explanations, mistakes, and
            corrections. No automatic evaluation is performed.
          </p>
        </div>
        <button
          type="button"
          disabled={!rootExists}
          onClick={onCreatePractice}
          className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7E] disabled:cursor-not-allowed disabled:opacity-40"
        >
          New practice note
        </button>
      </header>

      <div className="mx-auto max-w-6xl space-y-4 px-5 py-7 sm:px-8 sm:py-9">
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3">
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
              Practice notes are stored in the shared Notebook account.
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
            Loading your practice notes…
          </p>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-white/[0.07] bg-surface px-5 py-12 text-center">
            <h3 className="font-serif text-xl">Practice, at your own pace.</h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/40">
              Write a question, keep your solution, and record any corrections
              for next time.
            </p>
            <button
              type="button"
              disabled={!rootExists}
              onClick={onCreatePractice}
              className="mt-5 rounded-lg border border-accent/35 px-4 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.08] disabled:opacity-40"
            >
              Create a practice note
            </button>
          </div>
        ) : (
          entries.map(({ note, document, folderName }) => (
            <article
              key={note.id}
              className="rounded-xl border border-white/[0.07] bg-surface p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.14em] text-accent/80">
                    {folderName ?? "Mathematics"}
                  </p>
                  <h3 className="mt-2 font-serif text-xl">{note.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  className="rounded-md px-2.5 py-1.5 text-[10px] text-white/50 hover:bg-white/[0.05] hover:text-accent"
                >
                  Edit
                </button>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {mathematicsSectionsByKind.practice.map((section) => {
                  const value = document.sections[section];
                  if (!value) return null;
                  return (
                    <section
                      key={section}
                      className="rounded-lg border border-white/[0.06] bg-[#202226] p-3.5"
                    >
                      <h4 className="text-[9px] uppercase tracking-[0.13em] text-white/35">
                        {mathematicsSectionLabels[section]}
                      </h4>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-white/65">
                        {value}
                      </p>
                    </section>
                  );
                })}
              </div>
              {document.equations.length > 0 && (
                <div className="mt-4 space-y-3">
                  {document.equations.map((equation, index) => (
                    <EquationPreview
                      key={`${index}-${equation.latex}`}
                      latex={equation.latex}
                      display={equation.display}
                    />
                  ))}
                </div>
              )}
            </article>
          ))
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-white/[0.07] pt-4">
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
