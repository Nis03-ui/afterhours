import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type {
  CreateMilestoneInput,
  CreateProjectInput,
  CreateResourceInput,
  CreateTaskInput,
  ListProjectsQuery,
  SearchProjectReferencesQuery,
  UpdateMilestoneInput,
  UpdateProjectInput,
  UpdateResourceInput,
  UpdateTaskInput,
} from "../schemas/projects.js";
import { isValidResourcePayload } from "../schemas/projects.js";
import { calculateProjectProgress } from "./project-progress.js";

type ProjectDb = Prisma.TransactionClient | typeof prisma;

export class ProjectError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const projectNotFound = () =>
  new ProjectError(404, "PROJECT_NOT_FOUND", "Project not found.");
const taskNotFound = () =>
  new ProjectError(404, "TASK_NOT_FOUND", "Task not found.");
const milestoneNotFound = () =>
  new ProjectError(404, "MILESTONE_NOT_FOUND", "Milestone not found.");
const resourceNotFound = () =>
  new ProjectError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
const projectArchived = () =>
  new ProjectError(
    409,
    "PROJECT_ARCHIVED",
    "Restore this project before changing its workspace.",
  );
const projectMustBeArchived = () =>
  new ProjectError(
    409,
    "PROJECT_MUST_BE_ARCHIVED",
    "Archive a project before deleting it.",
  );
const taskHasChildren = () =>
  new ProjectError(
    409,
    "TASK_HAS_SUBTASKS",
    "Move or delete its subtasks before deleting this task.",
  );
const invalidTaskHierarchy = () =>
  new ProjectError(
    400,
    "INVALID_TASK_HIERARCHY",
    "The requested parent would create an invalid task hierarchy.",
  );
const invalidResource = () =>
  new ProjectError(400, "INVALID_RESOURCE", "Resource fields do not match its type.");
const resourceReferenceNotFound = () =>
  new ProjectError(
    404,
    "RESOURCE_REFERENCE_NOT_FOUND",
    "The selected internal resource is unavailable.",
  );
const projectUpdateConflict = () =>
  new ProjectError(
    409,
    "PROJECT_UPDATE_CONFLICT",
    "The project changed concurrently. Refresh and retry.",
  );

function prismaErrorCode(error: unknown): string | undefined {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return undefined;
}

function translateConstraint(error: unknown): never {
  const code = prismaErrorCode(error);
  if (code === "P2003") throw projectNotFound();
  if (code === "P2034") throw projectUpdateConflict();
  throw error;
}

function toDate(value: string | null): Date | null {
  return value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

async function findOwnedProject(
  db: ProjectDb,
  userId: string,
  projectId: string,
  writable = false,
) {
  const project = await db.project.findFirst({
    where: { userId, id: projectId },
    select: { id: true, status: true },
  });
  if (!project) throw projectNotFound();
  if (writable && project.status === "ARCHIVED") throw projectArchived();
  return project;
}

function projectSummary(project: {
  id: string;
  name: string;
  description: string;
  objective: string;
  status: "PLANNED" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "ARCHIVED";
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  startDate: Date | null;
  targetDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  tasks: { id: string; parentTaskId: string | null; status: "TODO" | "IN_PROGRESS" | "COMPLETED" }[];
}) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    objective: project.objective,
    status: project.status,
    priority: project.priority,
    startDate: project.startDate,
    targetDate: project.targetDate,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    ...calculateProjectProgress(project.tasks),
  };
}

