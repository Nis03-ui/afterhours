"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSession } from "@/features/auth/session-provider";
import { ApiError } from "@/lib/api-client";
import { notebookApi } from "@/features/notebook/notebook-api";
import type {
  NotebookFolder,
  NotebookNote,
  NotebookNoteSummary,
  NotebookPagination,
} from "@/features/notebook/types";
import { FormulaLibrary } from "./formula-library";
import { getMathematicsFolders } from "./folder-tree";
import {
  createMathematicsDocument,
  decodeMathematicsContent,
  encodeMathematicsContent,
  mathematicsNoteTitle,
  mathematicsRootName,
  mathematicsSearchMarker,
  setMathematicsNoteKind,
  type MathematicsDocument,
  type MathematicsNoteKind,
  type MathematicsSection,
} from "./mathematics-content";
import { MathematicsDashboard } from "./mathematics-dashboard";
import { MathematicsEditor } from "./mathematics-editor";
import { MathematicsSidebar } from "./mathematics-sidebar";
import { PracticeArea } from "./practice-area";
import type {
  MathematicsNoteEntry,
  MathematicsView,
} from "./types";
import { TopicView } from "./topic-view";

const pageSize = 20;
const mathematicsSearchPrefix = "after-hours-math-v1";

type DeferredNavigation = () => void | Promise<void>;

interface LoadedEntries {
  key: string;
  entries: MathematicsNoteEntry[];
  pagination: NotebookPagination | null;
}

interface LoadedSearchEntries {
  key: string;
  entries: MathematicsNoteEntry[];
  hasMore: boolean;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session has expired. Returning to sign in.";
    }
    if (error.status >= 500) {
      return "The mathematics service is temporarily unavailable. Please try again.";
    }
    return error.message;
  }
  return "We couldn't reach the mathematics service. Check your connection and try again.";
}

async function loadMathEntries(
  summaries: NotebookNoteSummary[],
  scopeIds: ReadonlySet<string>,
  folderNames: ReadonlyMap<string, string>,
  signal?: AbortSignal,
): Promise<MathematicsNoteEntry[]> {
  const relevantSummaries = summaries.filter(
    (summary) => summary.folderId !== null && scopeIds.has(summary.folderId),
  );
  const results = await Promise.all(
    relevantSummaries.map((summary) => notebookApi.getNote(summary.id, signal)),
  );

  return results
    .map(({ note }): MathematicsNoteEntry => ({
      note,
      document: decodeMathematicsContent(note.content),
      folderName: note.folderId
        ? folderNames.get(note.folderId) ?? null
        : null,
    }))
    .filter(
      (entry) =>
        entry.note.archivedAt === null &&
        entry.note.folderId !== null &&
        scopeIds.has(entry.note.folderId),
    )
    .sort(
      (left, right) =>
        new Date(right.note.updatedAt).valueOf() -
        new Date(left.note.updatedAt).valueOf(),
    );
}

