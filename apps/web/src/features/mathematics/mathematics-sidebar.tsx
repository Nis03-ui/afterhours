"use client";

import { useState } from "react";
import type { NotebookFolder } from "@/features/notebook/types";
import type { MathematicsView } from "./types";
import { getMathematicsFolderParents } from "./folder-tree";

type MathematicsDestination = Exclude<MathematicsView, "editor" | "search">;

interface MathematicsSidebarProps {
  folders: NotebookFolder[];
  rootFolderId: string | null;
  selectedFolderId: string | null;
  selectedView: MathematicsView;
  busy: boolean;
  rootExists: boolean;
  userEmail: string;
  onNavigate: (view: MathematicsDestination) => void;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (name: string, parentId: string) => Promise<boolean>;
  onUpdateFolder: (
    folderId: string,
    name: string,
    parentId: string,
  ) => Promise<boolean>;
  onGoHome: () => void;
  onLogout: () => void;
}

function folderDepth(folder: NotebookFolder, folders: NotebookFolder[]): number {
  let depth = 0;
  let parentId = folder.parentId;
  const visited = new Set<string>();
  while (parentId) {
    if (visited.has(parentId)) break;
    visited.add(parentId);
    const parent = folders.find((item) => item.id === parentId);
    if (!parent) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
}

function folderPath(folder: NotebookFolder, folders: NotebookFolder[]): string {
  const ancestors = [folder.name];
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

export function MathematicsSidebar({
  folders,
  rootFolderId,
  selectedFolderId,
  selectedView,
  busy,
  rootExists,
  userEmail,
  onNavigate,
  onSelectFolder,
  onCreateFolder,
  onUpdateFolder,
  onGoHome,
  onLogout,
}: MathematicsSidebarProps) {
  const [creating, setCreating] = useState<"subject" | "topic" | null>(null);
  const [folderName, setFolderName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editParentId, setEditParentId] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const sortedFolders = [...folders].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const canCreateTopic =
    rootExists && selectedFolderId !== null && folders.some(
      (folder) => folder.id === selectedFolderId,
    );

  async function submitFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = folderName.trim();
    if (!name || !creating) return;

    const parentId = creating === "subject" ? rootFolderId : selectedFolderId;
    if (!parentId) {
      setCreateError("Create the Mathematics space before adding subjects.");
      return;
    }

    setCreateError(null);
    const created = await onCreateFolder(name, parentId);
    if (created) {
      setFolderName("");
      setCreating(null);
    }
  }

  async function submitFolderUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = editName.trim();
    if (!editingFolderId || !name || !editParentId) return;

    setEditError(null);
    const updated = await onUpdateFolder(
      editingFolderId,
      name,
      editParentId,
    );
    if (updated) setEditingFolderId(null);
    else setEditError("This subject or topic could not be updated.");
  }

  return (
    <aside className="flex min-w-0 flex-col border-b border-white/[0.07] bg-[#1B1D21] md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-white/35">
            After Hours
          </p>
          <h1 className="mt-1 font-serif text-lg text-[#D8C6A7]">
            Mathematics
          </h1>
        </div>
        <button
          type="button"
          onClick={onGoHome}
          className="rounded-md px-2.5 py-1.5 text-[10px] text-white/45 hover:bg-white/[0.04] hover:text-foreground"
        >
          All spaces
        </button>
      </header>

      <nav
        aria-label="Mathematics navigation"
        className="flex gap-2 overflow-x-auto px-4 py-3 md:flex-col md:overflow-visible"
      >
        {(
          [
            ["home", "Mathematics home"],
            ["formula-library", "Formula library"],
            ["practice", "Practice"],
          ] as const
        ).map(([view, label]) => (
          <button
            key={view}
            type="button"
            onClick={() => onNavigate(view)}
            aria-current={selectedView === view ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-left text-xs transition-colors md:w-full ${
              selectedView === view
                ? "bg-[#B89B70]/[0.11] text-[#D8C6A7]"
                : "text-white/50 hover:bg-white/[0.04] hover:text-white/80"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <section className="max-h-56 min-h-0 flex-1 overflow-y-auto px-4 pb-5 md:max-h-none">
        <div className="flex items-center justify-between px-2 pb-2 pt-2">
          <h2 className="text-[9px] uppercase tracking-[0.16em] text-white/35">
            Subjects & topics
          </h2>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={!rootExists || busy}
              onClick={() => {
                setCreateError(null);
                setCreating("subject");
              }}
              className="rounded px-1.5 py-1 text-[9px] text-white/45 hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
              aria-label="Create subject"
              title="Create subject"
            >
              + Subject
            </button>
            <button
              type="button"
              disabled={!canCreateTopic || busy}
              onClick={() => {
                setCreateError(null);
                setCreating("topic");
              }}
              className="rounded px-1.5 py-1 text-[9px] text-white/45 hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
              aria-label="Create topic"
              title="Create topic inside the selected subject or topic"
            >
              + Topic
            </button>
          </div>
        </div>

        {creating && (
          <form
            onSubmit={(event) => void submitFolder(event)}
            className="mb-3 rounded-lg border border-white/[0.08] bg-white/[0.02] p-2"
          >
            <label className="sr-only" htmlFor="mathematics-folder-name">
              {creating === "subject" ? "Subject name" : "Topic name"}
            </label>
            <input
              id="mathematics-folder-name"
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              maxLength={100}
              autoFocus
              placeholder={
                creating === "subject" ? "Subject name" : "Topic name"
              }
              className="w-full rounded-md border border-white/[0.1] bg-[#202226] px-2.5 py-2 text-xs outline-none focus:border-accent/50"
            />
            {createError && (
              <p role="alert" className="mt-2 text-[10px] text-[#E1B7AE]">
                {createError}
              </p>
            )}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(null)}
                className="px-2 py-1 text-[10px] text-white/45"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!folderName.trim() || busy}
                className="rounded bg-accent px-2.5 py-1 text-[10px] text-[#1B1B1A] disabled:opacity-40"
              >
                Create
              </button>
            </div>
          </form>
        )}

        {!rootExists ? (
          <p className="px-2 py-3 text-[10px] leading-5 text-white/35">
            Create the Mathematics space to begin organizing subjects.
          </p>
        ) : sortedFolders.length === 0 ? (
          <p className="px-2 py-3 text-[10px] leading-5 text-white/35">
            Subjects and topics will appear here.
          </p>
        ) : (
          <div className="space-y-0.5">
            {sortedFolders.map((folder) => {
              const depth = folderDepth(folder, sortedFolders);
              const isSelected = selectedFolderId === folder.id;
              const parentOptions = getMathematicsFolderParents(
                folder.id,
                sortedFolders,
              );
              return (
                <div
                  key={folder.id}
                >
                  {editingFolderId === folder.id ? (
                    <form
                      onSubmit={(event) => void submitFolderUpdate(event)}
                      className="rounded-lg border border-white/[0.08] bg-surface p-2"
                    >
                      <label className="sr-only" htmlFor={`math-edit-name-${folder.id}`}>
                        Rename {folder.name}
                      </label>
                      <input
                        id={`math-edit-name-${folder.id}`}
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        maxLength={100}
                        autoFocus
                        disabled={busy}
                        className="w-full rounded-md border border-white/[0.1] bg-[#202226] px-2 py-2 text-xs outline-none focus:border-accent/50"
                      />
                      <label
                        htmlFor={`math-edit-parent-${folder.id}`}
                        className="mt-2 block text-[9px] text-white/40"
                      >
                        Organize inside
                      </label>
                      <select
                        id={`math-edit-parent-${folder.id}`}
                        value={editParentId}
                        disabled={busy}
                        onChange={(event) => setEditParentId(event.target.value)}
                        className="mt-1 w-full rounded-md border border-white/[0.1] bg-[#202226] px-2 py-2 text-[10px] outline-none focus:border-accent/50"
                      >
                        {rootFolderId && (
                          <option value={rootFolderId}>
                            Mathematics (top level)
                          </option>
                        )}
                        {parentOptions.map((parent) => (
                          <option key={parent.id} value={parent.id}>
                            {folderPath(parent, sortedFolders)}
                          </option>
                        ))}
                      </select>
                      {editError && (
                        <p role="alert" className="mt-2 text-[10px] text-[#E1B7AE]">
                          {editError}
                        </p>
                      )}
                      <div className="mt-2 flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingFolderId(null)}
                          className="px-2 py-1 text-[10px] text-white/45"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busy || !editName.trim() || !editParentId}
                          className="rounded bg-accent px-2.5 py-1 text-[10px] text-[#1B1B1A] disabled:opacity-40"
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div
                      className={`group flex min-w-0 items-center rounded-md transition-colors ${
                        isSelected
                          ? "bg-[#B89B70]/[0.1] text-[#D8C6A7]"
                          : "text-white/55 hover:bg-white/[0.04] hover:text-white/80"
                      }`}
                      style={{
                        paddingLeft: `${12 + Math.min(depth, 5) * 13}px`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectFolder(folder.id)}
                        aria-current={isSelected ? "page" : undefined}
                        className="flex h-9 min-w-0 flex-1 items-center gap-2 pr-1 text-left text-xs"
                      >
                        <span
                          className={`size-1.5 shrink-0 rounded-full ${
                            depth === 0 ? "bg-accent/70" : "bg-white/25"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{folder.name}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Edit ${folder.name} subject or topic`}
                        onClick={() => {
                          setEditError(null);
                          setCreating(null);
                          setEditingFolderId(folder.id);
                          setEditName(folder.name);
                          setEditParentId(folder.parentId ?? rootFolderId ?? "");
                        }}
                        className="shrink-0 rounded px-2 py-1 text-[9px] text-white/35 hover:text-accent focus-visible:text-accent"
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <footer className="flex items-center justify-between gap-3 border-t border-white/[0.07] px-5 py-3">
        <div className="min-w-0">
          <p className="truncate text-[10px] text-white/50">{userEmail}</p>
          <p className="mt-1 text-[9px] text-white/30">
            Shared Notebook storage
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onLogout}
          className="shrink-0 rounded px-2 py-1 text-[10px] text-white/40 hover:text-[#E1B7AE] disabled:opacity-40"
        >
          Sign out
        </button>
      </footer>
    </aside>
  );
}
