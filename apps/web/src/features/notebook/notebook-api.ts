import { apiRequest } from "@/lib/api-client";
import type {
  NotebookFolder,
  NotebookNote,
  NotebookNotePage,
  NotebookNotesQuery,
  NotebookSearchQuery,
} from "./types";

function buildQuery<T extends object>(values: T): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      query.set(key, String(value));
    }
  }
  return query.toString();
}

export const notebookApi = {
  listFolders(signal?: AbortSignal): Promise<{ folders: NotebookFolder[] }> {
    return apiRequest("/notebook/folders", { expectedStatus: 200, signal });
  },

  createFolder(input: { name: string; parentId: string | null }): Promise<{
    folder: NotebookFolder;
  }> {
    return apiRequest("/notebook/folders", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateFolder(
    id: string,
    input: { name?: string; parentId?: string | null },
  ): Promise<{
    folder: NotebookFolder;
  }> {
    return apiRequest(`/notebook/folders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  deleteFolder(id: string): Promise<void> {
    return apiRequest(`/notebook/folders/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  listNotes(
    query: NotebookNotesQuery,
    signal?: AbortSignal,
  ): Promise<NotebookNotePage> {
    return apiRequest(`/notebook/notes?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  createNote(input: {
    folderId: string | null;
    title: string;
    content: string;
  }): Promise<{ note: NotebookNote }> {
    return apiRequest("/notebook/notes", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  getNote(id: string, signal?: AbortSignal): Promise<{ note: NotebookNote }> {
    return apiRequest(`/notebook/notes/${encodeURIComponent(id)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  updateNote(
    id: string,
    input: {
      title?: string;
      content?: string;
      folderId?: string | null;
      archived?: boolean;
    },
  ): Promise<{ note: NotebookNote }> {
    return apiRequest(`/notebook/notes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  deleteNote(id: string): Promise<void> {
    return apiRequest(`/notebook/notes/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  searchNotes(
    query: NotebookSearchQuery,
    signal?: AbortSignal,
  ): Promise<NotebookNotePage> {
    return apiRequest(`/notebook/search?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },
};
