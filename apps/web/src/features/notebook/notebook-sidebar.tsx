"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { NotebookFolder } from "./types";

interface FolderRow {
  folder: NotebookFolder;
  depth: number;
}

function orderFolders(folders: NotebookFolder[]): FolderRow[] {
  const children = new Map<string | null, NotebookFolder[]>();
  for (const folder of folders) {
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  }
  for (const siblings of children.values()) {
    siblings.sort((left, right) => left.name.localeCompare(right.name));
  }

  const ordered: FolderRow[] = [];
  const visited = new Set<string>();
  const stack = (children.get(null) ?? [])
    .slice()
    .reverse()
    .map((folder) => ({ folder, depth: 0 }));

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current.folder.id)) continue;
    visited.add(current.folder.id);
    ordered.push(current);

    const nested = children.get(current.folder.id) ?? [];
    for (let index = nested.length - 1; index >= 0; index -= 1) {
      const child = nested[index];
      if (child) stack.push({ folder: child, depth: current.depth + 1 });
    }
  }

  for (const folder of folders) {
    if (!visited.has(folder.id)) ordered.push({ folder, depth: 0 });
  }
  return ordered;
}

interface NotebookSidebarProps {
  folders: NotebookFolder[];
  selectedFolderId: string | null;
  userEmail: string;
  busy: boolean;
  loading: boolean;
  onNavigateHome: () => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => Promise<boolean>;
  onRenameFolder: (folderId: string, name: string) => Promise<boolean>;
  onDeleteFolder: (folderId: string) => Promise<boolean>;
  onLogout: () => void;
}

