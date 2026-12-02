CREATE TYPE "InterviewCategory" AS ENUM (
  'DATA_STRUCTURES_ALGORITHMS',
  'PYTHON',
  'C_SHARP',
  'MACHINE_LEARNING',
  'DEEP_LEARNING',
  'COMPUTER_VISION',
  'NLP',
  'RAG_LLM',
  'SYSTEM_DESIGN'
);

CREATE TYPE "InterviewSessionStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED');
CREATE TYPE "InterviewSubmissionStatus" AS ENUM ('SAVED', 'SUBMITTED');

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "_unused" BOOLEAN;
ALTER TABLE "User" DROP COLUMN IF EXISTS "_unused";

CREATE TABLE "InterviewQuestion" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT NOT NULL,
  "category" "InterviewCategory" NOT NULL,
  "topic" VARCHAR(160) NOT NULL,
  "difficulty" "EvaluationDifficulty" NOT NULL,
  "constraints" TEXT NOT NULL DEFAULT '',
  "examples" JSONB NOT NULL DEFAULT '[]',
  "inputDescription" TEXT NOT NULL DEFAULT '',
  "outputDescription" TEXT NOT NULL DEFAULT '',
  "starterCode" TEXT NOT NULL DEFAULT '',
  "language" VARCHAR(40) NOT NULL DEFAULT 'typescript',
  "expectedConcepts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rubric" JSONB NOT NULL DEFAULT '[]',
  "referenceSolution" TEXT NOT NULL DEFAULT '',
  "archivedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterviewQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InterviewQuestion_userId_id_key" UNIQUE ("userId", "id")
);

ALTER TABLE "InterviewQuestion"
  ADD CONSTRAINT "InterviewQuestion_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "InterviewQuestion_userId_archivedAt_category_difficulty_updatedAt_idx"
  ON "InterviewQuestion"("userId", "archivedAt", "category", "difficulty", "updatedAt");
CREATE INDEX "InterviewQuestion_userId_topic_idx" ON "InterviewQuestion"("userId", "topic");

CREATE TABLE "InterviewSession" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "difficulty" "EvaluationDifficulty" NOT NULL,
  "durationMinutes" INTEGER NOT NULL,
  "status" "InterviewSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "snapshot" JSONB NOT NULL,
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deadlineAt" TIMESTAMPTZ(6) NOT NULL,
  "submittedAt" TIMESTAMPTZ(6),
  "score" DECIMAL(5,2),
  "totalScore" DECIMAL(5,2) NOT NULL DEFAULT 100,
  "improvementNotes" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterviewSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InterviewSession_userId_id_key" UNIQUE ("userId", "id")
);

ALTER TABLE "InterviewSession"
  ADD CONSTRAINT "InterviewSession_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "InterviewSession_userId_status_startedAt_idx" ON "InterviewSession"("userId", "status", "startedAt");
CREATE INDEX "InterviewSession_userId_difficulty_startedAt_idx" ON "InterviewSession"("userId", "difficulty", "startedAt");

CREATE TABLE "InterviewSessionQuestion" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "questionId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "questionSnapshot" JSONB NOT NULL,
  "status" "InterviewSubmissionStatus" NOT NULL DEFAULT 'SAVED',
  "explanation" TEXT NOT NULL DEFAULT '',
  "approach" TEXT NOT NULL DEFAULT '',
  "code" TEXT NOT NULL DEFAULT '',
  "language" VARCHAR(40) NOT NULL DEFAULT 'typescript',
  "timeComplexity" VARCHAR(100) NOT NULL DEFAULT '',
  "spaceComplexity" VARCHAR(100) NOT NULL DEFAULT '',
  "systemDesignNotes" TEXT NOT NULL DEFAULT '',
  "testCases" JSONB NOT NULL DEFAULT '[]',
  "externalResults" JSONB NOT NULL DEFAULT '[]',
  "selfAssessment" JSONB NOT NULL DEFAULT '[]',
  "criterionScores" JSONB NOT NULL DEFAULT '[]',
  "feedback" TEXT NOT NULL DEFAULT '',
  "improvementNotes" TEXT NOT NULL DEFAULT '',
  "score" DECIMAL(5,2),
  "submittedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterviewSessionQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InterviewSessionQuestion_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "InterviewSessionQuestion_userId_sessionId_questionId_key" UNIQUE ("userId", "sessionId", "questionId"),
  CONSTRAINT "InterviewSessionQuestion_userId_sessionId_position_key" UNIQUE ("userId", "sessionId", "position")
);

ALTER TABLE "InterviewSessionQuestion"
  ADD CONSTRAINT "InterviewSessionQuestion_userId_sessionId_fkey"
  FOREIGN KEY ("userId", "sessionId") REFERENCES "InterviewSession"("userId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InterviewSessionQuestion"
  ADD CONSTRAINT "InterviewSessionQuestion_userId_questionId_fkey"
  FOREIGN KEY ("userId", "questionId") REFERENCES "InterviewQuestion"("userId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "InterviewSessionQuestion_userId_sessionId_position_idx"
  ON "InterviewSessionQuestion"("userId", "sessionId", "position");
