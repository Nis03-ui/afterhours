import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type { z } from "zod";
import type {
  createInterviewSessionSchema,
  interviewQuestionInputSchema,
  listInterviewQuestionsSchema,
  saveInterviewSubmissionSchema,
  submitInterviewSessionSchema,
} from "../schemas/coding-interviews.js";

export class InterviewError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type QuestionInput = z.infer<typeof interviewQuestionInputSchema>;
type ListInput = z.infer<typeof listInterviewQuestionsSchema>;
type CreateSession = z.infer<typeof createInterviewSessionSchema>;
type SaveSubmission = z.infer<typeof saveInterviewSubmissionSchema>;
type SubmitSession = z.infer<typeof submitInterviewSessionSchema>;

const DEFAULT_RUBRIC = [
  { name: "Correctness", description: "Produces correct results for normal and edge cases.", maxScore: 20 },
  { name: "Algorithmic complexity", description: "Uses an appropriate time and space complexity.", maxScore: 20 },
  { name: "Code quality", description: "Code is clear, maintainable, and idiomatic.", maxScore: 20 },
  { name: "Edge cases", description: "Identifies and handles boundary and invalid cases.", maxScore: 15 },
  { name: "Design decisions", description: "Justifies data structures and architectural trade-offs.", maxScore: 15 },
  { name: "Explanation", description: "Communicates the approach and reasoning clearly.", maxScore: 10 },
];

function presentQuestion(question: {
  referenceSolution?: string;
  examples: Prisma.JsonValue;
  rubric: Prisma.JsonValue;
  [key: string]: unknown;
}, includeReference = false) {
  const { referenceSolution, ...rest } = question;
  return includeReference ? question : { ...rest, referenceSolution: undefined };
}

export async function listInterviewQuestions(userId: string, input: ListInput) {
  const archived = input.archived ?? false;
  const where: Prisma.InterviewQuestionWhereInput = {
    userId,
    archivedAt: archived ? { not: null } : null,
    ...(input.category ? { category: input.category } : {}),
    ...(input.topic ? { topic: { contains: input.topic, mode: "insensitive" } } : {}),
    ...(input.difficulty ? { difficulty: input.difficulty } : {}),
    ...(input.q ? {
      OR: [
        { title: { contains: input.q, mode: "insensitive" } },
        { description: { contains: input.q, mode: "insensitive" } },
        { topic: { contains: input.q, mode: "insensitive" } },
      ],
    } : {}),
  };
  const [questions, total] = await prisma.$transaction([
    prisma.interviewQuestion.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.interviewQuestion.count({ where }),
  ]);
  return {
    questions: questions.map((question) => presentQuestion(question)),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

export async function createInterviewQuestion(userId: string, input: QuestionInput) {
  const question = await prisma.interviewQuestion.create({
    data: {
      userId,
      ...input,
      rubric: (input.rubric.length ? input.rubric : DEFAULT_RUBRIC) as unknown as Prisma.InputJsonValue,
      examples: input.examples as unknown as Prisma.InputJsonValue,
      expectedConcepts: input.expectedConcepts,
    },
  });
  return presentQuestion(question);
}

export async function getInterviewQuestion(userId: string, questionId: string) {
  const question = await prisma.interviewQuestion.findFirst({ where: { userId, id: questionId } });
  if (!question) throw new InterviewError(404, "INTERVIEW_QUESTION_NOT_FOUND", "Interview question not found.");
  return presentQuestion(question);
}

export async function updateInterviewQuestion(userId: string, questionId: string, input: Partial<QuestionInput>) {
  const existing = await prisma.interviewQuestion.findFirst({ where: { userId, id: questionId } });
  if (!existing) throw new InterviewError(404, "INTERVIEW_QUESTION_NOT_FOUND", "Interview question not found.");
  if (existing.archivedAt) throw new InterviewError(409, "INTERVIEW_QUESTION_ARCHIVED", "Restore the question before editing.");
  const question = await prisma.interviewQuestion.update({
    where: { userId_id: { userId, id: questionId } },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.topic !== undefined ? { topic: input.topic } : {}),
      ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
      ...(input.constraints !== undefined ? { constraints: input.constraints } : {}),
      ...(input.inputDescription !== undefined ? { inputDescription: input.inputDescription } : {}),
      ...(input.outputDescription !== undefined ? { outputDescription: input.outputDescription } : {}),
      ...(input.starterCode !== undefined ? { starterCode: input.starterCode } : {}),
      ...(input.language !== undefined ? { language: input.language } : {}),
      ...(input.expectedConcepts !== undefined ? { expectedConcepts: input.expectedConcepts } : {}),
      ...(input.referenceSolution !== undefined ? { referenceSolution: input.referenceSolution } : {}),
      ...(input.examples ? { examples: input.examples as unknown as Prisma.InputJsonValue } : {}),
      ...(input.rubric ? { rubric: (input.rubric.length ? input.rubric : DEFAULT_RUBRIC) as unknown as Prisma.InputJsonValue } : {}),
    },
  });
  return presentQuestion(question);
}

