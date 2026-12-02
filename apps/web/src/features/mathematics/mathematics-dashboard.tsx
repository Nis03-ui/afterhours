"use client";

import type { NotebookFolder } from "@/features/notebook/types";
import type {
  MathematicsNoteKind,
} from "./mathematics-content";
import type { MathematicsNoteEntry } from "./types";

interface MathematicsDashboardProps {
  rootExists: boolean;
  rootFolderId: string | null;
  folders: NotebookFolder[];
  notes: MathematicsNoteEntry[];
  loading: boolean;
  error: string | null;
  onCreateSpace: () => void;
  onCreateNote: (kind: MathematicsNoteKind) => void;
  onOpenNote: (noteId: string) => void;
  onSelectFolder: (folderId: string) => void;
  onRetry: () => void;
}

const quickActions: {
  kind: MathematicsNoteKind;
  label: string;
  description: string;
}[] = [
  {
    kind: "explanation",
    label: "Concept note",
    description: "Capture a concept in your own words",
  },
  {
    kind: "derivation",
    label: "Derivation",
    description: "Work through a result step by step",
  },
  {
    kind: "formula",
    label: "Formula",
    description: "Capture an expression and its meaning",
  },
  {
    kind: "worked-example",
    label: "Worked example",
    description: "Record a complete example",
  },
  {
    kind: "practice",
    label: "Practice note",
    description: "Keep questions, solutions, and corrections",
  },
];