export function NotebookSidebar({
  folders,
  selectedFolderId,
  userEmail,
  busy,
  loading,
  onNavigateHome,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onLogout,
}: NotebookSidebarProps) {
  const orderedFolders = useMemo(() => orderFolders(folders), [folders]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [parentId, setParentId] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingFolder, setSavingFolder] = useState(false);

  async function submitNewFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newName.trim()) return;
    setSavingFolder(true);
    const succeeded = await onCreateFolder(newName.trim(), parentId || null);
    setSavingFolder(false);
    if (succeeded) {
      setCreating(false);
      setNewName("");
      setParentId("");
    }
  }

  async function submitRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renamingId || !renameValue.trim()) return;
    setSavingFolder(true);
    const succeeded = await onRenameFolder(renamingId, renameValue.trim());
    setSavingFolder(false);
    if (succeeded) setRenamingId(null);
  }

  async function confirmDelete(folderId: string) {
    setSavingFolder(true);
    const succeeded = await onDeleteFolder(folderId);
    setSavingFolder(false);
    if (succeeded) setConfirmDeleteId(null);
  }

  return (
    <aside className="flex min-h-0 flex-col border-b border-white/[0.07] bg-[#1D1F23] p-5 md:border-b-0 md:border-r">
      <div className="mb-7 flex items-center justify-between">
        <button
          type="button"
          onClick={onNavigateHome}
          className="flex items-center gap-3 text-left"
          aria-label="After Hours home"
        >
          <span className="flex size-9 items-center justify-center rounded-full border border-accent/50 font-serif text-xl text-accent">
            a
          </span>
          <span className="text-[10px] font-medium tracking-[0.16em]">
            AFTER HOURS
          </span>
        </button>
        <span className="text-[10px] uppercase tracking-[0.16em] text-white/35">
          Notes
        </span>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => onSelectFolder(null)}
        aria-current={selectedFolderId === null ? "page" : undefined}
        className={`mb-7 flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-50 ${
          selectedFolderId === null
            ? "bg-accent/[0.12] text-[#D8C6A7]"
            : "text-white/65 hover:bg-white/[0.04] hover:text-foreground"
        }`}
      >
        <span aria-hidden="true">⌂</span>
        All notes
      </button>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
          Folders
        </h2>
        <button
          type="button"
          disabled={busy || creating}
          onClick={() => setCreating(true)}
          className="rounded px-2 py-1 text-[11px] text-accent transition-colors hover:bg-white/[0.05] disabled:opacity-40"
        >
          + New
        </button>
      </div>

      {creating && (
        <form
          onSubmit={submitNewFolder}
          className="mb-3 rounded-lg border border-white/[0.08] bg-surface p-3"
        >
          <label className="sr-only" htmlFor="new-folder-name">
            Folder name
          </label>
          <input
            id="new-folder-name"
            autoFocus
            required
            maxLength={100}
            value={newName}
            disabled={savingFolder}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Folder name"
            className="h-9 w-full rounded-md border border-white/[0.1] bg-[#1D1F23] px-2.5 text-xs outline-none focus:border-accent/60"
          />
          <label
            htmlFor="new-folder-parent"
            className="mt-3 block text-[10px] text-white/45"
          >
            Inside
          </label>
          <select
            id="new-folder-parent"
            value={parentId}
            disabled={savingFolder}
            onChange={(event) => setParentId(event.target.value)}
            className="mt-1 h-9 w-full rounded-md border border-white/[0.1] bg-[#1D1F23] px-2 text-xs outline-none focus:border-accent/60"
          >
            <option value="">All notes (top level)</option>
            {orderedFolders.map(({ folder }) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
          <div className="mt-3 flex gap-2">
            <button
              type="submit"
              disabled={savingFolder || !newName.trim()}
              className="rounded bg-accent px-3 py-1.5 text-[11px] font-medium text-[#1B1B1A] disabled:opacity-50"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded px-3 py-1.5 text-[11px] text-white/55 hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <nav aria-label="Notebook folders" className="min-h-0 overflow-y-auto">
        {loading ? (
          <p className="py-4 text-xs text-white/40" role="status">
            Gathering folders…
          </p>
        ) : orderedFolders.length === 0 && !creating ? (
          <p className="rounded-lg border border-dashed border-white/[0.1] px-3 py-4 text-xs leading-5 text-white/40">
            Your folders will appear here.
          </p>
        ) : (
          <ul className="space-y-1">
            {orderedFolders.map(({ folder, depth }) => (
              <li key={folder.id}>
                {renamingId === folder.id ? (
                  <form onSubmit={submitRename} className="flex gap-1">
                    <label className="sr-only" htmlFor={`rename-${folder.id}`}>
                      Rename {folder.name}
                    </label>
                    <input
                      id={`rename-${folder.id}`}
                      autoFocus
                      required
                      maxLength={100}
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setRenamingId(null);
                      }}
                      className="h-9 min-w-0 flex-1 rounded-md border border-accent/50 bg-[#1D1F23] px-2 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingFolder}
                      className="text-xs text-accent"
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <div
                    className={`group flex min-w-0 items-center rounded-lg transition-colors ${
                      selectedFolderId === folder.id
                        ? "bg-accent/[0.12]"
                        : "hover:bg-white/[0.04]"
                    }`}
                    style={{ paddingLeft: `${depth * 12}px` }}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectFolder(folder.id)}
                      aria-current={
                        selectedFolderId === folder.id ? "page" : undefined
                      }
                      className={`flex h-9 min-w-0 flex-1 items-center gap-2 px-2 text-left text-xs ${
                        selectedFolderId === folder.id
                          ? "text-[#D8C6A7]"
                          : "text-white/60 hover:text-foreground"
                      }`}
                    >
                      <span className="shrink-0 text-accent/70" aria-hidden="true">
                        ◇
                      </span>
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center pr-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={busy || savingFolder}
                        aria-label={`Rename ${folder.name}`}
                        onClick={() => {
                          setRenamingId(folder.id);
                          setRenameValue(folder.name);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded px-1.5 py-1 text-[10px] text-white/35 hover:text-accent disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy || savingFolder}
                        aria-label={`Delete ${folder.name}`}
                        onClick={() =>
                          setConfirmDeleteId((current) =>
                            current === folder.id ? null : folder.id,
                          )
                        }
                        className="rounded px-1.5 py-1 text-[10px] text-white/35 hover:text-[#E1B7AE] disabled:opacity-40"
                      >
                        {confirmDeleteId === folder.id ? "Cancel" : "Delete"}
                      </button>
                    </div>
                  </div>
                )}
                {confirmDeleteId === folder.id && (
                  <div className="ml-3 mt-1 flex items-center justify-between rounded-md bg-white/[0.04] px-2 py-1.5">
                    <span className="text-[10px] text-white/50">
                      Delete this folder?
                    </span>
                    <button
                      type="button"
                      disabled={savingFolder}
                      onClick={() => void confirmDelete(folder.id)}
                      className="text-[10px] text-[#E1B7AE] disabled:opacity-40"
                    >
                      Confirm
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="mt-6 flex items-center justify-between border-t border-white/[0.07] pt-4">
        <span className="max-w-[150px] truncate text-[10px] text-white/40">
          {userEmail}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={onLogout}
          className="text-[10px] text-white/45 transition-colors hover:text-accent disabled:opacity-40"
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
