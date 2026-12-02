import { z } from "zod";

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const limitSchema = z.coerce.number().int().min(1).max(100).default(20);

const folderNameSchema = z.string().trim().min(1).max(100);
const noteTitleSchema = z.string().trim().min(1).max(200);
const noteContentSchema = z.string().max(500_000);

export const notebookIdSchema = z.uuid();

export const createFolderSchema = z
  .object({
    name: folderNameSchema,
    parentId: notebookIdSchema.nullable().optional(),
  })
  .strict();

export const updateFolderSchema = z
  .object({
    name: folderNameSchema.optional(),
    parentId: notebookIdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const createNoteSchema = z
  .object({
    folderId: notebookIdSchema.nullable().optional(),
    title: noteTitleSchema,
    content: noteContentSchema,
  })
  .strict();

export const updateNoteSchema = z
  .object({
    folderId: notebookIdSchema.nullable().optional(),
    title: noteTitleSchema.optional(),
    content: noteContentSchema.optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const listNotesQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    folderId: notebookIdSchema.optional(),
    archived: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  })
  .strict();

export const searchNotesQuerySchema = z
  .object({
    q: z.string().max(100).trim().min(1),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export type CreateFolderInput = z.infer<typeof createFolderSchema>;
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
export type SearchNotesQuery = z.infer<typeof searchNotesQuerySchema>;
