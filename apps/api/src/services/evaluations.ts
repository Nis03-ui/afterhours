import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type {
  CreateAssessmentInput,
  CreateCriterionInput,
  CreateQuestionInput,
  CreateReferenceInput,
  ListAssessmentsQuery,
  SearchEvaluationReferencesQuery,
  UpdateAssessmentRevisionInput,
  UpdateCriterionInput,
  UpdateQuestionInput,
} from "../schemas/evaluations.js";
import { isValidQuestionPayload } from "../schemas/evaluations.js";

type EvaluationDb = Prisma.TransactionClient | typeof prisma;

export class EvaluationError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const assessmentNotFound = () =>
  new EvaluationError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.");
const revisionNotFound = () =>
  new EvaluationError(404, "REVISION_NOT_FOUND", "Assessment revision not found.");
const questionNotFound = () =>
  new EvaluationError(404, "QUESTION_NOT_FOUND", "Question not found.");
const criterionNotFound = () =>
  new EvaluationError(404, "CRITERION_NOT_FOUND", "Marking criterion not found.");
const referenceNotFound = () =>
  new EvaluationError(404, "REFERENCE_NOT_FOUND", "Reference not found.");
const sourceNotFound = () =>
  new EvaluationError(
    404,
    "REFERENCE_SOURCE_NOT_FOUND",
    "The selected active Notebook note or Knowledge entry is unavailable.",
  );
const assessmentArchived = () =>
  new EvaluationError(
    409,
    "ASSESSMENT_ARCHIVED",
    "Restore this assessment before editing it.",
  );
const revisionReadOnly = () =>
  new EvaluationError(
    409,
    "REVISION_READ_ONLY",
    "Published assessment revisions cannot be changed.",
  );
const revisionNotReady = (message: string) =>
  new EvaluationError(409, "REVISION_NOT_READY", message);
const marksInvalid = () =>
  new EvaluationError(
    400,
    "INVALID_MARKS",
    "Criterion marks cannot exceed the question's maximum marks.",
  );
const updateConflict = () =>
  new EvaluationError(
    409,
    "EVALUATION_UPDATE_CONFLICT",
    "The assessment changed concurrently. Refresh and retry.",
  );

function prismaErrorCode(error: unknown): string | undefined {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return undefined;
}

function translateEvaluationConstraint(error: unknown): never {
  const code = prismaErrorCode(error);
  if (code === "P2003") throw sourceNotFound();
  if (code === "P2002" || code === "P2034") throw updateConflict();
  if (code === "P2025") throw revisionNotFound();
  throw error;
}

function decimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

function asNumber(value: Prisma.Decimal): number {
  return value.toNumber();
}

function totalQuestionMarks(
  questions: readonly { maxMarks: Prisma.Decimal }[],
): number {
  return questions
    .reduce((sum, question) => sum.plus(question.maxMarks), new Prisma.Decimal(0))
    .toNumber();
}

async function findOwnedAssessment(
  db: EvaluationDb,
  userId: string,
  assessmentId: string,
  writable = false,
) {
  const assessment = await db.evaluationAssessment.findFirst({
    where: { userId, id: assessmentId },
    select: { id: true, archivedAt: true },
  });
  if (!assessment) throw assessmentNotFound();
  if (writable && assessment.archivedAt) throw assessmentArchived();
  return assessment;
}

async function findOwnedDraftRevision(
  db: EvaluationDb,
  userId: string,
  assessmentId: string,
  revisionId: string,
) {
  await findOwnedAssessment(db, userId, assessmentId, true);
  const revision = await db.evaluationAssessmentRevision.findFirst({
    where: { userId, assessmentId, id: revisionId },
    select: { id: true, status: true },
  });
  if (!revision) throw revisionNotFound();
  if (revision.status !== "DRAFT") throw revisionReadOnly();
  return revision;
}

const revisionInclude = {
  questions: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
    include: {
      criteria: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
      },
    },
  },
  references: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.EvaluationAssessmentRevisionInclude;