function formatEdited(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

export function MathematicsDashboard({
  rootExists,
  rootFolderId,
  folders,
  notes,
  loading,
  error,
  onCreateSpace,
  onCreateNote,
  onOpenNote,
  onSelectFolder,
  onRetry,
}: MathematicsDashboardProps) {
  const subjects = rootFolderId
    ? folders.filter((folder) => folder.parentId === rootFolderId)
    : [];
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const topicRecency = new Map<string, MathematicsNoteEntry>();
  for (const entry of notes) {
    if (!entry.note.folderId || !folderById.has(entry.note.folderId)) continue;
    const existing = topicRecency.get(entry.note.folderId);
    if (
      !existing ||
      new Date(entry.note.updatedAt).valueOf() >
        new Date(existing.note.updatedAt).valueOf()
    ) {
      topicRecency.set(entry.note.folderId, entry);
    }
  }
  const recentlyStudied = [...topicRecency.entries()]
    .map(([folderId, entry]) => ({
      folder: folderById.get(folderId)!,
      entry,
    }))
    .sort(
      (left, right) =>
        new Date(right.entry.note.updatedAt).valueOf() -
        new Date(left.entry.note.updatedAt).valueOf(),
    )
    .slice(0, 4);

  return (
    <section className="min-w-0 bg-background">
      <header className="border-b border-white/[0.07] px-5 py-7 sm:px-8 sm:py-9">
        <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
          A focused study
        </p>
        <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight sm:text-4xl">
          Mathematics
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/45">
          Build a connected record of definitions, ideas, derivations, and
          worked examples.
        </p>
      </header>

      <div className="mx-auto max-w-6xl space-y-9 px-5 py-7 sm:px-8 sm:py-9">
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

        {!rootExists && (
          <section className="rounded-xl border border-accent/20 bg-surface p-6 sm:p-8">
            <p className="text-[9px] uppercase tracking-[0.17em] text-accent">
              Begin your workspace
            </p>
            <h3 className="mt-3 font-serif text-2xl">
              Create a home for your mathematics notes.
            </h3>
            <p className="mt-2 max-w-xl text-xs leading-6 text-white/45">
              Subjects and topics will be stored as folders in your existing
              Notebook account. Your notes remain editable from either
              workspace.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={onCreateSpace}
              className="mt-5 rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7E] disabled:opacity-40"
            >
              Create Mathematics space
            </button>
          </section>
        )}

        {rootExists && (
          <>
            <section>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.17em] text-white/35">
                    Organize your study
                  </p>
                  <h3 className="mt-1 font-serif text-xl">Subjects</h3>
                </div>
                <span className="text-[10px] text-white/30">
                  {subjects.length} {subjects.length === 1 ? "subject" : "subjects"}
                </span>
              </div>
              {subjects.length === 0 ? (
                <p className="mt-4 rounded-lg border border-white/[0.07] px-4 py-5 text-xs text-white/40">
                  Create a subject from the sidebar to start a topic hierarchy.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {subjects.map((subject) => {
                    const topicCount = folders.filter(
                      (folder) => folder.parentId === subject.id,
                    ).length;
                    return (
                      <button
                        key={subject.id}
                        type="button"
                        onClick={() => onSelectFolder(subject.id)}
                        className="rounded-xl border border-white/[0.07] bg-surface p-4 text-left transition-colors hover:border-accent/30"
                      >
                        <span className="text-[9px] uppercase tracking-[0.13em] text-accent/80">
                          Subject
                        </span>
                        <span className="mt-2 block font-serif text-lg">
                          {subject.name}
                        </span>
                        <span className="mt-2 block text-[10px] text-white/35">
                          {topicCount} {topicCount === 1 ? "topic" : "topics"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="grid gap-8 xl:grid-cols-[1.25fr_0.75fr]">
              <div>
                <div>
                  <p className="text-[9px] uppercase tracking-[0.17em] text-white/35">
                    Continue where you left off
                  </p>
                  <h3 className="mt-1 font-serif text-xl">Recently studied</h3>
                  <p className="mt-1 text-[10px] text-white/30">
                    Based on the latest edits to notes in each topic.
                  </p>
                </div>
                {loading ? (
                  <p className="mt-4 text-xs text-white/40" role="status">
                    Gathering your notes…
                  </p>
                ) : recentlyStudied.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-white/[0.07] px-4 py-5 text-xs text-white/40">
                    Topics with notes will appear here after you begin studying.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-surface">
                    {recentlyStudied.map(({ folder, entry }) => (
                      <button
                        type="button"
                        key={folder.id}
                        onClick={() => onSelectFolder(folder.id)}
                        className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left hover:bg-white/[0.025]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs text-white/80">
                            {folder.name}
                          </span>
                          <span className="mt-1 block truncate text-[10px] text-white/35">
                            {entry.note.title}
                          </span>
                        </span>
                        <span className="shrink-0 text-[9px] text-white/30">
                          {formatEdited(entry.note.updatedAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div>
                  <p className="text-[9px] uppercase tracking-[0.17em] text-white/35">
                    Make a new page
                  </p>
                  <h3 className="mt-1 font-serif text-xl">Quick actions</h3>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  {quickActions.map((action) => (
                    <button
                      type="button"
                      key={action.kind}
                      disabled={!rootExists || loading}
                      onClick={() => onCreateNote(action.kind)}
                      className="rounded-lg border border-white/[0.07] bg-surface px-4 py-3 text-left transition-colors hover:border-accent/30 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="block text-xs text-[#D8C6A7]">
                        {action.label}
                      </span>
                      <span className="mt-1 block text-[10px] text-white/35">
                        {action.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.17em] text-white/35">
                    Your work
                  </p>
                  <h3 className="mt-1 font-serif text-xl">
                    Recently edited notes
                  </h3>
                </div>
                <span className="text-[10px] text-white/30">
                  {notes.length} {notes.length === 1 ? "note" : "notes"}
                </span>
              </div>
              {loading ? (
                <p className="mt-4 text-xs text-white/40" role="status">
                  Loading notes…
                </p>
              ) : notes.length === 0 ? (
                <p className="mt-4 rounded-lg border border-white/[0.07] px-4 py-5 text-xs text-white/40">
                  No mathematics notes yet. Start with a formula, derivation, or
                  worked example.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {notes.slice(0, 6).map(({ note, document, folderName }) => (
                    <button
                      type="button"
                      key={note.id}
                      onClick={() => onOpenNote(note.id)}
                      className="min-w-0 rounded-xl border border-white/[0.07] bg-surface p-4 text-left transition-colors hover:border-accent/30"
                    >
                      <span className="text-[9px] uppercase tracking-[0.13em] text-accent/80">
                        {document.kind.replaceAll("-", " ")}
                      </span>
                      <span className="mt-2 block truncate font-serif text-base">
                        {note.title}
                      </span>
                      <span className="mt-2 block truncate text-[10px] text-white/35">
                        {folderName ?? "Mathematics"} · Edited{" "}
                        {formatEdited(note.updatedAt)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </section>
  );
}
