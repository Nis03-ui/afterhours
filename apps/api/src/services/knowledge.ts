import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type {
  CreateKnowledgeEntryInput,
  CreateKnowledgeTopicInput,
  ListKnowledgeEntriesQuery,
  SearchKnowledgeReferencesQuery,
  UpdateKnowledgeEntryInput,
  UpdateKnowledgeTopicInput,
} from "../schemas/knowledge.js";

type KnowledgeDb = Prisma.TransactionClient | typeof prisma;

export class KnowledgeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const topicNotFound = () =>
  new KnowledgeError(404, "TOPIC_NOT_FOUND", "Topic not found.");
const entryNotFound = () =>
  new KnowledgeError(404, "ENTRY_NOT_FOUND", "Knowledge entry not found.");
const topicNotEmpty = () =>
  new KnowledgeError(
    409,
    "TOPIC_NOT_EMPTY",
    "Move its entries and child topics before deleting this topic.",
  );
const invalidTopicHierarchy = () =>
  new KnowledgeError(
    400,
    "INVALID_TOPIC_HIERARCHY",
    "The requested parent would create an invalid topic hierarchy.",
  );
const referenceNotFound = () =>
  new KnowledgeError(
    404,
    "REFERENCE_NOT_FOUND",
    "One or more linked notes are unavailable.",
  );
const updateConflict = () =>
  new KnowledgeError(
    409,
    "KNOWLEDGE_UPDATE_CONFLICT",
    "The workspace changed concurrently. Refresh and retry.",
  );

function prismaErrorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function rethrowTopicError(error: unknown): never {
  const code = prismaErrorCode(error);
  if (code === "P2003") throw topicNotFound();
  if (code === "P2034") throw updateConflict();
  throw error;
}

function rethrowEntryError(error: unknown): never {
  const code = prismaErrorCode(error);
  if (code === "P2003") throw topicNotFound();
  if (code === "P2034") throw updateConflict();
  throw error;
}

const topicSelect = {
  id: true,
  name: true,
  parentId: true,
  createdAt: true,
  updatedAt: true,
} as const;

const entrySummarySelect = {
  id: true,
  topicId: true,
  title: true,
  summary: true,
  keyConcepts: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
  topic: { select: { name: true } },
  tags: {
    select: {
      tag: { select: { id: true, name: true } },
    },
  },
} as const;

const entryDetailInclude = {
  topic: { select: { id: true, name: true } },
  tags: {
    select: {
      tag: { select: { id: true, name: true } },
    },
  },
  sources: {
    select: { id: true, label: true, url: true, createdAt: true },
    orderBy: { createdAt: "asc" as const },
  },
  noteReferences: {
    orderBy: { createdAt: "asc" as const },
    include: {
      note: {
        select: {
          id: true,
          title: true,
          updatedAt: true,
          archivedAt: true,
          deletedAt: true,
          folder: { select: { name: true } },
        },
      },
    },
  },
} as const;

type KnowledgeEntryRecord = Prisma.KnowledgeEntryGetPayload<{
  include: typeof entryDetailInclude;
}>;

function presentEntry(entry: KnowledgeEntryRecord) {
  return {
    id: entry.id,
    topicId: entry.topicId,
    topic: entry.topic,
    title: entry.title,
    content: entry.content,
    summary: entry.summary,
    keyConcepts: entry.keyConcepts,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    archivedAt: entry.archivedAt,
    tags: entry.tags.map(({ tag }) => tag),
    sources: entry.sources,
    noteReferences: entry.noteReferences.map(({ note }) => ({
      noteId: note.id,
      title: note.title,
      folderName: note.folder?.name ?? null,
      updatedAt: note.updatedAt,
      archivedAt: note.archivedAt,
      deletedAt: note.deletedAt,
    })),
  };
}

async function findEntry(db: KnowledgeDb, userId: string, id: string) {
  const entry = await db.knowledgeEntry.findFirst({
    where: { userId, id },
    include: entryDetailInclude,
  });
  if (!entry) throw entryNotFound();
  return presentEntry(entry);
}

async function validateTopicParent(
  db: KnowledgeDb,
  userId: string,
  parentId: string | null,
  topicId?: string,
): Promise<void> {
  let currentId = parentId;
  const visited = new Set<string>();

  while (currentId !== null) {
    if (currentId === topicId || visited.has(currentId)) {
      throw invalidTopicHierarchy();
    }
    visited.add(currentId);
    const parent = await db.knowledgeTopic.findFirst({
      where: { userId, id: currentId },
      select: { parentId: true },
    });
    if (!parent) throw topicNotFound();
    currentId = parent.parentId;
  }
}

