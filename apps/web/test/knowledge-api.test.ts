import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "../src/lib/api-client";
import { getKnowledgeErrorMessage } from "../src/features/knowledge/knowledge-errors";
import { knowledgeApi } from "../src/features/knowledge/knowledge-api";
import type {
  KnowledgeEntry,
  KnowledgeEntryPage,
  KnowledgeTopic,
} from "../src/features/knowledge/types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

const topic: KnowledgeTopic = {
  id: "c733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  name: "Learning",
  parentId: null,
  createdAt: "2026-11-29T10:00:00.000Z",
  updatedAt: "2026-11-29T10:00:00.000Z",
};

const entry: KnowledgeEntry = {
  id: "1a1f30f5-73bb-4a63-a5e1-22ccfdd5bf5c",
  topicId: topic.id,
  topic,
  title: "Retrieval practice",
  content: "Trying to recall strengthens future access.",
  summary: "Recall is an active learning practice.",
  keyConcepts: ["Retrieval", "Spacing"],
  createdAt: "2026-11-29T10:00:00.000Z",
  updatedAt: "2026-11-29T10:00:00.000Z",
  archivedAt: null,
  tags: [{ id: "d733f92a-1633-4f2c-9a9e-4ad132c1c50a", name: "Learning" }],
  sources: [
    {
      id: "e733f92a-1633-4f2c-9a9e-4ad132c1c50a",
      label: "Study",
      url: "https://example.test/study",
      createdAt: "2026-11-29T10:00:00.000Z",
    },
  ],
  noteReferences: [
    {
      noteId: "f733f92a-1633-4f2c-9a9e-4ad132c1c50a",
      title: "Learning notes",
      folderName: "Mathematics",
      updatedAt: "2026-11-29T10:00:00.000Z",
      archivedAt: null,
      deletedAt: null,
    },
  ],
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

test("knowledge API manages topic hierarchy through authenticated requests", async () => {
  const requests = installResponses([
    jsonResponse({ topics: [topic] }),
    jsonResponse({ topic }, 201),
    jsonResponse({ topic }, 200),
    new Response(null, { status: 204 }),
  ]);

  assert.deepEqual(await knowledgeApi.listTopics(), { topics: [topic] });
  assert.deepEqual(
    await knowledgeApi.createTopic({ name: topic.name, parentId: null }),
    { topic },
  );
  assert.deepEqual(
    await knowledgeApi.updateTopic(topic.id, { name: "Learning systems" }),
    { topic },
  );
  await knowledgeApi.deleteTopic(topic.id);

  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/knowledge/topics", "GET", "include"],
      ["/knowledge/topics", "POST", "include"],
      [`/knowledge/topics/${topic.id}`, "PATCH", "include"],
      [`/knowledge/topics/${topic.id}`, "DELETE", "include"],
    ],
  );
});

test("entry API sends filters and preserves relationship payloads", async () => {
  const page: KnowledgeEntryPage = {
    entries: [
      {
        id: entry.id,
        topicId: topic.id,
        topicName: topic.name,
        title: entry.title,
        summary: entry.summary,
        keyConcepts: entry.keyConcepts,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        archivedAt: null,
        tags: entry.tags,
      },
    ],
    pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
  };
  const payload = {
    title: entry.title,
    content: entry.content,
    summary: entry.summary,
    keyConcepts: entry.keyConcepts,
    topicId: topic.id,
    tags: ["Learning"],
    sources: [{ label: "Study", url: "https://example.test/study" }],
    referenceNoteIds: [entry.noteReferences[0]!.noteId],
  };
  const requests = installResponses([
    jsonResponse(page),
    jsonResponse({ entry }, 201),
    jsonResponse({ entry }),
    jsonResponse({ entry }),
    new Response(null, { status: 204 }),
  ]);

  assert.deepEqual(
    await knowledgeApi.listEntries({
      page: 2,
      limit: 10,
      q: "recall & memory",
      topicId: topic.id,
      tag: "Learning",
      archived: false,
    }),
    page,
  );
  assert.deepEqual(await knowledgeApi.createEntry(payload), { entry });
  assert.deepEqual(await knowledgeApi.getEntry(entry.id), { entry });
  assert.deepEqual(
    await knowledgeApi.updateEntry(entry.id, { archived: true }),
    { entry },
  );
  await knowledgeApi.deleteEntry(entry.id);

  assert.deepEqual(
    Object.fromEntries(requests[0]?.url.searchParams.entries() ?? []),
    {
      page: "2",
      limit: "10",
      q: "recall & memory",
      topicId: topic.id,
      tag: "Learning",
      archived: "false",
    },
  );
  assert.equal(requests[1]?.init?.body, JSON.stringify(payload));
  assert.equal(requests[3]?.init?.body, JSON.stringify({ archived: true }));
  assert.equal(requests[1]?.init?.credentials, "include");
  assert.equal(requests[4]?.init?.method, "DELETE");
});

test("workspace-note search encodes terms and API failures remain actionable", async () => {
  const requests = installResponses([
    jsonResponse({ references: [] }),
    jsonResponse(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Internal database details",
        },
      },
      503,
    ),
  ]);

  assert.deepEqual(
    await knowledgeApi.searchReferences("analysis & notes"),
    { references: [] },
  );
  assert.equal(requests[0]?.url.pathname, "/knowledge/references");
  assert.equal(requests[0]?.url.searchParams.get("q"), "analysis & notes");

  await assert.rejects(
    knowledgeApi.listTopics(),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 503 &&
      error.code === "SERVICE_UNAVAILABLE",
  );
  assert.equal(
    getKnowledgeErrorMessage(new ApiError(503, "FAILED", "Private detail")),
    "The knowledge service is temporarily unavailable. Please try again.",
  );
  assert.equal(
    getKnowledgeErrorMessage(new ApiError(401, "UNAUTHENTICATED", "Sign in")),
    "Your session has expired. Returning to sign in.",
  );
  assert.equal(
    getKnowledgeErrorMessage(new TypeError("fetch failed")),
    "We couldn't reach the knowledge service. Check your connection and try again.",
  );
});
