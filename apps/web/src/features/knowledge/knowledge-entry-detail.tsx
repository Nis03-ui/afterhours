"use client";

import type { KnowledgeEntry } from "./types";

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

interface KnowledgeEntryDetailProps {
  entry: KnowledgeEntry;
  busy: boolean;
  confirmDelete: boolean;
  actionError: string | null;
  onEdit: () => void;
  onToggleArchive: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

export function KnowledgeEntryDetail({
  entry,
  busy,
  confirmDelete,
  actionError,
  onEdit,
  onToggleArchive,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: KnowledgeEntryDetailProps) {
  return (
    <article className="min-w-0 bg-[#1B1D21] p-5 sm:p-7 xl:p-10">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
            {entry.topic?.name ?? "Unsorted"}
            {entry.archivedAt ? " · Archived" : " · Knowledge entry"}
          </p>
          <h2 className="mt-2 break-words font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
            {entry.title}
          </h2>
          <p className="mt-2 text-[10px] text-white/35">
            Updated {formatDate(entry.updatedAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            className="rounded-lg border border-white/[0.1] px-3 py-2 text-[10px] text-white/65 transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-40"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onToggleArchive}
            className="rounded-lg border border-white/[0.1] px-3 py-2 text-[10px] text-white/55 transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-40"
          >
            {entry.archivedAt ? "Restore" : "Archive"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onRequestDelete}
            className="rounded-lg px-3 py-2 text-[10px] text-white/40 transition-colors hover:text-[#E1B7AE] disabled:opacity-40"
          >
            Delete
          </button>
        </div>
      </header>

      {actionError && (
        <p
          className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2 text-xs leading-5 text-[#E1B7AE]"
          role="alert"
        >
          {actionError}
        </p>
      )}

      {confirmDelete && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] p-3">
          <p className="text-xs leading-5 text-[#E1B7AE]">
            Permanently delete this entry and its links? This cannot be undone.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancelDelete}
              className="rounded-md px-3 py-1.5 text-[10px] text-white/55 hover:text-foreground disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirmDelete}
              className="rounded-md bg-[#8B5148] px-3 py-1.5 text-[10px] text-white disabled:opacity-40"
            >
              Delete permanently
            </button>
          </div>
        </div>
      )}

      {entry.summary && (
        <section className="mt-7 border-l-2 border-accent/45 pl-4">
          <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">
            In brief
          </p>
          <p className="mt-2 text-sm leading-6 text-[#D8D2C7]">
            {entry.summary}
          </p>
        </section>
      )}

      <div className="mx-auto mt-7 max-w-3xl">
        <div className="min-h-32 whitespace-pre-wrap break-words text-sm leading-7 text-white/75">
          {entry.content || (
            <span className="italic text-white/30">
              This entry has no explanation yet.
            </span>
          )}
        </div>

        {entry.keyConcepts.length > 0 && (
          <section className="mt-8 border-t border-white/[0.07] pt-5">
            <h3 className="text-[9px] uppercase tracking-[0.18em] text-white/40">
              Key concepts
            </h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {entry.keyConcepts.map((concept) => (
                <li
                  key={concept}
                  className="rounded-full border border-accent/20 bg-accent/[0.07] px-3 py-1.5 text-[10px] text-[#D8C6A7]"
                >
                  {concept}
                </li>
              ))}
            </ul>
          </section>
        )}

        {entry.tags.length > 0 && (
          <section className="mt-6">
            <h3 className="text-[9px] uppercase tracking-[0.18em] text-white/40">
              Tags
            </h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {entry.tags.map((tag) => (
                <li
                  key={tag.id}
                  className="rounded-full bg-white/[0.055] px-3 py-1.5 text-[10px] text-white/55"
                >
                  {tag.name}
                </li>
              ))}
            </ul>
          </section>
        )}

        {entry.sources.length > 0 && (
          <section className="mt-6">
            <h3 className="text-[9px] uppercase tracking-[0.18em] text-white/40">
              Sources and references
            </h3>
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {entry.sources.map((source) => (
                <li key={source.id} className="py-2">
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-xs text-accent underline decoration-accent/30 underline-offset-4 hover:text-[#D2B58B]"
                  >
                    {source.label ?? source.url}
                  </a>
                  {source.label && (
                    <p className="mt-1 break-all text-[9px] text-white/35">
                      {source.url}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {entry.noteReferences.length > 0 && (
          <section className="mt-6">
            <h3 className="text-[9px] uppercase tracking-[0.18em] text-white/40">
              Connected workspace notes
            </h3>
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {entry.noteReferences.map((reference) => {
                const unavailable =
                  reference.archivedAt !== null ||
                  reference.deletedAt !== null;
                return (
                  <li
                    key={reference.noteId}
                    className="flex min-w-0 items-center justify-between gap-3 py-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs text-white/75">
                        {reference.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[9px] text-white/35">
                        {reference.folderName ?? "Unfiled"}
                        {unavailable ? " · no longer active" : ""}
                      </span>
                    </span>
                    <time
                      dateTime={reference.updatedAt}
                      className="shrink-0 text-[9px] text-white/30"
                    >
                      {formatDate(reference.updatedAt)}
                    </time>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <footer className="mt-8 flex flex-wrap gap-x-5 gap-y-1 border-t border-white/[0.07] pt-4 text-[9px] text-white/30">
          <span>Created {formatDate(entry.createdAt)}</span>
          <span>Last revisited {formatDate(entry.updatedAt)}</span>
        </footer>
      </div>
    </article>
  );
}
