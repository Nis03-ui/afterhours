import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "../src/lib/api-client";
import { notebookApi } from "../src/features/notebook/notebook-api";
import type {
  NotebookFolder,
  NotebookNote,
  NotebookNotePage,
} from "../src/features/notebook/types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

const folder: NotebookFolder = {
  id: "c733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  name: "Reflections",
  parentId: null,
  createdAt: "2026-11-29T10:00:00.000Z",
  updatedAt: "2026-11-29T10:00:00.000Z",
};

const note: NotebookNote = {
  id: "1a1f30f5-73bb-4a63-a5e1-22ccfdd5bf5c",
  folderId: folder.id,
  title: "A quiet morning",
  content: "The first light arrived slowly.",
  createdAt: "2026-11-29T10:00:00.000Z",
  updatedAt: "2026-11-29T10:00:00.000Z",
  archivedAt: null,
};

function installResponses(responses: Response[]) {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    const response = responses.shift();
    if (!response) throw new Error("Unexpected API request.");
    return response;
  };
  return requests;
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiBaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  } else {
    process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  }
});

test("folder API uses the documented list, create, update, and delete contracts", async () => {
  const requests = installResponses([
    jsonResponse({ folders: [folder] }),
    jsonResponse({ folder }, 201),
    jsonResponse({ folder }, 200),
    jsonResponse({ folder }, 200),
    new Response(null, { status: 204 }),
  ]);

  assert.deepEqual(await notebookApi.listFolders(), { folders: [folder] });
  assert.deepEqual(
    await notebookApi.createFolder({ name: folder.name, parentId: null }),
    { folder },
  );
  assert.deepEqual(
    await notebookApi.updateFolder(folder.id, { name: "Morning pages" }),
    { folder },
  );
  assert.deepEqual(
    await notebookApi.updateFolder(folder.id, {
      name: folder.name,
      parentId: "parent-folder-id",
    }),
    { folder },
  );
  await notebookApi.deleteFolder(folder.id);

  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/notebook/folders", "GET", "include"],
      ["/notebook/folders", "POST", "include"],
      [`/notebook/folders/${folder.id}`, "PATCH", "include"],
      [`/notebook/folders/${folder.id}`, "PATCH", "include"],
      [`/notebook/folders/${folder.id}`, "DELETE", "include"],
    ],
  );
  assert.equal(requests[1]?.init?.body, JSON.stringify({
    name: folder.name,
    parentId: null,
  }));
  assert.equal(requests[2]?.init?.body, JSON.stringify({ name: "Morning pages" }));
  assert.equal(
    requests[3]?.init?.body,
    JSON.stringify({ name: folder.name, parentId: "parent-folder-id" }),
  );
});

test("note API sends folder and archive filters with paginated results", async () => {
  const page: NotebookNotePage = {
    notes: [note],
    pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
  };
  const requests = installResponses([jsonResponse(page)]);

  assert.deepEqual(
    await notebookApi.listNotes({
      page: 2,
      limit: 20,
      folderId: folder.id,
      archived: false,
    }),
    page,
  );

  assert.equal(requests[0]?.url.pathname, "/notebook/notes");
  assert.deepEqual(
    Object.fromEntries(requests[0]?.url.searchParams.entries() ?? []),
    {
      page: "2",
      limit: "20",
      folderId: folder.id,
      archived: "false",
    },
  );
});

test("note API uses create, detail, update, and soft-delete endpoints", async () => {
  const requests = installResponses([
    jsonResponse({ note }, 201),
    jsonResponse({ note }),
    jsonResponse({ note }),
    new Response(null, { status: 204 }),
  ]);

  assert.deepEqual(
    await notebookApi.createNote({
      folderId: folder.id,
      title: note.title,
      content: note.content,
    }),
    { note },
  );
  assert.deepEqual(await notebookApi.getNote(note.id), { note });
  assert.deepEqual(
    await notebookApi.updateNote(note.id, {
      title: "A quieter morning",
      content: note.content,
      archived: true,
    }),
    { note },
  );
  await notebookApi.deleteNote(note.id);

  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/notebook/notes", "POST", "include"],
      [`/notebook/notes/${note.id}`, "GET", "include"],
      [`/notebook/notes/${note.id}`, "PATCH", "include"],
      [`/notebook/notes/${note.id}`, "DELETE", "include"],
    ],
  );
  assert.equal(
    requests[2]?.init?.body,
    JSON.stringify({
      title: "A quieter morning",
      content: note.content,
      archived: true,
    }),
  );
});

test("search encodes the query and uses the search pagination response", async () => {
  const page: NotebookNotePage = {
    notes: [note],
    pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
  };
  const requests = installResponses([jsonResponse(page)]);

  assert.deepEqual(
    await notebookApi.searchNotes({
      q: "tea & coffee",
      page: 1,
      limit: 10,
    }),
    page,
  );
  assert.equal(requests[0]?.url.pathname, "/notebook/search");
  assert.equal(requests[0]?.url.searchParams.get("q"), "tea & coffee");
  assert.equal(requests[0]?.url.searchParams.get("page"), "1");
  assert.equal(requests[0]?.url.searchParams.get("limit"), "10");
});

test("notebook API preserves unauthorized responses for session handling", async () => {
  installResponses([
    jsonResponse(
      {
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication is required.",
        },
      },
      401,
    ),
  ]);

  await assert.rejects(
    notebookApi.listFolders(),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === "UNAUTHENTICATED",
  );
});
