"use client";

import type { FormEvent } from "react";
import type {
  NotebookFolder,
  NotebookNoteSummary,
  NotebookPagination,
} from "./types";

interface NotesPanelProps {
  notes: NotebookNoteSummary[];
  folders: NotebookFolder[];
  pagination: NotebookPagination;
  page: number;
  selectedNoteId: string | null;
  archived: boolean;
  searchText: string;
  searchQuery: string;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onSearchTextChange: (value: string) => void;
  onSearch: () => void;
  onClearSearch: () => void;
  onSetArchived: (archived: boolean) => void;
  onSelectNote: (noteId: string) => void;
  onCreateNote: () => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

export function NotesPanel({
  notes,
  folders,
  pagination,
  page,
  selectedNoteId,
  archived,
  searchText,
  searchQuery,
  loading,
  busy,
  error,
  onSearchTextChange,
  onSearch,
  onClearSearch,
  onSetArchived,
  onSelectNote,
  onCreateNote,
  onPageChange,
  onRetry,
}: NotesPanelProps) {
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch();
  }

  return (
    <section className="flex min-h-[380px] min-w-0 flex-col border-b border-white/[0.07] bg-background p-5 md:border-b-0 md:border-r">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-accent">
            Your library
          </p>
          <h1 className="mt-1 font-serif text-2xl">Notebook</h1>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onCreateNote}
          className="shrink-0 rounded-lg bg-accent px-3 py-2 text-[11px] font-medium text-[#1B1B1A] transition-colors hover:bg-[#C8AA7E] disabled:opacity-40"
        >
          + New note
        </button>
      </div>

      <form onSubmit={submitSearch} className="mt-5 flex gap-2">
        <label className="sr-only" htmlFor="notebook-search">
          Search active notes
        </label>
        <input
          id="notebook-search"
          type="search"
          maxLength={100}
          disabled={busy}
          value={searchText}
          onChange={(event) => onSearchTextChange(event.target.value)}
          placeholder="Search notes"
          className="h-10 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-surface px-3 text-xs outline-none placeholder:text-white/30 focus:border-accent/50"
        />
        {searchQuery ? (
          <button
            type="button"
            disabled={busy}
            onClick={onClearSearch}
            className="rounded-lg border border-white/[0.08] px-3 text-[11px] text-white/55 hover:text-foreground"
          >
            Clear
          </button>
        ) : (
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg border border-white/[0.08] px-3 text-[11px] text-white/65 hover:border-accent/40 hover:text-accent disabled:opacity-40"
          >
            Search
          </button>
        )}
      </form>

      <div className="mt-4 flex items-center justify-between border-b border-white/[0.07] pb-3">
        <div className="flex gap-1" aria-label="Note archive filter">
          <button
            type="button"
            disabled={busy}
            aria-pressed={!archived}
            onClick={() => onSetArchived(false)}
            className={`rounded-md px-2.5 py-1.5 text-[10px] ${
              !archived
                ? "bg-white/[0.08] text-foreground"
                : "text-white/40 hover:text-white/70"
            }`}
          >
            Active
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={archived && !searchQuery}
            onClick={() => onSetArchived(true)}
            className={`rounded-md px-2.5 py-1.5 text-[10px] ${
              archived && !searchQuery
                ? "bg-white/[0.08] text-foreground"
                : "text-white/40 hover:text-white/70"
            }`}
          >
            Archived
          </button>
        </div>
        <span className="text-[10px] text-white/35">
          {loading ? "Loading" : `${pagination.total} ${pagination.total === 1 ? "note" : "notes"}`}
        </span>
      </div>

      {searchQuery && (
        <p className="mt-3 text-[10px] text-white/40">
        Active notes across all folders matching “{searchQuery}”
        </p>
      )}

      {error && (
        <div className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] p-3">
          <p className="text-xs leading-5 text-[#E1B7AE]" role="alert">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 text-[10px] text-white/60 underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      <div className="mt-3 min-h-[180px] flex-1 overflow-y-auto">
        {loading ? (
          <p className="py-8 text-center text-xs text-white/40" role="status">
            Gathering your notes…
          </p>
        ) : notes.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <p className="font-serif text-lg text-[#D8C6A7]">
              {searchQuery
                ? "Nothing found"
                : archived
                  ? "No archived notes"
                  : "A fresh page"}
            </p>
            <p className="mx-auto mt-2 max-w-[220px] text-xs leading-5 text-white/40">
              {searchQuery
                ? "Try another phrase or clear your search."
                : archived
                  ? "Notes you archive will be kept here."
                  : "Start with a thought you want to keep."}
            </p>
            {!searchQuery && !archived && (
              <button
                type="button"
                disabled={busy}
                onClick={onCreateNote}
                className="mt-4 text-xs text-accent underline underline-offset-4"
              >
                Create a note
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {notes.map((note) => (
              <li key={note.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectNote(note.id)}
                  aria-current={selectedNoteId === note.id ? "page" : undefined}
                  className={`w-full rounded-lg border px-3 py-3 text-left transition-colors ${
                    selectedNoteId === note.id
                      ? "border-accent/20 bg-accent/[0.08]"
                      : "border-transparent hover:bg-white/[0.035]"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span
                      className={`truncate text-xs font-medium ${
                        selectedNoteId === note.id
                          ? "text-[#D8C6A7]"
                          : "text-white/80"
                      }`}
                    >
                      {note.title}
                    </span>
                    <time
                      dateTime={note.updatedAt}
                      className="shrink-0 pt-0.5 text-[9px] text-white/35"
                    >
                      {formatUpdatedAt(note.updatedAt)}
                    </time>
                  </span>
                  <span className="mt-2 flex items-center gap-2 text-[9px] text-white/35">
                    {note.folderId && folderNames.get(note.folderId) ? (
                      <span className="truncate">
                        {folderNames.get(note.folderId)}
                      </span>
                    ) : (
                      <span>Unfiled</span>
                    )}
                    {note.archivedAt && (
                      <span className="rounded border border-white/[0.1] px-1.5 py-0.5 uppercase tracking-wide">
                        Archived
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pagination.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1)}
            className="text-[10px] text-white/55 hover:text-accent disabled:opacity-30"
          >
            ← Previous
          </button>
          <span className="text-[10px] text-white/35">
            {page} / {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages || loading}
            onClick={() => onPageChange(page + 1)}
            className="text-[10px] text-white/55 hover:text-accent disabled:opacity-30"
          >
            Next →
          </button>
        </div>
      )}
    </section>
  );
}