export function MathematicsWorkspace({
  userEmail,
}: {
  userEmail: string;
}) {
  const router = useRouter();
  const { logout, refreshSession } = useSession();
  const detailRequest = useRef(0);
  const returnView = useRef<MathematicsView>("home");
  const [folders, setFolders] = useState<NotebookFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [view, setView] = useState<MathematicsView>("home");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [searchData, setSearchData] = useState<LoadedSearchEntries | null>(null);
  const [searchLoadedKey, setSearchLoadedKey] = useState<string | null>(null);
  const [searchFailure, setSearchFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [topicPage, setTopicPage] = useState(1);
  const [categoryPage, setCategoryPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [dashboardData, setDashboardData] = useState<LoadedEntries | null>(
    null,
  );
  const [dashboardFailure, setDashboardFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [topicData, setTopicData] = useState<LoadedEntries | null>(null);
  const [topicFailure, setTopicFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [categoryData, setCategoryData] = useState<LoadedEntries | null>(null);
  const [categoryRelatedNotes, setCategoryRelatedNotes] = useState<
    MathematicsNoteEntry[]
  >([]);
  const [categoryFailure, setCategoryFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [note, setNote] = useState<NotebookNote | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [document, setDocument] = useState<MathematicsDocument>(
    createMathematicsDocument("explanation"),
  );
  const [documentTouched, setDocumentTouched] = useState(false);
  const [draftFolderId, setDraftFolderId] = useState("");
  const [editorLoading, setEditorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingNavigation, setPendingNavigation] =
    useState<DeferredNavigation | null>(null);

  const rootFolder =
    folders.find(
      (folder) =>
        folder.parentId === null && folder.name === mathematicsRootName,
    ) ?? null;
  const rootFolderId = rootFolder?.id ?? null;
  const mathFolders = useMemo(
    () =>
      rootFolderId ? getMathematicsFolders(rootFolderId, folders) : [],
    [folders, rootFolderId],
  );
  const mathFolderIds = useMemo(
    () =>
      new Set(
        rootFolderId
          ? [rootFolderId, ...mathFolders.map((folder) => folder.id)]
          : [],
      ),
    [mathFolders, rootFolderId],
  );
  const folderNames = useMemo(() => {
    const names = new Map(folders.map((folder) => [folder.id, folder.name]));
    return names;
  }, [folders]);
  const scopeKey = useMemo(
    () => [...mathFolderIds].sort().join(","),
    [mathFolderIds],
  );

  const dirty =
    note !== null &&
    (title !== note.title ||
      draftFolderId !== (note.folderId ?? rootFolder?.id ?? "") ||
      documentTouched);
  const busy = actionBusy || saving || deleting;
  const dashboardKey = `${scopeKey}:${revision}`;
  const topicKey = `${selectedFolderId ?? ""}:${topicPage}:${revision}`;
  const categoryKind: MathematicsNoteKind | null =
    view === "formula-library"
      ? "formula"
      : view === "practice"
        ? "practice"
        : null;
  const categoryKey = `${categoryKind ?? ""}:${scopeKey}:${categoryPage}:${revision}`;
  const searchBaseKey = `${searchQuery}:${scopeKey}:${revision}`;
  const searchRequestKey = `${searchBaseKey}:${searchPage}`;
  const dashboardLoading =
    Boolean(rootFolder) &&
    dashboardData?.key !== dashboardKey &&
    dashboardFailure?.key !== dashboardKey;
  const topicLoading =
    Boolean(selectedFolderId) &&
    topicData?.key !== topicKey &&
    topicFailure?.key !== topicKey;
  const categoryLoading =
    Boolean(categoryKind && rootFolder) &&
    categoryData?.key !== categoryKey &&
    categoryFailure?.key !== categoryKey;
  const dashboardError =
    dashboardFailure?.key === dashboardKey ? dashboardFailure.message : null;
  const topicError =
    topicFailure?.key === topicKey ? topicFailure.message : null;
  const categoryError =
    categoryFailure?.key === categoryKey ? categoryFailure.message : null;
  const dashboardEntries =
    dashboardData?.key === dashboardKey ? dashboardData.entries : [];
  const topicEntries = topicData?.key === topicKey ? topicData.entries : [];
  const categoryEntries =
    categoryData?.key === categoryKey ? categoryData.entries : [];
  const categoryPagination =
    categoryData?.key === categoryKey ? categoryData.pagination : null;
  const searchEntries =
    searchData?.key === searchBaseKey ? searchData.entries : [];
  const searchHasMore =
    searchData?.key === searchBaseKey && searchData.hasMore;
  const searchLoading =
    view === "search" &&
    Boolean(rootFolder) &&
    searchLoadedKey !== searchRequestKey &&
    searchFailure?.key !== searchRequestKey;
  const searchError =
    searchFailure?.key === searchRequestKey ? searchFailure.message : null;
  const topicPagination =
    topicData?.key === topicKey ? topicData.pagination : null;

  const reportUnauthorized = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
      }
      return getErrorMessage(error);
    },
    [refreshSession],
  );

  useEffect(() => {
    const controller = new AbortController();
    void notebookApi
      .listFolders(controller.signal)
      .then(({ folders: loadedFolders }) => {
        if (!controller.signal.aborted) {
          setFolders(loadedFolders);
          setFolderError(null);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setFolderError(reportUnauthorized(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setFoldersLoaded(true);
      });

    return () => controller.abort();
  }, [reportUnauthorized]);

  useEffect(() => {
    if (view !== "home" || !rootFolder) return;
    let active = true;
    const controller = new AbortController();
    void notebookApi
      .searchNotes(
        { q: mathematicsSearchPrefix, page: 1, limit: pageSize },
        controller.signal,
      )
      .then(async (result) => {
        const entries = await loadMathEntries(
          result.notes,
          mathFolderIds,
          folderNames,
        );
        if (active) {
          setDashboardData({ key: dashboardKey, entries, pagination: null });
          setDashboardFailure(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setDashboardData({ key: dashboardKey, entries: [], pagination: null });
          setDashboardFailure({
            key: dashboardKey,
            message: reportUnauthorized(error),
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    dashboardKey,
    folderNames,
    mathFolderIds,
    reportUnauthorized,
    rootFolder,
    view,
  ]);

  useEffect(() => {
    if (view !== "topic" || !selectedFolderId) return;
    let active = true;
    const controller = new AbortController();
    void notebookApi
      .listNotes(
        {
          page: topicPage,
          limit: pageSize,
          folderId: selectedFolderId,
          archived: false,
        },
        controller.signal,
      )
      .then(async (result) => {
        const entries = await loadMathEntries(
          result.notes,
          mathFolderIds,
          folderNames,
        );
        if (active) {
          setTopicData({ key: topicKey, entries, pagination: result.pagination });
          setTopicFailure(null);
          const lastPage = Math.max(result.pagination.totalPages, 1);
          if (topicPage > lastPage) setTopicPage(lastPage);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setTopicData({ key: topicKey, entries: [], pagination: null });
          setTopicFailure({
            key: topicKey,
            message: reportUnauthorized(error),
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    folderNames,
    mathFolderIds,
    reportUnauthorized,
    selectedFolderId,
    topicKey,
    topicPage,
    view,
  ]);

  useEffect(() => {
    if (!categoryKind || !rootFolder) return;
    let active = true;
    const controller = new AbortController();
    const marker = mathematicsSearchMarker(categoryKind);
    void notebookApi
      .searchNotes(
        { q: marker, page: categoryPage, limit: pageSize },
        controller.signal,
      )
      .then(async (result) => {
        const entries = (await loadMathEntries(
          result.notes,
          mathFolderIds,
          folderNames,
        )).filter((entry) => entry.document.kind === categoryKind);

        let relatedNotes: MathematicsNoteEntry[] = [];
        if (categoryKind === "formula") {
          const folderIds = [
            ...new Set(
              entries
                .map((entry) => entry.note.folderId)
                .filter((id): id is string => id !== null),
            ),
          ];
          const relatedPages = await Promise.all(
            folderIds.map((folderId) =>
              notebookApi.listNotes(
                { page: 1, limit: 10, folderId, archived: false },
                controller.signal,
              ),
            ),
          );
          const formulaIds = new Set(entries.map((entry) => entry.note.id));
          const relatedSummaries = relatedPages
            .flatMap((page) => page.notes)
            .filter((summary) => !formulaIds.has(summary.id));
          relatedNotes = await loadMathEntries(
            relatedSummaries,
            mathFolderIds,
            folderNames,
          );
        }

        if (active) {
          setCategoryData({
            key: categoryKey,
            entries,
            pagination: result.pagination,
          });
          setCategoryRelatedNotes(relatedNotes);
          setCategoryFailure(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCategoryData({
            key: categoryKey,
            entries: [],
            pagination: null,
          });
          setCategoryRelatedNotes([]);
          setCategoryFailure({
            key: categoryKey,
            message: reportUnauthorized(error),
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    categoryKey,
    categoryKind,
    categoryPage,
    folderNames,
    mathFolderIds,
    reportUnauthorized,
    rootFolder,
    view,
  ]);

  useEffect(() => {
    if (view !== "search" || !searchQuery || !rootFolder) return;
    let active = true;
    const controller = new AbortController();
    void notebookApi
      .searchNotes(
        { q: searchQuery, page: searchPage, limit: pageSize },
        controller.signal,
      )
      .then(async (result) => {
        const entries = await loadMathEntries(
          result.notes,
          mathFolderIds,
          folderNames,
          controller.signal,
        );
        if (!active) return;

        setSearchData((current) => {
          const previousEntries =
            searchPage > 1 && current?.key === searchBaseKey
              ? current.entries
              : [];
          const knownIds = new Set(previousEntries.map((entry) => entry.note.id));
          const newEntries = entries.filter(
            (entry) => !knownIds.has(entry.note.id),
          );
          return {
            key: searchBaseKey,
            entries: [...previousEntries, ...newEntries],
            hasMore: result.pagination.page < result.pagination.totalPages,
          };
        });
        setSearchLoadedKey(searchRequestKey);
        setSearchFailure(null);
      })
      .catch((error: unknown) => {
        if (active) {
          setSearchFailure({
            key: searchRequestKey,
            message: reportUnauthorized(error),
          });
          setSearchLoadedKey(searchRequestKey);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    folderNames,
    mathFolderIds,
    reportUnauthorized,
    rootFolder,
    searchBaseKey,
    searchPage,
    searchQuery,
    searchRequestKey,
    view,
  ]);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  function requestNavigation(action: DeferredNavigation) {
    if (busy) return;
    if (dirty) {
      setPendingNavigation(() => action);
      return;
    }
    void action();
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchText.trim();
    if (!query) return;

    requestNavigation(() => {
      clearSelection();
      setSearchQuery(query);
      resetSearchResults();
      setView("search");
    });
  }

  function clearSearch() {
    requestNavigation(() => {
      clearSelection();
      setSearchText("");
      setSearchQuery("");
      resetSearchResults();
      setView("home");
    });
  }

  function resetSearchResults() {
    setSearchPage(1);
    setSearchData(null);
    setSearchFailure(null);
    setSearchLoadedKey(null);
  }

  function clearSelection() {
    detailRequest.current += 1;
    setSelectedNoteId(null);
    setNote(null);
    setTitle("");
    setDocument(createMathematicsDocument("explanation"));
    setDocumentTouched(false);
    setDraftFolderId("");
    setEditorLoading(false);
    setEditorError(null);
  }

  function navigateTo(nextView: Exclude<MathematicsView, "editor">) {
    if (nextView === view) return;
    requestNavigation(() => {
      clearSelection();
      setView(nextView);
      if (nextView === "formula-library" || nextView === "practice") {
        setCategoryPage(1);
      }
    });
  }

  function selectFolder(folderId: string) {
    requestNavigation(() => {
      clearSelection();
      setSelectedFolderId(folderId);
      setTopicPage(1);
      setView("topic");
    });
  }

  async function loadNote(noteId: string) {
    const requestId = ++detailRequest.current;
    setSelectedNoteId(noteId);
    setNote(null);
    setTitle("");
    setDocument(createMathematicsDocument("explanation"));
    setDocumentTouched(false);
    setEditorError(null);
    setEditorLoading(true);
    setView("editor");
    try {
      const result = await notebookApi.getNote(noteId);
      if (requestId === detailRequest.current) {
        setNote(result.note);
        setTitle(result.note.title);
        setDocument(decodeMathematicsContent(result.note.content));
        setDraftFolderId(result.note.folderId ?? rootFolder?.id ?? "");
      }
    } catch (error) {
      if (requestId === detailRequest.current) {
        setEditorError(reportUnauthorized(error));
      }
    } finally {
      if (requestId === detailRequest.current) setEditorLoading(false);
    }
  }

  function openNote(noteId: string) {
    if (noteId === selectedNoteId && view === "editor") return;
    requestNavigation(() => {
      returnView.current = view === "editor" ? "home" : view;
      return loadNote(noteId);
    });
  }

  async function createMathematicsNote(kind: MathematicsNoteKind) {
    const folderId = selectedFolderId ?? rootFolder?.id;
    if (!folderId) {
      setGlobalError("Create the Mathematics space before adding a note.");
      return;
    }
    setGlobalError(null);
    setActionBusy(true);
    try {
      const initialDocument = createMathematicsDocument(kind);
      const result = await notebookApi.createNote({
        folderId,
        title: mathematicsNoteTitle(kind),
        content: encodeMathematicsContent(initialDocument),
      });
      detailRequest.current += 1;
      returnView.current = view === "editor" ? "home" : view;
      setSelectedNoteId(result.note.id);
      setNote(result.note);
      setTitle(result.note.title);
      setDocument(decodeMathematicsContent(result.note.content));
      setDocumentTouched(false);
      setDraftFolderId(result.note.folderId ?? folderId);
      setEditorError(null);
      setEditorLoading(false);
      setView("editor");
      setRevision((value) => value + 1);
      resetSearchResults();
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
    } finally {
      setActionBusy(false);
    }
  }

  function requestCreateNote(kind: MathematicsNoteKind) {
    requestNavigation(() => createMathematicsNote(kind));
  }

  async function createSpace() {
    if (rootFolder || busy) return;
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await notebookApi.createFolder({
        name: mathematicsRootName,
        parentId: null,
      });
      setFolders((current) => [...current, result.folder]);
      resetSearchResults();
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
    } finally {
      setActionBusy(false);
    }
  }

  async function createFolder(
    name: string,
    parentId: string,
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
      resetSearchResults();
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function updateFolder(
    folderId: string,
    name: string,
    parentId: string,
  ): Promise<boolean> {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await notebookApi.updateFolder(folderId, {
        name,
        parentId,
      });
      setFolders((current) =>
        current
          .map((folder) => (folder.id === folderId ? result.folder : folder))
          .sort((left, right) => left.name.localeCompare(right.name)),
      );
      setRevision((value) => value + 1);
      resetSearchResults();
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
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

    const content = documentTouched
      ? encodeMathematicsContent(document)
      : note.content;
    if (content.length > 500_000) {
      setEditorError(
        "This structured note is over the 500,000 character limit. Shorten its content or remove some equations.",
      );
      return false;
    }

    setSaving(true);
    setEditorError(null);
    try {
      const result = await notebookApi.updateNote(note.id, {
        title: normalizedTitle,
        content,
        folderId: draftFolderId,
      });
      setNote(result.note);
      setTitle(result.note.title);
      setDocument(decodeMathematicsContent(result.note.content));
      setDocumentTouched(false);
      setDraftFolderId(result.note.folderId ?? rootFolder?.id ?? "");
      setSelectedFolderId(
        result.note.folderId === rootFolder?.id
          ? null
          : result.note.folderId,
      );
      setRevision((value) => value + 1);
      resetSearchResults();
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
    if (choice === "discard") clearSelection();
    await action();
  }

  async function deleteSelectedNote() {
    if (!note || busy) return;
    setDeleting(true);
    setEditorError(null);
    try {
      await notebookApi.deleteNote(note.id);
      clearSelection();
      setView(returnView.current);
      setRevision((value) => value + 1);
      resetSearchResults();
    } catch (error) {
      setEditorError(reportUnauthorized(error));
    } finally {
      setDeleting(false);
    }
  }

  async function signOut() {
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

  function goBackToWorkspace() {
    requestNavigation(() => {
      clearSelection();
      setView(returnView.current);
    });
  }

  function retryCurrentList() {
    setDashboardFailure(null);
    setTopicFailure(null);
    setCategoryFailure(null);
    setRevision((value) => value + 1);
    resetSearchResults();
  }

  const currentFolder =
    mathFolders.find((folder) => folder.id === selectedFolderId) ?? null;
  const childFolders = currentFolder
    ? mathFolders.filter((folder) => folder.parentId === currentFolder.id)
    : [];
  const editorFolders = rootFolder
    ? mathFolders.filter((folder) => folder.id !== rootFolder.id)
    : [];
  const allCategoryNotes =
    view === "formula-library"
      ? [...categoryEntries, ...categoryRelatedNotes]
      : categoryEntries;

  return (
    <main className="min-h-screen bg-background text-foreground">
      {globalError && (
        <div className="mx-4 mt-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-2.5 text-xs text-[#E1B7AE] sm:mx-7">
          <p role="alert">{globalError}</p>
        </div>
      )}
      {folderError && (
        <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-2.5 text-xs text-[#E1B7AE] sm:mx-7">
          <p role="alert">{folderError}</p>
          <button
            type="button"
            onClick={() => {
              setFoldersLoaded(false);
              setFolderError(null);
              void notebookApi
                .listFolders()
                .then(({ folders: loadedFolders }) => setFolders(loadedFolders))
                .catch((error: unknown) =>
                  setFolderError(reportUnauthorized(error)),
                )
                .finally(() => setFoldersLoaded(true));
            }}
            className="text-[10px] underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      <div className="grid min-h-screen grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)]">
        <MathematicsSidebar
          folders={mathFolders}
          rootFolderId={rootFolder?.id ?? null}
          selectedFolderId={selectedFolderId}
          selectedView={view}
          busy={busy || !foldersLoaded}
          rootExists={Boolean(rootFolder)}
          userEmail={userEmail}
          onNavigate={navigateTo}
          onSelectFolder={selectFolder}
          onCreateFolder={createFolder}
          onUpdateFolder={updateFolder}
          onGoHome={() => requestNavigation(() => router.push("/"))}
          onLogout={() => void signOut()}
        />

        <div className="min-w-0">
          <header className="flex flex-col gap-3 border-b border-white/[0.07] bg-background px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <p className="text-[10px] uppercase tracking-[0.17em] text-white/35">
              A focused study
            </p>
            <form
              onSubmit={submitSearch}
              role="search"
              className="flex min-w-0 gap-2 sm:w-[min(100%,420px)]"
            >
              <label className="sr-only" htmlFor="mathematics-search">
                Search mathematics notes
              </label>
              <input
                id="mathematics-search"
                type="search"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                maxLength={100}
                disabled={busy}
                placeholder="Search mathematics notes"
                className="h-10 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-surface px-3 text-xs outline-none placeholder:text-white/30 focus:border-accent/50 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || !searchText.trim()}
                className="rounded-lg border border-white/[0.1] px-3 text-[11px] text-white/65 transition-colors hover:border-accent/40 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                Search
              </button>
              {view === "search" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={clearSearch}
                  className="rounded-lg px-2 text-[11px] text-white/45 hover:text-white/75 disabled:opacity-40"
                >
                  Clear
                </button>
              )}
            </form>
          </header>

          {view === "home" && (
            <MathematicsDashboard
              rootExists={Boolean(rootFolder)}
              rootFolderId={rootFolder?.id ?? null}
              folders={mathFolders}
              notes={dashboardEntries}
              loading={dashboardLoading || !foldersLoaded}
              error={dashboardError ?? folderError}
              onCreateSpace={() => void createSpace()}
              onCreateNote={requestCreateNote}
              onOpenNote={openNote}
              onSelectFolder={selectFolder}
              onRetry={retryCurrentList}
            />
          )}

          {view === "topic" && (
            <TopicView
              folder={currentFolder}
              childFolders={childFolders}
              entries={topicEntries}
              pagination={topicPagination}
              page={topicPage}
              loading={topicLoading || !foldersLoaded}
              error={topicError ?? folderError}
              onSelectFolder={selectFolder}
              onOpenNote={openNote}
              onCreateNote={requestCreateNote}
              onRetry={retryCurrentList}
              onPageChange={(nextPage) => {
                if (
                  nextPage >= 1 &&
                  nextPage <= (topicPagination?.totalPages ?? 1)
                ) {
                  setTopicPage(nextPage);
                }
              }}
            />
          )}

          {view === "formula-library" && (
            <FormulaLibrary
              rootExists={Boolean(rootFolder)}
              entries={categoryEntries}
              allMathNotes={allCategoryNotes}
              pagination={categoryPagination}
              page={categoryPage}
              loading={categoryLoading || !foldersLoaded}
              error={categoryError ?? folderError}
              onOpenNote={openNote}
              onCreateFormula={() => requestCreateNote("formula")}
              onCreateSpace={() => void createSpace()}
              onPageChange={(nextPage) => {
                if (
                  nextPage >= 1 &&
                  nextPage <= (categoryPagination?.totalPages ?? 1)
                ) {
                  setCategoryPage(nextPage);
                }
              }}
              onRetry={retryCurrentList}
            />
          )}

          {view === "practice" && (
            <PracticeArea
              rootExists={Boolean(rootFolder)}
              entries={categoryEntries}
              pagination={categoryPagination}
              page={categoryPage}
              loading={categoryLoading || !foldersLoaded}
              error={categoryError ?? folderError}
              onOpenNote={openNote}
              onCreatePractice={() => requestCreateNote("practice")}
              onCreateSpace={() => void createSpace()}
              onPageChange={(nextPage) => {
                if (
                  nextPage >= 1 &&
                  nextPage <= (categoryPagination?.totalPages ?? 1)
                ) {
                  setCategoryPage(nextPage);
                }
              }}
              onRetry={retryCurrentList}
            />
          )}

          {view === "search" && (
            <section className="min-w-0 bg-background">
              <header className="border-b border-white/[0.07] px-5 py-7 sm:px-8 sm:py-9">
                <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
                  Mathematics notebook
                </p>
                <h2 className="mt-2 font-serif text-3xl font-normal tracking-tight">
                  Search results
                </h2>
                <p className="mt-2 break-words text-xs text-white/40">
                  Results for “{searchQuery}”
                </p>
              </header>
              <div className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-9">
                {searchError && (
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3">
                    <p className="text-xs text-[#E1B7AE]" role="alert">
                      {searchError}
                    </p>
                    <button
                      type="button"
                      onClick={retryCurrentList}
                      className="text-[10px] text-white/60 underline underline-offset-2"
                    >
                      Try again
                    </button>
                  </div>
                )}
                {!rootFolder ? (
                  <div className="rounded-xl border border-white/[0.07] bg-surface px-5 py-10 text-center">
                    <p className="font-serif text-xl">
                      Create your Mathematics space to begin.
                    </p>
                    <button
                      type="button"
                      disabled={busy || !foldersLoaded}
                      onClick={() => void createSpace()}
                      className="mt-5 rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] disabled:opacity-40"
                    >
                      Create Mathematics space
                    </button>
                  </div>
                ) : searchLoading ? (
                  <p className="py-12 text-center text-xs text-white/40" role="status">
                    Searching your mathematics notes…
                  </p>
                ) : searchError ? null : searchEntries.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.07] bg-surface px-5 py-10 text-center">
                    <p className="font-serif text-xl">
                      {searchHasMore
                        ? "No mathematics notes on this page."
                        : "No matching mathematics notes."}
                    </p>
                    <p className="mt-2 text-xs text-white/40">
                      {searchHasMore
                        ? "Continue through the remaining Notebook search results."
                        : "Try a different phrase or search for a formula, topic, or note title."}
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {searchEntries.map(({ note: resultNote, document, folderName }) => (
                      <button
                        type="button"
                        key={resultNote.id}
                        onClick={() => openNote(resultNote.id)}
                        className="min-w-0 rounded-xl border border-white/[0.07] bg-surface p-4 text-left transition-colors hover:border-accent/30"
                      >
                        <span className="text-[9px] uppercase tracking-[0.13em] text-accent/80">
                          {folderName ?? "Mathematics"} ·{" "}
                          {document.kind.replace(/-/g, " ")}
                        </span>
                        <span className="mt-2 block truncate font-serif text-lg">
                          {resultNote.title}
                        </span>
                        <span className="mt-2 block text-[10px] text-white/35">
                          Edited{" "}
                          {new Intl.DateTimeFormat(undefined, {
                            month: "short",
                            day: "numeric",
                          }).format(new Date(resultNote.updatedAt))}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {searchHasMore && !searchLoading && !searchError && (
                  <div className="mt-5 flex justify-center">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSearchPage((current) => current + 1)}
                      className="rounded-lg border border-white/[0.1] px-4 py-2.5 text-xs text-white/60 hover:border-accent/35 hover:text-[#D8C6A7] disabled:opacity-40"
                    >
                      Load more results
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {view === "editor" && (
            <MathematicsEditor
              note={note}
              rootFolderId={rootFolder?.id ?? ""}
              folders={editorFolders}
              folderId={draftFolderId}
              title={title}
              document={document}
              dirty={dirty}
              loading={editorLoading}
              saving={saving}
              deleting={deleting}
              error={editorError}
              onTitleChange={(value) => {
                setTitle(value);
                setEditorError(null);
              }}
              onTopicChange={(folderId) => {
                setDraftFolderId(folderId);
                setEditorError(null);
              }}
              onKindChange={(kind) => {
                setDocument((current) => setMathematicsNoteKind(current, kind));
                setDocumentTouched(true);
                setEditorError(null);
              }}
              onSectionChange={(section: MathematicsSection, value) => {
                setDocument((current) => ({
                  ...current,
                  sections: { ...current.sections, [section]: value },
                }));
                setDocumentTouched(true);
                setEditorError(null);
              }}
              onEquationChange={(index, property, value) => {
                setDocument((current) => ({
                  ...current,
                  equations: current.equations.map((equation, itemIndex) => {
                    if (itemIndex !== index) return equation;
                    if (property === "latex" && typeof value === "string") {
                      return { ...equation, latex: value };
                    }
                    if (property === "display" && typeof value === "boolean") {
                      return { ...equation, display: value };
                    }
                    return equation;
                  }),
                }));
                setDocumentTouched(true);
                setEditorError(null);
              }}
              onAddEquation={() => {
                setDocument((current) => ({
                  ...current,
                  equations: [...current.equations, { latex: "", display: true }],
                }));
                setDocumentTouched(true);
              }}
              onRemoveEquation={(index) => {
                setDocument((current) => ({
                  ...current,
                  equations: current.equations.filter(
                    (_, itemIndex) => itemIndex !== index,
                  ),
                }));
                setDocumentTouched(true);
              }}
              onSave={() => void saveDraft()}
              onDelete={() => void deleteSelectedNote()}
              onBack={goBackToWorkspace}
              onCreateNote={() => requestCreateNote("derivation")}
            />
          )}
        </div>
      </div>

      {pendingNavigation && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/65 px-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="math-unsaved-title"
            className="w-full max-w-md rounded-xl border border-white/[0.1] bg-surface p-6 shadow-2xl"
          >
            <p className="text-[10px] uppercase tracking-[0.18em] text-accent">
              Unsaved changes
            </p>
            <h2 id="math-unsaved-title" className="mt-2 font-serif text-2xl">
              Keep working on this page?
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
