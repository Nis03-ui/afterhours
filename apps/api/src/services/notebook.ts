import { prisma } from "../lib/prisma.js";
import type {
  CreateFolderInput,
  CreateNoteInput,
  ListNotesQuery,
  SearchNotesQuery,
  UpdateFolderInput,
  UpdateNoteInput,
} from "../schemas/notebook.js";

export class NotebookError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const folderNotFound = () =>
  new NotebookError(404, "FOLDER_NOT_FOUND", "Folder not found.");
const noteNotFound = () =>
  new NotebookError(404, "NOTE_NOT_FOUND", "Note not found.");
const invalidFolderHierarchy = () =>
  new NotebookError(
    400,
    "INVALID_FOLDER_HIERARCHY",
    "The requested parent would create an invalid folder hierarchy.",
  );
const folderNotEmpty = () =>
  new NotebookError(
    409,
    "FOLDER_NOT_EMPTY",
    "Folders containing notes or child folders cannot be deleted.",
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

function throwOnFolderConstraint(error: unknown): never {
  const code = prismaErrorCode(error);

  if (code === "P2003") {
    throw folderNotFound();
  }

  if (code === "P2034") {
    throw new NotebookError(
      409,
      "FOLDER_HIERARCHY_CONFLICT",
      "The folder hierarchy changed concurrently. Retry the request.",
    );
  }

  throw error;
}

function throwOnNoteConstraint(error: unknown): never {
  const code = prismaErrorCode(error);

  if (code === "P2003") {
    throw folderNotFound();
  }

  if (code === "P2034") {
    throw new NotebookError(
      409,
      "NOTE_UPDATE_CONFLICT",
      "The note changed concurrently. Retry the request.",
    );
  }

  throw error;
}

export async function listFolders(userId: string) {
  return prisma.folder.findMany({
    where: { userId },
    select: {
      id: true,
      name: true,
      parentId: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function createFolder(
  userId: string,
  input: CreateFolderInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const parentId = input.parentId ?? null;

      if (parentId) {
        const parent = await tx.folder.findFirst({
          where: { id: parentId, userId },
          select: { id: true },
        });

        if (!parent) {
          throw folderNotFound();
        }
      }

      return tx.folder.create({
        data: {
          userId,
          name: input.name,
          parentId,
        },
        select: {
          id: true,
          name: true,
          parentId: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });
  } catch (error) {
    throwOnFolderConstraint(error);
  }
}

export async function updateFolder(
  userId: string,
  id: string,
  input: UpdateFolderInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const current = await tx.folder.findFirst({
          where: { id, userId },
          select: { id: true },
        });

        if (!current) {
          throw folderNotFound();
        }

        if (input.parentId !== undefined && input.parentId !== null) {
          let ancestorId: string | null = input.parentId;
          const visited = new Set<string>();

          while (ancestorId !== null) {
            if (ancestorId === id || visited.has(ancestorId)) {
              throw invalidFolderHierarchy();
            }

            visited.add(ancestorId);
            const ancestor: { id: string; parentId: string | null } | null =
              await tx.folder.findFirst({
              where: { id: ancestorId, userId },
              select: { id: true, parentId: true },
              });

            if (!ancestor) {
              throw folderNotFound();
            }

            ancestorId = ancestor.parentId;
          }
        }

        const data: { name?: string; parentId?: string | null } = {};
        if (input.name !== undefined) data.name = input.name;
        if (input.parentId !== undefined) data.parentId = input.parentId;

        const updated = await tx.folder.updateMany({
          where: { id, userId },
          data,
        });

        if (updated.count !== 1) {
          throw folderNotFound();
        }

        return tx.folder.findFirstOrThrow({
          where: { id, userId },
          select: {
            id: true,
            name: true,
            parentId: true,
            createdAt: true,
            updatedAt: true,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    throwOnFolderConstraint(error);
  }
}

export async function deleteFolder(userId: string, id: string): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      const folder = await tx.folder.findFirst({
        where: { id, userId },
        select: { id: true },
      });

      if (!folder) {
        throw folderNotFound();
      }

      const [noteCount, childCount] = await Promise.all([
        tx.note.count({ where: { folderId: id, userId } }),
        tx.folder.count({ where: { parentId: id, userId } }),
      ]);

      if (noteCount > 0 || childCount > 0) {
        throw folderNotEmpty();
      }

      const deleted = await tx.folder.deleteMany({
        where: { id, userId },
      });

      if (deleted.count !== 1) {
        throw folderNotFound();
      }
    });
  } catch (error) {
    if (prismaErrorCode(error) === "P2003") {
      throw folderNotEmpty();
    }

    throwOnFolderConstraint(error);
  }
}

export async function listNotes(
  userId: string,
  query: ListNotesQuery,
) {
  const where = {
    userId,
    deletedAt: null,
    ...(query.folderId ? { folderId: query.folderId } : {}),
    ...(query.archived !== undefined
      ? { archivedAt: query.archived ? { not: null } : null }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;

  return prisma.$transaction(
    async (tx) => {
      const notes = await tx.note.findMany({
        where,
        select: {
          id: true,
          folderId: true,
          title: true,
          createdAt: true,
          updatedAt: true,
          archivedAt: true,
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip,
        take: query.limit,
      });
      const total = await tx.note.count({ where });

      return {
        notes,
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

export async function createNote(
  userId: string,
  input: CreateNoteInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const folderId = input.folderId ?? null;

      if (folderId) {
        const folder = await tx.folder.findFirst({
          where: { id: folderId, userId },
          select: { id: true },
        });

        if (!folder) {
          throw folderNotFound();
        }
      }

      return tx.note.create({
        data: {
          userId,
          folderId,
          title: input.title,
          content: input.content,
        },
        select: {
          id: true,
          folderId: true,
          title: true,
          content: true,
          createdAt: true,
          updatedAt: true,
          archivedAt: true,
        },
      });
    });
  } catch (error) {
    throwOnNoteConstraint(error);
  }
}

export async function getNote(userId: string, id: string) {
  const note = await prisma.note.findFirst({
    where: { id, userId, deletedAt: null },
    select: {
      id: true,
      folderId: true,
      title: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      archivedAt: true,
    },
  });

  if (!note) {
    throw noteNotFound();
  }

  return note;
}

export async function updateNote(
  userId: string,
  id: string,
  input: UpdateNoteInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.note.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true },
      });

      if (!current) {
        throw noteNotFound();
      }

      if (input.folderId !== undefined && input.folderId !== null) {
        const folder = await tx.folder.findFirst({
          where: { id: input.folderId, userId },
          select: { id: true },
        });

        if (!folder) {
          throw folderNotFound();
        }
      }

      const data: {
        title?: string;
        content?: string;
        folderId?: string | null;
        archivedAt?: Date | null;
      } = {};
      if (input.title !== undefined) data.title = input.title;
      if (input.content !== undefined) data.content = input.content;
      if (input.folderId !== undefined) data.folderId = input.folderId;
      if (input.archived !== undefined) {
        data.archivedAt = input.archived ? new Date() : null;
      }

      const updated = await tx.note.updateMany({
        where: { id, userId, deletedAt: null },
        data,
      });

      if (updated.count !== 1) {
        throw noteNotFound();
      }

      return tx.note.findFirstOrThrow({
        where: { id, userId, deletedAt: null },
        select: {
          id: true,
          folderId: true,
          title: true,
          content: true,
          createdAt: true,
          updatedAt: true,
          archivedAt: true,
        },
      });
    });
  } catch (error) {
    throwOnNoteConstraint(error);
  }
}

export async function deleteNote(userId: string, id: string): Promise<void> {
  const deleted = await prisma.note.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (deleted.count !== 1) {
    throw noteNotFound();
  }
}

export async function searchNotes(
  userId: string,
  query: SearchNotesQuery,
) {
  const where = {
    userId,
    deletedAt: null,
    archivedAt: null,
    OR: [
      { title: { contains: query.q, mode: "insensitive" as const } },
      { content: { contains: query.q, mode: "insensitive" as const } },
    ],
  };
  const skip = (query.page - 1) * query.limit;

  return prisma.$transaction(
    async (tx) => {
      const notes = await tx.note.findMany({
        where,
        select: {
          id: true,
          folderId: true,
          title: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip,
        take: query.limit,
      });
      const total = await tx.note.count({ where });

      return {
        notes,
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
