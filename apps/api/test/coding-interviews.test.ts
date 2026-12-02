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
    data: { email: `interview-${randomUUID()}@example.test`, passwordHash: "test" },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + sessionLifetimeMs) },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("coding interview library, snapshots, submissions, and ownership", async () => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userA = await createTestUser();
  const userB = await createTestUser();

  const send = (path: string, cookie: string, method = "GET", body?: unknown) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN, cookie };
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };

  try {
    const created = await send("/evaluations/interview/questions", userA.cookie, "POST", {
      title: "Two sum",
      description: "Return indices for two numbers.",
      category: "DATA_STRUCTURES_ALGORITHMS",
      topic: "Hash maps",
      difficulty: "EASY",
      constraints: "No duplicate answers.",
      examples: [{ input: "[2,7,11,15], 9", output: "[0,1]" }],
      inputDescription: "An array and target",
      outputDescription: "Two indices",
      starterCode: "function twoSum(nums, target) {}",
      language: "javascript",
      expectedConcepts: ["Hash map", "Complexity"],
      rubric: [],
      referenceSolution: "Use a hash map.",
    });
    assert.equal(created.status, 201);
    const question = (await created.json()).question;
    assert.equal(question.referenceSolution, undefined);

    const bRead = await send(`/evaluations/interview/questions/${question.id}`, userB.cookie);
    assert.equal(bRead.status, 404);

    const sessionResult = await send("/evaluations/interview/sessions", userA.cookie, "POST", {
      title: "Algorithms mock",
      difficulty: "EASY",
      durationMinutes: 60,
      questionIds: [question.id],
    });
    assert.equal(sessionResult.status, 201);
    const session = (await sessionResult.json()).session;
    assert.equal(session.submissions.length, 1);
    assert.equal(session.snapshot.questions[0].referenceSolution, undefined);
    assert.equal(session.submissions[0].questionSnapshot.referenceSolution, undefined);

    const saved = await send(`/evaluations/interview/sessions/${session.id}/submissions`, userA.cookie, "PATCH", {
      questionId: question.id,
      explanation: "Use a hash map.",
      approach: "Store complements.",
      code: "function twoSum(nums, target) { return [0, 1]; }",
      language: "javascript",
      timeComplexity: "O(n)",
      spaceComplexity: "O(n)",
      systemDesignNotes: "",
      testCases: [{ input: "[2,7],9", expected: "[0,1]", externallyObtained: true }],
      externalResults: [{ passed: true, source: "candidate runner" }],
    });
    assert.equal(saved.status, 200);

    const submitted = await send(`/evaluations/interview/sessions/${session.id}/submit`, userA.cookie, "POST", {
      selfEvaluation: [{
        questionId: question.id,
        criterionScores: [
          { name: "Correctness", score: 18, feedback: "Good" },
        ],
        feedback: "Clear approach",
        improvementNotes: "Add more edge-case tests",
      }],
      improvementNotes: "Practice hash-map problems",
    });
    assert.equal(submitted.status, 200);
    const submittedBody = (await submitted.json()).session;
    assert.equal(submittedBody.status, "SUBMITTED");
    assert.equal(submittedBody.snapshot.questions[0].referenceSolution, "Use a hash map.");
    assert.ok(submittedBody.submissions[0].score !== null);

    await send(`/evaluations/interview/sessions/${session.id}`, userB.cookie);
    assert.equal((await send(`/evaluations/interview/sessions/${session.id}`, userB.cookie)).status, 404);

    const changed = await send(`/evaluations/interview/questions/${question.id}`, userA.cookie, "PATCH", {
      title: "Updated two sum",
    });
    assert.equal(changed.status, 200);
    const review = await send(`/evaluations/interview/sessions/${session.id}`, userA.cookie);
    assert.equal(review.status, 200);
    const reviewBody = (await review.json()).session;
    assert.equal(reviewBody.snapshot.questions[0].title, "Two sum");

    const history = await send("/evaluations/interview/sessions", userA.cookie);
    assert.equal(history.status, 200);
    assert.equal((await history.json()).sessions.length, 1);
  } finally {
    await prisma.interviewSessionQuestion.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.interviewSession.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.interviewQuestion.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.session.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