export async function listProjects(userId: string, query: ListProjectsQuery) {
  const where: Prisma.ProjectWhereInput = {
    userId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { description: { contains: query.q, mode: "insensitive" } },
            { objective: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const direction = query.order;
  const orderBy: Prisma.ProjectOrderByWithRelationInput[] =
    query.sort === "targetDate"
      ? [{ targetDate: direction }, { id: "asc" }]
      : [{ [query.sort]: direction }, { id: "asc" }];

  return prisma.$transaction(
    async (tx) => {
      const [projects, total] = await Promise.all([
        tx.project.findMany({
          where,
          select: {
            id: true,
            name: true,
            description: true,
            objective: true,
            status: true,
            priority: true,
            startDate: true,
            targetDate: true,
            createdAt: true,
            updatedAt: true,
            tasks: { select: { id: true, parentTaskId: true, status: true } },
          },
          orderBy,
          skip,
          take: query.limit,
        }),
        tx.project.count({ where }),
      ]);
      return {
        projects: projects.map(projectSummary),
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

export async function createProject(userId: string, input: CreateProjectInput) {
  try {
    return await prisma.project.create({
      data: {
        userId,
        name: input.name,
        description: input.description,
        objective: input.objective,
        status: input.status,
        priority: input.priority,
        startDate: toDate(input.startDate),
        targetDate: toDate(input.targetDate),
      },
      select: {
        id: true,
        name: true,
        description: true,
        objective: true,
        status: true,
        priority: true,
        startDate: true,
        targetDate: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  } catch (error) {
    translateConstraint(error);
  }
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: UpdateProjectInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.project.findFirst({
        where: { userId, id: projectId },
        select: { id: true, startDate: true, targetDate: true },
      });
      if (!current) throw projectNotFound();
      const startDate =
        input.startDate === undefined ? current.startDate : toDate(input.startDate);
      const targetDate =
        input.targetDate === undefined ? current.targetDate : toDate(input.targetDate);
      if (startDate && targetDate && startDate > targetDate) {
        throw new ProjectError(400, "INVALID_PROJECT_DATES", "Start date must be on or before target date.");
      }

      const updated = await tx.project.updateMany({
        where: { userId, id: projectId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.objective !== undefined ? { objective: input.objective } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.startDate !== undefined ? { startDate } : {}),
          ...(input.targetDate !== undefined ? { targetDate } : {}),
        },
      });
      if (updated.count !== 1) throw projectNotFound();
      return tx.project.findFirstOrThrow({
        where: { userId, id: projectId },
        select: {
          id: true,
          name: true,
          description: true,
          objective: true,
          status: true,
          priority: true,
          startDate: true,
          targetDate: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });
  } catch (error) {
    translateConstraint(error);
  }
}

export async function getProject(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { userId, id: projectId },
    include: {
      tasks: { orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
      milestones: { orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
      resources: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          knowledgeEntry: { select: { id: true, title: true, archivedAt: true } },
          note: { select: { id: true, title: true, updatedAt: true, archivedAt: true, deletedAt: true } },
        },
      },
    },
  });
  if (!project) throw projectNotFound();
  const { tasks, milestones, resources, ...fields } = project;
  return {
    project: {
      ...fields,
      ...calculateProjectProgress(tasks),
      tasks,
      milestones,
      resources: resources.map((resource) => ({
        ...resource,
        internalResource:
          resource.knowledgeEntry ??
          (resource.note
            ? {
                id: resource.note.id,
                title: resource.note.title,
                updatedAt: resource.note.updatedAt,
                archivedAt: resource.note.archivedAt,
                deletedAt: resource.note.deletedAt,
              }
            : null),
        knowledgeEntry: undefined,
        note: undefined,
      })),
    },
  };
}

export async function listProjectTasks(userId: string, projectId: string) {
  await findOwnedProject(prisma, userId, projectId);
  return prisma.projectTask.findMany({
    where: { userId, projectId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
}

export async function deleteProject(userId: string, projectId: string): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        const project = await tx.project.findFirst({
          where: { userId, id: projectId },
          select: { status: true },
        });
        if (!project) throw projectNotFound();
        if (project.status !== "ARCHIVED") throw projectMustBeArchived();
        await tx.projectTask.updateMany({
          where: { userId, projectId },
          data: { parentTaskId: null },
        });
        const deleted = await tx.project.deleteMany({ where: { userId, id: projectId } });
        if (deleted.count !== 1) throw projectNotFound();
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    translateConstraint(error);
  }
}

async function validateTaskParent(
  tx: Prisma.TransactionClient,
  userId: string,
  projectId: string,
  parentTaskId: string | null,
  taskId?: string,
): Promise<void> {
  let currentId = parentTaskId;
  const visited = new Set<string>();
  while (currentId !== null) {
    if (currentId === taskId || visited.has(currentId)) throw invalidTaskHierarchy();
    visited.add(currentId);
    const parent = await tx.projectTask.findFirst({
      where: { userId, projectId, id: currentId },
      select: { parentTaskId: true },
    });
    if (!parent) throw taskNotFound();
    currentId = parent.parentTaskId;
  }
}

export async function createTask(
  userId: string,
  projectId: string,
  input: CreateTaskInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedProject(tx, userId, projectId, true);
        if (input.parentTaskId) {
          await validateTaskParent(tx, userId, projectId, input.parentTaskId);
        }
        const task = await tx.projectTask.create({
          data: {
            userId,
            projectId,
            parentTaskId: input.parentTaskId,
            title: input.title,
            description: input.description,
            status: input.status,
            priority: input.priority,
            dueDate: toDate(input.dueDate),
            position: input.position,
            completedAt: input.status === "COMPLETED" ? new Date() : null,
          },
        });
        return task;
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    translateConstraint(error);
  }
}

export async function updateTask(
  userId: string,
  projectId: string,
  taskId: string,
  input: UpdateTaskInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedProject(tx, userId, projectId, true);
        const current = await tx.projectTask.findFirst({
          where: { userId, projectId, id: taskId },
          select: { id: true, status: true, parentTaskId: true },
        });
        if (!current) throw taskNotFound();
        if (input.parentTaskId !== undefined) {
          await validateTaskParent(tx, userId, projectId, input.parentTaskId, taskId);
        }
        const status = input.status ?? current.status;
        const updated = await tx.projectTask.updateMany({
          where: { userId, projectId, id: taskId },
          data: {
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.status !== undefined ? { status } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
            ...(input.dueDate !== undefined ? { dueDate: toDate(input.dueDate) } : {}),
            ...(input.position !== undefined ? { position: input.position } : {}),
            ...(input.parentTaskId !== undefined ? { parentTaskId: input.parentTaskId } : {}),
            ...(input.status !== undefined
              ? { completedAt: status === "COMPLETED" ? new Date() : null }
              : {}),
          },
        });
        if (updated.count !== 1) throw taskNotFound();
        return tx.projectTask.findFirstOrThrow({
          where: { userId, projectId, id: taskId },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    translateConstraint(error);
  }
}

export async function deleteTask(
  userId: string,
  projectId: string,
  taskId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await findOwnedProject(tx, userId, projectId, true);
    const task = await tx.projectTask.findFirst({
      where: { userId, projectId, id: taskId },
      select: { id: true },
    });
    if (!task) throw taskNotFound();
    const childCount = await tx.projectTask.count({
      where: { userId, projectId, parentTaskId: taskId },
    });
    if (childCount > 0) throw taskHasChildren();
    const deleted = await tx.projectTask.deleteMany({
      where: { userId, projectId, id: taskId },
    });
    if (deleted.count !== 1) throw taskNotFound();
  });
}

export async function createMilestone(
  userId: string,
  projectId: string,
  input: CreateMilestoneInput,
) {
  await findOwnedProject(prisma, userId, projectId, true);
  return prisma.projectMilestone.create({
    data: {
      userId,
      projectId,
      title: input.title,
      description: input.description,
      targetDate: toDate(input.targetDate),
      status: input.status,
      completedAt: input.status === "COMPLETED" ? new Date() : null,
    },
  });
}

export async function updateMilestone(
  userId: string,
  projectId: string,
  milestoneId: string,
  input: UpdateMilestoneInput,
) {
  await findOwnedProject(prisma, userId, projectId, true);
  const current = await prisma.projectMilestone.findFirst({
    where: { userId, projectId, id: milestoneId },
    select: { id: true, status: true },
  });
  if (!current) throw milestoneNotFound();
  const status = input.status ?? current.status;
  const updated = await prisma.projectMilestone.updateMany({
    where: { userId, projectId, id: milestoneId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.targetDate !== undefined ? { targetDate: toDate(input.targetDate) } : {}),
      ...(input.status !== undefined
        ? { status, completedAt: status === "COMPLETED" ? new Date() : null }
        : {}),
    },
  });
  if (updated.count !== 1) throw milestoneNotFound();
  return prisma.projectMilestone.findFirstOrThrow({
    where: { userId, projectId, id: milestoneId },
  });
}

export async function deleteMilestone(
  userId: string,
  projectId: string,
  milestoneId: string,
): Promise<void> {
  await findOwnedProject(prisma, userId, projectId, true);
  const deleted = await prisma.projectMilestone.deleteMany({
    where: { userId, projectId, id: milestoneId },
  });
  if (deleted.count !== 1) throw milestoneNotFound();
}

async function validateResourceReference(
  db: ProjectDb,
  userId: string,
  input: {
    type: "URL" | "KNOWLEDGE_ENTRY" | "NOTE" | "OTHER";
    knowledgeEntryId?: string | null;
    noteId?: string | null;
  },
) {
  if (input.type === "KNOWLEDGE_ENTRY") {
    if (!input.knowledgeEntryId) throw resourceReferenceNotFound();
    const entry = await db.knowledgeEntry.findFirst({
      where: { userId, id: input.knowledgeEntryId, archivedAt: null },
      select: { id: true },
    });
    if (!entry) throw resourceReferenceNotFound();
  }
  if (input.type === "NOTE") {
    if (!input.noteId) throw resourceReferenceNotFound();
    const note = await db.note.findFirst({
      where: {
        userId,
        id: input.noteId,
        archivedAt: null,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!note) throw resourceReferenceNotFound();
  }
}

function resourceData(
  userId: string,
  projectId: string,
  input: {
    title: string;
    type: "URL" | "KNOWLEDGE_ENTRY" | "NOTE" | "OTHER";
    url?: string | null;
    reference?: string | null;
    knowledgeEntryId?: string | null;
    noteId?: string | null;
  },
) {
  return {
    userId,
    projectId,
    title: input.title,
    type: input.type,
    url: input.type === "URL" ? input.url : null,
    reference: input.type === "OTHER" ? input.reference : null,
    knowledgeEntryId: input.type === "KNOWLEDGE_ENTRY" ? input.knowledgeEntryId : null,
    noteId: input.type === "NOTE" ? input.noteId : null,
  };
}

export async function createResource(
  userId: string,
  projectId: string,
  input: CreateResourceInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedProject(tx, userId, projectId, true);
        await validateResourceReference(tx, userId, input);
        return tx.projectResource.create({
          data: resourceData(userId, projectId, input),
          include: {
            knowledgeEntry: { select: { id: true, title: true } },
            note: { select: { id: true, title: true } },
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    translateConstraint(error);
  }
}

export async function updateResource(
  userId: string,
  projectId: string,
  resourceId: string,
  input: UpdateResourceInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedProject(tx, userId, projectId, true);
        const current = await tx.projectResource.findFirst({
          where: { userId, projectId, id: resourceId },
        });
        if (!current) throw resourceNotFound();
        const type = input.type ?? current.type;
        const payload = {
          title: input.title ?? current.title,
          type,
          url:
            type === current.type
              ? input.url !== undefined
                ? input.url
                : current.url
              : input.url,
          reference:
            type === current.type
              ? input.reference !== undefined
                ? input.reference
                : current.reference
              : input.reference,
          knowledgeEntryId:
            type === current.type
              ? input.knowledgeEntryId !== undefined
                ? input.knowledgeEntryId
                : current.knowledgeEntryId
              : input.knowledgeEntryId,
          noteId:
            type === current.type
              ? input.noteId !== undefined
                ? input.noteId
                : current.noteId
              : input.noteId,
        };
        if (!isValidResourcePayload(payload)) throw invalidResource();
        await validateResourceReference(tx, userId, payload);
        const updated = await tx.projectResource.updateMany({
          where: { userId, projectId, id: resourceId },
          data: resourceData(userId, projectId, payload),
        });
        if (updated.count !== 1) throw resourceNotFound();
        return tx.projectResource.findFirstOrThrow({
          where: { userId, projectId, id: resourceId },
          include: {
            knowledgeEntry: { select: { id: true, title: true } },
            note: { select: { id: true, title: true } },
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    translateConstraint(error);
  }
}

export async function deleteResource(
  userId: string,
  projectId: string,
  resourceId: string,
): Promise<void> {
  await findOwnedProject(prisma, userId, projectId, true);
  const deleted = await prisma.projectResource.deleteMany({
    where: { userId, projectId, id: resourceId },
  });
  if (deleted.count !== 1) throw resourceNotFound();
}

export async function searchProjectReferences(
  userId: string,
  query: SearchProjectReferencesQuery,
) {
  const [knowledgeEntries, notes] = await Promise.all([
    prisma.knowledgeEntry.findMany({
      where: {
        userId,
        archivedAt: null,
        OR: [
          { title: { contains: query.q, mode: "insensitive" } },
          { summary: { contains: query.q, mode: "insensitive" } },
        ],
      },
      select: { id: true, title: true, updatedAt: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 20,
    }),
    prisma.note.findMany({
      where: {
        userId,
        archivedAt: null,
        deletedAt: null,
        OR: [
          { title: { contains: query.q, mode: "insensitive" } },
          { content: { contains: query.q, mode: "insensitive" } },
        ],
      },
      select: { id: true, title: true, updatedAt: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 20,
    }),
  ]);
  return {
    references: [
      ...knowledgeEntries.map((entry) => ({ ...entry, type: "KNOWLEDGE_ENTRY" as const })),
      ...notes.map((note) => ({ ...note, type: "NOTE" as const })),
    ].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()).slice(0, 30),
  };
}
