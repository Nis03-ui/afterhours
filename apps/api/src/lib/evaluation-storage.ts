import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

export interface EvaluationStorage {
  save(buffer: Buffer, contentType?: string): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
  replace(storageKey: string, buffer: Buffer, contentType?: string): Promise<void>;
}

interface SupabaseStorageBucket {
  upload(
    path: string,
    file: Buffer,
    options: { contentType: string; upsert: boolean },
  ): Promise<{ error: Error | null }>;
  download(path: string): Promise<{ data: Blob | null; error: Error | null }>;
  remove(paths: string[]): Promise<{ error: Error | null }>;
}

const storageKeyPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertStorageKey(storageKey: string): void {
  if (!storageKeyPattern.test(storageKey)) {
    throw new Error("Invalid evaluation storage key.");
  }
}

export function createLocalEvaluationStorage(directory: string): EvaluationStorage {
  const storageRoot = path.resolve(directory);

  function ownedPath(storageKey: string): string {
    assertStorageKey(storageKey);
    const candidate = path.resolve(storageRoot, storageKey);
    if (path.dirname(candidate) !== storageRoot) {
      throw new Error("Invalid evaluation storage path.");
    }
    return candidate;
  }

  return {
    async save(buffer) {
      await mkdir(storageRoot, { recursive: true, mode: 0o700 });
      const storageKey = randomUUID();
      await writeFile(ownedPath(storageKey), buffer, { mode: 0o600, flag: "wx" });
      return storageKey;
    },

    async read(storageKey) {
      return readFile(ownedPath(storageKey));
    },

    async remove(storageKey) {
      await rm(ownedPath(storageKey), { force: true });
    },

    async replace(storageKey, buffer) {
      const target = ownedPath(storageKey);
      const temporary = `${target}.${randomUUID()}.tmp`;
      await writeFile(temporary, buffer, { mode: 0o600, flag: "wx" });
      await rename(temporary, target);
    },
  };
}

export function createSupabaseEvaluationStorage(
  bucket: SupabaseStorageBucket,
): EvaluationStorage {
  return {
    async save(buffer, contentType = "application/octet-stream") {
      const storageKey = randomUUID();
      const { error } = await bucket.upload(storageKey, buffer, {
        contentType,
        upsert: false,
      });
      if (error) {
        throw new Error("Supabase Storage upload failed.", { cause: error });
      }
      return storageKey;
    },

    async read(storageKey) {
      assertStorageKey(storageKey);
      const { data, error } = await bucket.download(storageKey);
      if (error) {
        throw new Error("Supabase Storage download failed.", { cause: error });
      }
      if (!data) {
        throw new Error("Supabase Storage returned no file data.");
      }
      return Buffer.from(await data.arrayBuffer());
    },

    async remove(storageKey) {
      assertStorageKey(storageKey);
      const { error } = await bucket.remove([storageKey]);
      if (error) {
        throw new Error("Supabase Storage deletion failed.", { cause: error });
      }
    },

    async replace(storageKey, buffer, contentType = "application/octet-stream") {
      assertStorageKey(storageKey);
      const { error } = await bucket.upload(storageKey, buffer, {
        contentType,
        upsert: true,
      });
      if (error) {
        throw new Error("Supabase Storage replacement failed.", { cause: error });
      }
    },
  };
}

function createConfiguredEvaluationStorage(): EvaluationStorage {
  if (env.EVALUATION_STORAGE_PROVIDER === "local") {
    return createLocalEvaluationStorage(env.EVALUATION_STORAGE_DIR);
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_STORAGE_BUCKET } =
    env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_STORAGE_BUCKET) {
    throw new Error("Supabase Storage configuration is incomplete.");
  }

  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  return createSupabaseEvaluationStorage(
    client.storage.from(SUPABASE_STORAGE_BUCKET),
  );
}

export const evaluationStorage = createConfiguredEvaluationStorage();
