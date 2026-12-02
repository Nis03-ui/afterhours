import { z } from "zod";

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const limitSchema = z.coerce.number().int().min(1).max(100).default(20);
const knowledgeIdSchema = z.uuid();

function uniqueStrings(maxLength: number, maxItems: number) {
  return z
    .array(z.string().trim().min(1).max(maxLength))
    .max(maxItems)
    .transform((values) => {
      const unique = new Map<string, string>();
      for (const value of values) {
        const key = value.toLowerCase();
        if (!unique.has(key)) unique.set(key, value);
      }
      return [...unique.values()];
    });
}

const sourceSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  url: z
    .string()
    .trim()
    .max(2048)
    .url()
    .refine((value) => ["http:", "https:"].includes(new URL(value).protocol))
    .transform((value) => new URL(value).toString()),
}).strict();

const noteReferencesSchema = z
  .array(knowledgeIdSchema)
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length);

export const knowledgeIdParamSchema = knowledgeIdSchema;

export const createKnowledgeTopicSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    parentId: knowledgeIdSchema.nullable().optional(),
  })
  .strict();

export const updateKnowledgeTopicSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    parentId: knowledgeIdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const createKnowledgeEntrySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    content: z.string().max(500_000),
    summary: z.string().trim().max(2000).default(""),
    keyConcepts: uniqueStrings(80, 30).default([]),
    topicId: knowledgeIdSchema.nullable().default(null),
    tags: uniqueStrings(50, 30).default([]),
    sources: z.array(sourceSchema).max(20).default([]),
    referenceNoteIds: noteReferencesSchema.default([]),
  })
  .strict();

export const updateKnowledgeEntrySchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    content: z.string().max(500_000).optional(),
    summary: z.string().trim().max(2000).optional(),
    keyConcepts: uniqueStrings(80, 30).optional(),
    topicId: knowledgeIdSchema.nullable().optional(),
    tags: uniqueStrings(50, 30).optional(),
    sources: z.array(sourceSchema).max(20).optional(),
    referenceNoteIds: noteReferencesSchema.optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const listKnowledgeEntriesQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    q: z.string().trim().min(1).max(200).optional(),
    topicId: knowledgeIdSchema.optional(),
    tag: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .transform((value) => value.toLowerCase())
      .optional(),
    archived: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .default(false),
  })
  .strict();

export const searchKnowledgeReferencesQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100),
  })
  .strict();

export type CreateKnowledgeTopicInput = z.infer<
  typeof createKnowledgeTopicSchema
>;
export type UpdateKnowledgeTopicInput = z.infer<
  typeof updateKnowledgeTopicSchema
>;
export type CreateKnowledgeEntryInput = z.infer<
  typeof createKnowledgeEntrySchema
>;
export type UpdateKnowledgeEntryInput = z.infer<
  typeof updateKnowledgeEntrySchema
>;
export type ListKnowledgeEntriesQuery = z.infer<
  typeof listKnowledgeEntriesQuerySchema
>;
export type SearchKnowledgeReferencesQuery = z.infer<
  typeof searchKnowledgeReferencesQuerySchema
>;
