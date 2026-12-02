import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";

function storageRoot(): string {
  return path.resolve(env.EVALUATION_STORAGE_DIR);
}

function ownedPath(storageKey: string): string {
  if (!/^[a-f0-9-]{36}$/.test(storageKey)) {
    throw new Error("Invalid evaluation storage key.");
  }
  const root = storageRoot();
  const candidate = path.resolve(root, storageKey);
  if (path.dirname(candidate) !== root) {
    throw new Error("Invalid evaluation storage path.");
  }
  return candidate;
}

export const evaluationStorage = {
  async save(buffer: Buffer): Promise<string> {
    const root = storageRoot();
    await mkdir(root, { recursive: true, mode: 0o700 });
    const storageKey = randomUUID();
    const target = ownedPath(storageKey);
    await writeFile(target, buffer, { mode: 0o600, flag: "wx" });
    return storageKey;
  },

  async read(storageKey: string): Promise<Buffer> {
    return readFile(ownedPath(storageKey));
  },

  async remove(storageKey: string): Promise<void> {
    await rm(ownedPath(storageKey), { force: true });
  },

  async replace(storageKey: string, buffer: Buffer): Promise<void> {
    const target = ownedPath(storageKey);
    const temporary = `${target}.${randomUUID()}.tmp`;
    await writeFile(temporary, buffer, { mode: 0o600, flag: "wx" });
    await rename(temporary, target);
  },
};
