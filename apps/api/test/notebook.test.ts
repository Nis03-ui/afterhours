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
      email: `notebook-${randomUUID()}@example.test`,
      passwordHash: "not-used-by-notebook-integration-tests",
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

test("notebook API", async (t) => {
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

    await t.test("allows notebook mutation preflight requests", async () => {
      for (const method of ["PATCH", "DELETE"]) {
        const response = await fetch(`${baseUrl}/notebook/notes/${randomUUID()}`, {
          method: "OPTIONS",
          headers: {
            origin: env.WEB_ORIGIN,
            "access-control-request-method": method,
            "access-control-request-headers": "content-type",
          },
        });

        assert.equal(response.status, 204);
        assert.equal(
          response.headers.get("access-control-allow-origin"),
          env.WEB_ORIGIN,
        );
        assert.equal(
          response.headers.get("access-control-allow-credentials"),
          "true",
        );
        const allowedMethods = response.headers
          .get("access-control-allow-methods")
          ?.split(",")
          .map((allowedMethod) => allowedMethod.trim());
        assert.ok(allowedMethods?.includes(method));
        const allowedHeaders = response.headers
          .get("access-control-allow-headers")
          ?.toLowerCase()
          .split(",")
          .map((header) => header.trim());
        assert.ok(allowedHeaders?.includes("content-type"));
      }
    });

    await t.test("rejects unauthenticated access without mutating notes", async () => {
      const created = await send("/notebook/notes", userA.cookie, "POST", {
        title: "Protected from unauthenticated changes",
        content: "Original content",
      });
      assert.equal(created.status, 201);
      const noteId = (await created.json()).note.id;

      for (const path of [
        "/notebook/folders",
        "/notebook/notes",
        "/notebook/search?q=private",
      ]) {
        const response = await send(path, undefined);
        assert.equal(response.status, 401);
      }

      const unauthenticatedPatch = await send(
        `/notebook/notes/${noteId}`,
        undefined,
        "PATCH",
        { title: "Unauthorized update" },
      );
      assert.equal(unauthenticatedPatch.status, 401);

      const unauthenticatedDelete = await send(
        `/notebook/notes/${noteId}`,
        undefined,
        "DELETE",
      );
      assert.equal(unauthenticatedDelete.status, 401);

      const unchanged = await send(`/notebook/notes/${noteId}`, userA.cookie);
      assert.equal(unchanged.status, 200);
      assert.equal((await unchanged.json()).note.title, "Protected from unauthenticated changes");
    });

    let rootFolderId = "";
    let childFolderId = "";
    let foreignFolderId = "";

    await t.test("supports folder CRUD and nested folders", async () => {
      const createdRoot = await send("/notebook/folders", userA.cookie, "POST", {
        name: "  Root folder  ",
      });
      assert.equal(createdRoot.status, 201);
      const rootBody = await createdRoot.json();
      rootFolderId = rootBody.folder.id;
      assert.equal(rootBody.folder.name, "Root folder");
      assert.equal(rootBody.folder.parentId, null);

      const createdChild = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Child folder", parentId: rootFolderId },
      );
      assert.equal(createdChild.status, 201);
      const childBody = await createdChild.json();
      childFolderId = childBody.folder.id;
      assert.equal(childBody.folder.parentId, rootFolderId);

      const listed = await send("/notebook/folders", userA.cookie);
      const listedFolders = (await listed.json()).folders;
      assert.ok(listedFolders.some((folder: { id: string }) => folder.id === rootFolderId));
      assert.ok(listedFolders.some((folder: { id: string }) => folder.id === childFolderId));

      const renamed = await send(
        `/notebook/folders/${childFolderId}`,
        userA.cookie,
        "PATCH",
        { name: "Renamed child", parentId: null },
      );
      assert.equal(renamed.status, 200);
      const renamedFolder = (await renamed.json()).folder;
      assert.deepEqual(
        {
          name: renamedFolder.name,
          parentId: renamedFolder.parentId,
        },
        { name: "Renamed child", parentId: null },
      );

      const moved = await send(
        `/notebook/folders/${childFolderId}`,
        userA.cookie,
        "PATCH",
        { parentId: rootFolderId },
      );
      assert.equal(moved.status, 200);
      assert.equal((await moved.json()).folder.parentId, rootFolderId);

      const selfParent = await send(
        `/notebook/folders/${rootFolderId}`,
        userA.cookie,
        "PATCH",
        { parentId: rootFolderId },
      );
      assert.equal(selfParent.status, 400);

      const circularMove = await send(
        `/notebook/folders/${rootFolderId}`,
        userA.cookie,
        "PATCH",
        { parentId: childFolderId },
      );
      assert.equal(circularMove.status, 400);

      const parentWithChild = await send(
        `/notebook/folders/${rootFolderId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(parentWithChild.status, 409);

      const emptyFolder = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Empty folder" },
      );
      const emptyFolderId = (await emptyFolder.json()).folder.id;
      const deletedEmpty = await send(
        `/notebook/folders/${emptyFolderId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deletedEmpty.status, 204);

      assert.equal(
        (
          await send(`/notebook/folders/${childFolderId}`, userA.cookie, "DELETE")
        ).status,
        204,
      );
      assert.equal(
        (
          await send(`/notebook/folders/${rootFolderId}`, userA.cookie, "DELETE")
        ).status,
        204,
      );
    });

    let protectedFolderId = "";
    let protectedNoteId = "";
    let noteFolderId = "";
    let targetFolderId = "";

    await t.test("supports note CRUD, archive filtering, and soft deletion", async () => {
      const folder = await send("/notebook/folders", userA.cookie, "POST", {
        name: "Notes folder",
      });
      noteFolderId = (await folder.json()).folder.id;

      const target = await send("/notebook/folders", userA.cookie, "POST", {
        name: "Target folder",
      });
      targetFolderId = (await target.json()).folder.id;

      const created = await send("/notebook/notes", userA.cookie, "POST", {
        folderId: noteFolderId,
        title: "First note",
        content: "Original content",
      });
      assert.equal(created.status, 201);
      const createdNote = (await created.json()).note;
      protectedNoteId = createdNote.id;
      assert.equal(createdNote.content, "Original content");

      const fetched = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
      );
      assert.equal(fetched.status, 200);
      assert.equal((await fetched.json()).note.title, "First note");

      const updated = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
        "PATCH",
        {
          title: "Updated note",
          content: "Updated content",
          folderId: targetFolderId,
          archived: true,
        },
      );
      assert.equal(updated.status, 200);
      const updatedNote = (await updated.json()).note;
      assert.equal(updatedNote.title, "Updated note");
      assert.equal(updatedNote.content, "Updated content");
      assert.equal(updatedNote.folderId, targetFolderId);
      assert.ok(updatedNote.archivedAt);

      const archivedList = await send(
        "/notebook/notes?archived=true",
        userA.cookie,
      );
      assert.ok(
        (await archivedList.json()).notes.some(
          (note: { id: string }) => note.id === protectedNoteId,
        ),
      );

      const activeList = await send(
        "/notebook/notes?archived=false",
        userA.cookie,
      );
      assert.ok(
        !(await activeList.json()).notes.some(
          (note: { id: string }) => note.id === protectedNoteId,
        ),
      );

      const unarchived = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
        "PATCH",
        { archived: false },
      );
      assert.equal((await unarchived.json()).note.archivedAt, null);

      const deleted = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deleted.status, 204);

      const deletedNoteFetch = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
      );
      assert.equal(deletedNoteFetch.status, 404);

      const deletedNoteList = await send(
        `/notebook/notes?folderId=${targetFolderId}`,
        userA.cookie,
      );
      assert.ok(
        !(await deletedNoteList.json()).notes.some(
          (note: { id: string }) => note.id === protectedNoteId,
        ),
      );

      const folderWithNote = await send(
        `/notebook/folders/${targetFolderId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(folderWithNote.status, 409);
    });

    await t.test("preserves folders containing active notes", async () => {
      const createdFolder = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Folder with active note" },
      );
      assert.equal(createdFolder.status, 201);
      const folderId = (await createdFolder.json()).folder.id;

      const createdNote = await send("/notebook/notes", userA.cookie, "POST", {
        folderId,
        title: "Active note",
        content: "This note must remain.",
      });
      assert.equal(createdNote.status, 201);
      const noteId = (await createdNote.json()).note.id;

      const deletion = await send(
        `/notebook/folders/${folderId}`,
        userA.cookie,
        "DELETE",
      );
      assert.equal(deletion.status, 409);

      const folders = await send("/notebook/folders", userA.cookie);
      assert.ok(
        (await folders.json()).folders.some(
          (folder: { id: string }) => folder.id === folderId,
        ),
      );
      const note = await send(`/notebook/notes/${noteId}`, userA.cookie);
      assert.equal(note.status, 200);
      assert.equal((await note.json()).note.title, "Active note");
    });

    await t.test("paginates note lists and validates filters", async () => {
      const pageFolder = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Pagination folder" },
      );
      const pageFolderId = (await pageFolder.json()).folder.id;

      for (let index = 1; index <= 3; index += 1) {
        const response = await send("/notebook/notes", userA.cookie, "POST", {
          folderId: pageFolderId,
          title: `Page note ${index}`,
          content: `Page body ${index}`,
        });
        assert.equal(response.status, 201);
      }

      const firstPage = await send(
        `/notebook/notes?folderId=${pageFolderId}&page=1&limit=2`,
        userA.cookie,
      );
      const firstPageBody = await firstPage.json();
      assert.equal(firstPageBody.notes.length, 2);
      assert.deepEqual(firstPageBody.pagination, {
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });

      const secondPage = await send(
        `/notebook/notes?folderId=${pageFolderId}&page=2&limit=2`,
        userA.cookie,
      );
      const secondPageBody = await secondPage.json();
      assert.equal(secondPageBody.notes.length, 1);
      assert.notEqual(
        firstPageBody.notes[0].id,
        secondPageBody.notes[0].id,
      );

      const defaultPage = await send(
        `/notebook/notes?folderId=${pageFolderId}`,
        userA.cookie,
      );
      assert.equal((await defaultPage.json()).pagination.limit, 20);

      assert.equal(
        (await send("/notebook/notes?limit=101", userA.cookie)).status,
        400,
      );
      assert.equal(
        (await send("/notebook/notes?archived=maybe", userA.cookie)).status,
        400,
      );
      assert.equal(
        (await send("/notebook/notes?folderId=not-a-uuid", userA.cookie)).status,
        400,
      );
    });

    await t.test("rejects cross-user access and folder ownership violations", async () => {
      const protectedFolder = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Protected folder" },
      );
      protectedFolderId = (await protectedFolder.json()).folder.id;

      const foreignFolder = await send(
        "/notebook/folders",
        userB.cookie,
        "POST",
        { name: "Foreign folder" },
      );
      foreignFolderId = (await foreignFolder.json()).folder.id;

      const foreignParentCreate = await send(
        "/notebook/folders",
        userA.cookie,
        "POST",
        { name: "Invalid child", parentId: foreignFolderId },
      );
      assert.equal(foreignParentCreate.status, 404);

      const foreignParentMove = await send(
        `/notebook/folders/${protectedFolderId}`,
        userA.cookie,
        "PATCH",
        { parentId: foreignFolderId },
      );
      assert.equal(foreignParentMove.status, 404);

      const foreignNote = await send(
        "/notebook/notes",
        userB.cookie,
        "POST",
        {
          folderId: foreignFolderId,
          title: "Private to user B",
          content: "Only user B can see this",
        },
      );
      const foreignNoteId = (await foreignNote.json()).note.id;

      const protectedNote = await send(
        "/notebook/notes",
        userA.cookie,
        "POST",
        {
          folderId: protectedFolderId,
          title: "Private to user A",
          content: "Only user A can see this",
        },
      );
      protectedNoteId = (await protectedNote.json()).note.id;

      const invalidFolderOnCreate = await send(
        "/notebook/notes",
        userA.cookie,
        "POST",
        {
          folderId: foreignFolderId,
          title: "Invalid ownership",
          content: "Should not be created",
        },
      );
      assert.equal(invalidFolderOnCreate.status, 404);

      const invalidFolderOnUpdate = await send(
        `/notebook/notes/${protectedNoteId}`,
        userA.cookie,
        "PATCH",
        { folderId: foreignFolderId },
      );
      assert.equal(invalidFolderOnUpdate.status, 404);

      for (const [path, method] of [
        [`/notebook/notes/${protectedNoteId}`, "GET"],
        [`/notebook/notes/${protectedNoteId}`, "PATCH"],
        [`/notebook/notes/${protectedNoteId}`, "DELETE"],
        [`/notebook/notes/${foreignNoteId}`, "GET"],
        [`/notebook/folders/${protectedFolderId}`, "PATCH"],
        [`/notebook/folders/${protectedFolderId}`, "DELETE"],
      ]) {
        const cookie = path.includes(protectedNoteId) || path.includes(protectedFolderId)
          ? userB.cookie
          : userA.cookie;
        const body =
          method === "PATCH"
            ? path.includes("/folders/")
              ? { name: "Unauthorized update" }
              : { title: "Unauthorized update" }
            : undefined;
        const response = await send(path, cookie, method, body);
        assert.equal(response.status, 404);
      }

      const userANotes = await send("/notebook/notes", userA.cookie);
      assert.ok(
        !(await userANotes.json()).notes.some(
          (note: { id: string }) => note.id === foreignNoteId,
        ),
      );
      const userBFolders = await send("/notebook/folders", userB.cookie);
      assert.ok(
        !(await userBFolders.json()).folders.some(
          (folder: { id: string }) => folder.id === protectedFolderId,
        ),
      );

      const spoofedIdentity = await send(
        "/notebook/notes",
        userA.cookie,
        "POST",
        {
          userId: userB.id,
          title: "Spoofed identity",
          content: "Rejected by strict validation",
        },
      );
      assert.equal(spoofedIdentity.status, 400);
    });

    await t.test("searches only active, non-deleted notes owned by the user", async () => {
      const needle = `shared-search-${randomUUID()}`;
      const createSearchNote = async (
        user: TestUser,
        title: string,
        content: string,
      ) => {
        const response = await send("/notebook/notes", user.cookie, "POST", {
          title,
          content,
        });
        assert.equal(response.status, 201);
        return (await response.json()).note;
      };

      const activeA = await createSearchNote(
        userA,
        `${needle}-title`,
        "active title match",
      );
      const contentA = await createSearchNote(
        userA,
        "Content-only search",
        `${needle}-body`,
      );
      await createSearchNote(userB, `${needle}-foreign`, "other user's note");

      const archivedA = await createSearchNote(
        userA,
        `${needle}-archived`,
        "archived note",
      );
      assert.equal(
        (
          await send(
            `/notebook/notes/${archivedA.id}`,
            userA.cookie,
            "PATCH",
            { archived: true },
          )
        ).status,
        200,
      );

      const deletedA = await createSearchNote(
        userA,
        `${needle}-deleted`,
        "deleted note",
      );
      assert.equal(
        (
          await send(
            `/notebook/notes/${deletedA.id}`,
            userA.cookie,
            "DELETE",
          )
        ).status,
        204,
      );

      const firstPage = await send(
        `/notebook/search?q=${encodeURIComponent(needle)}&page=1&limit=1`,
        userA.cookie,
      );
      const firstBody = await firstPage.json();
      assert.equal(firstBody.pagination.total, 2);
      assert.equal(firstBody.notes.length, 1);
      assert.ok(
        [activeA.id, contentA.id].includes(firstBody.notes[0].id),
      );

      const secondPage = await send(
        `/notebook/search?q=${encodeURIComponent(needle)}&page=2&limit=1`,
        userA.cookie,
      );
      const secondBody = await secondPage.json();
      assert.equal(secondBody.notes.length, 1);
      assert.notEqual(firstBody.notes[0].id, secondBody.notes[0].id);
      assert.ok([activeA.id, contentA.id].includes(secondBody.notes[0].id));

      const caseInsensitive = await send(
        `/notebook/search?q=${encodeURIComponent(needle.toUpperCase())}`,
        userA.cookie,
      );
      assert.equal((await caseInsensitive.json()).pagination.total, 2);

      const invalidSearch = await send("/notebook/search", userA.cookie);
      assert.equal(invalidSearch.status, 400);
      const tooLongSearch = await send(
        `/notebook/search?q=${"x".repeat(101)}`,
        userA.cookie,
      );
      assert.equal(tooLongSearch.status, 400);
      const paddedTooLongSearch = await send(
        `/notebook/search?q=${encodeURIComponent(`${" ".repeat(51)}needle${" ".repeat(50)}`)}`,
        userA.cookie,
      );
      assert.equal(paddedTooLongSearch.status, 400);
      assert.equal(
        (await send("/notebook/notes/not-a-uuid", userA.cookie)).status,
        400,
      );
    });
  } finally {
    if (userIds.length > 0) {
      await prisma.note.deleteMany({
        where: { userId: { in: userIds } },
      });

      while (true) {
        const leaves = await prisma.folder.findMany({
          where: {
            userId: { in: userIds },
            children: { none: {} },
          },
          select: { id: true },
          take: 100,
        });

        if (leaves.length === 0) break;

        await prisma.folder.deleteMany({
          where: {
            id: { in: leaves.map((folder) => folder.id) },
            userId: { in: userIds },
          },
        });
      }

      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.$disconnect();
  }
});
