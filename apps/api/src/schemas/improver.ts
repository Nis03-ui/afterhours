import { z } from "zod";

export const improverIdSchema = z.string().uuid();

export const improverDimensionSchema = z.enum([
  "CORRECTNESS",
  "CLARITY",
  "STRUCTURE",
  "TECHNICAL_DEPTH",
  "MATHEMATICAL_REASONING",
  "CODE_QUALITY",
  "COMPLETENESS",
]);

export const improverSourceTypeSchema = z.enum([
  "NOTE",
  "MATHEMATICS_NOTE",
  "KNOWLEDGE_ENTRY",
  "PROJECT",
  "EVALUATION_ANSWER",
  "INTERVIEW_SUBMISSION",
  "PASTED_TEXT",
]);

const sourceIdSelection = z.object({
  type: improverSourceTypeSchema.exclude(["PASTED_TEXT"]),
  sourceId: improverIdSchema,
});

const pastedTextSelection = z.object({
  type: z.literal("PASTED_TEXT"),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(30_000),
});

export const improverSourceSelectionSchema = z.discriminatedUnion("type", [
  sourceIdSelection,
  pastedTextSelection,
]);

export const createImproverReviewSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  dimensions: z.array(improverDimensionSchema).min(1).max(7),
  sources: z.array(improverSourceSelectionSchema).min(1).max(10),
}).superRefine((value, context) => {
  if (new Set(value.dimensions).size !== value.dimensions.length) {
    context.addIssue({ code: "custom", path: ["dimensions"], message: "Dimensions must be unique." });
  }
  const keys = value.sources.map((source) =>
    source.type === "PASTED_TEXT" ? "PASTED_TEXT" : `${source.type}:${source.sourceId}`,
  );
  if (new Set(keys).size !== keys.length) {
    context.addIssue({ code: "custom", path: ["sources"], message: "Selected sources must be unique." });
  }
  if (value.sources.filter((source) => source.type === "PASTED_TEXT").length > 1) {
    context.addIssue({ code: "custom", path: ["sources"], message: "Paste one text source per review." });
  }
});

export const listImproverSourcesSchema = z.object({
  type: improverSourceTypeSchema.exclude(["PASTED_TEXT"]),
  q: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listImproverReviewsSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["READY", "GENERATING", "COMPLETED", "FAILED"]).optional(),
  findingStatus: z.enum(["OPEN", "ACCEPTED", "REJECTED", "RESOLVED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listImproverFindingsSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["OPEN", "ACCEPTED", "REJECTED", "RESOLVED"]).optional(),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  dimension: improverDimensionSchema.optional(),
  reviewId: improverIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createManualFindingSchema = z.object({
  sourceSnapshotId: improverIdSchema,
  dimension: improverDimensionSchema,
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  title: z.string().trim().min(1).max(200),
  evidence: z.string().trim().min(1).max(10_000),
  explanation: z.string().trim().min(1).max(10_000),
  suggestion: z.string().trim().min(1).max(10_000),
});

export const updateImproverFindingSchema = z.object({
  status: z.enum(["OPEN", "ACCEPTED", "REJECTED", "RESOLVED"]),
});

export const addImproverFindingNoteSchema = z.object({
  note: z.string().trim().min(1).max(10_000),
});

export const providerFindingsSchema = z.object({
  findings: z.array(z.object({
    sourceSnapshotId: improverIdSchema,
    dimension: improverDimensionSchema,
    severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    title: z.string().trim().min(1).max(200),
    evidence: z.string().trim().min(1).max(10_000),
    explanation: z.string().trim().min(1).max(10_000),
    suggestion: z.string().trim().min(1).max(10_000),
  }).strict()).max(50),
}).strict();

export type CreateImproverReviewInput = z.infer<typeof createImproverReviewSchema>;
export type ImproverSourceSelection = z.infer<typeof improverSourceSelectionSchema>;
export type ImproverDimension = z.infer<typeof improverDimensionSchema>;
export type CreateManualFindingInput = z.infer<typeof createManualFindingSchema>;
export type ListImproverSourcesInput = z.infer<typeof listImproverSourcesSchema>;
export type ListImproverReviewsInput = z.infer<typeof listImproverReviewsSchema>;
export type ListImproverFindingsInput = z.infer<typeof listImproverFindingsSchema>;
