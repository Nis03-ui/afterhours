import { z } from "zod";

const idSchema = z.uuid();
const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const limitSchema = z.coerce.number().int().min(1).max(100).default(20);
const marksSchema = z
  .number()
  .finite()
  .positive()
  .max(999_999.99)
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value)), {
    message: "Marks may have at most two decimal places.",
  });

const revisionFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20_000),
  subject: z.string().trim().min(1).max(160),
  courseCode: z.string().trim().max(100).nullable(),
  institution: z.string().trim().max(160).nullable(),
  academicYear: z.string().trim().max(40).nullable(),
  allowMultipleAttempts: z.boolean(),
  timeLimitMinutes: z.number().int().min(1).max(1440).nullable(),
};

export const createAssessmentSchema = z
  .object({
    title: revisionFields.title,
    description: revisionFields.description.default(""),
    subject: revisionFields.subject,
    courseCode: revisionFields.courseCode.default(null),
    institution: revisionFields.institution.default(null),
    academicYear: revisionFields.academicYear.default(null),
    allowMultipleAttempts: revisionFields.allowMultipleAttempts.default(true),
    timeLimitMinutes: revisionFields.timeLimitMinutes.default(null),
  })
  .strict();

export const updateAssessmentRevisionSchema = z
  .object({
    title: revisionFields.title.optional(),
    description: revisionFields.description.optional(),
    subject: revisionFields.subject.optional(),
    courseCode: revisionFields.courseCode.optional(),
    institution: revisionFields.institution.optional(),
    academicYear: revisionFields.academicYear.optional(),
    allowMultipleAttempts: revisionFields.allowMultipleAttempts.optional(),
    timeLimitMinutes: revisionFields.timeLimitMinutes.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const listAssessmentsQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    q: z.string().trim().min(1).max(200).optional(),
    subject: z.string().trim().min(1).max(160).optional(),
    archived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  })
  .strict();

export const evaluationIdSchema = idSchema;

export const cloneRevisionSchema = z
  .object({ sourceRevisionId: idSchema })
  .strict();

const questionTypes = [
  "SHORT_ANSWER",
  "LONG_ANSWER",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "NUMERICAL",
] as const;
const difficulties = ["EASY", "MEDIUM", "HARD"] as const;

const questionFields = {
  prompt: z.string().trim().min(1).max(20_000),
  type: z.enum(questionTypes),
  maxMarks: marksSchema,
  difficulty: z.enum(difficulties),
  choices: z.array(z.string().trim().min(1).max(500)).max(12),
  correctAnswer: z.string().trim().max(20_000).nullable(),
  modelAnswer: z.string().trim().max(20_000).nullable(),
};

export const createQuestionSchema = z
  .object({
    prompt: questionFields.prompt,
    type: questionFields.type,
    maxMarks: questionFields.maxMarks,
    difficulty: questionFields.difficulty,
    choices: questionFields.choices.default([]),
    correctAnswer: questionFields.correctAnswer.default(null),
    modelAnswer: questionFields.modelAnswer.default(null),
  })
  .strict()
  .refine(isValidQuestionPayload, {
    message: "Multiple choice questions need 2–12 choices; other types do not use choices.",
  })
  .refine(isValidQuestionAnswers, {
    message: "Objective questions require a valid correct answer.",
  });

export const updateQuestionSchema = z
  .object({
    prompt: questionFields.prompt.optional(),
    type: questionFields.type.optional(),
    maxMarks: questionFields.maxMarks.optional(),
    difficulty: questionFields.difficulty.optional(),
    choices: questionFields.choices.optional(),
    correctAnswer: questionFields.correctAnswer.optional(),
    modelAnswer: questionFields.modelAnswer.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const reorderQuestionsSchema = z
  .object({
    questionIds: z.array(idSchema).min(1).max(100).refine(
      (questionIds) => new Set(questionIds).size === questionIds.length,
    ),
  })
  .strict();

export const createCriterionSchema = z
  .object({
    description: z.string().trim().min(1).max(2000),
    maxMarks: marksSchema,
  })
  .strict();

export const updateCriterionSchema = z
  .object({
    description: z.string().trim().min(1).max(2000).optional(),
    maxMarks: marksSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

const internalReferenceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("NOTE"), sourceId: idSchema }).strict(),
  z.object({ type: z.literal("KNOWLEDGE_ENTRY"), sourceId: idSchema }).strict(),
  z.object({ type: z.literal("UPLOADED_SOURCE"), sourceId: idSchema }).strict(),
]);

