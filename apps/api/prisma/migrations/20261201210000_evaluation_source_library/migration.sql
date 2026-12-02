ALTER TYPE "EvaluationReferenceType" ADD VALUE 'UPLOADED_SOURCE';

CREATE TYPE "EvaluationSourceExtractionStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

CREATE TABLE "EvaluationSource" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "originalName" VARCHAR(255) NOT NULL,
    "displayName" VARCHAR(200) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" VARCHAR(200) NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "extractionStatus" "EvaluationSourceExtractionStatus" NOT NULL DEFAULT 'PENDING',
    "extractionError" VARCHAR(2000),
    "extractedText" TEXT,
    "extractionUpdatedAt" TIMESTAMPTZ(6),
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMPTZ(6),
    "deletedAt" TIMESTAMPTZ(6),
    CONSTRAINT "EvaluationSource_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EvaluationSource_size_check" CHECK ("sizeBytes" > 0)
);

ALTER TABLE "EvaluationSource"
    ADD CONSTRAINT "EvaluationSource_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "EvaluationSource_userId_id_key" ON "EvaluationSource"("userId", "id");
CREATE INDEX "EvaluationSource_userId_archivedAt_deletedAt_updatedAt_idx"
    ON "EvaluationSource"("userId", "archivedAt", "deletedAt", "updatedAt");
CREATE INDEX "EvaluationSource_userId_displayName_idx" ON "EvaluationSource"("userId", "displayName");

ALTER TABLE "AssessmentReference" ADD COLUMN "sourceId" UUID;

ALTER TABLE "AssessmentReference"
    ADD CONSTRAINT "AssessmentReference_userId_sourceId_fkey"
    FOREIGN KEY ("userId", "sourceId")
    REFERENCES "EvaluationSource"("userId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "AssessmentReference_userId_sourceId_idx"
    ON "AssessmentReference"("userId", "sourceId");
