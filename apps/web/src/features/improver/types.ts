export type ImproverDimension =
  | "CORRECTNESS"
  | "CLARITY"
  | "STRUCTURE"
  | "TECHNICAL_DEPTH"
  | "MATHEMATICAL_REASONING"
  | "CODE_QUALITY"
  | "COMPLETENESS";

export type ImproverSourceType =
  | "NOTE"
  | "MATHEMATICS_NOTE"
  | "KNOWLEDGE_ENTRY"
  | "PROJECT"
  | "EVALUATION_ANSWER"
  | "INTERVIEW_SUBMISSION"
  | "PASTED_TEXT";

export type ImproverFindingStatus = "OPEN" | "ACCEPTED" | "REJECTED" | "RESOLVED";
export type ImproverSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ImproverSourceOption {
  id: string;
  type: Exclude<ImproverSourceType, "PASTED_TEXT">;
  title: string;
  updatedAt: string;
}

export interface ImproverSourceSnapshot {
  id: string;
  sourceType: ImproverSourceType;
  sourceId: string | null;
  title: string;
  contentSnapshot: string;
  contentHash: string;
  sourceUpdatedAt: string | null;
  createdAt: string;
}

export interface ImproverFindingEvent {
  id: string;
  type: "CREATED" | "STATUS_CHANGED" | "NOTE_ADDED";
  fromStatus: ImproverFindingStatus | null;
  toStatus: ImproverFindingStatus | null;
  note: string | null;
  createdAt: string;
}

export interface ImproverFinding {
  id: string;
  reviewId: string;
  sourceSnapshotId: string;
  origin: "AI" | "MANUAL";
  dimension: ImproverDimension;
  severity: ImproverSeverity;
  title: string;
  evidence: string;
  explanation: string;
  suggestion: string;
  status: ImproverFindingStatus;
  createdAt: string;
  updatedAt: string;
  sourceSnapshot: Pick<ImproverSourceSnapshot, "id" | "title" | "sourceType"> &
    Partial<Pick<ImproverSourceSnapshot, "contentSnapshot" | "contentHash">>;
  events: ImproverFindingEvent[];
  review?: { id: string; title: string };
}

export interface ImproverReviewSummary {
  id: string;
  title: string;
  dimensions: ImproverDimension[];
  status: "READY" | "GENERATING" | "COMPLETED" | "FAILED";
  createdAt: string;
  updatedAt: string;
  _count: { sources: number; findings: number };
  executions: Array<{
    status: string;
    providerLabel: string;
    model: string | null;
    errorCode: string | null;
    finishedAt: string | null;
  }>;
}

export interface ImproverExecution {
  id: string;
  providerLabel: string;
  model: string | null;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "UNAVAILABLE";
  errorCode: string | null;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
}

export interface ImproverReview {
  id: string;
  title: string;
  dimensions: ImproverDimension[];
  status: "READY" | "GENERATING" | "COMPLETED" | "FAILED";
  createdAt: string;
  updatedAt: string;
  sources: ImproverSourceSnapshot[];
  findings: ImproverFinding[];
  executions: ImproverExecution[];
  _count?: { sources: number; findings: number };
}

export interface ImproverPage<T> {
  [key: string]: T | { page: number; limit: number; total: number; totalPages: number };
}