const externalReferenceSchema = z
  .object({
    type: z.literal("EXTERNAL"),
    title: z.string().trim().min(1).max(200),
    url: z
      .string()
      .trim()
      .max(2048)
      .url()
      .refine((value) => ["http:", "https:"].includes(new URL(value).protocol)),
  })
  .strict();

export const createReferenceSchema = z.discriminatedUnion("type", [
  internalReferenceSchema.options[0],
  internalReferenceSchema.options[1],
  internalReferenceSchema.options[2],
  externalReferenceSchema,
]);

export const searchEvaluationReferencesQuerySchema = z
  .object({ q: z.string().trim().min(1).max(100) })
  .strict();

export const archiveAssessmentSchema = z
  .object({ archived: z.boolean() })
  .strict();

export const startAttemptSchema = z
  .object({ revisionId: idSchema })
  .strict();

export const saveAttemptAnswersSchema = z
  .object({
    answers: z.array(z.object({
      questionId: idSchema,
      answerText: z.string().trim().max(20_000).nullable().optional(),
      selectedChoices: z.array(z.string().trim().min(1).max(500)).max(12).optional(),
    }).strict()).max(100),
  })
  .strict();

export const submitAttemptSchema = z
  .object({}).strict();

export const gradeAttemptAnswerSchema = z
  .object({
    awardedMarks: z.number().finite().min(0).max(999_999.99),
    feedback: z.string().trim().max(20_000).default(""),
    criterionGrades: z.array(z.object({
      criterionId: idSchema,
      awardedMarks: z.number().finite().min(0).max(999_999.99),
      feedback: z.string().trim().max(20_000).default(""),
    }).strict()).max(30).optional(),
  })
  .strict();

export const sourceIdSchema = idSchema;

export const listEvaluationSourcesQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    q: z.string().trim().min(1).max(200).optional(),
    archived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    extractionStatus: z.enum(["PENDING", "PROCESSING", "COMPLETED", "FAILED"]).optional(),
  })
  .strict();

export const updateEvaluationSourceSchema = z
  .object({ displayName: z.string().trim().min(1).max(200) })
  .strict();

export const archiveEvaluationSourceSchema = z
  .object({ archived: z.boolean() })
  .strict();

export function isValidQuestionPayload(value: {
  type?: (typeof questionTypes)[number];
  choices?: string[];
}): boolean {
  const choices = value.choices ?? [];
  if (new Set(choices.map((choice) => choice.toLowerCase())).size !== choices.length) {
    return false;
  }
  return value.type === "MULTIPLE_CHOICE"
    ? choices.length >= 2 && choices.length <= 12
    : choices.length === 0;
}

export function isValidQuestionAnswers(value: {
  type?: (typeof questionTypes)[number];
  choices?: string[];
  correctAnswer?: string | null;
}): boolean {
  if (value.type === "MULTIPLE_CHOICE") {
    return Boolean(value.correctAnswer && value.choices?.includes(value.correctAnswer));
  }
  if (value.type === "TRUE_FALSE") {
    return value.correctAnswer === "TRUE" || value.correctAnswer === "FALSE";
  }
  if (value.type === "NUMERICAL") {
    if (value.correctAnswer === null) return false;
    return Number.isFinite(Number(value.correctAnswer));
  }
  return value.correctAnswer === null || value.correctAnswer === undefined;
}

export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentRevisionInput = z.infer<typeof updateAssessmentRevisionSchema>;
export type ListAssessmentsQuery = z.infer<typeof listAssessmentsQuerySchema>;
export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;
export type CreateCriterionInput = z.infer<typeof createCriterionSchema>;
export type UpdateCriterionInput = z.infer<typeof updateCriterionSchema>;
export type CreateReferenceInput = z.infer<typeof createReferenceSchema>;
export type SearchEvaluationReferencesQuery = z.infer<typeof searchEvaluationReferencesQuerySchema>;
