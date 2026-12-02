CREATE TYPE "EvaluationAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED', 'EXPIRED');
CREATE TYPE "EvaluationAnswerGradingStatus" AS ENUM ('PENDING', 'AUTO_GRADED', 'MANUAL_GRADED');

ALTER TABLE "EvaluationAssessmentRevision"
    ADD COLUMN "allowMultipleAttempts" BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN "timeLimitMinutes" INTEGER;

ALTER TABLE "EvaluationAssessmentRevision"
    ADD CONSTRAINT "EvaluationAssessmentRevision_time_limit_check"
    CHECK ("timeLimitMinutes" IS NULL OR ("timeLimitMinutes" > 0 AND "timeLimitMinutes" <= 1440));

ALTER TABLE "AssessmentQuestion"
    ADD COLUMN "correctAnswer" TEXT,
    ADD COLUMN "modelAnswer" TEXT;

CREATE TABLE "EvaluationAttempt" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "EvaluationAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "snapshot" JSONB NOT NULL,
    "snapshotRevisionVersion" INTEGER NOT NULL,
    "snapshotTitle" VARCHAR(200) NOT NULL,
    "snapshotSubject" VARCHAR(160) NOT NULL,
    "snapshotTotalMarks" DECIMAL(8,2) NOT NULL,
    "allowMultipleAttempts" BOOLEAN NOT NULL,
    "timeLimitMinutes" INTEGER,
    "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMPTZ(6),
    "submittedAt" TIMESTAMPTZ(6),
    "gradedAt" TIMESTAMPTZ(6),
    "score" DECIMAL(8,2),
    "percentage" DECIMAL(5,2),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvaluationAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EvaluationAttempt_attemptNumber_check" CHECK ("attemptNumber" > 0),
    CONSTRAINT "EvaluationAttempt_deadline_check" CHECK (
        ("timeLimitMinutes" IS NULL AND "deadlineAt" IS NULL)
        OR ("timeLimitMinutes" IS NOT NULL AND "deadlineAt" >= "startedAt")
    )
);

CREATE TABLE "EvaluationAttemptAnswer" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "questionSnapshot" JSONB NOT NULL,
    "answerText" TEXT,
    "selectedChoices" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "gradingStatus" "EvaluationAnswerGradingStatus" NOT NULL DEFAULT 'PENDING',
    "awardedMarks" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "feedback" TEXT NOT NULL DEFAULT '',
    "criterionGrades" JSONB NOT NULL DEFAULT '[]',
    "gradedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvaluationAttemptAnswer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EvaluationAttemptAnswer_position_check" CHECK ("position" >= 0),
    CONSTRAINT "EvaluationAttemptAnswer_marks_check" CHECK ("awardedMarks" >= 0)
);

CREATE UNIQUE INDEX "EvaluationAttempt_userId_id_key" ON "EvaluationAttempt"("userId", "id");
CREATE UNIQUE INDEX "EvaluationAttempt_userId_assessmentId_attemptNumber_key"
    ON "EvaluationAttempt"("userId", "assessmentId", "attemptNumber");
CREATE INDEX "EvaluationAttempt_userId_assessmentId_startedAt_idx"
    ON "EvaluationAttempt"("userId", "assessmentId", "startedAt");
CREATE INDEX "EvaluationAttempt_userId_status_deadlineAt_idx"
    ON "EvaluationAttempt"("userId", "status", "deadlineAt");

CREATE UNIQUE INDEX "EvaluationAttemptAnswer_userId_id_key" ON "EvaluationAttemptAnswer"("userId", "id");
CREATE UNIQUE INDEX "EvaluationAttemptAnswer_userId_attemptId_questionId_key"
    ON "EvaluationAttemptAnswer"("userId", "attemptId", "questionId");
CREATE UNIQUE INDEX "EvaluationAttemptAnswer_userId_attemptId_position_key"
    ON "EvaluationAttemptAnswer"("userId", "attemptId", "position");
CREATE INDEX "EvaluationAttemptAnswer_userId_attemptId_position_idx"
    ON "EvaluationAttemptAnswer"("userId", "attemptId", "position");

ALTER TABLE "EvaluationAttempt"
    ADD CONSTRAINT "EvaluationAttempt_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "EvaluationAttempt_userId_assessmentId_fkey"
    FOREIGN KEY ("userId", "assessmentId")
    REFERENCES "EvaluationAssessment"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "EvaluationAttempt_userId_revisionId_fkey"
    FOREIGN KEY ("userId", "revisionId")
    REFERENCES "EvaluationAssessmentRevision"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "EvaluationAttemptAnswer"
    ADD CONSTRAINT "EvaluationAttemptAnswer_userId_attemptId_fkey"
    FOREIGN KEY ("userId", "attemptId")
    REFERENCES "EvaluationAttempt"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "guard_evaluation_attempt_answer_mutation"()
RETURNS TRIGGER AS $$
DECLARE
    attempt_status "EvaluationAttemptStatus";
BEGIN
    SELECT "status" INTO attempt_status
    FROM "EvaluationAttempt"
    WHERE "userId" = COALESCE(NEW."userId", OLD."userId")
      AND "id" = COALESCE(NEW."attemptId", OLD."attemptId");
    IF TG_OP = 'DELETE' AND attempt_status IN ('SUBMITTED', 'GRADED', 'EXPIRED') THEN
        RAISE EXCEPTION 'Submitted attempt answers are immutable'
            USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE'
       AND attempt_status IN ('SUBMITTED', 'GRADED', 'EXPIRED')
       AND (
            NEW."questionId" IS DISTINCT FROM OLD."questionId"
            OR NEW."position" IS DISTINCT FROM OLD."position"
            OR NEW."questionSnapshot" IS DISTINCT FROM OLD."questionSnapshot"
            OR NEW."answerText" IS DISTINCT FROM OLD."answerText"
            OR NEW."selectedChoices" IS DISTINCT FROM OLD."selectedChoices"
       ) THEN
        RAISE EXCEPTION 'Submitted attempt answers are immutable'
            USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "EvaluationAttemptAnswer_immutable_after_submit"
BEFORE UPDATE OR DELETE ON "EvaluationAttemptAnswer"
FOR EACH ROW EXECUTE FUNCTION "guard_evaluation_attempt_answer_mutation"();
