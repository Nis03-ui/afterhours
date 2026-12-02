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
import { generateImproverReview } from "../src/services/improver.js";
import { ImproverProviderError } from "../src/services/improver-provider.js";

async function createTestUser(prefix: string): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: { email: `${prefix}-${randomUUID()}@example.test`, passwordHash: "test" },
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

test("Improver reviews snapshot selected sources, enforce ownership, and preserve finding history", async () => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userA = await createTestUser("improver-a");
  const userB = await createTestUser("improver-b");
  const originalContent = "The method is correct. Its assumptions are not explained.";
  const noteA = await prisma.note.create({
    data: { userId: userA.id, title: "Proof draft", content: originalContent },
    select: { id: true },
  });
  const noteB = await prisma.note.create({
    data: { userId: userB.id, title: "Private note", content: "Another user's material." },
    select: { id: true },
  });

  const send = (path: string, cookie: string, method = "GET", body?: unknown) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN, cookie };
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };
  const reviewPayload = (sourceId: string) => ({
    title: "Proof review",
    dimensions: ["CORRECTNESS", "CLARITY"],
    sources: [
      { type: "NOTE", sourceId },
      { type: "PASTED_TEXT", title: "Selected paragraph", content: "A separate excerpt chosen by the user." },
    ],
  });

  try {
    const sourceOptions = await send("/improver/sources?type=NOTE&page=1&limit=50", userA.cookie);
    assert.equal(sourceOptions.status, 200);
    const options = await sourceOptions.json();
    assert.equal(options.sources.some((source: { id: string }) => source.id === noteA.id), true);
    assert.equal(options.sources.some((source: { id: string }) => source.id === noteB.id), false);

    const crossUserSource = await send("/improver/reviews", userA.cookie, "POST", reviewPayload(noteB.id));
    assert.equal(crossUserSource.status, 404);

    const createdResponse = await send("/improver/reviews", userA.cookie, "POST", reviewPayload(noteA.id));
    assert.equal(createdResponse.status, 201);
    const createdBody = await createdResponse.json();
    const review = createdBody.review;
    assert.equal(review.status, "READY");
    assert.equal(review.sources.length, 2);
    const snapshot = review.sources[0];
    assert.equal(review.sources[1].sourceType, "PASTED_TEXT");
    assert.equal(review.sources[1].sourceId, null);
    assert.equal(review.sources[1].contentSnapshot.includes("A separate excerpt chosen by the user."), true);
    assert.equal(snapshot.contentSnapshot.includes(originalContent), true);
    assert.equal(
      snapshot.contentHash,
      createHash("sha256").update(snapshot.contentSnapshot, "utf8").digest("hex"),
    );
    await assert.rejects(
      generateImproverReview(userA.id, review.id, {
        label: "Unconfigured test provider",
        model: null,
        configured: false,
        review: async () => { throw new Error("Unconfigured provider must not run."); },
      }),
      (error: unknown) => error instanceof ImproverProviderError && error.status === 503,
    );
    const generated = await generateImproverReview(userA.id, review.id, {
      label: "Mock test provider",
      model: "test-model",
      configured: true,
      review: async () => [{
        sourceSnapshotId: snapshot.id,
        dimension: "CORRECTNESS",
        severity: "LOW",
        title: "State the assumption",
        evidence: "The method is correct.",
        explanation: "The claim cannot be checked without its assumptions.",
        suggestion: "List the assumptions before the proof.",
      }],
    });
    assert.equal(generated.review.status, "COMPLETED");
    assert.equal(generated.review.findings[0].origin, "AI");

    assert.equal((await send(`/improver/reviews/${review.id}`, userB.cookie)).status, 404);
    assert.equal((await send(`/improver/findings?reviewId=${review.id}`, userB.cookie)).status, 200);

    await prisma.note.update({
      where: { id: noteA.id },
      data: { content: "The original note was deliberately revised after this review." },
    });
    const reviewedResponse = await send(`/improver/reviews/${review.id}`, userA.cookie);
    assert.equal(reviewedResponse.status, 200);
    const reviewedBody = await reviewedResponse.json();
    assert.equal(reviewedBody.review.status, "COMPLETED");
    assert.equal(reviewedBody.review.executions.some((execution: { status: string }) => execution.status === "UNAVAILABLE"), true);
    assert.equal(reviewedBody.review.executions.some((execution: { status: string }) => execution.status === "SUCCEEDED"), true);
    assert.equal(reviewedBody.review.sources[0].contentSnapshot.includes(originalContent), true);
    assert.equal(reviewedBody.review.sources[0].contentSnapshot.includes("deliberately revised"), false);
    assert.equal(reviewedBody.review.findings.length, 1);

    const invalidEvidence = await send(`/improver/reviews/${review.id}/findings`, userA.cookie, "POST", {
      sourceSnapshotId: snapshot.id,
      dimension: "CLARITY",
      severity: "MEDIUM",
      title: "Untraceable claim",
      evidence: "This quote is not in the source.",
      explanation: "This evidence was not selected.",
      suggestion: "Use a source excerpt.",
    });
    assert.equal(invalidEvidence.status, 400);

    const findingResponse = await send(`/improver/reviews/${review.id}/findings`, userA.cookie, "POST", {
      sourceSnapshotId: snapshot.id,
      dimension: "CLARITY",
      severity: "MEDIUM",
      title: "Explain the assumptions",
      evidence: "Its assumptions are not explained.",
      explanation: "The reasoning is difficult to verify without the assumptions.",
      suggestion: "State the required assumptions before the proof.",
    });
    assert.equal(findingResponse.status, 201);
    const finding = (await findingResponse.json()).finding;
    assert.equal(finding.origin, "MANUAL");
    assert.equal((await send(`/improver/findings/${finding.id}`, userB.cookie, "PATCH", { status: "ACCEPTED" })).status, 404);
    assert.equal((await send(`/improver/findings/${finding.id}`, userA.cookie, "PATCH", { status: "ACCEPTED" })).status, 200);
    assert.equal((await send(`/improver/findings/${finding.id}`, userA.cookie, "PATCH", { status: "REJECTED" })).status, 409);

    const noteResponse = await send(`/improver/findings/${finding.id}/notes`, userA.cookie, "POST", {
      note: "I will revise the assumption paragraph.",
    });
    assert.equal(noteResponse.status, 201);
    const detail = await (await send(`/improver/reviews/${review.id}`, userA.cookie)).json();
    const manualFinding = detail.review.findings.find((item: { id: string }) => item.id === finding.id);
    assert.equal(manualFinding.events.some((event: { note: string | null }) =>
      event.note === "I will revise the assumption paragraph.",
    ), true);
    assert.equal(manualFinding.events.some((event: { fromStatus: string | null; toStatus: string | null }) =>
      event.fromStatus === "OPEN" && event.toStatus === "ACCEPTED",
    ), true);

    await assert.rejects(prisma.improverSourceSnapshot.update({
      where: { id: snapshot.id },
      data: { contentSnapshot: "Attempted snapshot rewrite." },
    }));

    const providerStatusResponse = await send("/improver/status", userA.cookie);
    assert.equal(providerStatusResponse.status, 200);
    const providerStatus = await providerStatusResponse.json();
    assert.deepEqual(Object.keys(providerStatus.provider).sort(), ["configured", "message", "model", "provider"]);
    assert.equal(JSON.stringify(providerStatus).includes(env.IMPROVER_AI_API_KEY ?? "\u0000"), false);
  } finally {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`ALTER TABLE "ImproverFindingEvent" DISABLE TRIGGER "ImproverFindingEvent_immutable"`;
      await tx.$executeRaw`ALTER TABLE "ImproverSourceSnapshot" DISABLE TRIGGER "ImproverSourceSnapshot_immutable"`;
      await tx.improverFindingEvent.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.improverFinding.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.improverExecution.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.improverSourceSnapshot.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.improverReview.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.$executeRaw`ALTER TABLE "ImproverFindingEvent" ENABLE TRIGGER "ImproverFindingEvent_immutable"`;
      await tx.$executeRaw`ALTER TABLE "ImproverSourceSnapshot" ENABLE TRIGGER "ImproverSourceSnapshot_immutable"`;
    }).catch(() => undefined);
    await prisma.session.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.note.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
