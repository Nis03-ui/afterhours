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
import { calculateProjectProgress } from "../src/services/project-progress.js";

type TestUser = { id: string; cookie: string };

async function createTestUser(): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      email: `projects-${randomUUID()}@example.test`,
      passwordHash: "not-used-by-project-integration-tests",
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
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("project progress counts leaves once, including empty projects", () => {
  assert.deepEqual(calculateProjectProgress([]), {
    completedTasks: 0,
    totalTasks: 0,
    progress: 0,
  });
  assert.deepEqual(
    calculateProjectProgress([
      { id: "parent", parentTaskId: null, status: "COMPLETED" },
      { id: "done", parentTaskId: "parent", status: "COMPLETED" },
      { id: "open", parentTaskId: "parent", status: "TODO" },
      { id: "other", parentTaskId: null, status: "IN_PROGRESS" },
    ]),
    { completedTasks: 1, totalTasks: 3, progress: 33 },
  );
});

test("projects API", async (t) => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  const projectIds: string[] = [];
  const noteIds: string[] = [];
  const entryIds: string[] = [];

  const send = (
    path: string,
    cookie: string | undefined,
    method = "GET",
    body?: unknown,
  ) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN };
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

    await t.test("requires authentication and validates projects", async () => {
      assert.equal((await send("/projects", undefined)).status, 401);
      assert.equal((await send("/projects", userA.cookie, "POST", { name: " " })).status, 400);
      assert.equal(
        (await send("/projects", userA.cookie, "POST", {
          name: "Invalid dates",
          startDate: "2026-03-02",
          targetDate: "2026-03-01",
        })).status,
        400,
      );
    });

    let projectId = "";
    let rootTaskId = "";
    let childTaskId = "";
    await t.test("creates, updates, and returns a user-owned project", async () => {
      const created = await send("/projects", userA.cookie, "POST", {
        name: "  Studio refresh  ",
        objective: "Create a quiet and useful workspace.",
        priority: "HIGH",
        startDate: "2026-01-01",
        targetDate: "2026-12-01",
      });
      assert.equal(created.status, 201);
      const result = await created.json();
      projectId = result.project.id;
      projectIds.push(projectId);
      assert.equal(result.project.name, "Studio refresh");
      assert.equal(result.project.status, "PLANNED");

      const updated = await send(`/projects/${projectId}`, userA.cookie, "PATCH", {
        status: "ACTIVE",
        description: "A measured renovation.",
      });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).project.status, "ACTIVE");
      const detail = await send(`/projects/${projectId}`, userA.cookie);
      assert.equal((await detail.json()).project.progress, 0);
    });

    await t.test("isolates projects across accounts", async () => {
      for (const [path, method, body] of [
        [`/projects/${projectId}`, "GET", undefined],
        [`/projects/${projectId}`, "PATCH", { name: "Not yours" }],
        [`/projects/${projectId}`, "DELETE", undefined],
        [`/projects/${projectId}/tasks`, "POST", { title: "Not yours" }],
      ] as const) {
        assert.equal((await send(path, userB.cookie, method, body)).status, 404);
      }
      assert.equal((await send("/projects", userB.cookie)).status, 200);
      assert.equal((await (await send("/projects", userB.cookie)).json()).pagination.total, 0);
      await assert.rejects(
        prisma.projectTask.create({
          data: { userId: userB.id, projectId, title: "Cross-owner task" },
        }),
      );
    });

    await t.test("manages task hierarchy, prevents cycles, and calculates leaf progress", async () => {
      const root = await send(`/projects/${projectId}/tasks`, userA.cookie, "POST", {
        title: "Prepare the room",
        status: "COMPLETED",
      });
      assert.equal(root.status, 201);
      const rootTask = (await root.json()).task;
      rootTaskId = rootTask.id;
      assert.ok(rootTask.completedAt);

      const child = await send(`/projects/${projectId}/tasks`, userA.cookie, "POST", {
        title: "Choose lighting",
        parentTaskId: rootTaskId,
        status: "COMPLETED",
      });
      assert.equal(child.status, 201);
      childTaskId = (await child.json()).task.id;

      const openChild = await send(`/projects/${projectId}/tasks`, userA.cookie, "POST", {
        title: "Choose desk",
        parentTaskId: rootTaskId,
      });
      assert.equal(openChild.status, 201);

      const cycle = await send(
        `/projects/${projectId}/tasks/${rootTaskId}`,
        userA.cookie,
        "PATCH",
        { parentTaskId: childTaskId },
      );
      assert.equal(cycle.status, 400);
      const detail = (await (await send(`/projects/${projectId}`, userA.cookie)).json()).project;
      assert.equal(detail.totalTasks, 2);
      assert.equal(detail.completedTasks, 1);
      assert.equal(detail.progress, 50);

      const correction = await send(
        `/projects/${projectId}/tasks/${childTaskId}`,
        userA.cookie,
        "PATCH",
        { status: "TODO" },
      );
      assert.equal((await correction.json()).task.completedAt, null);
      const correctedDetail = (await (await send(`/projects/${projectId}`, userA.cookie)).json()).project;
      assert.equal(correctedDetail.progress, 0);
      assert.equal(
        (await send(`/projects/${projectId}/tasks/${rootTaskId}`, userA.cookie, "DELETE")).status,
        409,
      );
    });

    await t.test("tracks milestone completion and correction", async () => {
      const created = await send(`/projects/${projectId}/milestones`, userA.cookie, "POST", {
        title: "Initial review",
        targetDate: "2026-06-15",
      });
      assert.equal(created.status, 201);
      const milestoneId = (await created.json()).milestone.id;
      const completed = await send(
        `/projects/${projectId}/milestones/${milestoneId}`,
        userA.cookie,
        "PATCH",
        { status: "COMPLETED" },
      );
      assert.ok((await completed.json()).milestone.completedAt);
      const reopened = await send(
        `/projects/${projectId}/milestones/${milestoneId}`,
        userA.cookie,
        "PATCH",
        { status: "PLANNED" },
      );
      assert.equal((await reopened.json()).milestone.completedAt, null);
      assert.equal(
        (await send(`/projects/${projectId}/milestones/${milestoneId}`, userA.cookie, "DELETE")).status,
        204,
      );
    });

    await t.test("validates and stores links to owned internal resources", async () => {
      const ownedNote = await prisma.note.create({
        data: { userId: userA.id, title: "Design notes", content: "Research and measurements." },
        select: { id: true },
      });
      noteIds.push(ownedNote.id);
      const foreignNote = await prisma.note.create({
        data: { userId: userB.id, title: "Private notes", content: "Not shared." },
        select: { id: true },
      });
      noteIds.push(foreignNote.id);
      await assert.rejects(
        prisma.projectResource.create({
          data: {
            userId: userA.id,
            projectId,
            title: "Cross-owner note",
            type: "NOTE",
            noteId: foreignNote.id,
          },
        }),
      );
      const ownedEntry = await prisma.knowledgeEntry.create({
        data: { userId: userA.id, title: "Lighting principles", content: "Use layered light." },
        select: { id: true },
      });
      entryIds.push(ownedEntry.id);
      const foreignEntry = await prisma.knowledgeEntry.create({
        data: { userId: userB.id, title: "Private entry", content: "Not shared." },
        select: { id: true },
      });
      entryIds.push(foreignEntry.id);

      assert.equal(
        (await send(`/projects/${projectId}/resources`, userA.cookie, "POST", {
          title: "Foreign note",
          type: "NOTE",
          noteId: foreignNote.id,
        })).status,
        404,
      );
      assert.equal(
        (await send(`/projects/${projectId}/resources`, userA.cookie, "POST", {
          title: "Foreign entry",
          type: "KNOWLEDGE_ENTRY",
          knowledgeEntryId: foreignEntry.id,
        })).status,
        404,
      );
      assert.equal(
        (await send(`/projects/${projectId}/resources`, userA.cookie, "POST", {
          title: "Unsafe URL",
          type: "URL",
          url: "javascript:alert(1)",
        })).status,
        400,
      );

      const noteResource = await send(`/projects/${projectId}/resources`, userA.cookie, "POST", {
        title: "Design notes",
        type: "NOTE",
        noteId: ownedNote.id,
      });
      assert.equal(noteResource.status, 201);
      const resourceId = (await noteResource.json()).resource.id;
      const entryResource = await send(`/projects/${projectId}/resources`, userA.cookie, "POST", {
        title: "Lighting principles",
        type: "KNOWLEDGE_ENTRY",
        knowledgeEntryId: ownedEntry.id,
      });
      assert.equal(entryResource.status, 201);
      const detail = (await (await send(`/projects/${projectId}`, userA.cookie)).json()).project;
      assert.deepEqual(
        detail.resources.map((resource: { type: string }) => resource.type).sort(),
        ["KNOWLEDGE_ENTRY", "NOTE"],
      );
      assert.equal(
        (await send(`/projects/${projectId}/resources/${resourceId}`, userA.cookie, "DELETE")).status,
        204,
      );
    });

    await t.test("searches, filters, sorts, and paginates only owned projects", async () => {
      const second = await send("/projects", userA.cookie, "POST", {
        name: "Archive research",
        status: "ON_HOLD",
        priority: "LOW",
      });
      assert.equal(second.status, 201);
      projectIds.push((await second.json()).project.id);
      const foreign = await send("/projects", userB.cookie, "POST", {
        name: "Studio refresh secret",
      });
      assert.equal(foreign.status, 201);
      projectIds.push((await foreign.json()).project.id);

      const filtered = await send(
        "/projects?q=Studio&status=ACTIVE&priority=HIGH&page=1&limit=1&sort=name&order=asc",
        userA.cookie,
      );
      const result = await filtered.json();
      assert.equal(result.projects.length, 1);
      assert.equal(result.pagination.total, 1);
      assert.equal(result.pagination.limit, 1);
      assert.equal(result.projects[0].name, "Studio refresh");
      assert.equal((await send("/projects?q=Studio", userB.cookie)).status, 200);
    });

    await t.test("requires archival before deletion and deletes related records safely", async () => {
      const activeDelete = await send(`/projects/${projectId}`, userA.cookie, "DELETE");
      assert.equal(activeDelete.status, 409);
      await send(`/projects/${projectId}`, userA.cookie, "PATCH", { status: "ARCHIVED" });
      assert.equal((await send(`/projects/${projectId}/tasks`, userA.cookie, "POST", { title: "Blocked" })).status, 409);
      assert.equal((await send(`/projects/${projectId}`, userA.cookie, "DELETE")).status, 204);
      projectIds.splice(projectIds.indexOf(projectId), 1);
      assert.equal((await send(`/projects/${projectId}`, userA.cookie)).status, 404);
      assert.equal(await prisma.projectTask.count({ where: { userId: userA.id, projectId } }), 0);
    });
  } finally {
    try {
      if (projectIds.length > 0) {
        await prisma.projectTask.updateMany({
          where: { projectId: { in: projectIds }, userId: { in: userIds } },
          data: { parentTaskId: null },
        });
        await prisma.project.deleteMany({
          where: { id: { in: projectIds }, userId: { in: userIds } },
        });
      }
      if (entryIds.length > 0) {
        await prisma.knowledgeEntry.deleteMany({ where: { id: { in: entryIds }, userId: { in: userIds } } });
      }
      if (noteIds.length > 0) {
        await prisma.note.deleteMany({ where: { id: { in: noteIds }, userId: { in: userIds } } });
      }
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      const serverClosed = new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      server.closeAllConnections();
      await serverClosed;
      await prisma.$disconnect();
    }
  }
});
