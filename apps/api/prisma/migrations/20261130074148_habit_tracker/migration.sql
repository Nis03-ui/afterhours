-- CreateEnum
CREATE TYPE "HabitCategory" AS ENUM ('DISCIPLINE', 'FOCUS', 'LEARNING', 'WELLNESS', 'FITNESS', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "HabitScheduleType" AS ENUM ('DAILY', 'WEEKDAYS');

-- CreateEnum
CREATE TYPE "HabitXpKind" AS ENUM ('COMPLETION_AWARD', 'COMPLETION_REVERSAL');

-- CreateEnum
CREATE TYPE "HabitAttribute" AS ENUM ('DISCIPLINE', 'FOCUS', 'CONSISTENCY', 'INTELLIGENCE', 'STRENGTH');

-- CreateTable
CREATE TABLE "Habit" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" "HabitCategory" NOT NULL,
    "scheduleType" "HabitScheduleType" NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "xpReward" INTEGER NOT NULL,
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Habit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HabitCompletion" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "timeZone" VARCHAR(100) NOT NULL,
    "isCompleted" BOOLEAN NOT NULL DEFAULT true,
    "xpReward" INTEGER NOT NULL,
    "category" "HabitCategory" NOT NULL,
    "completedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correctedAt" TIMESTAMPTZ(6),
    "transitionCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HabitCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HabitXpTransaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "completionId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "transitionNumber" INTEGER NOT NULL,
    "idempotencyKey" VARCHAR(160) NOT NULL,
    "kind" "HabitXpKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "category" "HabitCategory" NOT NULL,
    "attribute" "HabitAttribute" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HabitXpTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Habit_userId_archivedAt_createdAt_idx" ON "Habit"("userId", "archivedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Habit_userId_scheduleType_idx" ON "Habit"("userId", "scheduleType");

-- CreateIndex
CREATE UNIQUE INDEX "Habit_userId_id_key" ON "Habit"("userId", "id");

-- CreateIndex
CREATE INDEX "HabitCompletion_userId_localDate_isCompleted_idx" ON "HabitCompletion"("userId", "localDate", "isCompleted");

-- CreateIndex
CREATE INDEX "HabitCompletion_userId_habitId_localDate_idx" ON "HabitCompletion"("userId", "habitId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "HabitCompletion_userId_id_key" ON "HabitCompletion"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "HabitCompletion_userId_habitId_localDate_key" ON "HabitCompletion"("userId", "habitId", "localDate");

-- CreateIndex
CREATE INDEX "HabitXpTransaction_userId_createdAt_idx" ON "HabitXpTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "HabitXpTransaction_userId_localDate_idx" ON "HabitXpTransaction"("userId", "localDate");

-- CreateIndex
CREATE INDEX "HabitXpTransaction_userId_attribute_localDate_idx" ON "HabitXpTransaction"("userId", "attribute", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "HabitXpTransaction_userId_idempotencyKey_key" ON "HabitXpTransaction"("userId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "HabitXpTransaction_userId_completionId_transitionNumber_key" ON "HabitXpTransaction"("userId", "completionId", "transitionNumber");

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitCompletion" ADD CONSTRAINT "HabitCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitCompletion" ADD CONSTRAINT "HabitCompletion_userId_habitId_fkey" FOREIGN KEY ("userId", "habitId") REFERENCES "Habit"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitXpTransaction" ADD CONSTRAINT "HabitXpTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitXpTransaction" ADD CONSTRAINT "HabitXpTransaction_userId_habitId_fkey" FOREIGN KEY ("userId", "habitId") REFERENCES "Habit"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitXpTransaction" ADD CONSTRAINT "HabitXpTransaction_userId_completionId_fkey" FOREIGN KEY ("userId", "completionId") REFERENCES "HabitCompletion"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Habit"
ADD CONSTRAINT "Habit_xpReward_range_check"
CHECK ("xpReward" BETWEEN 1 AND 100);

ALTER TABLE "Habit"
ADD CONSTRAINT "Habit_schedule_weekdays_check"
CHECK (
    ("scheduleType" = 'DAILY' AND cardinality("weekdays") = 0)
    OR (
        "scheduleType" = 'WEEKDAYS'
        AND cardinality("weekdays") BETWEEN 1 AND 7
        AND "weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::INTEGER[]
    )
);

ALTER TABLE "HabitCompletion"
ADD CONSTRAINT "HabitCompletion_xpReward_range_check"
CHECK ("xpReward" BETWEEN 1 AND 100);

ALTER TABLE "HabitCompletion"
ADD CONSTRAINT "HabitCompletion_transitionCount_positive_check"
CHECK ("transitionCount" >= 1);

ALTER TABLE "HabitCompletion"
ADD CONSTRAINT "HabitCompletion_corrected_state_check"
CHECK ("isCompleted" OR "correctedAt" IS NOT NULL);

ALTER TABLE "HabitXpTransaction"
ADD CONSTRAINT "HabitXpTransaction_amount_kind_check"
CHECK (
    ("kind" = 'COMPLETION_AWARD' AND "amount" BETWEEN 1 AND 100)
    OR ("kind" = 'COMPLETION_REVERSAL' AND "amount" BETWEEN -100 AND -1)
);

ALTER TABLE "HabitXpTransaction"
ADD CONSTRAINT "HabitXpTransaction_transitionNumber_positive_check"
CHECK ("transitionNumber" >= 1);

CREATE FUNCTION reject_habit_xp_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Habit XP ledger is append-only'
        USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "HabitXpTransaction_append_only"
BEFORE UPDATE OR DELETE ON "HabitXpTransaction"
FOR EACH ROW EXECUTE FUNCTION reject_habit_xp_mutation();
