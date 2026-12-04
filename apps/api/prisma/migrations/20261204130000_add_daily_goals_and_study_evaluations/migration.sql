CREATE TYPE "DailyGoalCategory" AS ENUM ('MACHINE_LEARNING', 'DSA', 'UNIVERSITY', 'PROJECT', 'OTHER');
CREATE TYPE "DailyGoalStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'COMPLETED');
CREATE TYPE "DailyGoalPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

CREATE TABLE "DailyGoal" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "localDate" DATE NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "category" "DailyGoalCategory" NOT NULL DEFAULT 'OTHER',
  "status" "DailyGoalStatus" NOT NULL DEFAULT 'TODO',
  "priority" "DailyGoalPriority" NOT NULL DEFAULT 'NORMAL',
  "position" INTEGER NOT NULL DEFAULT 0,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DailyGoal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DailyGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DailyGoal_userId_id_key" ON "DailyGoal"("userId", "id");
CREATE INDEX "DailyGoal_userId_localDate_position_idx" ON "DailyGoal"("userId", "localDate", "position");
CREATE INDEX "DailyGoal_userId_localDate_status_idx" ON "DailyGoal"("userId", "localDate", "status");

CREATE TABLE "StudyEvaluation" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "subject" VARCHAR(120) NOT NULL,
  "topic" VARCHAR(200) NOT NULL,
  "score" DOUBLE PRECISION NOT NULL,
  "maxScore" DOUBLE PRECISION NOT NULL,
  "feedback" TEXT NOT NULL DEFAULT '',
  "strengths" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "weaknesses" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "lessonDate" DATE NOT NULL,
  "evaluatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudyEvaluation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudyEvaluation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudyEvaluation_score_check" CHECK ("score" >= 0 AND "maxScore" > 0 AND "score" <= "maxScore")
);
CREATE UNIQUE INDEX "StudyEvaluation_userId_id_key" ON "StudyEvaluation"("userId", "id");
CREATE INDEX "StudyEvaluation_userId_subject_evaluatedAt_idx" ON "StudyEvaluation"("userId", "subject", "evaluatedAt");
CREATE INDEX "StudyEvaluation_userId_lessonDate_idx" ON "StudyEvaluation"("userId", "lessonDate");