function presentRevision<
  T extends Prisma.EvaluationAssessmentRevisionGetPayload<{
    include: typeof revisionInclude;
  }>,
>(revision: T) {
  const questions = revision.questions.map((question) => ({
    ...question,
    maxMarks: asNumber(question.maxMarks),
    criteria: question.criteria.map((criterion) => ({
      ...criterion,
      maxMarks: asNumber(criterion.maxMarks),
    })),
  }));
  const references = revision.references.map((reference) => ({
    id: reference.id,
    type: reference.type,
    title: reference.title,
    url: reference.url,
    noteId: reference.noteId,
    knowledgeEntryId: reference.knowledgeEntryId,
    sourceId: reference.sourceId,
    sourceContentHash: reference.sourceContentHash?.trim() ?? null,
    sourceUpdatedAt: reference.sourceUpdatedAt,
    captured: reference.sourceContentSnapshot !== null,
    createdAt: reference.createdAt,
  }));
  return {
    ...revision,
    totalMarks: totalQuestionMarks(revision.questions),
    questions,
    references,
  };
}

async function findRevision(
  db: EvaluationDb,
  userId: string,
  assessmentId: string,
  revisionId: string,
) {
  const revision = await db.evaluationAssessmentRevision.findFirst({
    where: { userId, assessmentId, id: revisionId },
    include: revisionInclude,
  });
  if (!revision) throw revisionNotFound();
  return presentRevision(revision);
}

function revisionData(input: CreateAssessmentInput | UpdateAssessmentRevisionInput) {
  return {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.subject !== undefined ? { subject: input.subject } : {}),
    ...(input.courseCode !== undefined ? { courseCode: input.courseCode } : {}),
    ...(input.institution !== undefined ? { institution: input.institution } : {}),
    ...(input.academicYear !== undefined ? { academicYear: input.academicYear } : {}),
    ...(input.allowMultipleAttempts !== undefined ? { allowMultipleAttempts: input.allowMultipleAttempts } : {}),
    ...(input.timeLimitMinutes !== undefined ? { timeLimitMinutes: input.timeLimitMinutes } : {}),
  };
}

