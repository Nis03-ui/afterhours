import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { createSessionToken, hashSessionToken, sessionCookieName, sessionLifetimeMs } from "../src/lib/session-token.js";

async function createTestUser(): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: { email: `attempt-${randomUUID()}@example.test`, passwordHash: "test" },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + sessionLifetimeMs) },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("published assessment attempts, snapshots, submission, grading, and history", async () => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];

  const send = (path: string, cookie: string, method = "GET", body?: unknown) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN, cookie };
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

    const created = await send("/evaluations/assessments", userA.cookie, "POST", {
      title: "Attempt assessment",
      description: "Snapshot test",
      subject: "Physics",
      courseCode: null,
      institution: null,
      academicYear: null,
      allowMultipleAttempts: true,
      timeLimitMinutes: 30,
    });
    assert.equal(created.status, 201);
    const assessment = await created.json();
    const assessmentId = assessment.assessment.assessmentId;
    let revisionId = assessment.assessment.revision.id;

    const mc = await send(
      `/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions`,
      userA.cookie,
      "POST",
      {
        prompt: "Which number is even?",
        type: "MULTIPLE_CHOICE",
        maxMarks: 10,
        difficulty: "EASY",
        choices: ["2", "3"],
        correctAnswer: "2",
        modelAnswer: null,
      },
    );
    assert.equal(mc.status, 201);
    const mcQuestion = await mc.json();

    const subject = await send(
      `/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions`,
      userA.cookie,
      "POST",
      {
        prompt: "Explain conservation of energy.",
        type: "SHORT_ANSWER",
        maxMarks: 10,
        difficulty: "MEDIUM",
        choices: [],
        correctAnswer: null,
        modelAnswer: "Energy is conserved in a closed system.",
      },
    );
    assert.equal(subject.status, 201);
    const subjectiveQuestion = await subject.json();

    for (const question of [mcQuestion.question, subjectiveQuestion.question]) {
      const criterion = await send(
        `/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${question.id}/criteria`,
        userA.cookie,
        "POST",
        { description: "Complete response", maxMarks: question.maxMarks },
      );
      assert.equal(criterion.status, 201);
    }

    const published = await send(
      `/evaluations/assessments/${assessmentId}/revisions/${revisionId}/publish`,
      userA.cookie,
      "POST",
    );
    assert.equal(published.status, 200);

    const started = await send(
      `/evaluations/assessments/${assessmentId}/attempts`,
      userA.cookie,
      "POST",
      { revisionId },
    );
    assert.equal(started.status, 201);
    const startedBody = await started.json();
    const attemptId = startedBody.attempt.id;
    assert.equal(startedBody.attempt.snapshotRevisionVersion, 1);
    assert.equal(startedBody.attempt.snapshot.questions.length, 2);
    assert.equal(startedBody.attempt.snapshot.questions[0].correctAnswer, undefined);
    assert.equal(startedBody.attempt.snapshot.questions[1].modelAnswer, undefined);
    assert.ok(startedBody.attempt.deadlineAt);

    assert.equal(
      (await send(`/evaluations/attempts/${attemptId}`, userB.cookie)).status,
      404,
    );

    const saved = await send(`/evaluations/attempts/${attemptId}/answers`, userA.cookie, "PATCH", {
      answers: [
        { questionId: mcQuestion.question.id, selectedChoices: ["2"] },
        { questionId: subjectiveQuestion.question.id, answerText: "Energy remains in the system." },
      ],
    });
    assert.equal(saved.status, 200);
    const savedBody = await saved.json();
    assert.equal(
      savedBody.attempt.answers.find(
        (answer: { questionId: string }) => answer.questionId === mcQuestion.question.id,
      ).questionSnapshot.correctAnswer,
      undefined,
    );

    const submitted = await send(`/evaluations/attempts/${attemptId}/submit`, userA.cookie, "POST", {});
    assert.equal(submitted.status, 200);
    const submittedBody = await submitted.json();
    assert.equal(submittedBody.attempt.status, "SUBMITTED");
    assert.equal(submittedBody.attempt.snapshot.questions[0].correctAnswer, "2");
    assert.equal(
      (await send(`/evaluations/attempts/${attemptId}/answers`, userA.cookie, "PATCH", {
        answers: [{ questionId: mcQuestion.question.id, selectedChoices: ["3"] }],
      })).status,
      409,
    );

    const shortAnswer = submittedBody.attempt.answers.find(
      (answer: { questionId: string }) => answer.questionId === subjectiveQuestion.question.id,
    );
    const graded = await send(
      `/evaluations/attempts/${attemptId}/answers/${shortAnswer.id}/grade`,
      userA.cookie,
      "PATCH",
      {
        awardedMarks: 8,
        feedback: "Strong explanation",
        criterionGrades: [{
          criterionId: submittedBody.attempt.snapshot.questions[1].criteria[0].id,
          awardedMarks: 8,
          feedback: "Nearly complete",
        }],
      },
    );
    assert.equal(graded.status, 200);
    const gradedBody = await graded.json();
    assert.equal(gradedBody.attempt.status, "GRADED");
    assert.equal(gradedBody.attempt.score, 18);
    assert.equal(gradedBody.attempt.percentage, 90);

    const history = await send(
      `/evaluations/assessments/${assessmentId}/attempts`,
      userA.cookie,
    );
    assert.equal(history.status, 200);
    const historyBody = await history.json();
    assert.equal(historyBody.attempts.length, 1);
    assert.equal(historyBody.bestScore, 18);
    assert.equal(historyBody.latestScore, 18);

    await prisma.note.findMany().catch(() => undefined);
  } finally {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`ALTER TABLE "EvaluationAttemptAnswer" DISABLE TRIGGER "EvaluationAttemptAnswer_immutable_after_submit"`;
      await tx.evaluationAttemptAnswer.deleteMany({ where: { userId: { in: userIds } } });
      await tx.evaluationAttempt.deleteMany({ where: { userId: { in: userIds } } });
      await tx.assessmentReference.deleteMany({ where: { userId: { in: userIds } } });
      await tx.questionCriterion.deleteMany({ where: { userId: { in: userIds } } });
      await tx.assessmentQuestion.deleteMany({ where: { userId: { in: userIds } } });
      await tx.evaluationAssessmentRevision.deleteMany({ where: { userId: { in: userIds } } });
      await tx.evaluationAssessment.deleteMany({ where: { userId: { in: userIds } } });
      await tx.$executeRaw`ALTER TABLE "EvaluationAttemptAnswer" ENABLE TRIGGER "EvaluationAttemptAnswer_immutable_after_submit"`;
    }).catch(() => undefined);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    await prisma.$disconnect();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
