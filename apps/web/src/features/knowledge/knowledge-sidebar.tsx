"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import type { KnowledgeTopic } from "./types";

interface TopicRow {
  topic: KnowledgeTopic;
  depth: number;
}

function orderTopics(topics: KnowledgeTopic[]): TopicRow[] {
  const children = new Map<string | null, KnowledgeTopic[]>();
  for (const topic of topics) {
    const siblings = children.get(topic.parentId) ?? [];
    siblings.push(topic);
    children.set(topic.parentId, siblings);
  }
  for (const siblings of children.values()) {
    siblings.sort((left, right) => left.name.localeCompare(right.name));
  }

  const ordered: TopicRow[] = [];
  const visited = new Set<string>();
  const stack = (children.get(null) ?? [])
    .slice()
    .reverse()
    .map((topic) => ({ topic, depth: 0 }));
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current.topic.id)) continue;
    visited.add(current.topic.id);
    ordered.push(current);
    const nested = children.get(current.topic.id) ?? [];
    for (let index = nested.length - 1; index >= 0; index -= 1) {
      const topic = nested[index];
      if (topic) stack.push({ topic, depth: current.depth + 1 });
    }
  }
  for (const topic of topics) {
    if (!visited.has(topic.id)) ordered.push({ topic, depth: 0 });
  }
  return ordered;
}

interface KnowledgeSidebarProps {
  topics: KnowledgeTopic[];
  selectedTopicId: string | null;
  userEmail: string;
  busy: boolean;
  topicsLoading: boolean;
  topicsError: string | null;
  onSelectTopic: (id: string | null) => void;
  onCreateTopic: (name: string, parentId: string | null) => Promise<boolean>;
  onUpdateTopic: (id: string, name: string) => Promise<boolean>;
  onDeleteTopic: (id: string) => Promise<boolean>;
  onRetryTopics: () => void;
  onLogout: () => void;
}

