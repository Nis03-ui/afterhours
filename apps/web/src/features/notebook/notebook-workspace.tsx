"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { useSession } from "@/features/auth/session-provider";
import { NoteEditor } from "./note-editor";
import { notebookApi } from "./notebook-api";
import { NotebookSidebar } from "./notebook-sidebar";
import { NotesPanel } from "./notes-panel";
import type {
  NotebookFolder,
  NotebookNote,
  NotebookNotePage,
  NotebookPagination,
} from "./types";

const pageSize = 20;

const emptyPage: NotebookNotePage = {
  notes: [],
  pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
};

type DeferredNavigation = () => void | Promise<void>;

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Returning to sign in.";
    if (error.status >= 500) {
      return "The notebook service is temporarily unavailable. Please try again.";
    }
    return error.message;
  }
  return "We couldn't reach the notebook service. Check your connection and try again.";
}

export function NotebookWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout, refreshSession } = useSession();
  const detailRequest = useRef(0);
  const [folders, setFolders] = useState<NotebookFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [notes, setNotes] = useState<NotebookNotePage>(emptyPage);
  const [loadedListKey, setLoadedListKey] = useState<string | null>(null);
  const [notesFailure, setNotesFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [archived, setArchived] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [listRevision, setListRevision] = useState(0);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [note, setNote] = useState<NotebookNote | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [pendingNavigation, setPendingNavigation] =
    useState<DeferredNavigation | null>(null);

  const dirty =
    note !== null && (title !== note.title || content !== note.content);
  const busy = actionBusy || saving;
  const listKey = JSON.stringify([
    selectedFolderId,
    archived,
    searchQuery,
    page,
    listRevision,
  ]);
  const notesLoading = loadedListKey !== listKey;
  const notesError =
    notesFailure?.key === listKey ? notesFailure.message : null;

  const reportUnauthorized = useCallback(
    (error: unknown): string => {
      const message = getErrorMessage(error);
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
      }
      return message;
    },
    [refreshSession],
  );

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  useEffect(() => {
    const controller = new AbortController();
    void notebookApi
      .listFolders(controller.signal)
      .then(({ folders: loadedFolders }) => setFolders(loadedFolders))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setGlobalError(reportUnauthorized(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setFoldersLoaded(true);
      });

    return () => controller.abort();
  }, [reportUnauthorized]);

  useEffect(() => {
    const controller = new AbortController();
    const request = searchQuery
      ? notebookApi.searchNotes(
          { q: searchQuery, page, limit: pageSize },
          controller.signal,
        )
      : notebookApi.listNotes(
          {
            page,
            limit: pageSize,
            folderId: selectedFolderId ?? undefined,
            archived,
          },
          controller.signal,
        );

    void request
      .then((result) => {
        setNotes(result);
        setLoadedListKey(listKey);
        const lastPage = Math.max(result.pagination.totalPages, 1);
        if (page > lastPage) {
          setPage(lastPage);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setNotesFailure({ key: listKey, message: reportUnauthorized(error) });
          setLoadedListKey(listKey);
        }
      })

    return () => controller.abort();
  }, [
    archived,
    listRevision,
    page,
    reportUnauthorized,
    searchQuery,
    selectedFolderId,
    listKey,
  ]);

  function clearSelection() {
    detailRequest.current += 1;
    setSelectedNoteId(null);
    setNote(null);
    setTitle("");
    setContent("");
    setEditorLoading(false);
    setEditorError(null);
  }

  function requestNavigation(action: DeferredNavigation) {
    if (busy) return;
    if (dirty) {
      setPendingNavigation(() => action);
      return;
    }
    void action();
  }

  function selectFolder(folderId: string | null) {
    if (folderId === selectedFolderId && !searchQuery) return;
    requestNavigation(() => {
      clearSelection();
      setSelectedFolderId(folderId);
      setSearchText("");
      setSearchQuery("");
      setPage(1);
    });
  }

  async function loadNote(noteId: string) {
    const requestId = ++detailRequest.current;
    setSelectedNoteId(noteId);
    setNote(null);
    setTitle("");
    setContent("");
    setEditorError(null);
    setEditorLoading(true);
    try {
      const result = await notebookApi.getNote(noteId);
      if (requestId === detailRequest.current) {
        setNote(result.note);
        setTitle(result.note.title);
        setContent(result.note.content);
      }
    } catch (error) {
      if (requestId === detailRequest.current) {
        setEditorError(reportUnauthorized(error));
      }
    } finally {
      if (requestId === detailRequest.current) setEditorLoading(false);
    }
  }

  function selectNote(noteId: string) {
    if (noteId === selectedNoteId) return;
    requestNavigation(() => loadNote(noteId));
  }

  function retrySelectedNote() {
    if (selectedNoteId && !busy) {
      void loadNote(selectedNoteId);
    }
  }

  async function saveDraft(): Promise<boolean> {
    if (!note) return false;
    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      setEditorError("A note needs a title.");
      return false;
    }
    if (!dirty) return true;

    setSaving(true);
    setEditorError(null);
    try {
      const result = await notebookApi.updateNote(note.id, {
        title: normalizedTitle,
        content,
      });
      setNote(result.note);
      setTitle(result.note.title);
      setContent(result.note.content);
      setListRevision((revision) => revision + 1);
      return true;
    } catch (error) {
      setEditorError(reportUnauthorized(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function resolvePendingNavigation(choice: "save" | "discard") {
    const action = pendingNavigation;
    if (!action || saving) return;

    if (choice === "save" && !(await saveDraft())) return;
    setPendingNavigation(null);
    await action();
  }

  async function createNote() {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await notebookApi.createNote({
        folderId: selectedFolderId,
        title: "Untitled note",
        content: "",
      });
      detailRequest.current += 1;
      setNote(result.note);
      setSelectedNoteId(result.note.id);
      setTitle(result.note.title);
      setContent(result.note.content);
      setEditorError(null);
      setEditorLoading(false);
      setSearchText("");
      setSearchQuery("");
      setArchived(false);
      setPage(1);
      setListRevision((revision) => revision + 1);
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
    } finally {
      setActionBusy(false);
    }
  }

  function requestCreateNote() {
    requestNavigation(createNote);
  }

  async function createFolder(
    name: string,
    parentId: string | null,
  ): Promise<boolean> {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await notebookApi.createFolder({ name, parentId });
      setFolders((current) =>
        [...current, result.folder].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      );
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function renameFolder(
    folderId: string,
    name: string,
  ): Promise<boolean> {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await notebookApi.updateFolder(folderId, { name });
      setFolders((current) =>
        current
          .map((folder) =>
            folder.id === folderId ? result.folder : folder,
          )
          .sort((left, right) => left.name.localeCompare(right.name)),
      );
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function deleteFolder(folderId: string): Promise<boolean> {
    setGlobalError(null);
    if (folders.some((folder) => folder.parentId === folderId)) {
      setGlobalError("Move or delete this folder’s child folders first.");
      return false;
    }

    setActionBusy(true);
    try {
      const { pagination } = await notebookApi.listNotes({
        page: 1,
        limit: 1,
        folderId,
      });
      if (pagination.total > 0) {
        setGlobalError("Move or delete this folder’s notes first.");
        return false;
      }

      await notebookApi.deleteFolder(folderId);
      setFolders((current) => current.filter((folder) => folder.id !== folderId));
      if (selectedFolderId === folderId) {
        setSelectedFolderId(null);
        setPage(1);
        setListRevision((revision) => revision + 1);
      }
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  function searchNotes() {
    const query = searchText.trim();
    if (!query) {
      clearSearch();
      return;
    }
    requestNavigation(() => {
      clearSelection();
      setSearchQuery(query);
      setArchived(false);
      setSelectedFolderId(null);
      setPage(1);
    });
  }

  function clearSearch() {
    requestNavigation(() => {
      clearSelection();
      setSearchText("");
      setSearchQuery("");
      setPage(1);
    });
  }

  function changeArchiveFilter(nextArchived: boolean) {
    if (nextArchived === archived && !searchQuery) return;
    requestNavigation(() => {
      clearSelection();
      setSearchText("");
      setSearchQuery("");
      setArchived(nextArchived);
      setPage(1);
    });
  }

  function changePage(nextPage: number) {
    if (nextPage < 1 || nextPage > notes.pagination.totalPages) return;
    requestNavigation(() => {
      clearSelection();
      setPage(nextPage);
    });
  }

  function archiveSelectedNote() {
    if (!note) return;
    requestNavigation(async () => {
      setSaving(true);
      setEditorError(null);
      try {
        const result = await notebookApi.updateNote(note.id, {
          archived: !note.archivedAt,
        });
        setNote(result.note);
        setTitle(result.note.title);
        setContent(result.note.content);
        setArchived(Boolean(result.note.archivedAt));
        setSearchText("");
        setSearchQuery("");
        setPage(1);
        setListRevision((revision) => revision + 1);
      } catch (error) {
        setEditorError(reportUnauthorized(error));
      } finally {
        setSaving(false);
      }
    });
  }

  function moveSelectedNote(folderId: string | null) {
    if (!note || folderId === note.folderId) return;
    requestNavigation(async () => {
      setSaving(true);
      setEditorError(null);
      try {
        const result = await notebookApi.updateNote(note.id, { folderId });
        setNote(result.note);
        setTitle(result.note.title);
        setContent(result.note.content);
        setSelectedFolderId(folderId);
        setSearchText("");
        setSearchQuery("");
        setPage(1);
        setListRevision((revision) => revision + 1);
      } catch (error) {
        setEditorError(reportUnauthorized(error));
      } finally {
        setSaving(false);
      }
    });
  }

  function deleteSelectedNote() {
    if (!note) return;
    requestNavigation(async () => {
      setSaving(true);
      setEditorError(null);
      try {
        await notebookApi.deleteNote(note.id);
        clearSelection();
        setListRevision((revision) => revision + 1);
      } catch (error) {
        setEditorError(reportUnauthorized(error));
      } finally {
        setSaving(false);
      }
    });
  }

  function signOut() {
    requestNavigation(async () => {
      setGlobalError(null);
      try {
        await logout();
        router.replace("/login");
      } catch {
        setGlobalError("We couldn't sign you out. Please try again.");
      }
    });
  }

  const pagination: NotebookPagination = notes.pagination;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-white/[0.07] px-5 sm:px-7">
        <p className="text-[10px] uppercase tracking-[0.2em] text-white/35">
          A life, considered.
        </p>
        <span className="font-serif text-sm text-[#D8C6A7]">Notebook</span>
      </header>

      {globalError && (
        <div className="mx-4 mt-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-2.5 text-xs text-[#E1B7AE] sm:mx-7">
          <p role="alert">{globalError}</p>
        </div>
      )}

      <div className="grid min-h-[calc(100vh-56px)] grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[230px_300px_minmax(0,1fr)]">
        <NotebookSidebar
          folders={folders}
          selectedFolderId={selectedFolderId}
          userEmail={userEmail}
          busy={busy || !foldersLoaded}
          loading={!foldersLoaded}
          onNavigateHome={() => requestNavigation(() => router.push("/"))}
          onSelectFolder={selectFolder}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={deleteFolder}
          onLogout={signOut}
        />
        <NotesPanel
          notes={notes.notes}
          folders={folders}
          pagination={pagination}
          page={page}
          selectedNoteId={selectedNoteId}
          archived={archived}
          searchText={searchText}
          searchQuery={searchQuery}
          loading={notesLoading}
          busy={busy}
          error={notesError}
          onSearchTextChange={setSearchText}
          onSearch={searchNotes}
          onClearSearch={clearSearch}
          onSetArchived={changeArchiveFilter}
          onSelectNote={selectNote}
          onCreateNote={requestCreateNote}
          onPageChange={changePage}
          onRetry={() => setListRevision((revision) => revision + 1)}
        />
        <div className="md:col-span-2 xl:col-span-1">
          <NoteEditor
            note={note}
            folders={folders}
            title={title}
            content={content}
            loading={editorLoading}
            saving={busy}
            dirty={dirty}
            error={editorError}
            onTitleChange={(value) => {
              setTitle(value);
              setEditorError(null);
            }}
            onContentChange={(value) => {
              setContent(value);
              setEditorError(null);
            }}
            onSave={() => void saveDraft()}
            onToggleArchive={archiveSelectedNote}
            onMoveFolder={moveSelectedNote}
            onDelete={deleteSelectedNote}
            onCreateNote={requestCreateNote}
            onRetry={retrySelectedNote}
          />
        </div>
      </div>

      {pendingNavigation && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/65 px-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-title"
            className="w-full max-w-md rounded-xl border border-white/[0.1] bg-surface p-6 shadow-2xl"
          >
            <p className="text-[10px] uppercase tracking-[0.18em] text-accent">
              Unsaved changes
            </p>
            <h2 id="unsaved-title" className="mt-2 font-serif text-2xl">
              Keep this page as it is?
            </h2>
            <p className="mt-2 text-xs leading-5 text-white/50">
              Save your changes before continuing, or discard them. Nothing has
              been changed yet.
            </p>
            {editorError && (
              <p className="mt-3 text-xs leading-5 text-[#E1B7AE]" role="alert">
                {editorError}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setPendingNavigation(null)}
                className="rounded-lg px-3 py-2 text-xs text-white/55 hover:text-foreground disabled:opacity-40"
              >
                Stay here
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void resolvePendingNavigation("discard")}
                className="rounded-lg border border-white/[0.1] px-3 py-2 text-xs text-white/70 hover:bg-white/[0.04] disabled:opacity-40"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={saving || !title.trim()}
                onClick={() => void resolvePendingNavigation("save")}
                className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7E] disabled:opacity-40"
              >
                Save and continue
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
