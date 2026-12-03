import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  createLocalEvaluationStorage,
  createSupabaseEvaluationStorage,
} from "../src/lib/evaluation-storage.js";

test("local evaluation storage saves, reads, replaces, and removes safe object keys", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "afterhours-storage-"));
  const storage = createLocalEvaluationStorage(directory);

  try {
    const key = await storage.save(Buffer.from("first"), "text/plain");
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    assert.deepEqual(await storage.read(key), Buffer.from("first"));

    await storage.replace(key, Buffer.from("replaced"), "text/plain");
    assert.deepEqual(await storage.read(key), Buffer.from("replaced"));

    await storage.remove(key);
    await assert.rejects(storage.read(key));
    await assert.rejects(storage.read("../outside"), /Invalid evaluation storage key/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Supabase evaluation storage uses private random keys and supports its full lifecycle", async () => {
  const files = new Map<string, Buffer>();
  const uploads: Array<{ key: string; contentType: string; upsert: boolean }> = [];
  const removals: string[][] = [];
  const storage = createSupabaseEvaluationStorage({
    async upload(key, file, options) {
      uploads.push({ key, contentType: options.contentType, upsert: options.upsert });
      files.set(key, Buffer.from(file));
      return { error: null };
    },
    async download(key) {
      const file = files.get(key);
      return {
        data: file ? new Blob([Uint8Array.from(file)]) : null,
        error: null,
      };
    },
    async remove(keys) {
      removals.push(keys);
      for (const key of keys) files.delete(key);
      return { error: null };
    },
  });

  const original = Buffer.from("%PDF test");
  const key = await storage.save(original, "application/pdf");
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  assert.deepEqual(await storage.read(key), original);
  assert.deepEqual(uploads[0], {
    key,
    contentType: "application/pdf",
    upsert: false,
  });

  await storage.replace(key, Buffer.from("replacement"), "text/plain");
  assert.deepEqual(await storage.read(key), Buffer.from("replacement"));
  assert.deepEqual(uploads[1], {
    key,
    contentType: "text/plain",
    upsert: true,
  });

  await storage.remove(key);
  assert.deepEqual(removals, [[key]]);
  await assert.rejects(storage.read("../outside"), /Invalid evaluation storage key/);
});

test("Supabase evaluation storage reports provider failures", async () => {
  const storage = createSupabaseEvaluationStorage({
    async upload() {
      return { error: new Error("upload failed") };
    },
    async download() {
      return { data: null, error: new Error("download failed") };
    },
    async remove() {
      return { error: new Error("remove failed") };
    },
  });

  await assert.rejects(storage.save(Buffer.from("content")), /Supabase Storage upload failed/);
  await assert.rejects(
    storage.read("f7987a99-1335-4dd7-b305-691c9022e4a0"),
    /Supabase Storage download failed/,
  );
  await assert.rejects(
    storage.remove("f7987a99-1335-4dd7-b305-691c9022e4a0"),
    /Supabase Storage deletion failed/,
  );
});