export function KnowledgeSidebar({
  topics,
  selectedTopicId,
  userEmail,
  busy,
  topicsLoading,
  topicsError,
  onSelectTopic,
  onCreateTopic,
  onUpdateTopic,
  onDeleteTopic,
  onRetryTopics,
  onLogout,
}: KnowledgeSidebarProps) {
  const orderedTopics = useMemo(() => orderTopics(topics), [topics]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [parentId, setParentId] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function submitNewTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setActionError(null);
    const succeeded = await onCreateTopic(newName.trim(), parentId || null);
    setSaving(false);
    if (succeeded) {
      setCreating(false);
      setNewName("");
      setParentId("");
    } else {
      setActionError("The topic could not be created. Please retry.");
    }
  }

  async function submitRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renamingId || !renameValue.trim()) return;
    setSaving(true);
    setActionError(null);
    const succeeded = await onUpdateTopic(renamingId, renameValue.trim());
    setSaving(false);
    if (succeeded) setRenamingId(null);
    else setActionError("The topic could not be renamed. Please retry.");
  }

  async function confirmDelete(topicId: string) {
    setSaving(true);
    setActionError(null);
    const succeeded = await onDeleteTopic(topicId);
    setSaving(false);
    if (succeeded) setConfirmDeleteId(null);
    else {
      setActionError(
        "This topic could not be deleted. Move its entries and child topics first.",
      );
    }
  }

  return (
    <aside className="flex min-w-0 flex-col border-b border-white/[0.07] bg-[#1D1F23] p-4 sm:p-5 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
      <Link href="/" className="mb-5 flex items-center gap-3 px-1">
        <span className="flex size-9 items-center justify-center rounded-full border border-accent/50 font-serif text-xl text-accent">
          a
        </span>
        <span className="text-[10px] font-medium tracking-[0.16em]">
          AFTER HOURS
        </span>
        <span className="ml-auto text-[9px] uppercase tracking-[0.16em] text-white/35">
          Knowledge
        </span>
      </Link>

      <nav
        aria-label="Workspace navigation"
        className="grid grid-cols-3 gap-1 border-b border-white/[0.07] pb-4 sm:grid-cols-5 md:grid-cols-2"
      >
        {[
          ["Overview", "/"],
          ["Notebook", "/notebook"],
          ["Mathematics", "/mathematics"],
          ["Habits", "/habits"],
          ["Knowledge", "/knowledge"],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            aria-current={href === "/knowledge" ? "page" : undefined}
            className={`truncate rounded-lg px-2 py-2 text-center text-[10px] transition-colors md:text-left ${
              href === "/knowledge"
                ? "bg-accent/[0.11] text-[#D8C6A7]"
                : "text-white/55 hover:bg-white/[0.04] hover:text-foreground"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-5 flex items-center justify-between">
        <h2 className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
          Topics
        </h2>
        <button
          type="button"
          disabled={busy || creating}
          onClick={() => {
            setActionError(null);
            setCreating(true);
          }}
          className="rounded px-2 py-1 text-[11px] text-accent transition-colors hover:bg-white/[0.05] disabled:opacity-40"
        >
          + New topic
        </button>
      </div>

      {creating && (
        <form
          onSubmit={(event) => void submitNewTopic(event)}
          className="mt-3 rounded-lg border border-white/[0.08] bg-surface p-3"
        >
          <label className="sr-only" htmlFor="knowledge-new-topic">
            Topic name
          </label>
          <input
            id="knowledge-new-topic"
            autoFocus
            required
            maxLength={100}
            value={newName}
            disabled={saving}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Topic name"
            className="h-9 w-full rounded-md border border-white/[0.1] bg-[#1D1F23] px-2.5 text-xs outline-none focus:border-accent/60"
          />
          <label
            htmlFor="knowledge-topic-parent"
            className="mt-3 block text-[10px] text-white/45"
          >
            Nested under
          </label>
          <select
            id="knowledge-topic-parent"
            value={parentId}
            disabled={saving}
            onChange={(event) => setParentId(event.target.value)}
            className="mt-1 h-9 w-full rounded-md border border-white/[0.1] bg-[#1D1F23] px-2 text-xs outline-none focus:border-accent/60"
          >
            <option value="">All topics (top level)</option>
            {orderedTopics.map(({ topic, depth }) => (
              <option key={topic.id} value={topic.id}>
                {"— ".repeat(depth)}
                {topic.name}
              </option>
            ))}
          </select>
          <div className="mt-3 flex gap-2">
            <button
              type="submit"
              disabled={saving || !newName.trim()}
              className="rounded bg-accent px-3 py-1.5 text-[11px] font-medium text-[#1B1B1A] disabled:opacity-50"
            >
              Create
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setCreating(false)}
              className="rounded px-3 py-1.5 text-[11px] text-white/55 hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {(actionError || topicsError) && (
        <div className="mt-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] p-3">
          <p className="text-[10px] leading-4 text-[#E1B7AE]" role="alert">
            {actionError ?? topicsError}
          </p>
          {topicsError && (
            <button
              type="button"
              onClick={onRetryTopics}
              className="mt-2 text-[10px] text-white/60 underline underline-offset-2"
            >
              Try loading topics again
            </button>
          )}
        </div>
      )}

      <nav
        aria-label="Knowledge topics"
        className="mt-3 max-h-44 min-h-0 overflow-y-auto md:max-h-none md:flex-1"
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => onSelectTopic(null)}
          aria-current={selectedTopicId === null ? "page" : undefined}
          className={`mb-1 flex h-9 w-full items-center rounded-lg px-3 text-left text-xs transition-colors disabled:opacity-50 ${
            selectedTopicId === null
              ? "bg-accent/[0.12] text-[#D8C6A7]"
              : "text-white/60 hover:bg-white/[0.04] hover:text-foreground"
          }`}
        >
          All topics
        </button>
        {topicsLoading ? (
          <p className="px-3 py-4 text-xs text-white/40" role="status">
            Loading topics…
          </p>
        ) : orderedTopics.length === 0 && !creating ? (
          <p className="rounded-lg border border-dashed border-white/[0.1] px-3 py-4 text-xs leading-5 text-white/40">
            Create a topic to begin organizing what you learn.
          </p>
        ) : (
          <ul className="space-y-1">
            {orderedTopics.map(({ topic, depth }) => (
              <li key={topic.id}>
                {renamingId === topic.id ? (
                  <form
                    onSubmit={(event) => void submitRename(event)}
                    className="flex gap-1"
                  >
                    <label className="sr-only" htmlFor={`rename-${topic.id}`}>
                      Rename {topic.name}
                    </label>
                    <input
                      id={`rename-${topic.id}`}
                      autoFocus
                      required
                      maxLength={100}
                      value={renameValue}
                      disabled={saving}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setRenamingId(null);
                      }}
                      className="h-9 min-w-0 flex-1 rounded-md border border-accent/50 bg-[#1D1F23] px-2 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      disabled={saving || !renameValue.trim()}
                      className="px-1 text-[10px] text-accent disabled:opacity-40"
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <div
                    className={`group flex min-w-0 items-center rounded-lg transition-colors ${
                      selectedTopicId === topic.id
                        ? "bg-accent/[0.12]"
                        : "hover:bg-white/[0.04]"
                    }`}
                    style={{ paddingLeft: `${depth * 12}px` }}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectTopic(topic.id)}
                      aria-current={
                        selectedTopicId === topic.id ? "page" : undefined
                      }
                      className={`flex h-9 min-w-0 flex-1 items-center gap-2 px-2 text-left text-xs ${
                        selectedTopicId === topic.id
                          ? "text-[#D8C6A7]"
                          : "text-white/60 hover:text-foreground"
                      }`}
                    >
                      <span className="shrink-0 text-accent/70" aria-hidden="true">
                        ◇
                      </span>
                      <span className="truncate">{topic.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center pr-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={busy || saving}
                        aria-label={`Rename ${topic.name}`}
                        onClick={() => {
                          setRenamingId(topic.id);
                          setRenameValue(topic.name);
                          setConfirmDeleteId(null);
                          setActionError(null);
                        }}
                        className="rounded px-1.5 py-1 text-[10px] text-white/35 hover:text-accent disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy || saving}
                        aria-label={`Delete ${topic.name}`}
                        onClick={() =>
                          setConfirmDeleteId((current) =>
                            current === topic.id ? null : topic.id,
                          )
                        }
                        className="rounded px-1.5 py-1 text-[10px] text-white/35 hover:text-[#E1B7AE] disabled:opacity-40"
                      >
                        {confirmDeleteId === topic.id ? "Cancel" : "Delete"}
                      </button>
                    </div>
                  </div>
                )}
                {confirmDeleteId === topic.id && (
                  <div className="ml-3 mt-1 flex items-center justify-between gap-2 rounded-md bg-white/[0.04] px-2 py-1.5">
                    <span className="text-[10px] text-white/50">
                      Delete empty topic?
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void confirmDelete(topic.id)}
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

      <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-4">
        <span className="max-w-[155px] truncate text-[10px] text-white/40">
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
