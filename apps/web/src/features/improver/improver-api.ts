import { apiRequest } from "@/lib/api-client";
import type {
  ImproverDimension,
  ImproverFinding,
  ImproverFindingStatus,
  ImproverReview,
  ImproverSeverity,
  ImproverSourceOption,
  ImproverSourceType,
} from "./types";

function queryString(values: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}

export type SourceSelection =
  | { type: Exclude<ImproverSourceType, "PASTED_TEXT">; sourceId: string }
  | { type: "PASTED_TEXT"; title: string; content: string };

export const improverApi = {
  providerStatus(): Promise<{
    provider: { configured: boolean; provider: string | null; model: string | null; message: string };
  }> {
    return apiRequest("/improver/status", { expectedStatus: 200 });
  },

  sources(query: {
    type: Exclude<ImproverSourceType, "PASTED_TEXT">;
    q?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    sources: ImproverSourceOption[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    return apiRequest(`/improver/sources?${queryString(query)}`, { expectedStatus: 200 });
  },

  reviews(query: {
    q?: string;
    status?: string;
    findingStatus?: ImproverFindingStatus;
    page?: number;
    limit?: number;
  }): Promise<{
    reviews: Array<{
      id: string;
      title: string;
      status: ImproverReview["status"];
      dimensions: ImproverDimension[];
      createdAt: string;
      updatedAt: string;
      _count: { sources: number; findings: number };
      executions: Array<{ status: string; providerLabel: string; model: string | null; errorCode: string | null; finishedAt: string | null }>;
    }>;
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    return apiRequest(`/improver/reviews?${queryString(query)}`, { expectedStatus: 200 });
  },

  createReview(input: {
    title?: string;
    dimensions: ImproverDimension[];
    sources: SourceSelection[];
  }): Promise<{ review: ImproverReview }> {
    return apiRequest("/improver/reviews", { method: "POST", body: input, expectedStatus: 201 });
  },

  getReview(id: string): Promise<{ review: ImproverReview }> {
    return apiRequest(`/improver/reviews/${encodeURIComponent(id)}`, { expectedStatus: 200 });
  },

  generate(id: string): Promise<{ review: ImproverReview }> {
    return apiRequest(`/improver/reviews/${encodeURIComponent(id)}/generate`, {
      method: "POST",
      body: {},
      expectedStatus: 200,
    });
  },

  findings(query: {
    q?: string;
    status?: ImproverFindingStatus;
    severity?: ImproverSeverity;
    dimension?: ImproverDimension;
    reviewId?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    findings: ImproverFinding[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    return apiRequest(`/improver/findings?${queryString(query)}`, { expectedStatus: 200 });
  },

  createManualFinding(reviewId: string, input: {
    sourceSnapshotId: string;
    dimension: ImproverDimension;
    severity: ImproverSeverity;
    title: string;
    evidence: string;
    explanation: string;
    suggestion: string;
  }): Promise<{ finding: ImproverFinding }> {
    return apiRequest(`/improver/reviews/${encodeURIComponent(reviewId)}/findings`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  setFindingStatus(id: string, status: ImproverFindingStatus): Promise<{ finding: { id: string; status: ImproverFindingStatus } }> {
    return apiRequest(`/improver/findings/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { status },
      expectedStatus: 200,
    });
  },

  addFindingNote(id: string, note: string): Promise<{ event: { id: string; note: string; createdAt: string } }> {
    return apiRequest(`/improver/findings/${encodeURIComponent(id)}/notes`, {
      method: "POST",
      body: { note },
      expectedStatus: 201,
    });
  },
};
