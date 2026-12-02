import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { improverApi } from "../src/features/improver/improver-api";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const reviewId = "c733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const findingId = "d733f92a-1633-4f2c-9a9e-4ad132c1c50a";
const sourceId = "e733f92a-1633-4f2c-9a9e-4ad132c1c50a";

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

test("Improver API keeps explicit source selection and review actions authenticated", async () => {
  const requests = installResponses([
    jsonResponse({ provider: { configured: false, provider: null, model: null, message: "Unavailable" } }),
    jsonResponse({ sources: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ reviews: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ review: { id: reviewId } }, 201),
    jsonResponse({ review: { id: reviewId } }),
    jsonResponse({ review: { id: reviewId } }),
    jsonResponse({ findings: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ finding: { id: findingId } }, 201),
    jsonResponse({ finding: { id: findingId, status: "ACCEPTED" } }),
    jsonResponse({ event: { id: findingId, note: "Keep the evidence." } }, 201),
  ]);

  await improverApi.providerStatus();
  await improverApi.sources({ type: "NOTE", q: "draft", page: 1, limit: 20 });
  await improverApi.reviews({ q: "proof", status: "READY", page: 1, limit: 20 });
  await improverApi.createReview({
    dimensions: ["CORRECTNESS", "CLARITY"],
    sources: [
      { type: "NOTE", sourceId },
      { type: "PASTED_TEXT", title: "Selected paragraph", content: "Only this text." },
    ],
  });
  await improverApi.getReview(reviewId);
  await improverApi.generate(reviewId);
  await improverApi.findings({ status: "OPEN", severity: "HIGH", reviewId });
  await improverApi.createManualFinding(reviewId, {
    sourceSnapshotId: sourceId,
    dimension: "CLARITY",
    severity: "LOW",
    title: "Clarify",
    evidence: "Only this text.",
    explanation: "Needs context.",
    suggestion: "Name the subject.",
  });
  await improverApi.setFindingStatus(findingId, "ACCEPTED");
  await improverApi.addFindingNote(findingId, "Keep the evidence.");

  assert.equal(requests.length, 10);
  assert.deepEqual(
    requests.map(({ url, init }) => [url.pathname, init?.method ?? "GET", init?.credentials]),
    [
      ["/improver/status", "GET", "include"],
      ["/improver/sources", "GET", "include"],
      ["/improver/reviews", "GET", "include"],
      ["/improver/reviews", "POST", "include"],
      [`/improver/reviews/${reviewId}`, "GET", "include"],
      [`/improver/reviews/${reviewId}/generate`, "POST", "include"],
      ["/improver/findings", "GET", "include"],
      [`/improver/reviews/${reviewId}/findings`, "POST", "include"],
      [`/improver/findings/${findingId}`, "PATCH", "include"],
      [`/improver/findings/${findingId}/notes`, "POST", "include"],
    ],
  );
  const body = JSON.parse(String(requests[3].init?.body)) as {
    sources: Array<Record<string, string>>;
  };
  assert.deepEqual(body.sources, [
    { type: "NOTE", sourceId },
    { type: "PASTED_TEXT", title: "Selected paragraph", content: "Only this text." },
  ]);
});