export async function listKnowledgeTopics(userId: string) {
  return prisma.knowledgeTopic.findMany({
    where: { userId },
    select: topicSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function createKnowledgeTopic(
  userId: string,
  input: CreateKnowledgeTopicInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const parentId = input.parentId ?? null;
        if (parentId) await validateTopicParent(tx, userId, parentId);
        return tx.knowledgeTopic.create({
          data: { userId, name: input.name, parentId },
          select: topicSelect,
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    rethrowTopicError(error);
  }
}

export async function updateKnowledgeTopic(
  userId: string,
  id: string,
  input: UpdateKnowledgeTopicInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const existing = await tx.knowledgeTopic.findFirst({
          where: { userId, id },
          select: { id: true },
        });
        if (!existing) throw topicNotFound();

        if (input.parentId !== undefined) {
          await validateTopicParent(tx, userId, input.parentId, id);
        }

        const updated = await tx.knowledgeTopic.updateMany({
          where: { userId, id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.parentId !== undefined
              ? { parentId: input.parentId }
              : {}),
          },
        });
        if (updated.count !== 1) throw topicNotFound();

        return tx.knowledgeTopic.findFirstOrThrow({
          where: { userId, id },
          select: topicSelect,
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    rethrowTopicError(error);
  }
}

export async function deleteKnowledgeTopic(
  userId: string,
  id: string,
): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        const topic = await tx.knowledgeTopic.findFirst({
          where: { userId, id },
          select: { id: true },
        });
        if (!topic) throw topicNotFound();

        const entryCount = await tx.knowledgeEntry.count({
          where: { userId, topicId: id },
        });
        const childCount = await tx.knowledgeTopic.count({
          where: { userId, parentId: id },
        });
        if (entryCount > 0 || childCount > 0) throw topicNotEmpty();

        const deleted = await tx.knowledgeTopic.deleteMany({
          where: { userId, id },
        });
        if (deleted.count !== 1) throw topicNotFound();
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (prismaErrorCode(error) === "P2003") throw topicNotEmpty();
    rethrowTopicError(error);
  }
}

async function topicAndDescendantIds(
  userId: string,
  rootId: string,
): Promise<string[]> {
  const topics = await prisma.knowledgeTopic.findMany({
    where: { userId },
    select: { id: true, parentId: true },
  });
  if (!topics.some((topic) => topic.id === rootId)) return [];
  const childrenByParent = new Map<string, string[]>();
  for (const topic of topics) {
    if (topic.parentId === null) continue;
    const children = childrenByParent.get(topic.parentId) ?? [];
    children.push(topic.id);
    childrenByParent.set(topic.parentId, children);
  }

  const descendants: string[] = [];
  const visited = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);
    descendants.push(currentId);
    stack.push(...(childrenByParent.get(currentId) ?? []));
  }
  return descendants;
}

