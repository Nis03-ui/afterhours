"use client";

import type { FormEvent } from "react";
import type {
  KnowledgeEntryPage,
  KnowledgeEntrySummary,
} from "./types";

interface KnowledgeEntryListProps {
  pageData: KnowledgeEntryPage;
  page: number;
  selectedEntryId: string | null;
  archived: boolean;
  searchText: string;
  searchQuery: string;
  tagText: string;
  tagFilter: string;
  loading: boolean;
  error: string | null;
  busy: boolean;
  onSearchTextChange: (value: string) => void;
  onTagTextChange: (value: string) => void;
  onSearch: () => void;
  onClearSearch: () => void;
  onSetArchived: (archived: boolean) => void;
  onSelectEntry: (entry: KnowledgeEntrySummary) => void;
  onCreateEntry: () => void;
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

export function KnowledgeEntryList({
  pageData,
  page,
  selectedEntryId,
  archived,
  searchText,
  searchQuery,
  tagText,
  tagFilter,
  loading,
  error,
  busy,
  onSearchTextChange,
  onTagTextChange,
  onSearch,
  onClearSearch,
  onSetArchived,
  onSelectEntry,
  onCreateEntry,
  onPageChange,
  onRetry,
}: KnowledgeEntryListProps) {
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch();
  }

  return (
    <section className="flex min-h-[420px] min-w-0 flex-col border-b border-white/[0.07] bg-background p-4 sm:p-5 xl:border-b-0 xl:border-r">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-accent">
            Organize · connect · revisit
          </p>
          <h1 className="mt-1 font-serif text-2xl">Knowledge</h1>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onCreateEntry}
          className="shrink-0 rounded-lg bg-accent px-3 py-2 text-[11px] font-medium text-[#1B1B1A] transition-colors hover:bg-[#C8AA7E] disabled:opacity-40"
        >
          + New entry
        </button>
      </div>

      <form onSubmit={submitSearch} className="mt-5 space-y-2">
        <label className="sr-only" htmlFor="knowledge-search">
          Search knowledge entries
        </label>
        <input
          id="knowledge-search"
          type="search"
          maxLength={200}
          disabled={busy}
          value={searchText}
          onChange={(event) => onSearchTextChange(event.target.value)}
          placeholder="Search concepts, summaries, and notes"
          className="h-10 w-full rounded-lg border border-white/[0.08] bg-surface px-3 text-xs outline-none placeholder:text-white/30 focus:border-accent/50"
        />
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="knowledge-tag-filter">
            Filter by tag
          </label>
          <input
            id="knowledge-tag-filter"
            value={tagText}
            maxLength={50}
            disabled={busy}
            onChange={(event) => onTagTextChange(event.target.value)}
            placeholder="Filter by tag"
            className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-surface px-3 text-[11px] outline-none placeholder:text-white/30 focus:border-accent/50"
          />
          {searchQuery || tagFilter ? (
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
              Apply
            </button>
          )}
        </div>
      </form>

      <div className="mt-4 flex items-center justify-between border-b border-white/[0.07] pb-3">
        <div className="flex gap-1" aria-label="Entry archive filter">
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
            aria-pressed={archived}
            onClick={() => onSetArchived(true)}
            className={`rounded-md px-2.5 py-1.5 text-[10px] ${
              archived
                ? "bg-white/[0.08] text-foreground"
                : "text-white/40 hover:text-white/70"
            }`}
          >
            Archived
          </button>
        </div>
        <span className="text-[10px] text-white/35">
          {loading
            ? "Loading"
            : `${pageData.pagination.total} ${pageData.pagination.total === 1 ? "entry" : "entries"}`}
        </span>
      </div>

      {(searchQuery || tagFilter) && (
        <p className="mt-3 text-[10px] text-white/40">
          {searchQuery ? `Matching “${searchQuery}”` : "Filtered entries"}
          {tagFilter ? ` · tagged ${tagFilter}` : ""}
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
            Gathering your knowledge…
          </p>
        ) : pageData.entries.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <p className="font-serif text-lg text-[#D8C6A7]">
              {searchQuery || tagFilter
                ? "Nothing found"
                : archived
                  ? "No archived entries"
                  : "A space for what you’ve learned"}
            </p>
            <p className="mx-auto mt-2 max-w-[230px] text-xs leading-5 text-white/40">
              {searchQuery || tagFilter
                ? "Try another search or clear the filters."
                : archived
                  ? "Entries you archive will be kept here."
                  : "Gather concepts, connect them to your notes, and return when you need them."}
            </p>
            {!searchQuery && !tagFilter && !archived && (
              <button
                type="button"
                disabled={busy}
                onClick={onCreateEntry}
                className="mt-4 text-xs text-accent underline underline-offset-4"
              >
                Create a knowledge entry
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {pageData.entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectEntry(entry)}
                  aria-current={selectedEntryId === entry.id ? "page" : undefined}
                  className={`w-full rounded-lg border px-3 py-3 text-left transition-colors ${
                    selectedEntryId === entry.id
                      ? "border-accent/20 bg-accent/[0.08]"
                      : "border-transparent hover:bg-white/[0.035]"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span
                      className={`min-w-0 truncate text-xs font-medium ${
                        selectedEntryId === entry.id
                          ? "text-[#D8C6A7]"
                          : "text-white/80"
                      }`}
                    >
                      {entry.title}
                    </span>
                    <time
                      dateTime={entry.updatedAt}
                      className="shrink-0 pt-0.5 text-[9px] text-white/35"
                    >
                      {formatUpdatedAt(entry.updatedAt)}
                    </time>
                  </span>
                  {entry.summary && (
                    <span className="mt-2 line-clamp-2 block text-[10px] leading-4 text-white/45">
                      {entry.summary}
                    </span>
                  )}
                  <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[9px] text-white/35">
                    <span>{entry.topicName ?? "Unsorted"}</span>
                    {entry.archivedAt && (
                      <span className="rounded border border-white/[0.1] px-1.5 py-0.5 uppercase tracking-wide">
                        Archived
                      </span>
                    )}
                    {entry.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag.id}
                        className="rounded-full bg-white/[0.05] px-1.5 py-0.5"
                      >
                        {tag.name}
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pageData.pagination.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3">
          <button
            type="button"
            disabled={page <= 1 || loading || busy}
            onClick={() => onPageChange(page - 1)}
            className="text-[10px] text-white/55 hover:text-accent disabled:opacity-30"
          >
            ← Previous
          </button>
          <span className="text-[10px] text-white/35">
            {page} / {pageData.pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pageData.pagination.totalPages || loading || busy}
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
