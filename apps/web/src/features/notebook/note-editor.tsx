"use client";

import type { NotebookFolder, NotebookNote } from "./types";

interface NoteEditorProps {
  note: NotebookNote | null;
  folders: NotebookFolder[];
  title: string;
  content: string;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  error: string | null;
  onTitleChange: (value: string) => void;
  onContentChange: (value: string) => void;
  onSave: () => void;
  onToggleArchive: () => void;
  onMoveFolder: (folderId: string | null) => void;
  onDelete: () => void;
  onCreateNote: () => void;
  onRetry: () => void;
}

function formatFullDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function NoteEditor({
  note,
  folders,
  title,
  content,
  loading,
  saving,
  dirty,
  error,
  onTitleChange,
  onContentChange,
  onSave,
  onToggleArchive,
  onMoveFolder,
  onDelete,
  onCreateNote,
  onRetry,
}: NoteEditorProps) {
  return (
    <section className="flex min-h-[480px] min-w-0 flex-col bg-[#1B1D21] p-5 sm:p-7 xl:p-10">
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-xs text-white/40" role="status">
            Opening your note…
          </p>
        </div>
      ) : !note ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
          <span className="font-serif text-4xl text-accent/70" aria-hidden="true">
            ✳
          </span>
          <h2 className="mt-5 font-serif text-2xl font-normal">
            Leave room for a thought.
          </h2>
          <p className="mt-2 max-w-sm text-xs leading-6 text-white/45">
            Choose a note to continue, or begin a new page in your notebook.
          </p>
          {error && (
            <div className="mt-4">
              <p className="text-xs text-[#E1B7AE]" role="alert">
                {error}
              </p>
              <button
                type="button"
                disabled={saving}
                onClick={onRetry}
                className="mt-2 text-[10px] text-white/60 underline underline-offset-2 disabled:opacity-40"
              >
                Try loading again
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onCreateNote}
            className="mt-6 rounded-lg border border-accent/35 px-4 py-2.5 text-xs text-[#D8C6A7] transition-colors hover:bg-accent/[0.08] disabled:opacity-40"
          >
            Create a note
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div className="flex items-center gap-3 text-[10px] text-white/35">
              <span>
                {note.archivedAt ? "Archived" : "In your notebook"}
              </span>
              <span aria-hidden="true">·</span>
              <span>Edited {formatFullDate(note.updatedAt)}</span>
            </div>
            <div className="flex items-center gap-3">
              <span
                className={`text-[10px] ${
                  saving
                    ? "text-accent"
                    : dirty
                      ? "text-white/45"
                      : "text-white/35"
                }`}
                aria-live="polite"
              >
                {saving ? "Saving…" : dirty ? "Unsaved changes" : "Saved"}
              </span>
              <button
                type="button"
                disabled={!dirty || saving || !title.trim()}
                onClick={onSave}
                className="rounded-md bg-accent px-3.5 py-2 text-[11px] font-medium text-[#1B1B1A] transition-colors hover:bg-[#C8AA7E] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col pt-8 sm:pt-12">
            <label htmlFor="note-title" className="sr-only">
              Note title
            </label>
            <input
              id="note-title"
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              disabled={saving}
              maxLength={200}
              placeholder="Untitled note"
              className="w-full border-0 bg-transparent font-serif text-3xl font-normal tracking-tight text-foreground outline-none placeholder:text-white/20 sm:text-4xl"
            />
            {error && (
              <p
                className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2 text-xs leading-5 text-[#E1B7AE]"
                role="alert"
              >
                {error}
              </p>
            )}
            <label htmlFor="note-content" className="sr-only">
              Note content
            </label>
            <textarea
              id="note-content"
              value={content}
              onChange={(event) => onContentChange(event.target.value)}
              disabled={saving}
              maxLength={500_000}
              placeholder="Begin wherever you are."
              className="mt-7 min-h-[300px] w-full flex-1 resize-y border-0 bg-transparent text-sm leading-7 text-white/75 outline-none placeholder:text-white/25 sm:leading-8"
            />
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
              <span className="text-[10px] text-white/30">
                {content.length.toLocaleString()} / 500,000 characters
              </span>
              <div className="flex flex-wrap items-center justify-end gap-4">
                <label className="flex items-center gap-2 text-[10px] text-white/40">
                  Folder
                  <select
                    value={note.folderId ?? ""}
                    disabled={saving}
                    onChange={(event) =>
                      onMoveFolder(event.target.value || null)
                    }
                    className="max-w-40 rounded-md border border-white/[0.1] bg-surface px-2 py-1.5 text-[10px] text-white/70 outline-none focus:border-accent/50 disabled:opacity-40"
                  >
                    <option value="">Unfiled</option>
                    {folders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={onToggleArchive}
                  className="text-[11px] text-white/50 transition-colors hover:text-accent disabled:opacity-40"
                >
                  {note.archivedAt ? "Restore to active" : "Archive"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={onDelete}
                  className="text-[11px] text-white/40 transition-colors hover:text-[#E1B7AE] disabled:opacity-40"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
