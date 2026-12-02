"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSession } from "@/features/auth/session-provider";
import { ApiError } from "@/lib/api-client";
import { KnowledgeEntryDetail } from "./knowledge-entry-detail";
import { KnowledgeEntryEditor } from "./knowledge-entry-editor";
import { KnowledgeEntryList } from "./knowledge-entry-list";
import { getKnowledgeErrorMessage } from "./knowledge-errors";
import { knowledgeApi } from "./knowledge-api";
import { KnowledgeSidebar } from "./knowledge-sidebar";
import type {
  CreateKnowledgeEntryInput,
  KnowledgeEntry,
  KnowledgeEntryPage,
  KnowledgeEntrySummary,
  KnowledgeTopic,
} from "./types";

const pageSize = 20;

const emptyPage: KnowledgeEntryPage = {
  entries: [],
  pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
};

type EditorState =
  | { kind: "create" }
  | { kind: "edit"; entry: KnowledgeEntry };

function getErrorMessage(error: unknown): string {
  return getKnowledgeErrorMessage(error);
}

export function KnowledgeWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout, refreshSession } = useSession();
  const [topics, setTopics] = useState<KnowledgeTopic[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [topicsRevision, setTopicsRevision] = useState(0);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [entries, setEntries] = useState<KnowledgeEntryPage>(emptyPage);
  const [loadedListKey, setLoadedListKey] = useState<string | null>(null);
  const [listFailure, setListFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [archived, setArchived] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [tagText, setTagText] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [page, setPage] = useState(1);
  const [listRevision, setListRevision] = useState(0);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(
    null,
  );
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailActionError, setDetailActionError] = useState<string | null>(
    null,
  );
  const [detailRevision, setDetailRevision] = useState(0);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [createDraftVersion, setCreateDraftVersion] = useState(0);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const listKey = useMemo(
    () =>
      JSON.stringify([
        selectedTopicId,
        archived,
        searchQuery,
        tagFilter,
        page,
        listRevision,
      ]),
    [archived, listRevision, page, searchQuery, selectedTopicId, tagFilter],
  );
  const entriesLoading =
    loadedListKey !== listKey && listFailure?.key !== listKey;
  const entriesError =
    listFailure?.key === listKey ? listFailure.message : null;
  const pageData = loadedListKey === listKey ? entries : emptyPage;
  const busy = actionBusy || saving;
  const detailLoading =
    selectedEntryId !== null &&
    selectedEntry?.id !== selectedEntryId &&
    detailError === null;

  const reportUnauthorized = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
      }
      return getErrorMessage(error);
    },
    [refreshSession],
  );

  const handleEditorApiError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
      }
    },
    [refreshSession],
  );

  useEffect(() => {
    const controller = new AbortController();
    void knowledgeApi
      .listTopics(controller.signal)
      .then(({ topics: loadedTopics }) => {
        if (!controller.signal.aborted) setTopics(loadedTopics);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setTopicsError(reportUnauthorized(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTopicsLoaded(true);
      });
    return () => controller.abort();
  }, [reportUnauthorized, topicsRevision]);

  useEffect(() => {
    const controller = new AbortController();
    void knowledgeApi
      .listEntries(
        {
          page,
          limit: pageSize,
          q: searchQuery || undefined,
          topicId: selectedTopicId ?? undefined,
          tag: tagFilter || undefined,
          archived,
        },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setEntries(result);
        setLoadedListKey(listKey);
        setListFailure(null);
        const lastPage = Math.max(result.pagination.totalPages, 1);
        if (page > lastPage) setPage(lastPage);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setListFailure({ key: listKey, message: reportUnauthorized(error) });
        setLoadedListKey(listKey);
      });
    return () => controller.abort();
  }, [
    archived,
    listKey,
    page,
    reportUnauthorized,
    searchQuery,
    selectedTopicId,
    tagFilter,
  ]);

  useEffect(() => {
    if (!selectedEntryId || selectedEntry?.id === selectedEntryId) return;

    const controller = new AbortController();
    void knowledgeApi
      .getEntry(selectedEntryId, controller.signal)
      .then(({ entry }) => {
        if (!controller.signal.aborted) setSelectedEntry(entry);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setDetailError(reportUnauthorized(error));
        }
      });
    return () => controller.abort();
  }, [detailRevision, reportUnauthorized, selectedEntry, selectedEntryId]);

  function canLeaveEditor(): boolean {
    if (!editor) return true;
    return window.confirm("Discard this unsaved knowledge entry?");
  }

  function openEntry(summary: KnowledgeEntrySummary) {
    if (!canLeaveEditor()) return;
    setEditor(null);
    setEditorError(null);
    setConfirmDelete(false);
    setDetailActionError(null);
    if (summary.id === selectedEntryId) {
      if (detailError) retryEntryDetail();
      return;
    }
    setDetailError(null);
    setSelectedEntry(null);
    setSelectedEntryId(summary.id);
  }

  function startCreateEntry() {
    if (!canLeaveEditor()) return;
    setSelectedEntryId(null);
    setSelectedEntry(null);
    setDetailError(null);
    setEditorError(null);
    setConfirmDelete(false);
    setEditor({ kind: "create" });
    setCreateDraftVersion((version) => version + 1);
  }

  function startEditEntry() {
    if (!selectedEntry || !canLeaveEditor()) return;
    setEditorError(null);
    setEditor({ kind: "edit", entry: selectedEntry });
  }

  function closeEditor() {
    setEditor(null);
    setEditorError(null);
  }

  async function saveEntry(input: CreateKnowledgeEntryInput) {
    setSaving(true);
    setEditorError(null);
    setGlobalError(null);
    try {
      const result =
        editor?.kind === "edit"
          ? await knowledgeApi.updateEntry(editor.entry.id, input)
          : await knowledgeApi.createEntry(input);
      setSelectedEntry(result.entry);
      setSelectedEntryId(result.entry.id);
      setEditor(null);
      setListRevision((revision) => revision + 1);
      setPage(1);
    } catch (error) {
      setEditorError(reportUnauthorized(error));
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive() {
    if (!selectedEntry || busy) return;
    setActionBusy(true);
    setDetailError(null);
    try {
      const result = await knowledgeApi.updateEntry(selectedEntry.id, {
        archived: !selectedEntry.archivedAt,
      });
      setSelectedEntry(result.entry);
      setDetailActionError(null);
      setListRevision((revision) => revision + 1);
    } catch (error) {
      setDetailActionError(reportUnauthorized(error));
    } finally {
      setActionBusy(false);
    }
  }

  async function deleteSelectedEntry() {
    if (!selectedEntry || busy) return;
    setActionBusy(true);
    setDetailError(null);
    try {
      await knowledgeApi.deleteEntry(selectedEntry.id);
      setSelectedEntry(null);
      setSelectedEntryId(null);
      setConfirmDelete(false);
      setDetailActionError(null);
      setListRevision((revision) => revision + 1);
    } catch (error) {
      setDetailActionError(reportUnauthorized(error));
    } finally {
      setActionBusy(false);
    }
  }

  async function createTopic(name: string, parentId: string | null) {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await knowledgeApi.createTopic({ name, parentId });
      setTopics((current) =>
        [...current, result.topic].sort((left, right) =>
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

  async function updateTopic(id: string, name: string) {
    setGlobalError(null);
    setActionBusy(true);
    try {
      const result = await knowledgeApi.updateTopic(id, { name });
      setTopics((current) =>
        current.map((topic) => (topic.id === id ? result.topic : topic)),
      );
      setSelectedEntry((current) =>
        current?.topicId === id
          ? { ...current, topic: { id, name: result.topic.name } }
          : current,
      );
      setListRevision((revision) => revision + 1);
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function deleteTopic(id: string) {
    setGlobalError(null);
    setActionBusy(true);
    try {
      await knowledgeApi.deleteTopic(id);
      setTopics((current) => current.filter((topic) => topic.id !== id));
      if (selectedTopicId === id) {
        setSelectedTopicId(null);
        setPage(1);
      }
      setListRevision((revision) => revision + 1);
      return true;
    } catch (error) {
      setGlobalError(reportUnauthorized(error));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  function selectTopic(id: string | null) {
    if (id === selectedTopicId || !canLeaveEditor()) return;
    setEditor(null);
    setEditorError(null);
    setSelectedEntryId(null);
    setSelectedEntry(null);
    setDetailError(null);
    setSelectedTopicId(id);
    setPage(1);
  }

  function applySearch() {
    setSearchQuery(searchText.trim());
    setTagFilter(tagText.trim().toLowerCase());
    setPage(1);
  }

  function clearSearch() {
    setSearchText("");
    setSearchQuery("");
    setTagText("");
    setTagFilter("");
    setPage(1);
  }

  function setArchiveFilter(nextArchived: boolean) {
    if (nextArchived === archived) return;
    if (!canLeaveEditor()) return;
    setEditor(null);
    setEditorError(null);
    setArchived(nextArchived);
    setPage(1);
  }

  function retryTopics() {
    setTopicsLoaded(false);
    setTopicsError(null);
    setTopicsRevision((revision) => revision + 1);
  }

  function retryEntryDetail() {
    setDetailError(null);
    setSelectedEntry(null);
    setDetailRevision((revision) => revision + 1);
  }

  async function logoutAndReturn() {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground md:grid md:grid-cols-[230px_minmax(0,1fr)]">
      <KnowledgeSidebar
        topics={topics}
        selectedTopicId={selectedTopicId}
        userEmail={userEmail}
        busy={busy}
        topicsLoading={!topicsLoaded && !topicsError}
        topicsError={topicsError}
        onSelectTopic={selectTopic}
        onCreateTopic={createTopic}
        onUpdateTopic={updateTopic}
        onDeleteTopic={deleteTopic}
        onRetryTopics={retryTopics}
        onLogout={() => void logoutAndReturn()}
      />

      <main className="min-w-0">
        <div className="mx-auto max-w-[1480px] px-4 pb-10 sm:px-7 xl:px-10">
          <header className="flex min-h-[74px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] py-4">
            <div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-white/35">
                After Hours · Second Brain
              </p>
              <h1 className="mt-1 text-sm font-medium tracking-wide">
                Knowledge Workspace
              </h1>
            </div>
            <span className="max-w-[200px] truncate text-[10px] text-white/40">
              {userEmail}
            </span>
          </header>

          {globalError && (
            <div className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2.5">
              <p className="text-xs text-[#E1B7AE]" role="alert">
                {globalError}
              </p>
            </div>
          )}

          <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.18fr)]">
            <KnowledgeEntryList
              pageData={pageData}
              page={page}
              selectedEntryId={selectedEntryId}
              archived={archived}
              searchText={searchText}
              searchQuery={searchQuery}
              tagText={tagText}
              tagFilter={tagFilter}
              loading={entriesLoading}
              error={entriesError}
              busy={busy}
              onSearchTextChange={setSearchText}
              onTagTextChange={setTagText}
              onSearch={applySearch}
              onClearSearch={clearSearch}
              onSetArchived={setArchiveFilter}
              onSelectEntry={openEntry}
              onCreateEntry={startCreateEntry}
              onPageChange={(nextPage) => {
                if (!canLeaveEditor()) return;
                setEditor(null);
                setPage(nextPage);
              }}
              onRetry={() => {
                setListFailure(null);
                setLoadedListKey(null);
                setListRevision((revision) => revision + 1);
              }}
            />

            <section className="min-w-0 overflow-hidden rounded-xl border border-white/[0.055] bg-[#1B1D21]">
              {editor ? (
                <KnowledgeEntryEditor
                  key={
                    editor.kind === "edit"
                      ? editor.entry.id
                      : `new-knowledge-entry-${createDraftVersion}`
                  }
                  entry={editor.kind === "edit" ? editor.entry : null}
                  defaultTopicId={selectedTopicId}
                  topics={topics}
                  saving={saving}
                  error={editorError}
                  onSave={(input) => void saveEntry(input)}
                  onCancel={closeEditor}
                  onApiError={handleEditorApiError}
                />
              ) : selectedEntryId ? (
                detailLoading ? (
                  <div
                    className="flex min-h-[480px] items-center justify-center"
                    role="status"
                  >
                    <p className="text-xs text-white/40">
                      Opening your knowledge entry…
                    </p>
                  </div>
                ) : detailError ? (
                  <div className="flex min-h-[480px] flex-col items-center justify-center px-6 text-center">
                    <p className="max-w-sm text-xs leading-5 text-[#E1B7AE]" role="alert">
                      {detailError}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={retryEntryDetail}
                      className="mt-3 text-[10px] text-white/60 underline underline-offset-2 disabled:opacity-40"
                    >
                      Try loading again
                    </button>
                  </div>
                ) : selectedEntry?.id === selectedEntryId ? (
                  <>
                    {detailError && (
                      <p
                        className="mx-5 mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] p-3 text-xs text-[#E1B7AE]"
                        role="alert"
                      >
                        {detailError}
                      </p>
                    )}
                    <KnowledgeEntryDetail
                      entry={selectedEntry}
                      busy={busy}
                      confirmDelete={confirmDelete}
                      actionError={detailActionError}
                      onEdit={startEditEntry}
                      onToggleArchive={() => void toggleArchive()}
                      onRequestDelete={() => setConfirmDelete(true)}
                      onCancelDelete={() => setConfirmDelete(false)}
                      onConfirmDelete={() => void deleteSelectedEntry()}
                    />
                  </>
                ) : (
                  <div className="flex min-h-[480px] items-center justify-center">
                    <p className="text-xs text-white/40" role="status">
                      Loading entry…
                    </p>
                  </div>
                )
              ) : (
                <div className="flex min-h-[480px] flex-col items-center justify-center px-6 py-14 text-center">
                  <span className="font-serif text-4xl text-accent/70" aria-hidden="true">
                    ◇
                  </span>
                  <h2 className="mt-5 font-serif text-2xl font-normal">
                    Give an idea somewhere to live.
                  </h2>
                  <p className="mt-2 max-w-sm text-xs leading-6 text-white/45">
                    Select an entry to revisit it, or create one to connect
                    concepts, sources, and the notes they came from.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={startCreateEntry}
                    className="mt-6 rounded-lg border border-accent/35 px-4 py-2.5 text-xs text-[#D8C6A7] transition-colors hover:bg-accent/[0.08] disabled:opacity-40"
                  >
                    Create a knowledge entry
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
