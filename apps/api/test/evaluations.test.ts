import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import {
  createSessionToken,
  hashSessionToken,
  sessionCookieName,
  sessionLifetimeMs,
} from "../src/lib/session-token.js";

type TestUser = { id: string; cookie: string };

async function createTestUser(): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      email: `evaluations-${randomUUID()}@example.test`,
      passwordHash: "not-used-by-evaluation-integration-tests",
    },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + sessionLifetimeMs),
    },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("academic evaluation authoring, publication, history, and ownership", async (t) => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  const assessmentIds: string[] = [];
  const noteIds: string[] = [];
  const entryIds: string[] = [];

  const send = (
    path: string,
    cookie: string | undefined,
    method = "GET",
    body?: unknown,
  ) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  try {
    const userA = await createTestUser();
    const userB = await createTestUser();
    userIds.push(userA.id, userB.id);

    await t.test("requires authentication and creates a first draft revision", async () => {
      assert.equal((await send("/evaluations/assessments", undefined)).status, 401);
      assert.equal(
        (await send("/evaluations/assessments", userA.cookie, "POST", {
          title: "",
          subject: "Physics",
        })).status,
        400,
      );

      const response = await send("/evaluations/assessments", userA.cookie, "POST", {
        title: "Mechanics assessment",
        description: "A first-year assessment.",
        subject: "Physics",
        courseCode: "PHY-101",
        institution: "North Campus",
        academicYear: "2026–2027",
      });
      assert.equal(response.status, 201);
      const result = (await response.json()).assessment;
      assert.equal(result.revision.version, 1);
      assert.equal(result.revision.status, "DRAFT");
      assert.equal(result.revision.totalMarks, 0);
      assessmentIds.push(result.assessmentId);
      testContext.assessmentId = result.assessmentId;
      testContext.revisionId = result.revision.id;
    });

    await t.test("isolates assessment and source references by owner", async () => {
      const foreign = await send(
        `/evaluations/assessments/${testContext.assessmentId}`,
        userB.cookie,
      );
      assert.equal(foreign.status, 404);
      const foreignEdit = await send(
        `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}`,
        userB.cookie,
        "PATCH",
        { title: "Cross-owner change" },
      );
      assert.equal(foreignEdit.status, 404);

      const ownNote = await prisma.note.create({
        data: { userId: userA.id, title: "Lecture notes", content: "Initial note content." },
        select: { id: true },
      });
      const foreignNote = await prisma.note.create({
        data: { userId: userB.id, title: "Private notes", content: "Private." },
        select: { id: true },
      });
      noteIds.push(ownNote.id, foreignNote.id);
      const ownEntry = await prisma.knowledgeEntry.create({
        data: { userId: userA.id, title: "Newtonian mechanics", content: "Initial entry content." },
        select: { id: true },
      });
      const foreignEntry = await prisma.knowledgeEntry.create({
        data: { userId: userB.id, title: "Private entry", content: "Private." },
        select: { id: true },
      });
      entryIds.push(ownEntry.id, foreignEntry.id);
      testContext.noteId = ownNote.id;
      testContext.entryId = ownEntry.id;
      testContext.foreignNoteId = foreignNote.id;
      testContext.foreignEntryId = foreignEntry.id;

      assert.equal(
        (await send(`/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}/references`, userA.cookie, "POST", {
          type: "NOTE",
          sourceId: foreignNote.id,
        })).status,
        404,
      );
      assert.equal(
        (await send(`/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}/references`, userA.cookie, "POST", {
          type: "KNOWLEDGE_ENTRY",
          sourceId: foreignEntry.id,
        })).status,
        404,
      );
      await assert.rejects(
        prisma.assessmentReference.create({
          data: {
            userId: userA.id,
            revisionId: testContext.revisionId,
            type: "NOTE",
            title: "Cross-owner",
            noteId: foreignNote.id,
          },
        }),
      );
    });

    await t.test("validates questions, criteria, and derived mark totals", async () => {
      const revisionPath = `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}`;
      const invalidChoices = await send(`${revisionPath}/questions`, userA.cookie, "POST", {
        prompt: "Choose an answer.",
        type: "MULTIPLE_CHOICE",
        maxMarks: 10,
        difficulty: "EASY",
        choices: ["Only one"],
      });
      assert.equal(invalidChoices.status, 400);

      const createdQuestion = await send(`${revisionPath}/questions`, userA.cookie, "POST", {
        prompt: "Which law relates force, mass, and acceleration?",
        type: "MULTIPLE_CHOICE",
        maxMarks: 10,
        difficulty: "MEDIUM",
        choices: ["Newton's first law", "Newton's second law", "Newton's third law"],
        correctAnswer: "Newton's second law",
      });
      assert.equal(createdQuestion.status, 201);
      const question = (await createdQuestion.json()).question;
      testContext.questionId = question.id;

      const overLimitCriterion = await send(
        `${revisionPath}/questions/${question.id}/criteria`,
        userA.cookie,
        "POST",
        { description: "Exceeds available marks", maxMarks: 10.01 },
      );
      assert.equal(overLimitCriterion.status, 400);

      const criterionResponse = await send(
        `${revisionPath}/questions/${question.id}/criteria`,
        userA.cookie,
        "POST",
        { description: "Identifies the second law", maxMarks: 4 },
      );
      assert.equal(criterionResponse.status, 201);
      const criterion = (await criterionResponse.json()).criterion;
      testContext.criterionId = criterion.id;

      const overTotal = await send(
        `${revisionPath}/questions/${question.id}/criteria`,
        userA.cookie,
        "POST",
        { description: "Adds too many marks", maxMarks: 7 },
      );
      assert.equal(overTotal.status, 400);

      const invalidQuestionMarks = await send(
        `${revisionPath}/questions/${question.id}`,
        userA.cookie,
        "PATCH",
        { maxMarks: 3 },
      );
      assert.equal(invalidQuestionMarks.status, 400);

      const secondQuestionResponse = await send(`${revisionPath}/questions`, userA.cookie, "POST", {
        prompt: "State whether a scalar quantity has direction.",
        type: "TRUE_FALSE",
        maxMarks: 5,
        difficulty: "EASY",
        correctAnswer: "FALSE",
      });
      assert.equal(secondQuestionResponse.status, 201);
      const secondQuestion = (await secondQuestionResponse.json()).question;
      testContext.secondQuestionId = secondQuestion.id;
      const secondCriterion = await send(
        `${revisionPath}/questions/${secondQuestion.id}/criteria`,
        userA.cookie,
        "POST",
        { description: "Correctly identifies scalar quantities", maxMarks: 5 },
      );
      assert.equal(secondCriterion.status, 201);

      const editedCriterion = await send(
        `${revisionPath}/questions/${question.id}/criteria/${criterion.id}`,
        userA.cookie,
        "PATCH",
        { description: "Selects Newton's second law", maxMarks: 4.5 },
      );
      assert.equal(editedCriterion.status, 200);
      assert.equal((await editedCriterion.json()).criterion.maxMarks, 4.5);

      const reordered = await send(`${revisionPath}/questions/order`, userA.cookie, "PUT", {
        questionIds: [secondQuestion.id, question.id],
      });
      assert.equal(reordered.status, 200);
      const reorderedRevision = (await reordered.json()).revision;
      assert.deepEqual(reorderedRevision.questions.map((item: { id: string }) => item.id), [
        secondQuestion.id,
        question.id,
      ]);
      assert.equal(reorderedRevision.totalMarks, 15);

      const updatedMetadata = await send(revisionPath, userA.cookie, "PATCH", {
        description: "Updated while still a draft.",
        academicYear: "2027–2028",
      });
      assert.equal(updatedMetadata.status, 200);
      assert.equal((await updatedMetadata.json()).revision.description, "Updated while still a draft.");
    });

    await t.test("links internal and external references and snapshots content on publication", async () => {
      const revisionPath = `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}`;
      const search = await send("/evaluations/references?q=notes", userA.cookie);
      assert.equal(search.status, 200);
      assert.ok((await search.json()).references.some(
        (reference: { id: string }) => reference.id === testContext.noteId,
      ));

      const noteReference = await send(`${revisionPath}/references`, userA.cookie, "POST", {
        type: "NOTE",
        sourceId: testContext.noteId,
      });
      assert.equal(noteReference.status, 201);
      testContext.noteReferenceId = (await noteReference.json()).reference.id;

      const entryReference = await send(`${revisionPath}/references`, userA.cookie, "POST", {
        type: "KNOWLEDGE_ENTRY",
        sourceId: testContext.entryId,
      });
      assert.equal(entryReference.status, 201);
      testContext.entryReferenceId = (await entryReference.json()).reference.id;

      const externalReference = await send(`${revisionPath}/references`, userA.cookie, "POST", {
        type: "EXTERNAL",
        title: "Open textbook",
        url: "https://example.test/physics",
      });
      assert.equal(externalReference.status, 201);
      testContext.externalReferenceId = (await externalReference.json()).reference.id;
      assert.equal(
        (await send(`${revisionPath}/references`, userA.cookie, "POST", {
          type: "EXTERNAL",
          title: "Unsafe URL",
          url: "javascript:alert(1)",
        })).status,
        400,
      );

      await prisma.note.update({
        where: { userId_id: { userId: userA.id, id: testContext.noteId } },
        data: { content: "Publication-time lecture notes." },
      });
      await prisma.knowledgeEntry.update({
        where: { userId_id: { userId: userA.id, id: testContext.entryId } },
        data: { content: "Publication-time knowledge entry." },
      });

      const published = await send(`${revisionPath}/publish`, userA.cookie, "POST");
      assert.equal(published.status, 200);
      const publishedResult = await published.json();
      assert.equal(publishedResult.totalMarks, 15);
      assert.equal(publishedResult.revision.status, "PUBLISHED");
      assert.equal(publishedResult.revision.references.length, 3);

      const noteSnapshot = await prisma.assessmentReference.findFirstOrThrow({
        where: { userId: userA.id, id: testContext.noteReferenceId },
      });
      assert.equal(noteSnapshot.title, "Lecture notes");
      assert.equal(noteSnapshot.sourceContentSnapshot, "Publication-time lecture notes.");
      assert.equal(
        noteSnapshot.sourceContentHash?.trim(),
        createHash("sha256").update("Publication-time lecture notes.").digest("hex"),
      );
      const external = publishedResult.revision.references.find(
        (reference: { id: string }) => reference.id === testContext.externalReferenceId,
      );
      assert.equal(external.captured, false);
      assert.equal(external.url, "https://example.test/physics");
      testContext.publishedAt = publishedResult.revision.publishedAt;
    });

    await t.test("published content is immutable and cloning preserves historical snapshots", async () => {
      const revisionPath = `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}`;
      assert.equal(
        (await send(revisionPath, userA.cookie, "PATCH", { title: "Changed after publication" })).status,
        409,
      );
      assert.equal(
        (await send(`${revisionPath}/questions/${testContext.questionId}`, userA.cookie, "PATCH", { prompt: "Changed" })).status,
        409,
      );
      assert.equal(
        (await send(`${revisionPath}/references/${testContext.noteReferenceId}`, userA.cookie, "DELETE")).status,
        409,
      );
      await assert.rejects(
        prisma.assessmentQuestion.update({
          where: { userId_id: { userId: userA.id, id: testContext.questionId } },
          data: { prompt: "Direct database mutation" },
        }),
      );

      const clone = await send(
        `/evaluations/assessments/${testContext.assessmentId}/revisions`,
        userA.cookie,
        "POST",
        { sourceRevisionId: testContext.revisionId },
      );
      assert.equal(clone.status, 201);
      const clonedRevision = (await clone.json()).revision;
      assert.equal(clonedRevision.version, 2);
      assert.equal(clonedRevision.status, "DRAFT");
      assert.equal(clonedRevision.questions.length, 2);
      assert.equal(clonedRevision.questions[1].criteria.length, 1);
      testContext.clonedRevisionId = clonedRevision.id;

      await prisma.note.update({
        where: { userId_id: { userId: userA.id, id: testContext.noteId } },
        data: { content: "Content changed after revision one." },
      });
      await prisma.knowledgeEntry.update({
        where: { userId_id: { userId: userA.id, id: testContext.entryId } },
        data: { content: "Knowledge changed after revision one." },
      });

      const newDraft = await send(
        `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.clonedRevisionId}`,
        userA.cookie,
        "PATCH",
        { title: "Mechanics assessment, revised" },
      );
      assert.equal(newDraft.status, 200);
      const newPublished = await send(
        `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.clonedRevisionId}/publish`,
        userA.cookie,
        "POST",
      );
      assert.equal(newPublished.status, 200);
      assert.equal((await newPublished.json()).revision.version, 2);

      const historicalNote = await prisma.assessmentReference.findFirstOrThrow({
        where: { userId: userA.id, id: testContext.noteReferenceId },
      });
      const latestNote = await prisma.assessmentReference.findFirstOrThrow({
        where: {
          userId: userA.id,
          revisionId: testContext.clonedRevisionId,
          noteId: testContext.noteId,
        },
      });
      assert.equal(historicalNote.sourceContentSnapshot, "Publication-time lecture notes.");
      assert.equal(latestNote.sourceContentSnapshot, "Content changed after revision one.");
      assert.notEqual(latestNote.sourceContentHash, historicalNote.sourceContentHash);
    });

    await t.test("archiving preserves all published revisions and their references", async () => {
      const archived = await send(
        `/evaluations/assessments/${testContext.assessmentId}/archive`,
        userA.cookie,
        "PATCH",
        { archived: true },
      );
      assert.equal(archived.status, 200);
      assert.ok((await archived.json()).assessment.archivedAt);
      assert.equal(
        (await send(
          `/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.clonedRevisionId}`,
          userA.cookie,
          "PATCH",
          { title: "Archived draft edit" },
        )).status,
        409,
      );
      assert.equal(
        (await send(`/evaluations/assessments?archived=true`, userA.cookie)).status,
        200,
      );
      assert.equal(
        (await send(`/evaluations/assessments/${testContext.assessmentId}/revisions/${testContext.revisionId}`, userA.cookie)).status,
        200,
      );
      assert.equal(
        await prisma.evaluationAssessmentRevision.count({
          where: { userId: userA.id, assessmentId: testContext.assessmentId },
        }),
        2,
      );
      assert.equal(
        await prisma.assessmentReference.count({
          where: { userId: userA.id, revisionId: testContext.revisionId },
        }),
        3,
      );
      const restored = await send(
        `/evaluations/assessments/${testContext.assessmentId}/archive`,
        userA.cookie,
        "PATCH",
        { archived: false },
      );
      assert.equal((await restored.json()).assessment.archivedAt, null);
    });
  } finally {
    try {
      if (assessmentIds.length > 0) {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`ALTER TABLE "EvaluationAssessmentRevision" DISABLE TRIGGER "EvaluationAssessmentRevision_immutable"`;
          await tx.$executeRaw`ALTER TABLE "AssessmentQuestion" DISABLE TRIGGER "AssessmentQuestion_draft_only"`;
          await tx.$executeRaw`ALTER TABLE "QuestionCriterion" DISABLE TRIGGER "QuestionCriterion_draft_only"`;
          await tx.$executeRaw`ALTER TABLE "AssessmentReference" DISABLE TRIGGER "AssessmentReference_draft_only"`;
          await tx.assessmentReference.deleteMany({ where: { userId: { in: userIds } } });
          await tx.questionCriterion.deleteMany({ where: { userId: { in: userIds } } });
          await tx.assessmentQuestion.deleteMany({ where: { userId: { in: userIds } } });
          await tx.evaluationAssessmentRevision.deleteMany({ where: { userId: { in: userIds } } });
          await tx.evaluationAssessment.deleteMany({ where: { userId: { in: userIds } } });
          await tx.$executeRaw`ALTER TABLE "EvaluationAssessmentRevision" ENABLE TRIGGER "EvaluationAssessmentRevision_immutable"`;
          await tx.$executeRaw`ALTER TABLE "AssessmentQuestion" ENABLE TRIGGER "AssessmentQuestion_draft_only"`;
          await tx.$executeRaw`ALTER TABLE "QuestionCriterion" ENABLE TRIGGER "QuestionCriterion_draft_only"`;
          await tx.$executeRaw`ALTER TABLE "AssessmentReference" ENABLE TRIGGER "AssessmentReference_draft_only"`;
        }, { maxWait: 10_000, timeout: 30_000 });
      }
      if (entryIds.length > 0) {
        await prisma.knowledgeEntry.deleteMany({
          where: { id: { in: entryIds }, userId: { in: userIds } },
        });
      }
      if (noteIds.length > 0) {
        await prisma.note.deleteMany({
          where: { id: { in: noteIds }, userId: { in: userIds } },
        });
      }
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      const serverClosed = new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      server.closeAllConnections();
      await serverClosed;
      await prisma.$disconnect();
    }
  }
});

const testContext: {
  assessmentId: string;
  revisionId: string;
  questionId: string;
  criterionId: string;
  secondQuestionId: string;
  noteId: string;
  entryId: string;
  foreignNoteId: string;
  foreignEntryId: string;
  noteReferenceId: string;
  entryReferenceId: string;
  externalReferenceId: string;
  publishedAt: string;
  clonedRevisionId: string;
} = {
  assessmentId: "",
  revisionId: "",
  questionId: "",
  criterionId: "",
  secondQuestionId: "",
  noteId: "",
  entryId: "",
  foreignNoteId: "",
  foreignEntryId: "",
  noteReferenceId: "",
  entryReferenceId: "",
  externalReferenceId: "",
  publishedAt: "",
  clonedRevisionId: "",
};
