import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import {
  type CreateImproverReviewInput,
  type CreateManualFindingInput,
  type ListImproverFindingsInput,
  type ListImproverReviewsInput,
  type ListImproverSourcesInput,
  type ImproverSourceSelection,
} from "../schemas/improver.js";
import {
  ImproverProviderError,
  improverProvider,
  type ImproverProvider,
  type ProviderFinding,
  type ProviderSource,
} from "./improver-provider.js";

type ResolvedSource = Omit<ProviderSource, "type"> & {
  type: ImproverSourceSelection["type"];
  sourceId: string | null;
  sourceUpdatedAt: Date | null;
};

export class ImproverError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const reviewNotFound = () => new ImproverError(404, "REVIEW_NOT_FOUND", "Review not found.");
const findingNotFound = () => new ImproverError(404, "FINDING_NOT_FOUND", "Finding not found.");
const sourceNotFound = () => new ImproverError(404, "SOURCE_NOT_FOUND", "Selected source not found.");

function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function displayContent(title: string, sections: Array<[string, string | null | undefined]>): string {
  return [
    `# ${title}`,
    ...sections
      .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
      .map(([label, value]) => `## ${label}\n${value}`),
  ].join("\n\n");
}

function mathematicsContent(content: string): string {
  try {
    const parsed: unknown = JSON.parse(content);
    if (typeof parsed !== "object" || parsed === null || !("format" in parsed) ||
      parsed.format !== "after-hours-mathematics" || !("sections" in parsed) ||
      typeof parsed.sections !== "object" || parsed.sections === null) {
      return content;
    }

    const sections = Object.entries(parsed.sections)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string");
    const equations = "equations" in parsed && Array.isArray(parsed.equations)
      ? parsed.equations
          .filter((equation): equation is { latex: string } =>
            typeof equation === "object" && equation !== null &&
            "latex" in equation && typeof equation.latex === "string",
          )
          .map((equation, index) => [`Equation ${index + 1}`, equation.latex] as [string, string])
      : [];
    return sections.length || equations.length
      ? [...sections, ...equations].map(([label, value]) => `## ${label}\n${value}`).join("\n\n")
      : content;
  } catch {
    return content;
  }
}

