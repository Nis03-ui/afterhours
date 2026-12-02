import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import {
  createSessionToken,
  hashSessionToken,
  sessionCookieName,
  sessionLifetimeMs,
} from "../src/lib/session-token.js";

type TestUser = {
  id: string;
  cookie: string;
};

async function createTestUser(): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      email: `knowledge-${randomUUID()}@example.test`,
      passwordHash: "not-used-by-knowledge-integration-tests",
    },
    select: { id: true },
  });
  const token = createSessionToken();

  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + sessionLifetimeMs),
    },
  });

  return {
    id: user.id,
    cookie: `${sessionCookieName}=${token}`,
  };
}

test("knowledge API", async (t) => {
  const server: Server = createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];

  const send = (
    path: string,
    cookie: string | undefined,
    method = "GET",
    body?: unknown,
  ) => {
    const headers: Record<string, string> = {
      origin: env.WEB_ORIGIN,
    };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  try {
    const userA = await createTestUser();
    const userB = await createTestUser();
    userIds.push(userA.id, userB.id);

    await t.test("requires authentication for reads and writes", async () => {
      assert.equal((await send("/knowledge/topics", undefined)).status, 401);
      assert.equal(
        (
          await send("/knowledge/entries", undefined, "POST", {
            title: "Private",
            content: "Not created",
          })
        ).status,
        401,
      );
    });

    let rootTopicId = "";
    let childTopicId = "";
    await t.test("manages nested topics and prevents unsafe deletion", async () => {
      const createdRoot = await send(
        "/knowledge/topics",
        userA.cookie,
        "POST",
        { name: "  Cognitive science  " },
      );
      assert.equal(createdRoot.status, 201);
      const root = (await createdRoot.json()).topic;
      rootTopicId = root.id;
      assert.equal(root.name, "Cognitive science");
      assert.equal(root.parentId, null);

      const createdChild = await send(
        "/knowledge/topics",
        userA.cookie,
        "POST",
        { name: "Memory", parentId: rootTopicId },
      );
      assert.equal(createdChild.status, 201);
      childTopicId = (await createdChild.json()).topic.id;

      const listed = await send("/knowledge/topics", userA.cookie);
      assert.equal((await listed.json()).topics.length, 2);

      const cycle = await send(
        `/knowledge/topics/${rootTopicId}`,
        userA.cookie,
        "PATCH",
        { parentId: childTopicId },
      );
      assert.equal(cycle.status, 400);

      const blockedDelete = await send(
        `/knowledge/topics/${rootTopicId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(blockedDelete.status, 409);

      const renamed = await send(
        `/knowledge/topics/${childTopicId}`,
        userA.cookie,
        "PATCH",
        { name: "Recall" },
      );
      assert.equal((await renamed.json()).topic.name, "Recall");
    });

    let noteId = "";
    let entryId = "";
    await t.test("creates, edits, archives, restores, and safely deletes entries", async () => {
      const note = await prisma.note.create({
        data: {
          userId: userA.id,
          title: "Spaced repetition",
          content: JSON.stringify({
            format: "after-hours-mathematics",
            version: 1,
            kind: "explanation",
          }),
        },
        select: { id: true },
      });
      noteId = note.id;

      const created = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "Recall strengthens memory",
          content: "Retrieval practice makes later recall more reliable.",
          summary: "Practice retrieval rather than rereading.",
          keyConcepts: ["Retrieval practice", "Spacing"],
          topicId: childTopicId,
          tags: ["Learning", "learning", "Cognition"],
          sources: [
            {
              label: "Research overview",
              url: "https://example.test/research",
            },
          ],
          referenceNoteIds: [noteId],
        },
      );
      assert.equal(created.status, 201);
      const entry = (await created.json()).entry;
      entryId = entry.id;
      assert.equal(entry.topic.name, "Recall");
      assert.equal(entry.tags.length, 2);
      assert.equal(entry.sources[0].url, "https://example.test/research");
      assert.equal(entry.noteReferences[0].title, "Spaced repetition");

      const updated = await send(
        `/knowledge/entries/${entryId}`,
        userA.cookie,
        "PATCH",
        {
          title: "Retrieval strengthens memory",
          summary: "A revised summary.",
          keyConcepts: ["Retrieval practice"],
          tags: ["Learning"],
        },
      );
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).entry.title, "Retrieval strengthens memory");

      const archived = await send(
        `/knowledge/entries/${entryId}`,
        userA.cookie,
        "PATCH",
        { archived: true },
      );
      assert.ok((await archived.json()).entry.archivedAt);
      const activePage = await send("/knowledge/entries", userA.cookie);
      assert.equal((await activePage.json()).pagination.total, 0);
      const archivedPage = await send(
        "/knowledge/entries?archived=true",
        userA.cookie,
      );
      assert.equal((await archivedPage.json()).entries.length, 1);

      const restored = await send(
        `/knowledge/entries/${entryId}`,
        userA.cookie,
        "PATCH",
        { archived: false },
      );
      assert.equal((await restored.json()).entry.archivedAt, null);

      const deleted = await send(
        `/knowledge/entries/${entryId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deleted.status, 204);
      assert.equal(
        (
          await send(`/knowledge/entries/${entryId}`, userA.cookie)
        ).status,
        404,
      );
      assert.ok(await prisma.note.findFirst({ where: { id: noteId } }));
    });

    await t.test("validates payloads and reference ownership", async () => {
      const invalid = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "Invalid source",
          content: "",
          sources: [{ url: "javascript:alert(1)" }],
        },
      );
      assert.equal(invalid.status, 400);

      const foreignNote = await prisma.note.create({
        data: {
          userId: userB.id,
          title: "Private note",
          content: "Belongs to another account.",
        },
        select: { id: true },
      });
      const foreignReference = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "Cannot link another user's note",
          content: "",
          referenceNoteIds: [foreignNote.id],
        },
      );
      assert.equal(foreignReference.status, 404);
      assert.equal(
        (await foreignReference.json()).error.code,
        "REFERENCE_NOT_FOUND",
      );

      const invalidTopic = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "Foreign topic",
          content: "",
          topicId: rootTopicId,
          extra: "strict schemas reject unrecognized fields",
        },
      );
      assert.equal(invalidTopic.status, 400);
    });

    await t.test("enforces entry and topic ownership", async () => {
      const created = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        { title: "User A entry", content: "Private" },
      );
      const foreignEntryId = (await created.json()).entry.id;

      for (const [path, method, body] of [
        [`/knowledge/entries/${foreignEntryId}`, "GET", undefined],
        [`/knowledge/entries/${foreignEntryId}`, "PATCH", { title: "No" }],
        [`/knowledge/entries/${foreignEntryId}`, "DELETE", undefined],
        [`/knowledge/topics/${rootTopicId}`, "PATCH", { name: "No" }],
        [`/knowledge/topics/${rootTopicId}`, "DELETE", undefined],
      ] as const) {
        assert.equal(
          (await send(path, userB.cookie, method, body)).status,
          404,
        );
      }

      assert.equal(
        (
          await send(
            "/knowledge/entries",
            userB.cookie,
            "POST",
            {
              title: "Foreign category",
              content: "",
              topicId: rootTopicId,
            },
          )
        ).status,
        404,
      );
      const userBEntries = await send("/knowledge/entries", userB.cookie);
      assert.equal((await userBEntries.json()).pagination.total, 0);

      const userBEntry = await prisma.knowledgeEntry.create({
        data: {
          userId: userB.id,
          title: "User B entry",
          content: "",
        },
        select: { id: true },
      });
      await assert.rejects(
        prisma.knowledgeEntryNoteReference.create({
          data: {
            userId: userB.id,
            entryId: userBEntry.id,
            noteId,
          },
        }),
      );
      await prisma.knowledgeEntry.delete({
        where: { id: userBEntry.id },
      });
    });

    await t.test("searches, filters descendants, tags, and owned references", async () => {
      const searchTerm = `knowledge-${randomUUID()}`;
      const matching = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "A unique entry",
          content: `The body includes ${searchTerm}.`,
          summary: "A distinctive summary.",
          keyConcepts: ["Recall"],
          topicId: childTopicId,
          tags: ["Memory"],
        },
      );
      assert.equal(matching.status, 201);
      const matchingId = (await matching.json()).entry.id;

      const another = await send(
        "/knowledge/entries",
        userA.cookie,
        "POST",
        {
          title: "Another entry",
          content: "Different material.",
          topicId: rootTopicId,
          tags: ["Other"],
        },
      );
      assert.equal(another.status, 201);

      const foreign = await send(
        "/knowledge/entries",
        userB.cookie,
        "POST",
        {
          title: `Foreign ${searchTerm}`,
          content: "Never searchable by user A.",
        },
      );
      assert.equal(foreign.status, 201);

      const search = await send(
        `/knowledge/entries?q=${encodeURIComponent(searchTerm)}`,
        userA.cookie,
      );
      assert.deepEqual(
        (await search.json()).entries.map((entry: { id: string }) => entry.id),
        [matchingId],
      );

      const tagFilter = await send(
        "/knowledge/entries?tag=memory",
        userA.cookie,
      );
      assert.deepEqual(
        (await tagFilter.json()).entries.map((entry: { id: string }) => entry.id),
        [matchingId],
      );

      const descendantFilter = await send(
        `/knowledge/entries?topicId=${rootTopicId}`,
        userA.cookie,
      );
      assert.equal((await descendantFilter.json()).pagination.total, 2);

      const references = await send(
        "/knowledge/references?q=Spaced",
        userA.cookie,
      );
      assert.equal(
        (await references.json()).references[0].title,
        "Spaced repetition",
      );
      const foreignReferences = await send(
        "/knowledge/references?q=Spaced",
        userB.cookie,
      );
      assert.equal((await foreignReferences.json()).references.length, 0);
    });

    await t.test("rejects malformed search and restores empty topics", async () => {
      assert.equal(
        (
          await send(
            `/knowledge/entries?topicId=${randomUUID()}`,
            userA.cookie,
          )
        ).status,
        404,
      );
      assert.equal(
        (await send("/knowledge/entries?q=%20%20", userA.cookie)).status,
        400,
      );
      assert.equal(
        (
          await send(
            `/knowledge/topics/${childTopicId}`,
            userA.cookie,
            "DELETE",
          )
        ).status,
        409,
      );

      await prisma.knowledgeEntry.deleteMany({
        where: { userId: userA.id },
      });
      const deleteChild = await send(
        `/knowledge/topics/${childTopicId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deleteChild.status, 204);
      const deleteRoot = await send(
        `/knowledge/topics/${rootTopicId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deleteRoot.status, 204);
    });
  } finally {
    if (userIds.length > 0) {
      await prisma.knowledgeEntry.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.knowledgeEntryTag.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.knowledgeSource.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.knowledgeEntryNoteReference.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.knowledgeTag.deleteMany({
        where: { userId: { in: userIds } },
      });
      while (true) {
        const leaves = await prisma.knowledgeTopic.findMany({
          where: {
            userId: { in: userIds },
            children: { none: {} },
          },
          select: { id: true },
          take: 100,
        });
        if (leaves.length === 0) break;
        await prisma.knowledgeTopic.deleteMany({
          where: {
            id: { in: leaves.map((topic) => topic.id) },
            userId: { in: userIds },
          },
        });
      }
      await prisma.note.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.$disconnect();
  }
});