export async function setInterviewQuestionArchived(
  userId: string,
  questionId: string,
  archived: boolean,
) {
  const existing = await prisma.interviewQuestion.findFirst({ where: { userId, id: questionId } });
  if (!existing) throw new InterviewError(404, "INTERVIEW_QUESTION_NOT_FOUND", "Interview question not found.");
  const question = await prisma.interviewQuestion.update({
    where: { userId_id: { userId, id: questionId } },
    data: { archivedAt: archived ? new Date() : null },
  });
  return presentQuestion(question);
}

function snapshotQuestion(question: Awaited<ReturnType<typeof prisma.interviewQuestion.findFirst>>) {
  if (!question) throw new InterviewError(404, "INTERVIEW_QUESTION_NOT_FOUND", "Interview question not found.");
  return {
    id: question.id,
    title: question.title,
    description: question.description,
    category: question.category,
    topic: question.topic,
    difficulty: question.difficulty,
    constraints: question.constraints,
    examples: question.examples,
    inputDescription: question.inputDescription,
    outputDescription: question.outputDescription,
    starterCode: question.starterCode,
    language: question.language,
    expectedConcepts: question.expectedConcepts,
    rubric: question.rubric,
    referenceSolution: question.referenceSolution,
  };
}

export async function createInterviewSession(userId: string, input: CreateSession) {
  return prisma.$transaction(async (tx) => {
    const questions = [];
    for (const questionId of input.questionIds) {
      const question = await tx.interviewQuestion.findFirst({ where: { userId, id: questionId } });
      if (!question) throw new InterviewError(404, "INTERVIEW_QUESTION_NOT_FOUND", "An interview question is unavailable.");
      if (question.archivedAt) throw new InterviewError(409, "INTERVIEW_QUESTION_ARCHIVED", "Archived questions cannot be added.");
      questions.push(question);
    }
    const now = new Date();
    const snapshotQuestions = questions.map((question, position) => ({ position, ...snapshotQuestion(question) }));
    const snapshot = {
      title: input.title,
      difficulty: input.difficulty,
      durationMinutes: input.durationMinutes,
      questions: snapshotQuestions,
    } satisfies Prisma.JsonObject;
    const session = await tx.interviewSession.create({
      data: {
        userId,
        title: input.title,
        difficulty: input.difficulty,
        durationMinutes: input.durationMinutes,
        status: "IN_PROGRESS",
        snapshot,
        startedAt: now,
        deadlineAt: new Date(now.getTime() + input.durationMinutes * 60_000),
      },
    });
    await Promise.all(snapshotQuestions.map((question) => tx.interviewSessionQuestion.create({
      data: {
        userId,
        sessionId: session.id,
        questionId: question.id,
        position: question.position,
        questionSnapshot: question as unknown as Prisma.InputJsonValue,
        language: question.language,
        code: question.starterCode,
      },
    })));
    return presentInterviewSession(await tx.interviewSession.findFirstOrThrow({
      where: { userId, id: session.id },
      include: { submissions: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    }), false);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

function stripReference(snapshot: Prisma.JsonValue, submitted: boolean) {
  if (submitted || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return snapshot;

  const stripQuestionReference = (question: Prisma.JsonValue): Prisma.JsonValue => {
    if (!question || typeof question !== "object" || Array.isArray(question)) return question;
    const { referenceSolution: _reference, ...visibleQuestion } = question;
    return visibleQuestion;
  };

  if ("questions" in snapshot && Array.isArray(snapshot.questions)) {
    return {
      ...snapshot,
      questions: snapshot.questions.map(stripQuestionReference),
    };
  }
  return stripQuestionReference(snapshot);
}

function presentInterviewSession(session: {
  id: string; userId: string; title: string; difficulty: string; durationMinutes: number;
  status: string; snapshot: Prisma.JsonValue; startedAt: Date; deadlineAt: Date;
  submittedAt: Date | null; score: Prisma.Decimal | null; totalScore: Prisma.Decimal;
  improvementNotes: string; submissions?: Array<{
    id: string; questionId: string; position: number; questionSnapshot: Prisma.JsonValue;
    status: string; explanation: string; approach: string; code: string; language: string;
    timeComplexity: string; spaceComplexity: string; systemDesignNotes: string;
    testCases: Prisma.JsonValue; externalResults: Prisma.JsonValue; selfAssessment: Prisma.JsonValue;
    criterionScores: Prisma.JsonValue; feedback: string; improvementNotes: string;
    score: Prisma.Decimal | null; submittedAt: Date | null; updatedAt: Date;
  }>;
}, includeReference: boolean) {
  const submitted = includeReference;
  return {
    id: session.id,
    userId: session.userId,
    title: session.title,
    difficulty: session.difficulty,
    durationMinutes: session.durationMinutes,
    status: session.status,
    snapshot: stripReference(session.snapshot, submitted),
    startedAt: session.startedAt,
    deadlineAt: session.deadlineAt,
    submittedAt: session.submittedAt,
    score: session.score ? session.score.toNumber() : null,
    totalScore: session.totalScore.toNumber(),
    improvementNotes: session.improvementNotes,
    submissions: (session.submissions ?? []).map((submission) => ({
      ...submission,
      questionSnapshot: stripReference(submission.questionSnapshot, submitted),
      score: submission.score ? submission.score.toNumber() : null,
      testCases: submission.testCases,
      externalResults: submission.externalResults,
      selfAssessment: submission.selfAssessment,
      criterionScores: submission.criterionScores,
    })),
  };
}

async function findOwnedSession(userId: string, sessionId: string) {
  const session = await prisma.interviewSession.findFirst({
    where: { userId, id: sessionId },
    include: { submissions: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
  });
  if (!session) throw new InterviewError(404, "INTERVIEW_SESSION_NOT_FOUND", "Interview session not found.");
  return session;
}

export async function getInterviewSession(userId: string, sessionId: string) {
  let session = await findOwnedSession(userId, sessionId);
  if (session.status === "IN_PROGRESS" && session.deadlineAt.getTime() <= Date.now()) {
    session = await prisma.interviewSession.update({
      where: { userId_id: { userId, id: sessionId } },
      data: { status: "EXPIRED" },
      include: { submissions: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
  }
  return presentInterviewSession(session, session.status === "SUBMITTED");
}

export async function listInterviewSessions(userId: string, input: { status?: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED"; category?: string; difficulty?: string }) {
  const sessions = await prisma.interviewSession.findMany({
    where: {
      userId,
      ...(input.status ? { status: input.status } : {}),
      ...(input.difficulty ? { difficulty: input.difficulty as "EASY" | "MEDIUM" | "HARD" } : {}),
    },
    include: { submissions: true },
    orderBy: [{ startedAt: "desc" }, { id: "asc" }],
  });
  return sessions.map((session) => ({
    id: session.id,
    title: session.title,
    status: session.status,
    difficulty: session.difficulty,
    durationMinutes: session.durationMinutes,
    startedAt: session.startedAt,
    submittedAt: session.submittedAt,
    score: session.score ? session.score.toNumber() : null,
    totalScore: session.totalScore.toNumber(),
  }));
}

export async function saveInterviewSubmission(userId: string, sessionId: string, input: SaveSubmission) {
  const session = await findOwnedSession(userId, sessionId);
  if (session.status !== "IN_PROGRESS") throw new InterviewError(409, "INTERVIEW_SESSION_NOT_EDITABLE", "This session can no longer be changed.");
  if (session.deadlineAt.getTime() <= Date.now()) throw new InterviewError(409, "INTERVIEW_SESSION_EXPIRED", "The session deadline has passed.");
  const submission = await prisma.interviewSessionQuestion.findFirst({
    where: { userId, sessionId, questionId: input.questionId },
  });
  if (!submission) throw new InterviewError(400, "INTERVIEW_QUESTION_NOT_IN_SESSION", "The question is not part of this session.");
  const updated = await prisma.interviewSessionQuestion.update({
    where: { userId_id: { userId, id: submission.id } },
    data: {
      ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
      ...(input.approach !== undefined ? { approach: input.approach } : {}),
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.language !== undefined ? { language: input.language } : {}),
      ...(input.timeComplexity !== undefined ? { timeComplexity: input.timeComplexity } : {}),
      ...(input.spaceComplexity !== undefined ? { spaceComplexity: input.spaceComplexity } : {}),
      ...(input.systemDesignNotes !== undefined ? { systemDesignNotes: input.systemDesignNotes } : {}),
      ...(input.testCases !== undefined ? { testCases: input.testCases as unknown as Prisma.InputJsonValue } : {}),
      ...(input.externalResults !== undefined ? { externalResults: input.externalResults as unknown as Prisma.InputJsonValue } : {}),
      ...(input.selfAssessment !== undefined ? { selfAssessment: input.selfAssessment as unknown as Prisma.InputJsonValue } : {}),
    },
  });
  return { submission: { ...updated, score: updated.score ? updated.score.toNumber() : null } };
}

export async function submitInterviewSession(userId: string, sessionId: string, input: SubmitSession) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.interviewSession.findFirst({
      where: { userId, id: sessionId },
      include: { submissions: true },
    });
    if (!session) throw new InterviewError(404, "INTERVIEW_SESSION_NOT_FOUND", "Interview session not found.");
    if (session.status === "SUBMITTED") throw new InterviewError(409, "INTERVIEW_SESSION_ALREADY_SUBMITTED", "This session is already submitted.");
    if (session.status !== "IN_PROGRESS") throw new InterviewError(409, "INTERVIEW_SESSION_NOT_EDITABLE", "This session can no longer be submitted.");
    if (session.deadlineAt.getTime() <= Date.now()) throw new InterviewError(409, "INTERVIEW_SESSION_EXPIRED", "The session deadline has passed.");

    let total = 0;
    for (const submission of session.submissions) {
      const evaluation = input.selfEvaluation?.find((item) => item.questionId === submission.questionId);
      const snapshot = submission.questionSnapshot as unknown as { rubric: Array<{ name: string; maxScore: number }> };
      const rubric = snapshot.rubric?.length ? snapshot.rubric : DEFAULT_RUBRIC;
      const criterionScores = (evaluation?.criterionScores ?? rubric.map((criterion) => ({
        name: criterion.name,
        score: 0,
        feedback: "",
      }))).map((score) => {
        const criterion = rubric.find((item) => item.name === score.name);
        const maxScore = criterion?.maxScore ?? 100;
        return { ...score, score: Math.min(score.score, maxScore), maxScore };
      });
      const questionScore = criterionScores.reduce((sum, item) => sum + item.score, 0);
      const questionMax = rubric.reduce((sum, item) => sum + item.maxScore, 0);
      const normalized = questionMax > 0 ? questionScore / questionMax * 100 : 0;
      total += normalized;
      await tx.interviewSessionQuestion.update({
        where: { userId_id: { userId, id: submission.id } },
        data: {
          status: "SUBMITTED",
          criterionScores: criterionScores as unknown as Prisma.InputJsonValue,
          feedback: evaluation?.feedback ?? "",
          improvementNotes: evaluation?.improvementNotes ?? "",
          score: new Prisma.Decimal(normalized.toFixed(2)),
          submittedAt: new Date(),
        },
      });
    }
    const sessionScore = session.submissions.length ? total / session.submissions.length : 0;
    const now = new Date();
    await tx.interviewSession.update({
      where: { userId_id: { userId, id: sessionId } },
      data: {
        status: "SUBMITTED",
        submittedAt: now,
        score: new Prisma.Decimal(sessionScore.toFixed(2)),
        improvementNotes: input.improvementNotes ?? "",
      },
    });
    return presentInterviewSession(await tx.interviewSession.findFirstOrThrow({
      where: { userId, id: sessionId },
      include: { submissions: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    }), true);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function getTopicProgress(userId: string) {
  const sessions = await prisma.interviewSession.findMany({
    where: { userId, status: "SUBMITTED", score: { not: null } },
    include: { submissions: true },
  });
  const topics = new Map<string, { scores: number[]; latest: number }>();
  for (const session of sessions) {
    for (const submission of session.submissions) {
      const snapshot = submission.questionSnapshot as unknown as { topic?: string };
      const topic = snapshot.topic ?? "General";
      const value = submission.score?.toNumber();
      if (value == null) continue;
      const entry = topics.get(topic) ?? { scores: [], latest: 0 };
      entry.scores.push(value);
      entry.latest = value;
      topics.set(topic, entry);
    }
  }
  return Array.from(topics.entries()).map(([topic, entry]) => ({
    topic,
    averageScore: entry.scores.reduce((sum, value) => sum + value, 0) / entry.scores.length,
    latestScore: entry.latest,
    evaluationCount: entry.scores.length,
  })).sort((a, b) => a.topic.localeCompare(b.topic));
}