export async function listAssessments(
  userId: string,
  query: ListAssessmentsQuery,
) {
  const revisionConditions: Prisma.EvaluationAssessmentRevisionWhereInput[] = [];
  if (query.q) {
    revisionConditions.push({
      version: 1,
      OR: [
        { title: { contains: query.q, mode: "insensitive" } },
        { description: { contains: query.q, mode: "insensitive" } },
        { subject: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  if (query.subject) {
    revisionConditions.push({
      version: 1,
      subject: { contains: query.subject, mode: "insensitive" },
    });
  }
  const where: Prisma.EvaluationAssessmentWhereInput = {
    userId,
    archivedAt: query.archived ? { not: null } : null,
    ...(revisionConditions.length > 0
      ? { revisions: { some: { AND: revisionConditions } } }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;

  return prisma.$transaction(
    async (tx) => {
      const [records, total] = await Promise.all([
        tx.evaluationAssessment.findMany({
          where,
          include: {
            revisions: {
              orderBy: [{ version: "desc" }, { id: "asc" }],
              take: 1,
              include: {
                questions: { select: { maxMarks: true } },
              },
            },
          },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          skip,
          take: query.limit,
        }),
        tx.evaluationAssessment.count({ where }),
      ]);
      return {
        assessments: records.map((assessment) => {
          const revision = assessment.revisions[0];
          return {
            id: assessment.id,
            archivedAt: assessment.archivedAt,
            createdAt: assessment.createdAt,
            updatedAt: assessment.updatedAt,
            latestRevision: revision
              ? {
                  id: revision.id,
                  version: revision.version,
                  status: revision.status,
                  title: revision.title,
                  subject: revision.subject,
                  publishedAt: revision.publishedAt,
                  questionCount: revision.questions.length,
                  totalMarks: totalQuestionMarks(revision.questions),
                }
              : null,
          };
        }),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      };
    },
    { isolationLevel: "RepeatableRead", maxWait: 10_000, timeout: 30_000 },
  );
}

export async function createAssessment(
  userId: string,
  input: CreateAssessmentInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const assessment = await tx.evaluationAssessment.create({
          data: { userId },
          select: { id: true },
        });
        const revision = await tx.evaluationAssessmentRevision.create({
          data: {
            userId,
            assessmentId: assessment.id,
            version: 1,
            title: input.title,
            description: input.description,
            subject: input.subject,
            courseCode: input.courseCode,
            institution: input.institution,
            academicYear: input.academicYear,
            allowMultipleAttempts: input.allowMultipleAttempts,
            timeLimitMinutes: input.timeLimitMinutes,
          },
          select: { id: true },
        });
        return {
          assessmentId: assessment.id,
          revision: await findRevision(tx, userId, assessment.id, revision.id),
        };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function getAssessment(userId: string, assessmentId: string) {
  const assessment = await prisma.evaluationAssessment.findFirst({
    where: { userId, id: assessmentId },
    select: {
      id: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
      revisions: {
        orderBy: [{ version: "desc" }, { id: "asc" }],
        select: {
          id: true,
          version: true,
          status: true,
          title: true,
          subject: true,
          publishedAt: true,
          updatedAt: true,
          questions: { select: { maxMarks: true } },
        },
      },
    },
  });
  if (!assessment) throw assessmentNotFound();
  return {
    ...assessment,
    revisions: assessment.revisions.map((revision) => ({
      id: revision.id,
      version: revision.version,
      status: revision.status,
      title: revision.title,
      subject: revision.subject,
      publishedAt: revision.publishedAt,
      updatedAt: revision.updatedAt,
      questionCount: revision.questions.length,
      totalMarks: totalQuestionMarks(revision.questions),
    })),
  };
}

export async function getAssessmentRevision(
  userId: string,
  assessmentId: string,
  revisionId: string,
) {
  await findOwnedAssessment(prisma, userId, assessmentId);
  return findRevision(prisma, userId, assessmentId, revisionId);
}

export async function updateAssessmentRevision(
  userId: string,
  assessmentId: string,
  revisionId: string,
  input: UpdateAssessmentRevisionInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const updated = await tx.evaluationAssessmentRevision.updateMany({
          where: { userId, assessmentId, id: revisionId, status: "DRAFT" },
          data: revisionData(input),
        });
        if (updated.count !== 1) throw revisionReadOnly();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return findRevision(tx, userId, assessmentId, revisionId);
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    translateEvaluationConstraint(error);
  }
}

export async function cloneAssessmentRevision(
  userId: string,
  assessmentId: string,
  sourceRevisionId: string,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedAssessment(tx, userId, assessmentId, true);
        const source = await tx.evaluationAssessmentRevision.findFirst({
          where: {
            userId,
            assessmentId,
            id: sourceRevisionId,
            status: "PUBLISHED",
          },
          include: revisionInclude,
        });
        if (!source) throw revisionNotFound();

        const latest = await tx.evaluationAssessmentRevision.aggregate({
          where: { userId, assessmentId },
          _max: { version: true },
        });
        const revision = await tx.evaluationAssessmentRevision.create({
          data: {
            userId,
            assessmentId,
            version: (latest._max.version ?? 0) + 1,
            status: "DRAFT",
            title: source.title,
            description: source.description,
            subject: source.subject,
            courseCode: source.courseCode,
            institution: source.institution,
            academicYear: source.academicYear,
            allowMultipleAttempts: source.allowMultipleAttempts,
            timeLimitMinutes: source.timeLimitMinutes,
            questions: {
              create: source.questions.map((question) => ({
                position: question.position,
                prompt: question.prompt,
                type: question.type,
                maxMarks: question.maxMarks,
                difficulty: question.difficulty,
                choices: question.choices,
                correctAnswer: question.correctAnswer,
                modelAnswer: question.modelAnswer,
                criteria: {
                  create: question.criteria.map((criterion) => ({
                    position: criterion.position,
                    description: criterion.description,
                    maxMarks: criterion.maxMarks,
                  })),
                },
              })),
            },
            references: {
              create: source.references.map((reference) => ({
                type: reference.type,
                title: reference.title,
                url: reference.url,
                noteId: reference.noteId,
                knowledgeEntryId: reference.knowledgeEntryId,
                sourceContentSnapshot: null,
                sourceContentHash: null,
                sourceUpdatedAt: null,
              })),
            },
          },
          select: { id: true },
        });
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return findRevision(tx, userId, assessmentId, revision.id);
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function createAssessmentQuestion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  input: CreateQuestionInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const position = await tx.assessmentQuestion.count({
          where: { userId, revisionId },
        });
        if (position >= 100) {
          throw new EvaluationError(409, "QUESTION_LIMIT_REACHED", "A revision can contain at most 100 questions.");
        }
        const question = await tx.assessmentQuestion.create({
          data: {
            userId,
            revisionId,
            position,
            prompt: input.prompt,
            type: input.type,
            maxMarks: decimal(input.maxMarks),
            difficulty: input.difficulty,
            choices: input.choices,
            correctAnswer: input.correctAnswer,
            modelAnswer: input.modelAnswer,
          },
          select: { id: true },
        });
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return tx.assessmentQuestion.findFirstOrThrow({
          where: { userId, id: question.id },
          include: { criteria: { orderBy: { position: "asc" } } },
        }).then((record) => ({
          ...record,
          maxMarks: asNumber(record.maxMarks),
          criteria: record.criteria.map((criterion) => ({
            ...criterion,
            maxMarks: asNumber(criterion.maxMarks),
          })),
        }));
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

async function findOwnedQuestion(
  db: EvaluationDb,
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
) {
  await findOwnedDraftRevision(db, userId, assessmentId, revisionId);
  const question = await db.assessmentQuestion.findFirst({
    where: { userId, revisionId, id: questionId },
    include: { criteria: true },
  });
  if (!question) throw questionNotFound();
  return question;
}

export async function updateAssessmentQuestion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
  input: UpdateQuestionInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const current = await findOwnedQuestion(
          tx,
          userId,
          assessmentId,
          revisionId,
          questionId,
        );
        const payload = {
          type: input.type ?? current.type,
          choices: input.choices ?? current.choices,
        };
        if (!isValidQuestionPayload(payload)) {
          throw new EvaluationError(400, "INVALID_QUESTION_CHOICES", "Question choices do not match its type.");
        }
        const maxMarks = input.maxMarks ?? asNumber(current.maxMarks);
        const criteriaTotal = current.criteria.reduce(
          (sum, criterion) => sum.plus(criterion.maxMarks),
          new Prisma.Decimal(0),
        );
        if (criteriaTotal.greaterThan(decimal(maxMarks))) throw marksInvalid();

        const updated = await tx.assessmentQuestion.updateMany({
          where: { userId, revisionId, id: questionId },
          data: {
            ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
            ...(input.type !== undefined ? { type: input.type } : {}),
            ...(input.maxMarks !== undefined ? { maxMarks: decimal(input.maxMarks) } : {}),
            ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
            ...(input.choices !== undefined ? { choices: input.choices } : {}),
            ...(input.correctAnswer !== undefined ? { correctAnswer: input.correctAnswer } : {}),
            ...(input.modelAnswer !== undefined ? { modelAnswer: input.modelAnswer } : {}),
          },
        });
        if (updated.count !== 1) throw questionNotFound();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        const question = await tx.assessmentQuestion.findFirstOrThrow({
          where: { userId, revisionId, id: questionId },
          include: { criteria: { orderBy: { position: "asc" } } },
        });
        return {
          ...question,
          maxMarks: asNumber(question.maxMarks),
          criteria: question.criteria.map((criterion) => ({
            ...criterion,
            maxMarks: asNumber(criterion.maxMarks),
          })),
        };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

async function compactQuestionPositions(
  tx: Prisma.TransactionClient,
  userId: string,
  revisionId: string,
  questionIds: string[],
) {
  const offset = questionIds.length + 1;
  for (let index = 0; index < questionIds.length; index += 1) {
    const id = questionIds[index];
    if (id) {
      await tx.assessmentQuestion.updateMany({
        where: { userId, revisionId, id },
        data: { position: offset + index },
      });
    }
  }
  for (let index = 0; index < questionIds.length; index += 1) {
    const id = questionIds[index];
    if (id) {
      await tx.assessmentQuestion.updateMany({
        where: { userId, revisionId, id },
        data: { position: index },
      });
    }
  }
}

export async function reorderAssessmentQuestions(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionIds: string[],
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const existing = await tx.assessmentQuestion.findMany({
          where: { userId, revisionId },
          select: { id: true },
        });
        if (
          existing.length !== questionIds.length ||
          questionIds.some((id) => !existing.some((question) => question.id === id))
        ) {
          throw new EvaluationError(400, "INVALID_QUESTION_ORDER", "The order must include every question exactly once.");
        }
        await compactQuestionPositions(tx, userId, revisionId, questionIds);
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return findRevision(tx, userId, assessmentId, revisionId);
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function deleteAssessmentQuestion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedQuestion(tx, userId, assessmentId, revisionId, questionId);
        await tx.assessmentQuestion.deleteMany({
          where: { userId, revisionId, id: questionId },
        });
        const remaining = await tx.assessmentQuestion.findMany({
          where: { userId, revisionId },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        await compactQuestionPositions(
          tx,
          userId,
          revisionId,
          remaining.map((question) => question.id),
        );
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return findRevision(tx, userId, assessmentId, revisionId);
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function createQuestionCriterion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
  input: CreateCriterionInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const question = await findOwnedQuestion(
          tx,
          userId,
          assessmentId,
          revisionId,
          questionId,
        );
        if (question.criteria.length >= 30) {
          throw new EvaluationError(409, "CRITERION_LIMIT_REACHED", "A question can contain at most 30 marking criteria.");
        }
        const total = question.criteria.reduce(
          (sum, criterion) => sum.plus(criterion.maxMarks),
          decimal(input.maxMarks),
        );
        if (total.greaterThan(question.maxMarks)) throw marksInvalid();
        const criterion = await tx.questionCriterion.create({
          data: {
            userId,
            questionId,
            position: question.criteria.length,
            description: input.description,
            maxMarks: decimal(input.maxMarks),
          },
        });
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return { ...criterion, maxMarks: asNumber(criterion.maxMarks) };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function updateQuestionCriterion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
  criterionId: string,
  input: UpdateCriterionInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const question = await findOwnedQuestion(
          tx,
          userId,
          assessmentId,
          revisionId,
          questionId,
        );
        const current = question.criteria.find((criterion) => criterion.id === criterionId);
        if (!current) throw criterionNotFound();
        const othersTotal = question.criteria
          .filter((criterion) => criterion.id !== criterionId)
          .reduce((sum, criterion) => sum.plus(criterion.maxMarks), new Prisma.Decimal(0));
        if (
          othersTotal.plus(decimal(input.maxMarks ?? asNumber(current.maxMarks)))
            .greaterThan(question.maxMarks)
        ) {
          throw marksInvalid();
        }
        const updated = await tx.questionCriterion.updateMany({
          where: { userId, questionId, id: criterionId },
          data: {
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.maxMarks !== undefined ? { maxMarks: decimal(input.maxMarks) } : {}),
          },
        });
        if (updated.count !== 1) throw criterionNotFound();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        const criterion = await tx.questionCriterion.findFirstOrThrow({
          where: { userId, questionId, id: criterionId },
        });
        return { ...criterion, maxMarks: asNumber(criterion.maxMarks) };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function deleteQuestionCriterion(
  userId: string,
  assessmentId: string,
  revisionId: string,
  questionId: string,
  criterionId: string,
) {
  try {
    await prisma.$transaction(
      async (tx) => {
        await findOwnedQuestion(tx, userId, assessmentId, revisionId, questionId);
        const deleted = await tx.questionCriterion.deleteMany({
          where: { userId, questionId, id: criterionId },
        });
        if (deleted.count !== 1) throw criterionNotFound();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function createAssessmentReference(
  userId: string,
  assessmentId: string,
  revisionId: string,
  input: CreateReferenceInput,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const referenceData:
          | {
              type: "NOTE";
              title: string;
              noteId: string;
              knowledgeEntryId: null;
              url: null;
            }
          | {
              type: "KNOWLEDGE_ENTRY";
              title: string;
              noteId: null;
              knowledgeEntryId: string;
              url: null;
            }
          | {
              type: "EXTERNAL";
              title: string;
              noteId: null;
              knowledgeEntryId: null;
              url: string;
            }
          | {
              type: "UPLOADED_SOURCE";
              title: string;
              noteId: null;
              knowledgeEntryId: null;
              sourceId: string;
              url: null;
            } = input.type === "EXTERNAL"
          ? {
              type: "EXTERNAL",
              title: input.title,
              noteId: null,
              knowledgeEntryId: null,
              url: new URL(input.url).toString(),
            }
          : input.type === "NOTE"
            ? await (async () => {
                const note = await tx.note.findFirst({
                  where: {
                    userId,
                    id: input.sourceId,
                    archivedAt: null,
                    deletedAt: null,
                  },
                  select: { id: true, title: true },
                });
                if (!note) throw sourceNotFound();
                return {
                  type: "NOTE" as const,
                  title: note.title,
                  noteId: note.id,
                  knowledgeEntryId: null,
                  url: null,
                };
              })()
            : input.type === "KNOWLEDGE_ENTRY"
            ? await (async () => {
                const entry = await tx.knowledgeEntry.findFirst({
                  where: {
                    userId,
                    id: input.sourceId,
                    archivedAt: null,
                  },
                  select: { id: true, title: true },
                });
                if (!entry) throw sourceNotFound();
                return {
                  type: "KNOWLEDGE_ENTRY" as const,
                  title: entry.title,
                  noteId: null,
                  knowledgeEntryId: entry.id,
                  url: null,
                };
              })()
            : await (async () => {
                const source = await tx.evaluationSource.findFirst({
                  where: {
                    userId,
                    id: input.sourceId,
                    deletedAt: null,
                    archivedAt: null,
                  },
                  select: { id: true, displayName: true },
                });
                if (!source) throw sourceNotFound();
                return {
                  type: "UPLOADED_SOURCE" as const,
                  title: source.displayName,
                  noteId: null,
                  knowledgeEntryId: null,
                  sourceId: source.id,
                  url: null,
                };
              })();

        if (
          (await tx.assessmentReference.count({
            where: { userId, revisionId },
          })) >= 30
        ) {
          throw new EvaluationError(409, "REFERENCE_LIMIT_REACHED", "A revision can contain at most 30 references.");
        }
        const reference = await tx.assessmentReference.create({
          data: {
            userId,
            revisionId,
            ...referenceData,
          },
        });
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
        return {
          ...reference,
          sourceContentHash: reference.sourceContentHash?.trim() ?? null,
          captured: false,
        };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function deleteAssessmentReference(
  userId: string,
  assessmentId: string,
  revisionId: string,
  referenceId: string,
) {
  try {
    await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const deleted = await tx.assessmentReference.deleteMany({
          where: { userId, revisionId, id: referenceId },
        });
        if (deleted.count !== 1) throw referenceNotFound();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: new Date() },
        });
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function searchEvaluationReferences(
  userId: string,
  query: SearchEvaluationReferencesQuery,
) {
  const [notes, entries] = await Promise.all([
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
    prisma.knowledgeEntry.findMany({
      where: {
        userId,
        archivedAt: null,
        OR: [
          { title: { contains: query.q, mode: "insensitive" } },
          { summary: { contains: query.q, mode: "insensitive" } },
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
      ...notes.map((note) => ({ ...note, type: "NOTE" as const })),
      ...entries.map((entry) => ({ ...entry, type: "KNOWLEDGE_ENTRY" as const })),
    ]
      .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
      .slice(0, 30),
  };
}

export async function publishAssessmentRevision(
  userId: string,
  assessmentId: string,
  revisionId: string,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await findOwnedDraftRevision(tx, userId, assessmentId, revisionId);
        const revision = await tx.evaluationAssessmentRevision.findFirst({
          where: { userId, assessmentId, id: revisionId },
          include: revisionInclude,
        });
        if (!revision) throw revisionNotFound();
        if (revision.questions.length === 0) {
          throw revisionNotReady("Add at least one question before publishing.");
        }

        let totalMarks = new Prisma.Decimal(0);
        for (const question of revision.questions) {
          totalMarks = totalMarks.plus(question.maxMarks);
          if (question.criteria.length === 0) {
            throw revisionNotReady("Every question needs at least one marking criterion.");
          }
          const criterionMarks = question.criteria.reduce(
            (sum, criterion) => sum.plus(criterion.maxMarks),
            new Prisma.Decimal(0),
          );
          if (criterionMarks.greaterThan(question.maxMarks)) throw marksInvalid();
        }
        if (!totalMarks.greaterThan(0)) {
          throw revisionNotReady("The assessment must have a positive total mark value.");
        }

        for (const reference of revision.references) {
          if (reference.type === "NOTE" && reference.noteId) {
            const note = await tx.note.findFirst({
              where: { userId, id: reference.noteId },
              select: { title: true, content: true, updatedAt: true },
            });
            if (!note) throw sourceNotFound();
            await tx.assessmentReference.updateMany({
              where: { userId, revisionId, id: reference.id },
              data: {
                title: note.title,
                sourceContentSnapshot: note.content,
                sourceContentHash: createHash("sha256").update(note.content).digest("hex"),
                sourceUpdatedAt: note.updatedAt,
              },
            });
          } else if (reference.type === "KNOWLEDGE_ENTRY" && reference.knowledgeEntryId) {
            const entry = await tx.knowledgeEntry.findFirst({
              where: { userId, id: reference.knowledgeEntryId },
              select: { title: true, content: true, updatedAt: true },
            });
            if (!entry) throw sourceNotFound();
            await tx.assessmentReference.updateMany({
              where: { userId, revisionId, id: reference.id },
              data: {
                title: entry.title,
                sourceContentSnapshot: entry.content,
                sourceContentHash: createHash("sha256").update(entry.content).digest("hex"),
                sourceUpdatedAt: entry.updatedAt,
              },
            });
          } else if (reference.type === "UPLOADED_SOURCE" && reference.sourceId) {
            const source = await tx.evaluationSource.findFirst({
              where: { userId, id: reference.sourceId, deletedAt: null },
              select: {
                displayName: true,
                extractedText: true,
                checksum: true,
                updatedAt: true,
                extractionStatus: true,
              },
            });
            if (!source) throw sourceNotFound();
            await tx.assessmentReference.updateMany({
              where: { userId, revisionId, id: reference.id },
              data: {
                title: source.displayName,
                sourceContentSnapshot: source.extractedText,
                sourceContentHash: source.checksum,
                sourceUpdatedAt: source.updatedAt,
              },
            });
          }
        }

        const publishedAt = new Date();
        const updated = await tx.evaluationAssessmentRevision.updateMany({
          where: { userId, assessmentId, id: revisionId, status: "DRAFT" },
          data: { status: "PUBLISHED", publishedAt },
        });
        if (updated.count !== 1) throw revisionReadOnly();
        await tx.evaluationAssessment.updateMany({
          where: { userId, id: assessmentId },
          data: { updatedAt: publishedAt },
        });
        return {
          revision: await findRevision(tx, userId, assessmentId, revisionId),
          totalMarks: totalMarks.toNumber(),
        };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (error instanceof EvaluationError) throw error;
    translateEvaluationConstraint(error);
  }
}

export async function setAssessmentArchived(
  userId: string,
  assessmentId: string,
  archived: boolean,
) {
  const updated = await prisma.evaluationAssessment.updateMany({
    where: { userId, id: assessmentId },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (updated.count !== 1) throw assessmentNotFound();
  return getAssessment(userId, assessmentId);
}
