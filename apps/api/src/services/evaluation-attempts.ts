import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type {
  gradeAttemptAnswerSchema,
  saveAttemptAnswersSchema,
  startAttemptSchema,
} from "../schemas/evaluations.js";
import type { z } from "zod";

export class EvaluationAttemptError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const notFound = () =>
  new EvaluationAttemptError(404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
const revisionUnavailable = () =>
  new EvaluationAttemptError(404, "ATTEMPT_REVISION_NOT_FOUND", "A published assessment revision was not found.");
const notInProgress = () =>
  new EvaluationAttemptError(409, "ATTEMPT_NOT_IN_PROGRESS", "This attempt can no longer be changed.");
const expired = () =>
  new EvaluationAttemptError(409, "ATTEMPT_EXPIRED", "The attempt deadline has passed.");
const invalidAnswer = (message: string) =>
  new EvaluationAttemptError(400, "INVALID_ATTEMPT_ANSWER", message);
const invalidMarks = () =>
  new EvaluationAttemptError(400, "INVALID_ATTEMPT_MARKS", "Awarded marks exceed the available marks or criteria.");

type SaveAnswers = z.infer<typeof saveAttemptAnswersSchema>;
type StartAttempt = z.infer<typeof startAttemptSchema>;
type GradeAnswer = z.infer<typeof gradeAttemptAnswerSchema>;

type SnapshotQuestion = {
  id: string;
  position: number;
  prompt: string;
  type: "SHORT_ANSWER" | "LONG_ANSWER" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "NUMERICAL";
  maxMarks: number;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  choices: string[];
  correctAnswer: string | null;
  modelAnswer: string | null;
  criteria: Array<{ id: string; position: number; description: string; maxMarks: number }>;
};

function asSnapshotNumber(value: Prisma.Decimal): number {
  return value.toNumber();
}

async function findOwnedAttempt(userId: string, attemptId: string) {
  const attempt = await prisma.evaluationAttempt.findFirst({
    where: { userId, id: attemptId },
    include: { answers: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
  });
  if (!attempt) throw notFound();
  return attempt;
}

async function expireIfNeeded(attempt: Awaited<ReturnType<typeof findOwnedAttempt>>) {
  if (
    attempt.status === "IN_PROGRESS" &&
    attempt.deadlineAt &&
    attempt.deadlineAt.getTime() <= Date.now()
  ) {
    await prisma.evaluationAttempt.update({
      where: { userId_id: { userId: attempt.userId, id: attempt.id } },
      data: { status: "EXPIRED", updatedAt: new Date() },
    });
    return { ...attempt, status: "EXPIRED" as const };
  }
  return attempt;
}

export async function startEvaluationAttempt(
  userId: string,
  assessmentId: string,
  input: StartAttempt,
) {
  return prisma.$transaction(async (tx) => {
    const assessment = await tx.evaluationAssessment.findFirst({
      where: { userId, id: assessmentId },
      select: { id: true, archivedAt: true },
    });
    if (!assessment) throw revisionUnavailable();
    if (assessment.archivedAt) {
      throw new EvaluationAttemptError(409, "ASSESSMENT_ARCHIVED", "Archived assessments cannot be attempted.");
    }

    const revision = await tx.evaluationAssessmentRevision.findFirst({
      where: { userId, assessmentId, id: input.revisionId, status: "PUBLISHED" },
      include: {
        questions: {
          orderBy: [{ position: "asc" }, { id: "asc" }],
          include: { criteria: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
        },
        references: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      },
    });
    if (!revision) throw revisionUnavailable();

    if (!revision.allowMultipleAttempts) {
      const existing = await tx.evaluationAttempt.count({
        where: { userId, assessmentId, revisionId: revision.id },
      });
      if (existing > 0) {
        throw new EvaluationAttemptError(409, "ATTEMPT_LIMIT_REACHED", "Multiple attempts are not allowed for this assessment.");
      }
    }

    const latest = await tx.evaluationAttempt.aggregate({
      where: { userId, assessmentId },
      _max: { attemptNumber: true },
    });
    const snapshotQuestions: SnapshotQuestion[] = revision.questions.map((question) => ({
      id: question.id,
      position: question.position,
      prompt: question.prompt,
      type: question.type,
      maxMarks: question.maxMarks.toNumber(),
      difficulty: question.difficulty,
      choices: question.choices,
      correctAnswer: question.correctAnswer,
      modelAnswer: question.modelAnswer,
      criteria: question.criteria.map((criterion) => ({
        id: criterion.id,
        position: criterion.position,
        description: criterion.description,
        maxMarks: criterion.maxMarks.toNumber(),
      })),
    }));
    const totalMarks = snapshotQuestions.reduce((sum, question) => sum + question.maxMarks, 0);
    const snapshot = {
      version: revision.version,
      title: revision.title,
      description: revision.description,
      subject: revision.subject,
      courseCode: revision.courseCode,
      institution: revision.institution,
      academicYear: revision.academicYear,
      totalMarks,
      questions: snapshotQuestions,
      references: revision.references.map((reference) => ({
        id: reference.id,
        type: reference.type,
        title: reference.title,
        url: reference.url,
      })),
    } satisfies Prisma.JsonObject;

    const now = new Date();
    const deadline = revision.timeLimitMinutes
      ? new Date(now.getTime() + revision.timeLimitMinutes * 60_000)
      : null;
    const attempt = await tx.evaluationAttempt.create({
      data: {
        userId,
        assessmentId,
        revisionId: revision.id,
        attemptNumber: (latest._max.attemptNumber ?? 0) + 1,
        status: "IN_PROGRESS",
        snapshot,
        snapshotRevisionVersion: revision.version,
        snapshotTitle: revision.title,
        snapshotSubject: revision.subject,
        snapshotTotalMarks: new Prisma.Decimal(totalMarks),
        allowMultipleAttempts: revision.allowMultipleAttempts,
        timeLimitMinutes: revision.timeLimitMinutes,
        startedAt: now,
        deadlineAt: deadline,
      },
      include: { answers: true },
    });
    return presentAttempt(attempt);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

function presentAttempt(attempt: {
  id: string;
  userId: string;
  assessmentId: string;
  revisionId: string;
  attemptNumber: number;
  status: string;
  snapshot: Prisma.JsonValue;
  snapshotRevisionVersion: number;
  snapshotTitle: string;
  snapshotSubject: string;
  snapshotTotalMarks: Prisma.Decimal;
  timeLimitMinutes: number | null;
  deadlineAt: Date | null;
  startedAt: Date;
  submittedAt: Date | null;
  gradedAt: Date | null;
  score: Prisma.Decimal | null;
  percentage: Prisma.Decimal | null;
  answers?: Array<{
    id: string;
    questionId: string;
    position: number;
    questionSnapshot: Prisma.JsonValue;
    answerText: string | null;
    selectedChoices: string[];
    gradingStatus: string;
    awardedMarks: Prisma.Decimal;
    feedback: string;
    criterionGrades: Prisma.JsonValue;
    gradedAt: Date | null;
    updatedAt: Date;
  }>;
}) {
  const hideAnswers = attempt.status === "IN_PROGRESS";
  const hideQuestionAnswers = (snapshot: Prisma.JsonValue): Prisma.JsonValue => {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return snapshot;
    const { correctAnswer: _correctAnswer, modelAnswer: _modelAnswer, ...visible } = snapshot;
    return visible;
  };
  const visibleSnapshot = hideAnswers &&
    attempt.snapshot &&
    typeof attempt.snapshot === "object" &&
    !Array.isArray(attempt.snapshot) &&
    "questions" in attempt.snapshot &&
    Array.isArray(attempt.snapshot.questions)
    ? {
        ...attempt.snapshot,
        questions: attempt.snapshot.questions.map(hideQuestionAnswers),
      }
    : attempt.snapshot;

  return {
    id: attempt.id,
    userId: attempt.userId,
    assessmentId: attempt.assessmentId,
    revisionId: attempt.revisionId,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    snapshot: visibleSnapshot,
    snapshotRevisionVersion: attempt.snapshotRevisionVersion,
    snapshotTitle: attempt.snapshotTitle,
    snapshotSubject: attempt.snapshotSubject,
    snapshotTotalMarks: asSnapshotNumber(attempt.snapshotTotalMarks),
    timeLimitMinutes: attempt.timeLimitMinutes,
    deadlineAt: attempt.deadlineAt,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    gradedAt: attempt.gradedAt,
    score: attempt.score ? asSnapshotNumber(attempt.score) : null,
    percentage: attempt.percentage ? asSnapshotNumber(attempt.percentage) : null,
    answers: (attempt.answers ?? []).map((answer) => ({
      ...answer,
      questionSnapshot: hideAnswers
        ? hideQuestionAnswers(answer.questionSnapshot)
        : answer.questionSnapshot,
      awardedMarks: asSnapshotNumber(answer.awardedMarks),
    })),
  };
}

export async function getEvaluationAttempt(userId: string, attemptId: string) {
  const attempt = await expireIfNeeded(await findOwnedAttempt(userId, attemptId));
  return presentAttempt(attempt);
}

function snapshotQuestions(attempt: { snapshot: Prisma.JsonValue }): SnapshotQuestion[] {
  if (!attempt.snapshot || typeof attempt.snapshot !== "object" || !("questions" in attempt.snapshot)) {
    throw invalidAnswer("The attempt snapshot is unavailable.");
  }
  return (attempt.snapshot as { questions: SnapshotQuestion[] }).questions;
}

function validateAnswer(question: SnapshotQuestion, input: {
  answerText?: string | null;
  selectedChoices?: string[];
}) {
  if (question.type === "MULTIPLE_CHOICE") {
    const choices = input.selectedChoices ?? [];
    if (choices.length > 1) throw invalidAnswer("Multiple choice answers require exactly one choice.");
    if (choices.length === 1 && choices[0] !== undefined &&
        !question.choices.includes(choices[0])) {
      throw invalidAnswer("The selected choice is not valid.");
    }
  } else if (question.type === "TRUE_FALSE") {
    if (input.answerText !== undefined && input.answerText !== null &&
        input.answerText !== "TRUE" && input.answerText !== "FALSE") {
      throw invalidAnswer("True/false answers must be TRUE or FALSE.");
    }
  } else if (question.type === "NUMERICAL") {
    if (input.answerText !== undefined && input.answerText !== null &&
        (!Number.isFinite(Number(input.answerText)) || input.answerText.trim() === "")) {
      throw invalidAnswer("Numerical answers must be valid numbers.");
    }
  }
  if ((input.answerText?.length ?? 0) > 20_000) {
    throw invalidAnswer("The answer is too long.");
  }
}

export async function saveEvaluationAttemptAnswers(
  userId: string,
  attemptId: string,
  input: SaveAnswers,
) {
  return prisma.$transaction(async (tx) => {
    let attempt = await tx.evaluationAttempt.findFirst({
      where: { userId, id: attemptId },
      include: { answers: true },
    });
    if (!attempt) throw notFound();
    if (
      attempt.status === "IN_PROGRESS" &&
      attempt.deadlineAt &&
      attempt.deadlineAt.getTime() <= Date.now()
    ) {
      await tx.evaluationAttempt.update({
        where: { userId_id: { userId, id: attemptId } },
        data: { status: "EXPIRED" },
      });
      throw expired();
    }
    if (attempt.status !== "IN_PROGRESS") throw notInProgress();

    const questions = snapshotQuestions(attempt);
    for (const answer of input.answers) {
      const question = questions.find((item) => item.id === answer.questionId);
      if (!question) throw invalidAnswer("The answer references a question outside this attempt.");
      validateAnswer(question, answer);
      await tx.evaluationAttemptAnswer.upsert({
        where: {
          userId_attemptId_questionId: {
            userId,
            attemptId,
            questionId: answer.questionId,
          },
        },
        create: {
          userId,
          attemptId,
          questionId: answer.questionId,
          position: question.position,
          questionSnapshot: question as unknown as Prisma.InputJsonValue,
          answerText: answer.answerText ?? null,
          selectedChoices: answer.selectedChoices ?? [],
        },
        update: {
          answerText: answer.answerText ?? null,
          selectedChoices: answer.selectedChoices ?? [],
        },
      });
    }
    const updated = await tx.evaluationAttempt.findFirstOrThrow({
      where: { userId, id: attemptId },
      include: { answers: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    return presentAttempt(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function submitEvaluationAttempt(userId: string, attemptId: string) {
  return prisma.$transaction(async (tx) => {
    let attempt = await tx.evaluationAttempt.findFirst({
      where: { userId, id: attemptId },
      include: { answers: true },
    });
    if (!attempt) throw notFound();
    if (
      attempt.status === "IN_PROGRESS" &&
      attempt.deadlineAt &&
      attempt.deadlineAt.getTime() <= Date.now()
    ) {
      await tx.evaluationAttempt.update({
        where: { userId_id: { userId, id: attemptId } },
        data: { status: "EXPIRED" },
      });
      throw expired();
    }
    if (attempt.status === "SUBMITTED" || attempt.status === "GRADED") {
      throw new EvaluationAttemptError(409, "ATTEMPT_ALREADY_SUBMITTED", "This attempt has already been submitted.");
    }
    if (attempt.status !== "IN_PROGRESS") throw notInProgress();

    const questions = snapshotQuestions(attempt);
    for (const question of questions) {
      const existing = attempt.answers.find((answer) => answer.questionId === question.id);
      const isObjective =
        question.type === "MULTIPLE_CHOICE" ||
        question.type === "TRUE_FALSE" ||
        question.type === "NUMERICAL";
      if (isObjective) {
        let correct = false;
        if (question.type === "MULTIPLE_CHOICE") {
          correct = (existing?.selectedChoices ?? []).length === 1 &&
            existing?.selectedChoices[0] === question.correctAnswer;
        } else if (question.type === "TRUE_FALSE") {
          correct = (existing?.answerText ?? "").trim().toUpperCase() === question.correctAnswer;
        } else {
          correct =
            existing?.answerText != null &&
            existing.answerText.trim() !== "" &&
            Number.isFinite(Number(existing.answerText)) &&
            Number(existing.answerText) === Number(question.correctAnswer);
        }
        const awarded = correct ? question.maxMarks : 0;
        const criterionGrades = question.criteria.map((criterion) => ({
          criterionId: criterion.id,
          description: criterion.description,
          maxMarks: criterion.maxMarks,
          awardedMarks: correct ? criterion.maxMarks : 0,
          feedback: correct ? "Correct" : "Incorrect",
        }));
        await tx.evaluationAttemptAnswer.upsert({
          where: {
            userId_attemptId_questionId: { userId, attemptId, questionId: question.id },
          },
          create: {
            userId,
            attemptId,
            questionId: question.id,
            position: question.position,
            questionSnapshot: question as unknown as Prisma.InputJsonValue,
            answerText: existing?.answerText ?? null,
            selectedChoices: existing?.selectedChoices ?? [],
            gradingStatus: "AUTO_GRADED",
            awardedMarks: new Prisma.Decimal(awarded),
            feedback: correct ? "Correct" : "Incorrect",
            criterionGrades: criterionGrades as unknown as Prisma.InputJsonValue,
            gradedAt: new Date(),
          },
          update: {
            gradingStatus: "AUTO_GRADED",
            awardedMarks: new Prisma.Decimal(awarded),
            feedback: correct ? "Correct" : "Incorrect",
            criterionGrades: criterionGrades as unknown as Prisma.InputJsonValue,
            gradedAt: new Date(),
          },
        });
      } else {
        await tx.evaluationAttemptAnswer.upsert({
          where: {
            userId_attemptId_questionId: { userId, attemptId, questionId: question.id },
          },
          create: {
            userId,
            attemptId,
            questionId: question.id,
            position: question.position,
            questionSnapshot: question as unknown as Prisma.InputJsonValue,
            answerText: existing?.answerText ?? null,
            selectedChoices: [],
            gradingStatus: "PENDING",
            awardedMarks: new Prisma.Decimal(0),
          },
          update: {},
        });
      }
    }

    const pending = await tx.evaluationAttemptAnswer.count({
      where: { userId, attemptId, gradingStatus: "PENDING" },
    });
    const answers = await tx.evaluationAttemptAnswer.findMany({
      where: { userId, attemptId },
      select: { awardedMarks: true },
    });
    const score = answers.reduce(
      (sum, answer) => sum.plus(answer.awardedMarks),
      new Prisma.Decimal(0),
    );
    const totalMarks = asSnapshotNumber(attempt.snapshotTotalMarks);
    const percentage = totalMarks > 0 ? score.toNumber() / totalMarks * 100 : 0;
    const now = new Date();
    await tx.evaluationAttempt.update({
      where: { userId_id: { userId, id: attemptId } },
      data: {
        status: pending === 0 ? "GRADED" : "SUBMITTED",
        submittedAt: now,
        score: pending === 0 ? score : null,
        percentage: pending === 0 ? new Prisma.Decimal(percentage.toFixed(2)) : null,
        gradedAt: pending === 0 ? now : null,
      },
    });
    const updated = await tx.evaluationAttempt.findFirstOrThrow({
      where: { userId, id: attemptId },
      include: { answers: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    return presentAttempt(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function gradeEvaluationAttemptAnswer(
  userId: string,
  attemptId: string,
  answerId: string,
  input: GradeAnswer,
) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.evaluationAttempt.findFirst({
      where: { userId, id: attemptId },
    });
    if (!attempt) throw notFound();
    if (attempt.status !== "SUBMITTED" && attempt.status !== "GRADED") {
      throw notInProgress();
    }
    const answer = await tx.evaluationAttemptAnswer.findFirst({
      where: { userId, attemptId, id: answerId },
    });
    if (!answer) throw invalidAnswer("The answer was not found.");

    const question = answer.questionSnapshot as unknown as SnapshotQuestion;
    if (!question || !Array.isArray(question.criteria)) throw invalidAnswer("The question snapshot is unavailable.");
    if (input.awardedMarks > question.maxMarks) throw invalidMarks();

    const criterionGrades = input.criterionGrades ?? [];
    let criterionTotal = new Prisma.Decimal(0);
    for (const grade of criterionGrades) {
      const criterion = question.criteria.find((item) => item.id === grade.criterionId);
      if (!criterion) throw invalidMarks();
      if (grade.awardedMarks > criterion.maxMarks) throw invalidMarks();
      criterionTotal = criterionTotal.plus(grade.awardedMarks);
    }
    if (criterionTotal.greaterThan(new Prisma.Decimal(question.maxMarks))) throw invalidMarks();
    if (criterionGrades.length > 0 && input.awardedMarks > criterionTotal.toNumber()) {
      throw invalidMarks();
    }

    await tx.evaluationAttemptAnswer.update({
      where: { userId_id: { userId, id: answerId } },
      data: {
        awardedMarks: new Prisma.Decimal(input.awardedMarks),
        feedback: input.feedback,
        criterionGrades: criterionGrades.map((grade) => {
          const criterion = question.criteria.find((item) => item.id === grade.criterionId)!;
          return {
            criterionId: grade.criterionId,
            description: criterion.description,
            maxMarks: criterion.maxMarks,
            awardedMarks: grade.awardedMarks,
            feedback: grade.feedback,
          };
        }) as unknown as Prisma.InputJsonValue,
        gradingStatus: "MANUAL_GRADED",
        gradedAt: new Date(),
      },
    });

    const pending = await tx.evaluationAttemptAnswer.count({
      where: { userId, attemptId, gradingStatus: "PENDING" },
    });
    const answers = await tx.evaluationAttemptAnswer.findMany({
      where: { userId, attemptId },
      select: { awardedMarks: true },
    });
    const score = answers.reduce(
      (sum, answerRow) => sum.plus(answerRow.awardedMarks),
      new Prisma.Decimal(0),
    );
    const totalMarks = asSnapshotNumber(attempt.snapshotTotalMarks);
    const now = new Date();
    await tx.evaluationAttempt.update({
      where: { userId_id: { userId, id: attemptId } },
      data: {
        status: pending === 0 ? "GRADED" : "SUBMITTED",
        score: pending === 0 ? score : null,
        percentage: pending === 0 && totalMarks > 0
          ? new Prisma.Decimal((score.toNumber() / totalMarks * 100).toFixed(2))
          : null,
        gradedAt: pending === 0 ? now : attempt.gradedAt,
      },
    });
    const updated = await tx.evaluationAttempt.findFirstOrThrow({
      where: { userId, id: attemptId },
      include: { answers: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    return presentAttempt(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function listEvaluationAttemptHistory(
  userId: string,
  assessmentId: string,
) {
  const assessment = await prisma.evaluationAssessment.findFirst({
    where: { userId, id: assessmentId },
  });
  if (!assessment) throw revisionUnavailable();
  const attempts = await prisma.evaluationAttempt.findMany({
    where: { userId, assessmentId },
    include: { answers: true },
    orderBy: [{ attemptNumber: "desc" }, { id: "desc" }],
  });
  const completed = attempts.filter((attempt) =>
    (attempt.status === "GRADED" || attempt.status === "SUBMITTED") &&
    attempt.score !== null,
  );
  const scores = completed.map((attempt) => asSnapshotNumber(attempt.score!));
  const durationFor = (attempt: (typeof attempts)[number]) => {
    const end = attempt.submittedAt ?? attempt.gradedAt ?? attempt.updatedAt;
    return Math.max(0, Math.round((end.getTime() - attempt.startedAt.getTime()) / 1000));
  };
  return {
    attempts: attempts.map((attempt) => ({
      id: attempt.id,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      gradedAt: attempt.gradedAt,
      durationSeconds: durationFor(attempt),
      score: attempt.score ? asSnapshotNumber(attempt.score) : null,
      percentage: attempt.percentage ? asSnapshotNumber(attempt.percentage) : null,
      totalMarks: asSnapshotNumber(attempt.snapshotTotalMarks),
    })),
    bestScore: scores.length ? Math.max(...scores) : null,
    latestScore: scores.length ? scores[0] : null,
    averageScore: scores.length
      ? scores.reduce((sum, score) => sum + score, 0) / scores.length
      : null,
  };
}