export async function listKnowledgeEntries(
  userId: string,
  query: ListKnowledgeEntriesQuery,
) {
  const topicIds = query.topicId
    ? await topicAndDescendantIds(userId, query.topicId)
    : undefined;
  if (query.topicId && topicIds?.length === 0) throw topicNotFound();

  const where: Prisma.KnowledgeEntryWhereInput = {
    userId,
    archivedAt: query.archived ? { not: null } : null,
    ...(topicIds ? { topicId: { in: topicIds } } : {}),
    ...(query.tag
      ? {
          tags: {
            some: {
              tag: {
                is: { userId, normalizedName: query.tag },
              },
            },
          },
        }
      : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { content: { contains: query.q, mode: "insensitive" } },
            { summary: { contains: query.q, mode: "insensitive" } },
            { keyConcepts: { has: query.q } },
            {
              tags: {
                some: {
                  tag: {
                    is: {
                      userId,
                      name: { contains: query.q, mode: "insensitive" },
                    },
                  },
                },
              },
            },
          ],
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;

  return prisma.$transaction(
    async (tx) => {
      const records = await tx.knowledgeEntry.findMany({
        where,
        select: entrySummarySelect,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip,
        take: query.limit,
      });
      const total = await tx.knowledgeEntry.count({ where });

      return {
        entries: records.map((entry) => ({
          id: entry.id,
          topicId: entry.topicId,
          topicName: entry.topic?.name ?? null,
          title: entry.title,
          summary: entry.summary,
          keyConcepts: entry.keyConcepts,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          archivedAt: entry.archivedAt,
          tags: entry.tags.map(({ tag }) => tag),
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function getKnowledgeEntry(userId: string, id: string) {
  return findEntry(prisma, userId, id);
}

async function replaceEntryTags(
  tx: Prisma.TransactionClient,
  userId: string,
  entryId: string,
  names: string[],
  replaceExisting = true,
): Promise<void> {
  if (replaceExisting) {
    await tx.knowledgeEntryTag.deleteMany({ where: { userId, entryId } });
  }
  for (const name of names) {
    const normalizedName = name.toLowerCase();
    const tag = await tx.knowledgeTag.upsert({
      where: { userId_normalizedName: { userId, normalizedName } },
      create: { userId, name, normalizedName },
      update: {},
      select: { id: true },
    });
    await tx.knowledgeEntryTag.create({
      data: { userId, entryId, tagId: tag.id },
    });
  }
}

async function replaceEntrySources(
  tx: Prisma.TransactionClient,
  userId: string,
  entryId: string,
  sources: CreateKnowledgeEntryInput["sources"],
  replaceExisting = true,
): Promise<void> {
  if (replaceExisting) {
    await tx.knowledgeSource.deleteMany({ where: { userId, entryId } });
  }
  const uniqueSources = new Map<
    string,
    { userId: string; entryId: string; label: string | null; url: string; urlHash: string }
  >();

  for (const source of sources) {
    const url = new URL(source.url).toString();
    const urlHash = createHash("sha256").update(url).digest("hex");
    uniqueSources.set(urlHash, {
      userId,
      entryId,
      label: source.label ?? null,
      url,
      urlHash,
    });
  }
  if (uniqueSources.size > 0) {
    await tx.knowledgeSource.createMany({
      data: [...uniqueSources.values()],
    });
  }
}

async function replaceNoteReferences(
  tx: Prisma.TransactionClient,
  userId: string,
  entryId: string,
  noteIds: string[],
  replaceExisting = true,
): Promise<void> {
  const existing = replaceExisting
    ? await tx.knowledgeEntryNoteReference.findMany({
        where: { userId, entryId },
        select: { noteId: true },
      })
    : [];
  const existingIds = new Set(existing.map((reference) => reference.noteId));
  const requestedIds = new Set(noteIds);
  const additions = noteIds.filter((noteId) => !existingIds.has(noteId));
  const removals = existing
    .map((reference) => reference.noteId)
    .filter((noteId) => !requestedIds.has(noteId));

  if (additions.length > 0) {
    const validNotes = await tx.note.findMany({
      where: {
        userId,
        id: { in: additions },
        archivedAt: null,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (validNotes.length !== additions.length) throw referenceNotFound();
    await tx.knowledgeEntryNoteReference.createMany({
      data: additions.map((noteId) => ({ userId, entryId, noteId })),
    });
  }
  if (removals.length > 0) {
    await tx.knowledgeEntryNoteReference.deleteMany({
      where: { userId, entryId, noteId: { in: removals } },
    });
  }
}

export async function createKnowledgeEntry(
  userId: string,
  input: CreateKnowledgeEntryInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        if (input.topicId) {
          const topic = await tx.knowledgeTopic.findFirst({
            where: { userId, id: input.topicId },
            select: { id: true },
          });
          if (!topic) throw topicNotFound();
        }

        const entry = await tx.knowledgeEntry.create({
          data: {
            userId,
            topicId: input.topicId,
            title: input.title,
            content: input.content,
            summary: input.summary,
            keyConcepts: input.keyConcepts,
          },
          select: { id: true },
        });
        await replaceEntryTags(tx, userId, entry.id, input.tags, false);
        await replaceEntrySources(tx, userId, entry.id, input.sources, false);
        await replaceNoteReferences(
          tx,
          userId,
          entry.id,
          input.referenceNoteIds,
          false,
        );
        return findEntry(tx, userId, entry.id);
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    rethrowEntryError(error);
  }
}

export async function updateKnowledgeEntry(
  userId: string,
  id: string,
  input: UpdateKnowledgeEntryInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const existing = await tx.knowledgeEntry.findFirst({
          where: { userId, id },
          select: { id: true },
        });
        if (!existing) throw entryNotFound();

        if (input.topicId) {
          const topic = await tx.knowledgeTopic.findFirst({
            where: { userId, id: input.topicId },
            select: { id: true },
          });
          if (!topic) throw topicNotFound();
        }

        const data: Prisma.KnowledgeEntryUpdateManyMutationInput = {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.keyConcepts !== undefined
            ? { keyConcepts: input.keyConcepts }
            : {}),
          ...(input.topicId !== undefined ? { topicId: input.topicId } : {}),
          ...(input.archived !== undefined
            ? { archivedAt: input.archived ? new Date() : null }
            : {}),
        };
        const updated = await tx.knowledgeEntry.updateMany({
          where: { userId, id },
          data,
        });
        if (updated.count !== 1) throw entryNotFound();

        if (input.tags !== undefined) {
          await replaceEntryTags(tx, userId, id, input.tags);
        }
        if (input.sources !== undefined) {
          await replaceEntrySources(tx, userId, id, input.sources);
        }
        if (input.referenceNoteIds !== undefined) {
          await replaceNoteReferences(
            tx,
            userId,
            id,
            input.referenceNoteIds,
          );
        }
        return findEntry(tx, userId, id);
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    rethrowEntryError(error);
  }
}

export async function deleteKnowledgeEntry(
  userId: string,
  id: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const deleted = await tx.knowledgeEntry.deleteMany({
      where: { userId, id },
    });
    if (deleted.count !== 1) throw entryNotFound();

    await tx.knowledgeTag.deleteMany({
      where: {
        userId,
        entries: { none: {} },
      },
    });
  });
}

export async function searchKnowledgeReferences(
  userId: string,
  query: SearchKnowledgeReferencesQuery,
) {
  const notes = await prisma.note.findMany({
    where: {
      userId,
      archivedAt: null,
      deletedAt: null,
      OR: [
        { title: { contains: query.q, mode: "insensitive" } },
        { content: { contains: query.q, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      title: true,
      updatedAt: true,
      folder: { select: { name: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 20,
  });

  return {
    references: notes.map((note) => ({
      noteId: note.id,
      title: note.title,
      folderName: note.folder?.name ?? null,
      updatedAt: note.updatedAt,
    })),
  };
}
