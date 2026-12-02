import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { notebookApi } from "../src/features/notebook/notebook-api";
import {
  createMathematicsDocument,
  decodeMathematicsContent,
  encodeMathematicsContent,
  mathematicsSearchMarker,
} from "../src/features/mathematics/mathematics-content";
import type { NotebookNote } from "../src/features/notebook/types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

const folderId = "c733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const noteId = "1a1f30f5-73bb-4a63-a5e1-22ccfdd5bf5c";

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

test("mathematics notes persist through the authenticated Notebook API contract", async () => {
  const document = createMathematicsDocument("formula");
  document.equations = [{ latex: "a^2 + b^2 = c^2", display: true }];
  document.sections.explanation = "The Pythagorean identity.";
  const content = encodeMathematicsContent(document);
  const note: NotebookNote = {
    id: noteId,
    folderId,
    title: "Pythagorean theorem",
    content,
    createdAt: "2026-11-29T10:00:00.000Z",
    updatedAt: "2026-11-29T10:00:00.000Z",
    archivedAt: null,
  };
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  let responseIndex = 0;
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    if (responseIndex === 0) {
      responseIndex += 1;
      return Response.json({ note }, { status: 201 });
    }
    if (responseIndex === 3) {
      responseIndex += 1;
      return Response.json({
        notes: [{
          id: note.id,
          folderId: note.folderId,
          title: note.title,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
          archivedAt: null,
        }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    }
    responseIndex += 1;
    return Response.json({ note });
  };

  await notebookApi.createNote({
    folderId,
    title: note.title,
    content,
  });
  const retrieved = await notebookApi.getNote(noteId);
  await notebookApi.updateNote(noteId, { content, folderId });
  const searchResults = await notebookApi.searchNotes({
    q: "Pythagorean",
    page: 1,
    limit: 20,
  });

  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/notebook/notes", "POST", "include"],
      [`/notebook/notes/${noteId}`, "GET", "include"],
      [`/notebook/notes/${noteId}`, "PATCH", "include"],
      ["/notebook/search", "GET", "include"],
    ],
  );
  assert.equal(
    decodeURIComponent(requests[3]?.url.searchParams.get("q") ?? ""),
    "Pythagorean",
  );
  assert.equal(retrieved.note.content, content);
  assert.deepEqual(
    decodeMathematicsContent(retrieved.note.content),
    document,
  );
  assert.equal(searchResults.notes[0]?.id, noteId);
  assert.equal(
    JSON.parse(String(requests[0]?.init?.body)).content,
    content,
  );
  assert.equal(
    JSON.parse(String(requests[2]?.init?.body)).folderId,
    folderId,
  );
  assert.equal(JSON.parse(String(requests[2]?.init?.body)).content, content);
  assert.equal(
    JSON.parse(content).searchMarker,
    mathematicsSearchMarker("formula"),
  );
});