function stringifySnapshot(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

async function resolveSource(
  userId: string,
  selection: ImproverSourceSelection,
): Promise<ResolvedSource> {
  if (selection.type === "PASTED_TEXT") {
    return {
      id: "",
      sourceId: null,
      sourceUpdatedAt: null,
      type: selection.type,
      title: selection.title,
      content: displayContent(selection.title, [["Pasted text", selection.content]]),
    };
  }

  if (selection.type === "NOTE" || selection.type === "MATHEMATICS_NOTE") {
    const note = await prisma.note.findFirst({
      where: {
        id: selection.sourceId,
        userId,
        archivedAt: null,
        deletedAt: null,
        ...(selection.type === "MATHEMATICS_NOTE"
          ? { content: { contains: '"format":"after-hours-mathematics"' } }
          : { NOT: { content: { contains: '"format":"after-hours-mathematics"' } } }),
      },
      select: { id: true, title: true, content: true, updatedAt: true },
    });
    if (!note) throw sourceNotFound();
    const content = selection.type === "MATHEMATICS_NOTE"
      ? mathematicsContent(note.content)
      : note.content;
    if (selection.type === "MATHEMATICS_NOTE" && content === note.content &&
      !note.content.includes('"format":"after-hours-mathematics"')) {
      throw sourceNotFound();
    }
    return {
      id: note.id,
      sourceId: note.id,
      sourceUpdatedAt: note.updatedAt,
      type: selection.type,
      title: note.title,
      content: displayContent(note.title, [["Content", content]]),
    };
  }

  if (selection.type === "KNOWLEDGE_ENTRY") {
    const entry = await prisma.knowledgeEntry.findFirst({
      where: { id: selection.sourceId, userId, archivedAt: null },
      select: {
        id: true,
        title: true,
        summary: true,
        content: true,
        keyConcepts: true,
        updatedAt: true,
      },
    });
    if (!entry) throw sourceNotFound();
    return {
      id: entry.id,
      sourceId: entry.id,
      sourceUpdatedAt: entry.updatedAt,
      type: selection.type,
      title: entry.title,
      content: displayContent(entry.title, [
        ["Summary", entry.summary],
        ["Content", entry.content],
        ["Key concepts", entry.keyConcepts.join("\n")],
      ]),
    };
  }

  if (selection.type === "PROJECT") {
    const project = await prisma.project.findFirst({
      where: { id: selection.sourceId, userId },
      select: { id: true, name: true, description: true, objective: true, updatedAt: true },
    });
    if (!project) throw sourceNotFound();
    return {
      id: project.id,
      sourceId: project.id,
      sourceUpdatedAt: project.updatedAt,
      type: selection.type,
      title: project.name,
      content: displayContent(project.name, [
        ["Objective", project.objective],
        ["Description", project.description],
      ]),
    };
  }

  if (selection.type === "EVALUATION_ANSWER") {
    const answer = await prisma.evaluationAttemptAnswer.findFirst({
      where: {
        id: selection.sourceId,
        userId,
        attempt: { userId, status: { in: ["SUBMITTED", "GRADED"] } },
        OR: [
          { answerText: { not: null } },
          { selectedChoices: { isEmpty: false } },
        ],
      },
      select: {
        id: true,
        questionSnapshot: true,
        answerText: true,
        selectedChoices: true,
        updatedAt: true,
      },
    });
    if (!answer) throw sourceNotFound();
    const question = answer.questionSnapshot as Record<string, unknown>;
    const title = typeof question.prompt === "string"
      ? question.prompt.slice(0, 200)
      : "Evaluation answer";
    return {
      id: answer.id,
      sourceId: answer.id,
      sourceUpdatedAt: answer.updatedAt,
      type: selection.type,
      title,
      content: displayContent(title, [
        ["Question", stringifySnapshot(question)],
        ["Answer", answer.answerText ?? ""],
        ["Selected choices", answer.selectedChoices.join("\n")],
      ]),
    };
  }

  const submission = await prisma.interviewSessionQuestion.findFirst({
    where: {
      id: selection.sourceId,
      userId,
      session: { userId, status: "SUBMITTED" },
    },
    select: {
      id: true,
      questionSnapshot: true,
      explanation: true,
      approach: true,
      code: true,
      language: true,
      timeComplexity: true,
      spaceComplexity: true,
      systemDesignNotes: true,
      updatedAt: true,
    },
  });
  if (!submission) throw sourceNotFound();
  const questionSnapshot = submission.questionSnapshot as Record<string, unknown>;
  const title = typeof questionSnapshot.title === "string"
    ? questionSnapshot.title.slice(0, 200)
    : "Interview submission";
  return {
    id: submission.id,
    sourceId: submission.id,
    sourceUpdatedAt: submission.updatedAt,
    type: selection.type,
    title,
    content: displayContent(title, [
      ["Question", stringifySnapshot(questionSnapshot)],
      ["Explanation", submission.explanation],
      ["Approach", submission.approach],
      ["Code", submission.code ? `\`\`\`${submission.language}\n${submission.code}\n\`\`\`` : ""],
      ["Time complexity", submission.timeComplexity],
      ["Space complexity", submission.spaceComplexity],
      ["System design", submission.systemDesignNotes],
    ]),
  };
}

export async function listImproverSources(userId: string, query: ListImproverSourcesInput) {
  const skip = (query.page - 1) * query.limit;
  const titleFilter = query.q
    ? { contains: query.q, mode: "insensitive" as const }
    : undefined;

  if (query.type === "NOTE" || query.type === "MATHEMATICS_NOTE") {
    const where = {
      userId,
      archivedAt: null,
      deletedAt: null,
      ...(titleFilter ? { title: titleFilter } : {}),
      ...(query.type === "MATHEMATICS_NOTE"
        ? { content: { contains: '"format":"after-hours-mathematics"' } }
        : { NOT: { content: { contains: '"format":"after-hours-mathematics"' } } }),
    };
    const [sources, total] = await prisma.$transaction([
      prisma.note.findMany({
        where,
        select: { id: true, title: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.note.count({ where }),
    ]);
    return {
      sources: sources.map((source) => ({
        id: source.id,
        type: query.type,
        title: source.title,
        updatedAt: source.updatedAt,
      })),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  if (query.type === "KNOWLEDGE_ENTRY") {
    const where = {
      userId,
      archivedAt: null,
      ...(titleFilter ? { title: titleFilter } : {}),
    };
    const [sources, total] = await prisma.$transaction([
      prisma.knowledgeEntry.findMany({
        where,
        select: { id: true, title: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.knowledgeEntry.count({ where }),
    ]);
    return {
      sources: sources.map((source) => ({
        id: source.id,
        type: query.type,
        title: source.title,
        updatedAt: source.updatedAt,
      })),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  if (query.type === "PROJECT") {
    const where = {
      userId,
      ...(titleFilter ? { name: titleFilter } : {}),
    };
    const [sources, total] = await prisma.$transaction([
      prisma.project.findMany({
        where,
        select: { id: true, name: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.project.count({ where }),
    ]);
    return {
      sources: sources.map((source) => ({
        id: source.id,
        type: query.type,
        title: source.name,
        updatedAt: source.updatedAt,
      })),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  if (query.type === "EVALUATION_ANSWER") {
    const where = {
      userId,
      attempt: { userId, status: { in: ["SUBMITTED", "GRADED"] } },
      OR: [
        { answerText: { not: null } },
        { selectedChoices: { isEmpty: false } },
      ],
      ...(query.q
        ? { questionSnapshot: { path: ["prompt"], string_contains: query.q } }
        : {}),
    } satisfies Prisma.EvaluationAttemptAnswerWhereInput;
    const [sources, total] = await prisma.$transaction([
      prisma.evaluationAttemptAnswer.findMany({
        where,
        select: { id: true, questionSnapshot: true, updatedAt: true },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      prisma.evaluationAttemptAnswer.count({ where }),
    ]);
    const filtered = sources.map((source) => ({
      id: source.id,
      type: query.type,
      title: typeof source.questionSnapshot === "object" && source.questionSnapshot !== null &&
        "prompt" in source.questionSnapshot && typeof source.questionSnapshot.prompt === "string"
        ? source.questionSnapshot.prompt.slice(0, 200)
        : "Evaluation answer",
      updatedAt: source.updatedAt,
    }));
    return {
      sources: filtered,
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  const where = {
    userId,
    session: { userId, status: "SUBMITTED" as const },
    ...(query.q
      ? { questionSnapshot: { path: ["title"], string_contains: query.q } }
      : {}),
  } satisfies Prisma.InterviewSessionQuestionWhereInput;
  const [sources, total] = await prisma.$transaction([
    prisma.interviewSessionQuestion.findMany({
      where,
      select: { id: true, questionSnapshot: true, updatedAt: true },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.interviewSessionQuestion.count({ where }),
  ]);
  const filtered = sources.map((source) => ({
    id: source.id,
    type: query.type,
    title: typeof source.questionSnapshot === "object" && source.questionSnapshot !== null &&
      "title" in source.questionSnapshot && typeof source.questionSnapshot.title === "string"
      ? source.questionSnapshot.title.slice(0, 200)
      : "Interview submission",
    updatedAt: source.updatedAt,
  }));
  return {
    sources: filtered,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function createImproverReview(userId: string, input: CreateImproverReviewInput) {
  const sources: ResolvedSource[] = [];
  for (const selection of input.sources) {
    sources.push(await resolveSource(userId, selection));
  }
  const totalCharacters = sources.reduce((total, source) => total + source.content.length, 0);
  if (totalCharacters > 150_000) {
    throw new ImproverError(400, "SOURCE_CONTENT_TOO_LARGE", "Selected material exceeds the 150,000 character review limit.");
  }
  const title = (input.title ?? sources[0]?.title ?? "Improvement review").slice(0, 200);

  const review = await prisma.$transaction(async (tx) => {
    const created = await tx.improverReview.create({
      data: {
        userId,
        title,
        dimensions: input.dimensions,
        status: "READY",
      },
      select: { id: true },
    });
    for (const source of sources) {
      await tx.improverSourceSnapshot.create({
        data: {
          userId,
          reviewId: created.id,
          sourceType: source.type,
          sourceId: source.sourceId,
          title: source.title,
          contentSnapshot: source.content,
          contentHash: hashContent(source.content),
          sourceUpdatedAt: source.sourceUpdatedAt,
        },
      });
    }
    return created;
  });
  return (await getImproverReview(userId, review.id)).review;
}

export async function listImproverReviews(userId: string, query: ListImproverReviewsInput) {
  const where = {
    userId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.q ? { title: { contains: query.q, mode: "insensitive" as const } } : {}),
    ...(query.findingStatus ? { findings: { some: { status: query.findingStatus } } } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [reviews, total] = await prisma.$transaction([
    prisma.improverReview.findMany({
      where,
      select: {
        id: true,
        title: true,
        status: true,
        dimensions: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { sources: true, findings: true } },
        executions: {
          select: { status: true, providerLabel: true, model: true, errorCode: true, finishedAt: true },
          orderBy: { startedAt: "desc" },
          take: 1,
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.improverReview.count({ where }),
  ]);
  return {
    reviews,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

const reviewDetailInclude = {
  sources: { orderBy: { createdAt: "asc" } },
  findings: {
    include: {
      sourceSnapshot: { select: { id: true, title: true, sourceType: true, contentSnapshot: true, contentHash: true } },
      events: { orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
  executions: { orderBy: { startedAt: "desc" } },
} satisfies Prisma.ImproverReviewInclude;

export async function getImproverReview(userId: string, reviewId: string) {
  const review = await prisma.improverReview.findFirst({
    where: { id: reviewId, userId },
    include: reviewDetailInclude,
  });
  if (!review) throw reviewNotFound();
  return { review };
}

export async function listImproverFindings(userId: string, query: ListImproverFindingsInput) {
  const where = {
    userId,
    ...(query.reviewId ? { reviewId: query.reviewId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.severity ? { severity: query.severity } : {}),
    ...(query.dimension ? { dimension: query.dimension } : {}),
    ...(query.q ? {
      OR: [
        { title: { contains: query.q, mode: "insensitive" as const } },
        { evidence: { contains: query.q, mode: "insensitive" as const } },
        { explanation: { contains: query.q, mode: "insensitive" as const } },
        { suggestion: { contains: query.q, mode: "insensitive" as const } },
      ],
    } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [findings, total] = await prisma.$transaction([
    prisma.improverFinding.findMany({
      where,
      include: {
        sourceSnapshot: { select: { id: true, title: true, sourceType: true } },
        review: { select: { id: true, title: true } },
        events: { orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.improverFinding.count({ where }),
  ]);
  return {
    findings,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function createManualImproverFinding(
  userId: string,
  reviewId: string,
  input: CreateManualFindingInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const review = await tx.improverReview.findFirst({
      where: { id: reviewId, userId },
      select: { id: true, dimensions: true },
    });
    if (!review) throw reviewNotFound();
    if (!review.dimensions.includes(input.dimension)) {
      throw new ImproverError(400, "DIMENSION_NOT_SELECTED", "This review did not select that dimension.");
    }
    const source = await tx.improverSourceSnapshot.findFirst({
      where: { id: input.sourceSnapshotId, userId, reviewId },
      select: { id: true, contentSnapshot: true },
    });
    if (!source) throw sourceNotFound();
    if (!source.contentSnapshot.includes(input.evidence)) {
      throw new ImproverError(400, "EVIDENCE_NOT_IN_SOURCE", "Evidence must be an exact excerpt from the selected snapshot.");
    }
    const finding = await tx.improverFinding.create({
      data: {
        userId,
        reviewId,
        sourceSnapshotId: source.id,
        origin: "MANUAL",
        dimension: input.dimension,
        severity: input.severity,
        title: input.title,
        evidence: input.evidence,
        explanation: input.explanation,
        suggestion: input.suggestion,
      },
    });
    await tx.improverFindingEvent.create({
      data: { userId, findingId: finding.id, type: "CREATED" },
    });
    return finding;
  });
  return result;
}

const allowedTransitions: Record<
  "OPEN" | "ACCEPTED" | "REJECTED" | "RESOLVED",
  Array<"OPEN" | "ACCEPTED" | "REJECTED" | "RESOLVED">
> = {
  OPEN: ["ACCEPTED", "REJECTED", "RESOLVED"],
  ACCEPTED: ["OPEN", "RESOLVED"],
  REJECTED: ["OPEN"],
  RESOLVED: ["OPEN"],
};

export async function setImproverFindingStatus(
  userId: string,
  findingId: string,
  status: "OPEN" | "ACCEPTED" | "REJECTED" | "RESOLVED",
) {
  return prisma.$transaction(async (tx) => {
    const finding = await tx.improverFinding.findFirst({
      where: { id: findingId, userId },
      select: { id: true, status: true },
    });
    if (!finding) throw findingNotFound();
    if (finding.status === status) return { id: finding.id, status: finding.status };
    if (!allowedTransitions[finding.status].includes(status)) {
      throw new ImproverError(409, "INVALID_STATUS_TRANSITION", "That finding status transition is not allowed.");
    }
    const updated = await tx.improverFinding.updateMany({
      where: { id: findingId, userId, status: finding.status },
      data: { status },
    });
    if (updated.count !== 1) {
      throw new ImproverError(409, "FINDING_CHANGED", "The finding changed concurrently. Reload and retry.");
    }
    await tx.improverFindingEvent.create({
      data: {
        userId,
        findingId,
        type: "STATUS_CHANGED",
        fromStatus: finding.status,
        toStatus: status,
      },
    });
    return { id: findingId, status };
  });
}

export async function addImproverFindingNote(userId: string, findingId: string, note: string) {
  return prisma.$transaction(async (tx) => {
    const finding = await tx.improverFinding.findFirst({
      where: { id: findingId, userId },
      select: { id: true },
    });
    if (!finding) throw findingNotFound();
    return tx.improverFindingEvent.create({
      data: { userId, findingId, type: "NOTE_ADDED", note },
    });
  });
}

export function validateProviderFindings(
  findings: ProviderFinding[],
  sources: Array<{ id: string; contentSnapshot: string }>,
  dimensions: string[],
): void {
  const sourceById = new Map(sources.map((source) => [source.id, source.contentSnapshot]));
  for (const finding of findings) {
    const content = sourceById.get(finding.sourceSnapshotId);
    if (!content || !dimensions.includes(finding.dimension) || !content.includes(finding.evidence)) {
      throw new ImproverProviderError(
        502,
        "PROVIDER_INVALID_RESPONSE",
        "The AI provider returned a finding that could not be tied to the selected source and dimensions.",
      );
    }
  }
}

export async function generateImproverReview(
  userId: string,
  reviewId: string,
  provider: ImproverProvider = improverProvider,
) {
  const now = new Date();
  if (!provider.configured) {
    const review = await prisma.improverReview.findFirst({
      where: { id: reviewId, userId },
      select: { id: true, status: true },
    });
    if (!review) throw reviewNotFound();
    if (review.status === "COMPLETED") {
      throw new ImproverError(409, "REVIEW_ALREADY_COMPLETED", "This review has already been generated.");
    }
    if (review.status === "GENERATING") {
      throw new ImproverError(409, "REVIEW_GENERATION_IN_PROGRESS", "This review is already being generated.");
    }
    await prisma.improverExecution.create({
      data: {
        userId,
        reviewId,
        providerLabel: provider.label,
        model: provider.model,
        status: "UNAVAILABLE",
        errorCode: "PROVIDER_UNAVAILABLE",
        startedAt: now,
        finishedAt: now,
        durationMs: 0,
      },
    });
    throw new ImproverProviderError(
      503,
      "PROVIDER_UNAVAILABLE",
      "No AI provider is configured. You can still add and manage manual findings.",
    );
  }

  const started = await prisma.$transaction(async (tx) => {
    const review = await tx.improverReview.findFirst({
      where: { id: reviewId, userId },
      include: { sources: { orderBy: { createdAt: "asc" } } },
    });
    if (!review) throw reviewNotFound();
    if (review.status === "COMPLETED") {
      throw new ImproverError(409, "REVIEW_ALREADY_COMPLETED", "This review has already been generated.");
    }
    if (review.status === "GENERATING") {
      throw new ImproverError(409, "REVIEW_GENERATION_IN_PROGRESS", "This review is already being generated.");
    }
    const claimed = await tx.improverReview.updateMany({
      where: { id: reviewId, userId, status: review.status },
      data: { status: "GENERATING" },
    });
    if (claimed.count !== 1) {
      throw new ImproverError(409, "REVIEW_GENERATION_IN_PROGRESS", "This review is already being generated.");
    }
    const execution = await tx.improverExecution.create({
      data: {
        userId,
        reviewId,
        providerLabel: provider.label,
        model: provider.model,
        status: "RUNNING",
      },
      select: { id: true },
    });
    return { review, executionId: execution.id };
  });

  let findings: ProviderFinding[];
  try {
    findings = await provider.review({
      dimensions: started.review.dimensions,
      sources: started.review.sources.map((source) => ({
        id: source.id,
        type: source.sourceType,
        title: source.title,
        content: source.contentSnapshot,
      })),
    });
    validateProviderFindings(findings, started.review.sources, started.review.dimensions);
  } catch (error) {
    const providerError = error instanceof ImproverProviderError
      ? error
      : new ImproverProviderError(502, "PROVIDER_REQUEST_FAILED", "The AI provider request failed.");
    const finishedAt = new Date();
    await prisma.$transaction([
      prisma.improverReview.updateMany({
        where: { id: reviewId, userId, status: "GENERATING" },
        data: { status: "FAILED" },
      }),
      prisma.improverExecution.update({
        where: { id: started.executionId },
        data: {
          status: "FAILED",
          errorCode: providerError.code,
          finishedAt,
          durationMs: Math.max(0, finishedAt.getTime() - now.getTime()),
        },
      }),
    ]);
    throw providerError;
  }

  const finishedAt = new Date();
  await prisma.$transaction(async (tx) => {
    for (const finding of findings) {
      const created = await tx.improverFinding.create({
        data: {
          userId,
          reviewId,
          sourceSnapshotId: finding.sourceSnapshotId,
          origin: "AI",
          dimension: finding.dimension,
          severity: finding.severity,
          title: finding.title,
          evidence: finding.evidence,
          explanation: finding.explanation,
          suggestion: finding.suggestion,
        },
      });
      await tx.improverFindingEvent.create({
        data: { userId, findingId: created.id, type: "CREATED" },
      });
    }
    await tx.improverReview.update({
      where: { id: reviewId },
      data: { status: "COMPLETED" },
    });
    await tx.improverExecution.update({
      where: { id: started.executionId },
      data: {
        status: "SUCCEEDED",
        finishedAt,
        durationMs: Math.max(0, finishedAt.getTime() - now.getTime()),
      },
    });
  });
  return getImproverReview(userId, reviewId);
}

export function getImproverProviderStatus(provider: ImproverProvider = improverProvider) {
  return {
    configured: provider.configured,
    provider: provider.configured ? provider.label : null,
    model: provider.configured ? provider.model : null,
    message: provider.configured
      ? "AI review is available. Selected material is sent to the configured provider only when you request generation."
      : "No AI provider is configured. Reviews, manual findings, notes, and history remain available.",
  };
}
