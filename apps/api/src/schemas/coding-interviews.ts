import { z } from "zod";

export const interviewIdSchema = z.string().uuid();

export const interviewCategorySchema = z.enum([
  "DATA_STRUCTURES_ALGORITHMS",
  "PYTHON",
  "C_SHARP",
  "MACHINE_LEARNING",
  "DEEP_LEARNING",
  "COMPUTER_VISION",
  "NLP",
  "RAG_LLM",
  "SYSTEM_DESIGN",
]);

export const interviewDifficultySchema = z.enum(["EASY", "MEDIUM", "HARD"]);

export const interviewQuestionInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().min(1).max(20_000),
  category: interviewCategorySchema,
  topic: z.string().trim().min(1).max(160),
  difficulty: interviewDifficultySchema,
  constraints: z.string().max(20_000).default(""),
  examples: z.array(z.record(z.string(), z.unknown())).max(20).default([]),
  inputDescription: z.string().max(20_000).default(""),
  outputDescription: z.string().max(20_000).default(""),
  starterCode: z.string().max(50_000).default(""),
  language: z.string().trim().min(1).max(40).default("typescript"),
  expectedConcepts: z.array(z.string().trim().min(1).max(160)).max(100).default([]),
  rubric: z.array(z.object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(2000),
    maxScore: z.number().min(0).max(100),
  })).max(20).default([]),
  referenceSolution: z.string().max(100_000).default(""),
});

export const listInterviewQuestionsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
  category: interviewCategorySchema.optional(),
  topic: z.string().trim().max(160).optional(),
  difficulty: interviewDifficultySchema.optional(),
  archived: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
});

export const archiveInterviewQuestionSchema = z.object({ archived: z.boolean() });

export const createInterviewSessionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  difficulty: interviewDifficultySchema,
  durationMinutes: z.number().int().min(1).max(1440),
  questionIds: z.array(interviewIdSchema).min(1).max(20),
});

export const saveInterviewSubmissionSchema = z.object({
  questionId: interviewIdSchema,
  explanation: z.string().max(20_000).optional(),
  approach: z.string().max(20_000).optional(),
  code: z.string().max(100_000).optional(),
  language: z.string().trim().min(1).max(40).optional(),
  timeComplexity: z.string().max(100).optional(),
  spaceComplexity: z.string().max(100).optional(),
  systemDesignNotes: z.string().max(20_000).optional(),
  testCases: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
  externalResults: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
  selfAssessment: z.array(z.object({
    criterion: z.string().max(100),
    score: z.number().min(0).max(100),
  })).max(20).optional(),
});

export const submitInterviewSessionSchema = z.object({
  selfEvaluation: z.array(z.object({
    questionId: interviewIdSchema,
    criterionScores: z.array(z.object({
      name: z.string().max(100),
      score: z.number().min(0).max(100),
      feedback: z.string().max(2000).default(""),
    })).max(20),
    feedback: z.string().max(20_000).default(""),
    improvementNotes: z.string().max(20_000).default(""),
  })).max(20).optional(),
  improvementNotes: z.string().max(20_000).optional(),
});
