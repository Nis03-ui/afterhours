import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "../src/lib/api-client";
import { evaluationsApi } from "../src/features/evaluations/evaluations-api";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const assessmentId = "c733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const revisionId = "d733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const questionId = "e733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const criterionId = "f733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const referenceId = "a733f92a-1633-4f2c-9a9e-4ad132c1c50a";

function installResponses(responses: Response[]) {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    const response = responses.shift();
    if (!response) throw new Error("Unexpected API request.");
    return response;
  };
  return requests;
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiBaseUrl === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
  else process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
});

test("Evaluation API supports assessment authoring, references, and publication", async () => {
  const publishedRevision = {
    id: revisionId,
    status: "PUBLISHED",
    version: 1,
    questions: [],
    references: [],
  };
  const draftRevision = {
    ...publishedRevision,
    status: "DRAFT",
    version: 2,
  };
  const requests = installResponses([
    jsonResponse({ assessments: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ assessment: { assessmentId, revision: draftRevision } }, 201),
    jsonResponse({ assessment: { id: assessmentId, revisions: [] } }),
    jsonResponse({ revision: draftRevision }),
    jsonResponse({ revision: draftRevision }),
    jsonResponse({ question: { id: questionId, criteria: [] } }, 201),
    jsonResponse({ question: { id: questionId, criteria: [] } }),
    jsonResponse({ revision: draftRevision }),
    jsonResponse({ revision: draftRevision }),
    jsonResponse({ criterion: { id: criterionId } }, 201),
    jsonResponse({ criterion: { id: criterionId } }),
    new Response(null, { status: 204 }),
    jsonResponse({ references: [{ id: questionId, title: "Lecture note", type: "NOTE", updatedAt: "2026-01-01T00:00:00.000Z" }] }),
    jsonResponse({ reference: { id: referenceId, type: "NOTE", captured: false } }, 201),
    jsonResponse({ reference: { id: referenceId, type: "EXTERNAL", captured: false } }, 201),
    new Response(null, { status: 204 }),
    jsonResponse({ revision: publishedRevision, totalMarks: 10 }),
    jsonResponse({ revision: draftRevision }, 201),
    jsonResponse({ assessment: { id: assessmentId, archivedAt: "2026-01-01T00:00:00.000Z", revisions: [] } }),
  ]);

  await evaluationsApi.list({ page: 1, limit: 20, q: "mechanics", archived: false });
  await evaluationsApi.create({
    title: "Mechanics",
    description: "",
    subject: "Physics",
    courseCode: "PHY-101",
    institution: null,
    academicYear: null,
  });
  await evaluationsApi.getAssessment(assessmentId);
  await evaluationsApi.getRevision(assessmentId, revisionId);
  await evaluationsApi.updateRevision(assessmentId, revisionId, { title: "Updated" });
  await evaluationsApi.createQuestion(assessmentId, revisionId, {
    prompt: "State the principle.",
    type: "SHORT_ANSWER",
    maxMarks: 10,
    difficulty: "MEDIUM",
    choices: [],
  });
  await evaluationsApi.updateQuestion(assessmentId, revisionId, questionId, { maxMarks: 12 });
  await evaluationsApi.reorderQuestions(assessmentId, revisionId, [questionId]);
  await evaluationsApi.deleteQuestion(assessmentId, revisionId, questionId);
  await evaluationsApi.createCriterion(assessmentId, revisionId, questionId, {
    description: "States the principle",
    maxMarks: 10,
  });
  await evaluationsApi.updateCriterion(assessmentId, revisionId, questionId, criterionId, {
    maxMarks: 8,
  });
  await evaluationsApi.deleteCriterion(assessmentId, revisionId, questionId, criterionId);
  await evaluationsApi.searchReferences("lecture");
  await evaluationsApi.createReference(assessmentId, revisionId, {
    type: "NOTE",
    sourceId: questionId,
  });
  await evaluationsApi.createReference(assessmentId, revisionId, {
    type: "EXTERNAL",
    title: "Open textbook",
    url: "https://example.test/book",
  });
  await evaluationsApi.deleteReference(assessmentId, revisionId, referenceId);
  assert.equal((await evaluationsApi.publish(assessmentId, revisionId)).totalMarks, 10);
  assert.equal(
    (await evaluationsApi.cloneRevision(assessmentId, revisionId)).revision.status,
    "DRAFT",
  );
  await evaluationsApi.archive(assessmentId, true);

  assert.equal(requests.length, 19);
  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/evaluations/assessments", "GET", "include"],
      ["/evaluations/assessments", "POST", "include"],
      [`/evaluations/assessments/${assessmentId}`, "GET", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}`, "GET", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}`, "PATCH", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${questionId}`, "PATCH", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/order`, "PUT", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${questionId}`, "DELETE", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${questionId}/criteria`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${questionId}/criteria/${criterionId}`, "PATCH", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/questions/${questionId}/criteria/${criterionId}`, "DELETE", "include"],
      ["/evaluations/references", "GET", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/references`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/references`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/references/${referenceId}`, "DELETE", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions/${revisionId}/publish`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/revisions`, "POST", "include"],
      [`/evaluations/assessments/${assessmentId}/archive`, "PATCH", "include"],
    ],
  );
  assert.deepEqual(
    JSON.parse(String(requests[5]?.init?.body)),
    {
      prompt: "State the principle.",
      type: "SHORT_ANSWER",
      maxMarks: 10,
      difficulty: "MEDIUM",
      choices: [],
    },
  );
  assert.equal(
    JSON.parse(String(requests[13]?.init?.body)).sourceId,
    questionId,
  );
  assert.equal(
    Object.fromEntries(requests[0]?.url.searchParams.entries() ?? []).archived,
    "false",
  );
});

test("Evaluation API preserves immutable-revision errors", async () => {
  installResponses([
    jsonResponse({
      error: {
        code: "REVISION_READ_ONLY",
        message: "Published assessment revisions cannot be changed.",
      },
    }, 409),
  ]);
  await assert.rejects(
    evaluationsApi.updateRevision(assessmentId, revisionId, { title: "Changed" }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === "REVISION_READ_ONLY",
  );
});

test("Evaluation source API supports library, metadata, archive, and text contracts", async () => {
  installResponses([
    jsonResponse({ sources: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ source: { id: referenceId, displayName: "Uploaded.pdf", extractionStatus: "COMPLETED" } }, 201),
    jsonResponse({ source: { id: referenceId, displayName: "Renamed source", extractionStatus: "COMPLETED" } }),
    jsonResponse({ source: { id: referenceId, displayName: "Renamed source", archivedAt: "2026-01-01T00:00:00.000Z" } }),
    jsonResponse({ text: "Extracted text", truncated: false, extractionStatus: "COMPLETED", extractionError: null }),
    new Response(null, { status: 204 }),
  ]);

  await evaluationsApi.listSources({ page: 1, limit: 20, q: "pdf", archived: false });
  await evaluationsApi.uploadSource(new File(["PDF"], "Uploaded.pdf", { type: "application/pdf" }));
  await evaluationsApi.updateSource(referenceId, "Renamed source");
  await evaluationsApi.archiveSource(referenceId, true);
  await evaluationsApi.getSourceText(referenceId);
  await evaluationsApi.deleteSource(referenceId);
});

test("Evaluation attempt API supports start, save, submit, history, and grading", async () => {
  installResponses([
    jsonResponse({ attempt: { id: referenceId, status: "IN_PROGRESS", snapshot: { questions: [] }, answers: [] } }, 201),
    jsonResponse({ attempt: { id: referenceId, status: "IN_PROGRESS", snapshot: { questions: [] }, answers: [] } }),
    jsonResponse({ attempt: { id: referenceId, status: "SUBMITTED", snapshot: { questions: [] }, answers: [] } }),
    jsonResponse({ attempts: [], bestScore: null, latestScore: null, averageScore: null }),
    jsonResponse({ attempt: { id: referenceId, status: "GRADED", snapshot: { questions: [] }, answers: [] } }),
  ]);

  await evaluationsApi.startAttempt(assessmentId, revisionId);
  await evaluationsApi.saveAttemptAnswers(referenceId, [
    { questionId: questionId, answerText: "42" },
  ]);
  await evaluationsApi.submitAttempt(referenceId);
  await evaluationsApi.getAttemptHistory(assessmentId);
  await evaluationsApi.gradeAttemptAnswer(referenceId, criterionId, {
    awardedMarks: 8,
    feedback: "Good explanation",
  });
});

test("Coding interview API supports library, session, submission, and progress contracts", async () => {
  installResponses([
    jsonResponse({ questions: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ question: { id: questionId, title: "Two sum", referenceSolution: undefined } }, 201),
    jsonResponse({ question: { id: questionId, title: "Updated two sum" } }),
    jsonResponse({ question: { id: questionId, archivedAt: "2026-12-02T00:00:00.000Z" } }),
    jsonResponse({ session: { id: referenceId, status: "IN_PROGRESS", snapshot: { questions: [] }, submissions: [] } }, 201),
    jsonResponse({ sessions: [] }),
    jsonResponse({ session: { id: referenceId, status: "IN_PROGRESS", snapshot: { questions: [] }, submissions: [] } }),
    jsonResponse({ submission: { id: referenceId } }),
    jsonResponse({ session: { id: referenceId, status: "SUBMITTED", snapshot: { questions: [] }, submissions: [] } }),
    jsonResponse({ topics: [] }),
  ]);

  await evaluationsApi.listInterviewQuestions({ page: 1, limit: 20, category: "DATA_STRUCTURES_ALGORITHMS", difficulty: "MEDIUM" });
  await evaluationsApi.createInterviewQuestion({
    title: "Two sum",
    description: "Return indices.",
    category: "DATA_STRUCTURES_ALGORITHMS",
    topic: "Hash maps",
    difficulty: "MEDIUM",
  });
  await evaluationsApi.updateInterviewQuestion(questionId, { title: "Updated two sum" });
  await evaluationsApi.archiveInterviewQuestion(questionId, true);
  await evaluationsApi.createInterviewSession({
    title: "Algorithms",
    difficulty: "MEDIUM",
    durationMinutes: 60,
    questionIds: [questionId],
  });
  await evaluationsApi.listInterviewSessions();
  await evaluationsApi.getInterviewSession(referenceId);
  await evaluationsApi.saveInterviewSubmission(referenceId, { questionId, code: "test", explanation: "Approach" });
  await evaluationsApi.submitInterviewSession(referenceId, { improvementNotes: "Practice more" });
  await evaluationsApi.getInterviewTopicProgress();
});
