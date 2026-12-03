import assert from "node:assert/strict";
import { test } from "node:test";
import { apiRequest } from "../src/lib/api-client";

test("API client supports the same-origin Vercel proxy path", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  let requestedUrl: string | undefined;
  process.env.NEXT_PUBLIC_API_BASE_URL = "/api";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return Response.json({ status: "ok" });
  };

  try {
    const response = await apiRequest<{ status: string }>("/health");
    assert.equal(requestedUrl, "/api/health");
    assert.deepEqual(response, { status: "ok" });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiBaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
    } else {
      process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    }
  }
});

test("API client does not allow requests to escape its proxy path", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "/api";
  globalThis.fetch = async () => {
    throw new Error("Fetch should not run for an escaped API path.");
  };

  try {
    await assert.rejects(apiRequest("/../auth"), /configured API path/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiBaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
    } else {
      process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    }
  }
});
