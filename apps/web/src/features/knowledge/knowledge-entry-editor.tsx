"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { knowledgeApi } from "./knowledge-api";
import { getKnowledgeErrorMessage } from "./knowledge-errors";
import type {
  CreateKnowledgeEntryInput,
  KnowledgeEntry,
  KnowledgeNoteReferenceSearchResult,
  KnowledgeTopic,
} from "./types";

interface KnowledgeEntryEditorProps {
  entry: KnowledgeEntry | null;
  defaultTopicId: string | null;
  topics: KnowledgeTopic[];
  saving: boolean;
  error: string | null;
  onSave: (input: CreateKnowledgeEntryInput) => void;
  onCancel: () => void;
  onApiError: (error: unknown) => void;
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function sourceLines(entry: KnowledgeEntry | null): string {
  return (
    entry?.sources
      .map((source) =>
        source.label ? `${source.label} | ${source.url}` : source.url,
      )
      .join("\n") ?? ""
  );
}

function referenceMap(
  entry: KnowledgeEntry | null,
): Map<string, KnowledgeNoteReferenceSearchResult> {
  return new Map(
    (entry?.noteReferences ?? []).map((reference) => [
      reference.noteId,
      {
        noteId: reference.noteId,
        title: reference.title,
        folderName: reference.folderName,
        updatedAt: reference.updatedAt,
      },
    ]),
  );
}

export function KnowledgeEntryEditor({
  entry,
  defaultTopicId,
  topics,
  saving,
  error,
  onSave,
  onCancel,
  onApiError,
}: KnowledgeEntryEditorProps) {
  const [title, setTitle] = useState(entry?.title ?? "");
  const [content, setContent] = useState(entry?.content ?? "");
  const [summary, setSummary] = useState(entry?.summary ?? "");
  const [conceptText, setConceptText] = useState(
    entry?.keyConcepts.join(", ") ?? "",
  );
  const [tagText, setTagText] = useState(
    entry?.tags.map((tag) => tag.name).join(", ") ?? "",
  );
  const [topicId, setTopicId] = useState(
    entry?.topicId ?? defaultTopicId ?? "",
  );
  const [sourceText, setSourceText] = useState(sourceLines(entry));
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [referenceQuery, setReferenceQuery] = useState("");
  const [references, setReferences] = useState<
    KnowledgeNoteReferenceSearchResult[]
  >([]);
  const [selectedReferences, setSelectedReferences] = useState(() =>
    referenceMap(entry),
  );
  const [referenceLoading, setReferenceLoading] = useState(false);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const referenceRequest = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      referenceRequest.current?.abort();
    },
    [],
  );

  async function searchReferences() {
    const query = referenceQuery.trim();
    if (!query) {
      setReferenceError("Enter a title or phrase to find a workspace note.");
      return;
    }

    referenceRequest.current?.abort();
    const controller = new AbortController();
    referenceRequest.current = controller;
    setReferenceLoading(true);
    setReferenceError(null);
    try {
      const result = await knowledgeApi.searchReferences(
        query,
        controller.signal,
      );
      if (!controller.signal.aborted) setReferences(result.references);
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setReferenceError(getKnowledgeErrorMessage(requestError));
        onApiError(requestError);
      }
    } finally {
      if (!controller.signal.aborted) setReferenceLoading(false);
    }
  }

  function addReference(reference: KnowledgeNoteReferenceSearchResult) {
    setSelectedReferences((current) => {
      const next = new Map(current);
      next.set(reference.noteId, reference);
      return next;
    });
  }

  function removeReference(noteId: string) {
    setSelectedReferences((current) => {
      const next = new Map(current);
      next.delete(noteId);
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSourceError(null);
    setValidationError(null);
    const keyConcepts = splitList(conceptText);
    const tags = splitList(tagText);
    if (
      keyConcepts.length > 30 ||
      keyConcepts.some((concept) => concept.length > 80)
    ) {
      setValidationError("Use up to 30 key concepts, each no longer than 80 characters.");
      return;
    }
    if (tags.length > 30 || tags.some((tag) => tag.length > 50)) {
      setValidationError("Use up to 30 tags, each no longer than 50 characters.");
      return;
    }
    const sources: CreateKnowledgeEntryInput["sources"] = [];
    for (const [index, rawLine] of sourceText.split("\n").entries()) {
      const line = rawLine.trim();
      if (!line) continue;
      const separator = line.indexOf("|");
      const label = separator >= 0 ? line.slice(0, separator).trim() : "";
      const url = separator >= 0 ? line.slice(separator + 1).trim() : line;
      try {
        const parsedUrl = new URL(url);
        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error("Unsupported protocol");
        }
        if (url.length > 2048 || label.length > 120) {
          throw new Error("Source is too long");
        }
        sources.push({
          ...(label ? { label } : {}),
          url: parsedUrl.toString(),
        });
      } catch {
        setSourceError(
          `Source line ${index + 1} must be a valid HTTP(S) URL; labels are limited to 120 characters and URLs to 2,048.`,
        );
        return;
      }
    }
    if (sources.length > 20) {
      setValidationError("Add no more than 20 source URLs.");
      return;
    }
    if (selectedReferences.size > 20) {
      setValidationError("Link no more than 20 workspace notes.");
      return;
    }

    onSave({
      title: title.trim(),
      content,
      summary: summary.trim(),
      keyConcepts,
      topicId: topicId || null,
      tags,
      sources,
      referenceNoteIds: [...selectedReferences.keys()],
    });
  }

  return (
    <form
      onSubmit={submit}
      className="min-w-0 bg-[#1B1D21] p-5 sm:p-7 xl:p-9"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">
            {entry ? "Refine a concept" : "Capture what you learned"}
          </p>
          <h2 className="mt-1 font-serif text-2xl">
            {entry ? "Edit entry" : "New knowledge entry"}
          </h2>
        </div>
        <span className="text-[10px] text-white/35" aria-live="polite">
          {saving ? "Saving…" : "Draft"}
        </span>
      </div>

      {error && (
        <p
          className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2 text-xs leading-5 text-[#E1B7AE]"
          role="alert"
        >
          {error}
        </p>
      )}
      {validationError && (
        <p
          className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2 text-xs leading-5 text-[#E1B7AE]"
          role="alert"
        >
          {validationError}
        </p>
      )}

      <div className="mx-auto mt-6 max-w-3xl space-y-5">
        <div>
          <label
            htmlFor="knowledge-entry-title"
            className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
          >
            Title
          </label>
          <input
            id="knowledge-entry-title"
            required
            maxLength={200}
            value={title}
            disabled={saving}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="A concept worth returning to"
            className="h-12 w-full rounded-lg border border-white/[0.08] bg-[#202226] px-3 font-serif text-xl outline-none placeholder:text-white/20 focus:border-accent/50"
          />
        </div>

        <div>
          <label
            htmlFor="knowledge-entry-summary"
            className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
          >
            Summary
          </label>
          <textarea
            id="knowledge-entry-summary"
            maxLength={2000}
            rows={2}
            value={summary}
            disabled={saving}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="The central idea, in your own words"
            className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#202226] px-3 py-2.5 text-xs leading-5 outline-none placeholder:text-white/25 focus:border-accent/50"
          />
        </div>

        <div>
          <label
            htmlFor="knowledge-entry-content"
            className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
          >
            Notes and explanation
          </label>
          <textarea
            id="knowledge-entry-content"
            maxLength={500_000}
            rows={10}
            value={content}
            disabled={saving}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Connect the idea to what you already understand."
            className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#202226] px-3 py-3 text-sm leading-7 outline-none placeholder:text-white/25 focus:border-accent/50"
          />
          <p className="mt-1 text-right text-[9px] text-white/30">
            {content.length.toLocaleString()} / 500,000 characters
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="knowledge-entry-concepts"
              className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
            >
              Key concepts
            </label>
            <textarea
              id="knowledge-entry-concepts"
              rows={3}
              maxLength={3000}
              value={conceptText}
              disabled={saving}
              onChange={(event) => setConceptText(event.target.value)}
              placeholder="Separate concepts with commas"
              className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#202226] px-3 py-2.5 text-xs leading-5 outline-none placeholder:text-white/25 focus:border-accent/50"
            />
          </div>
          <div>
            <label
              htmlFor="knowledge-entry-tags"
              className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
            >
              Tags
            </label>
            <textarea
              id="knowledge-entry-tags"
              rows={3}
              maxLength={2000}
              value={tagText}
              disabled={saving}
              onChange={(event) => setTagText(event.target.value)}
              placeholder="Learning, memory, systems"
              className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#202226] px-3 py-2.5 text-xs leading-5 outline-none placeholder:text-white/25 focus:border-accent/50"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="knowledge-entry-topic"
            className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
          >
            Topic
          </label>
          <select
            id="knowledge-entry-topic"
            value={topicId}
            disabled={saving}
            onChange={(event) => setTopicId(event.target.value)}
            className="h-10 w-full rounded-lg border border-white/[0.08] bg-[#202226] px-3 text-xs outline-none focus:border-accent/50"
          >
            <option value="">Unsorted</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="knowledge-entry-sources"
            className="mb-2 block text-[10px] uppercase tracking-[0.16em] text-white/45"
          >
            Sources and reference URLs
          </label>
          <textarea
            id="knowledge-entry-sources"
            rows={3}
            value={sourceText}
            disabled={saving}
            onChange={(event) => setSourceText(event.target.value)}
            placeholder={"https://example.com/article\nTitle | https://example.com/book"}
            className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#202226] px-3 py-2.5 text-xs leading-5 outline-none placeholder:text-white/25 focus:border-accent/50"
          />
          <p className="mt-1 text-[9px] leading-4 text-white/35">
            One http(s) URL per line. Optionally add a label before a vertical bar.
          </p>
          {sourceError && (
            <p className="mt-2 text-xs text-[#E1B7AE]" role="alert">
              {sourceError}
            </p>
          )}
        </div>

        <section
          aria-labelledby="knowledge-reference-heading"
          className="rounded-xl border border-white/[0.07] bg-[#202226] p-4"
        >
          <div>
            <h3
              id="knowledge-reference-heading"
              className="text-[10px] uppercase tracking-[0.16em] text-white/45"
            >
              Link Notebook or Mathematics notes
            </h3>
            <p className="mt-1 text-[10px] leading-4 text-white/35">
              Search your active workspace notes. Linked notes stay in their
              original workspace.
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <label className="sr-only" htmlFor="knowledge-reference-search">
              Search workspace notes
            </label>
            <input
              id="knowledge-reference-search"
              value={referenceQuery}
              maxLength={100}
              disabled={saving || referenceLoading}
              onChange={(event) => setReferenceQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              placeholder="Find a note by title or content"
              className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#17191D] px-3 text-[11px] outline-none placeholder:text-white/30 focus:border-accent/50"
            />
            <button
              type="button"
              disabled={saving || referenceLoading || !referenceQuery.trim()}
              onClick={() => void searchReferences()}
              className="rounded-lg border border-white/[0.1] px-3 text-[10px] text-white/65 hover:border-accent/40 hover:text-accent disabled:opacity-40"
            >
              {referenceLoading ? "Searching…" : "Search"}
            </button>
          </div>
          {referenceError && (
            <div className="mt-3">
              <p className="text-[10px] leading-4 text-[#E1B7AE]" role="alert">
                {referenceError}
              </p>
              <button
                type="button"
                disabled={referenceLoading}
                onClick={() => void searchReferences()}
                className="mt-1 text-[10px] text-white/60 underline underline-offset-2"
              >
                Retry search
              </button>
            </div>
          )}
          {references.length > 0 && (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {references.map((reference) => {
                const linked = selectedReferences.has(reference.noteId);
                return (
                  <li
                    key={reference.noteId}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] text-white/75">
                        {reference.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[9px] text-white/35">
                        {reference.folderName ?? "Unfiled workspace note"}
                      </span>
                    </span>
                    {linked ? (
                      <span className="shrink-0 text-[9px] text-accent">
                        Linked
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={saving || selectedReferences.size >= 20}
                        onClick={() => addReference(reference)}
                        className="shrink-0 text-[10px] text-accent hover:text-[#D2B58B] disabled:opacity-40"
                      >
                        + Link
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {referenceQuery.trim() &&
            !referenceLoading &&
            !referenceError &&
            references.length === 0 && (
              <p className="mt-3 text-[10px] text-white/40">
                No active workspace notes matched that search.
              </p>
            )}
          {selectedReferences.size > 0 && (
            <div className="mt-4 border-t border-white/[0.07] pt-3">
              <p className="text-[9px] uppercase tracking-[0.14em] text-white/40">
                Linked notes · {selectedReferences.size}
              </p>
              <ul className="mt-2 space-y-1">
                {[...selectedReferences.values()].map((reference) => {
                  const oldReference = entry?.noteReferences.find(
                    (item) => item.noteId === reference.noteId,
                  );
                  const unavailable =
                    oldReference?.archivedAt !== null &&
                    oldReference?.archivedAt !== undefined ||
                    oldReference?.deletedAt !== null &&
                    oldReference?.deletedAt !== undefined;
                  return (
                    <li
                      key={reference.noteId}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-white/[0.035] px-2.5 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[10px] text-white/70">
                          {reference.title}
                        </span>
                        <span className="block truncate text-[9px] text-white/35">
                          {unavailable
                            ? "Source note is archived or deleted"
                            : reference.folderName ?? "Workspace note"}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => removeReference(reference.noteId)}
                        aria-label={`Unlink ${reference.title}`}
                        className="shrink-0 text-[10px] text-white/40 hover:text-[#E1B7AE] disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/[0.07] pt-4">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rounded-lg px-4 py-2.5 text-xs text-white/55 hover:text-foreground disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="rounded-lg bg-accent px-5 py-2.5 text-xs font-medium text-[#1B1B1A] transition-colors hover:bg-[#C8AA7E] disabled:opacity-40"
          >
            {saving ? "Saving…" : entry ? "Save changes" : "Create entry"}
          </button>
        </div>
      </div>
    </form>
  );
}
