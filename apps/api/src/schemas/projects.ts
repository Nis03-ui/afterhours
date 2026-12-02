import { z } from "zod";

const idSchema = z.uuid();
const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const limitSchema = z.coerce.number().int().min(1).max(100).default(20);
const dateSchema = z.iso.date().nullable();

export const projectStatuses = [
  "PLANNED",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
] as const;
export const projectPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const taskStatuses = ["TODO", "IN_PROGRESS", "COMPLETED"] as const;
export const milestoneStatuses = ["PLANNED", "COMPLETED"] as const;
export const resourceTypes = ["URL", "KNOWLEDGE_ENTRY", "NOTE", "OTHER"] as const;

const projectFields = {
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(20_000),
  objective: z.string().trim().max(20_000),
  status: z.enum(projectStatuses),
  priority: z.enum(projectPriorities),
  startDate: dateSchema,
  targetDate: dateSchema,
};

function validDateRange(value: { startDate?: string | null; targetDate?: string | null }) {
  return !value.startDate || !value.targetDate || value.startDate <= value.targetDate;
}

export const createProjectSchema = z
  .object({
    name: projectFields.name,
    description: projectFields.description.default(""),
    objective: projectFields.objective.default(""),
    status: projectFields.status.default("PLANNED"),
    priority: projectFields.priority.default("NORMAL"),
    startDate: dateSchema.default(null),
    targetDate: dateSchema.default(null),
  })
  .strict()
  .refine(validDateRange, { message: "Start date must be on or before target date." });

export const updateProjectSchema = z
  .object({
    name: projectFields.name.optional(),
    description: projectFields.description.optional(),
    objective: projectFields.objective.optional(),
    status: projectFields.status.optional(),
    priority: projectFields.priority.optional(),
    startDate: dateSchema.optional(),
    targetDate: dateSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0)
  .refine(validDateRange, { message: "Start date must be on or before target date." });

export const listProjectsQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    q: z.string().trim().min(1).max(200).optional(),
    status: z.enum(projectStatuses).optional(),
    priority: z.enum(projectPriorities).optional(),
    sort: z.enum(["updatedAt", "createdAt", "name", "targetDate", "priority"]).default("updatedAt"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const projectIdSchema = idSchema;

const taskFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20_000),
  status: z.enum(taskStatuses),
  priority: z.enum(projectPriorities),
  dueDate: dateSchema,
  position: z.number().int().min(0).max(1_000_000),
  parentTaskId: idSchema.nullable(),
};

export const createTaskSchema = z
  .object({
    title: taskFields.title,
    description: taskFields.description.default(""),
    status: taskFields.status.default("TODO"),
    priority: taskFields.priority.default("NORMAL"),
    dueDate: dateSchema.default(null),
    position: taskFields.position.default(0),
    parentTaskId: taskFields.parentTaskId.default(null),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: taskFields.title.optional(),
    description: taskFields.description.optional(),
    status: taskFields.status.optional(),
    priority: taskFields.priority.optional(),
    dueDate: dateSchema.optional(),
    position: taskFields.position.optional(),
    parentTaskId: taskFields.parentTaskId.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const createMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(20_000).default(""),
    targetDate: dateSchema.default(null),
    status: z.enum(milestoneStatuses).default("PLANNED"),
  })
  .strict();

export const updateMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(20_000).optional(),
    targetDate: dateSchema.optional(),
    status: z.enum(milestoneStatuses).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

const resourceShape = {
  title: z.string().trim().min(1).max(200),
  type: z.enum(resourceTypes),
  url: z.string().trim().max(2048).url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol)).optional(),
  reference: z.string().trim().min(1).max(1000).optional(),
  knowledgeEntryId: idSchema.optional(),
  noteId: idSchema.optional(),
};

export const createResourceSchema = z
  .object(resourceShape)
  .strict()
  .refine(isValidResourcePayload, { message: "Resource fields must match its type." });

export const updateResourceSchema = z
  .object({
    title: resourceShape.title.optional(),
    type: resourceShape.type.optional(),
    url: resourceShape.url.nullable().optional(),
    reference: resourceShape.reference.nullable().optional(),
    knowledgeEntryId: idSchema.nullable().optional(),
    noteId: idSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const searchProjectReferencesQuerySchema = z
  .object({ q: z.string().trim().min(1).max(100) })
  .strict();

export function isValidResourcePayload(value: {
  type?: (typeof resourceTypes)[number];
  url?: string | null;
  reference?: string | null;
  knowledgeEntryId?: string | null;
  noteId?: string | null;
}): boolean {
  const fields = [value.url, value.reference, value.knowledgeEntryId, value.noteId];
  switch (value.type) {
    case "URL":
      return Boolean(value.url) && fields.slice(1).every((field) => field == null);
    case "OTHER":
      return Boolean(value.reference) && fields.filter((_field, index) => index !== 1).every((field) => field == null);
    case "KNOWLEDGE_ENTRY":
      return Boolean(value.knowledgeEntryId) && fields.filter((_field, index) => index !== 2).every((field) => field == null);
    case "NOTE":
      return Boolean(value.noteId) && fields.slice(0, 3).every((field) => field == null);
    default:
      return false;
  }
}

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type UpdateResourceInput = z.infer<typeof updateResourceSchema>;
export type SearchProjectReferencesQuery = z.infer<typeof searchProjectReferencesQuerySchema>;
