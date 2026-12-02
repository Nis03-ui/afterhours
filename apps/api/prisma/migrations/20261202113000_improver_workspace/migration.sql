CREATE TYPE "ImproverReviewStatus" AS ENUM ('READY', 'GENERATING', 'COMPLETED', 'FAILED');
CREATE TYPE "ImproverSourceType" AS ENUM (
  'NOTE',
  'MATHEMATICS_NOTE',
  'KNOWLEDGE_ENTRY',
  'PROJECT',
  'EVALUATION_ANSWER',
  'INTERVIEW_SUBMISSION',
  'PASTED_TEXT'
);
CREATE TYPE "ImproverDimension" AS ENUM (
  'CORRECTNESS',
  'CLARITY',
  'STRUCTURE',
  'TECHNICAL_DEPTH',
  'MATHEMATICAL_REASONING',
  'CODE_QUALITY',
  'COMPLETENESS'
);
CREATE TYPE "ImproverSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "ImproverFindingStatus" AS ENUM ('OPEN', 'ACCEPTED', 'REJECTED', 'RESOLVED');
CREATE TYPE "ImproverFindingOrigin" AS ENUM ('AI', 'MANUAL');
CREATE TYPE "ImproverFindingEventType" AS ENUM ('CREATED', 'STATUS_CHANGED', 'NOTE_ADDED');
CREATE TYPE "ImproverExecutionStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'UNAVAILABLE');

CREATE TABLE "ImproverReview" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "dimensions" "ImproverDimension"[] NOT NULL,
  "status" "ImproverReviewStatus" NOT NULL DEFAULT 'READY',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImproverReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ImproverReview_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "ImproverReview_dimensions_check" CHECK (cardinality("dimensions") > 0)
);
ALTER TABLE "ImproverReview" ADD CONSTRAINT "ImproverReview_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ImproverReview_userId_status_createdAt_idx"
  ON "ImproverReview"("userId", "status", "createdAt");
CREATE INDEX "ImproverReview_userId_title_idx"
  ON "ImproverReview"("userId", "title");

CREATE TABLE "ImproverSourceSnapshot" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reviewId" UUID NOT NULL,
  "sourceType" "ImproverSourceType" NOT NULL,
  "sourceId" UUID,
  "title" VARCHAR(200) NOT NULL,
  "contentSnapshot" TEXT NOT NULL,
  "contentHash" CHAR(64) NOT NULL,
  "sourceUpdatedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImproverSourceSnapshot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ImproverSourceSnapshot_userId_reviewId_id_key" UNIQUE ("userId", "reviewId", "id"),
  CONSTRAINT "ImproverSourceSnapshot_hash_check" CHECK ("contentHash" ~ '^[0-9a-f]{64}$')
);
ALTER TABLE "ImproverSourceSnapshot" ADD CONSTRAINT "ImproverSourceSnapshot_userId_reviewId_fkey"
  FOREIGN KEY ("userId", "reviewId") REFERENCES "ImproverReview"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ImproverSourceSnapshot_userId_reviewId_sourceType_idx"
  ON "ImproverSourceSnapshot"("userId", "reviewId", "sourceType");

CREATE TABLE "ImproverFinding" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reviewId" UUID NOT NULL,
  "sourceSnapshotId" UUID NOT NULL,
  "origin" "ImproverFindingOrigin" NOT NULL,
  "dimension" "ImproverDimension" NOT NULL,
  "severity" "ImproverSeverity" NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "evidence" TEXT NOT NULL,
  "explanation" TEXT NOT NULL,
  "suggestion" TEXT NOT NULL,
  "status" "ImproverFindingStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImproverFinding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ImproverFinding_userId_id_key" UNIQUE ("userId", "id")
);
ALTER TABLE "ImproverFinding" ADD CONSTRAINT "ImproverFinding_userId_reviewId_fkey"
  FOREIGN KEY ("userId", "reviewId") REFERENCES "ImproverReview"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImproverFinding" ADD CONSTRAINT "ImproverFinding_userId_reviewId_sourceSnapshotId_fkey"
  FOREIGN KEY ("userId", "reviewId", "sourceSnapshotId")
  REFERENCES "ImproverSourceSnapshot"("userId", "reviewId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ImproverFinding_userId_reviewId_status_severity_idx"
  ON "ImproverFinding"("userId", "reviewId", "status", "severity");
CREATE INDEX "ImproverFinding_userId_sourceSnapshotId_idx"
  ON "ImproverFinding"("userId", "sourceSnapshotId");

CREATE TABLE "ImproverFindingEvent" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "findingId" UUID NOT NULL,
  "type" "ImproverFindingEventType" NOT NULL,
  "fromStatus" "ImproverFindingStatus",
  "toStatus" "ImproverFindingStatus",
  "note" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ImproverFindingEvent_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ImproverFindingEvent" ADD CONSTRAINT "ImproverFindingEvent_userId_findingId_fkey"
  FOREIGN KEY ("userId", "findingId") REFERENCES "ImproverFinding"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ImproverFindingEvent_userId_findingId_createdAt_idx"
  ON "ImproverFindingEvent"("userId", "findingId", "createdAt");

CREATE TABLE "ImproverExecution" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reviewId" UUID NOT NULL,
  "providerLabel" VARCHAR(80) NOT NULL,
  "model" VARCHAR(160),
  "status" "ImproverExecutionStatus" NOT NULL,
  "errorCode" VARCHAR(80),
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMPTZ(6),
  "durationMs" INTEGER,
  CONSTRAINT "ImproverExecution_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ImproverExecution" ADD CONSTRAINT "ImproverExecution_userId_reviewId_fkey"
  FOREIGN KEY ("userId", "reviewId") REFERENCES "ImproverReview"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ImproverExecution_userId_reviewId_startedAt_idx"
  ON "ImproverExecution"("userId", "reviewId", "startedAt");

CREATE FUNCTION prevent_improver_history_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Improver snapshots and finding events are immutable'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ImproverSourceSnapshot_immutable"
  BEFORE UPDATE OR DELETE ON "ImproverSourceSnapshot"
  FOR EACH ROW EXECUTE FUNCTION prevent_improver_history_mutation();
CREATE TRIGGER "ImproverFindingEvent_immutable"
  BEFORE UPDATE OR DELETE ON "ImproverFindingEvent"
  FOR EACH ROW EXECUTE FUNCTION prevent_improver_history_mutation();
