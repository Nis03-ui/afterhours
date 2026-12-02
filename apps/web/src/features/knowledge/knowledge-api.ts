import { apiRequest } from "@/lib/api-client";
import type {
  CreateKnowledgeEntryInput,
  KnowledgeEntriesQuery,
  KnowledgeEntry,
  KnowledgeEntryPage,
  KnowledgeEntrySummary,
  KnowledgeNoteReferenceSearchResult,
  KnowledgeTopic,
  UpdateKnowledgeEntryInput,
} from "./types";

function buildQuery<T extends object>(values: T): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}

export const knowledgeApi = {
  listTopics(signal?: AbortSignal): Promise<{ topics: KnowledgeTopic[] }> {
    return apiRequest("/knowledge/topics", { expectedStatus: 200, signal });
  },

  createTopic(input: { name: string; parentId: string | null }): Promise<{
    topic: KnowledgeTopic;
  }> {
    return apiRequest("/knowledge/topics", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateTopic(
    id: string,
    input: { name?: string; parentId?: string | null },
  ): Promise<{ topic: KnowledgeTopic }> {
    return apiRequest(`/knowledge/topics/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  deleteTopic(id: string): Promise<void> {
    return apiRequest(`/knowledge/topics/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  listEntries(
    query: KnowledgeEntriesQuery,
    signal?: AbortSignal,
  ): Promise<KnowledgeEntryPage> {
    return apiRequest(`/knowledge/entries?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  getEntry(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ entry: KnowledgeEntry }> {
    return apiRequest(`/knowledge/entries/${encodeURIComponent(id)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  createEntry(input: CreateKnowledgeEntryInput): Promise<{
    entry: KnowledgeEntry;
  }> {
    return apiRequest("/knowledge/entries", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateEntry(
    id: string,
    input: UpdateKnowledgeEntryInput,
  ): Promise<{ entry: KnowledgeEntry }> {
    return apiRequest(`/knowledge/entries/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  deleteEntry(id: string): Promise<void> {
    return apiRequest(`/knowledge/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  searchReferences(
    q: string,
    signal?: AbortSignal,
  ): Promise<{ references: KnowledgeNoteReferenceSearchResult[] }> {
    return apiRequest(`/knowledge/references?${buildQuery({ q })}`, {
      expectedStatus: 200,
      signal,
    });
  },
};

export type { KnowledgeEntrySummary };
