CREATE TYPE "ProjectStatus" AS ENUM ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');
CREATE TYPE "ProjectPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE "ProjectTaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'COMPLETED');
CREATE TYPE "ProjectMilestoneStatus" AS ENUM ('PLANNED', 'COMPLETED');
CREATE TYPE "ProjectResourceType" AS ENUM ('URL', 'KNOWLEDGE_ENTRY', 'NOTE', 'OTHER');

CREATE TABLE "Project" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "objective" TEXT NOT NULL DEFAULT '',
    "status" "ProjectStatus" NOT NULL DEFAULT 'PLANNED',
    "priority" "ProjectPriority" NOT NULL DEFAULT 'NORMAL',
    "startDate" DATE,
    "targetDate" DATE,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Project_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Project_date_order_check" CHECK ("startDate" IS NULL OR "targetDate" IS NULL OR "startDate" <= "targetDate")
);

CREATE TABLE "ProjectTask" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "parentTaskId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "ProjectTaskStatus" NOT NULL DEFAULT 'TODO',
    "priority" "ProjectPriority" NOT NULL DEFAULT 'NORMAL',
    "dueDate" DATE,
    "position" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectTask_position_check" CHECK ("position" >= 0),
    CONSTRAINT "ProjectTask_not_own_parent_check" CHECK ("parentTaskId" IS NULL OR "parentTaskId" <> "id"),
    CONSTRAINT "ProjectTask_completion_check" CHECK (("status" = 'COMPLETED' AND "completedAt" IS NOT NULL) OR ("status" <> 'COMPLETED' AND "completedAt" IS NULL))
);

CREATE TABLE "ProjectMilestone" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "targetDate" DATE,
    "status" "ProjectMilestoneStatus" NOT NULL DEFAULT 'PLANNED',
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectMilestone_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectMilestone_completion_check" CHECK (("status" = 'COMPLETED' AND "completedAt" IS NOT NULL) OR ("status" <> 'COMPLETED' AND "completedAt" IS NULL))
);

CREATE TABLE "ProjectResource" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "type" "ProjectResourceType" NOT NULL,
    "url" VARCHAR(2048),
    "reference" VARCHAR(1000),
    "knowledgeEntryId" UUID,
    "noteId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectResource_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectResource_type_fields_check" CHECK (
      ("type" = 'URL' AND "url" IS NOT NULL AND "reference" IS NULL AND "knowledgeEntryId" IS NULL AND "noteId" IS NULL)
      OR ("type" = 'OTHER' AND "url" IS NULL AND "reference" IS NOT NULL AND "knowledgeEntryId" IS NULL AND "noteId" IS NULL)
      OR ("type" = 'KNOWLEDGE_ENTRY' AND "url" IS NULL AND "reference" IS NULL AND "knowledgeEntryId" IS NOT NULL AND "noteId" IS NULL)
      OR ("type" = 'NOTE' AND "url" IS NULL AND "reference" IS NULL AND "knowledgeEntryId" IS NULL AND "noteId" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "Project_userId_id_key" ON "Project"("userId", "id");
CREATE INDEX "Project_userId_status_updatedAt_idx" ON "Project"("userId", "status", "updatedAt");
CREATE INDEX "Project_userId_priority_targetDate_idx" ON "Project"("userId", "priority", "targetDate");

CREATE UNIQUE INDEX "ProjectTask_userId_projectId_id_key" ON "ProjectTask"("userId", "projectId", "id");
CREATE INDEX "ProjectTask_userId_projectId_parentTaskId_position_idx" ON "ProjectTask"("userId", "projectId", "parentTaskId", "position");
CREATE INDEX "ProjectTask_userId_projectId_status_dueDate_idx" ON "ProjectTask"("userId", "projectId", "status", "dueDate");

CREATE UNIQUE INDEX "ProjectMilestone_userId_projectId_id_key" ON "ProjectMilestone"("userId", "projectId", "id");
CREATE INDEX "ProjectMilestone_userId_projectId_status_targetDate_idx" ON "ProjectMilestone"("userId", "projectId", "status", "targetDate");

CREATE UNIQUE INDEX "ProjectResource_userId_projectId_id_key" ON "ProjectResource"("userId", "projectId", "id");
CREATE INDEX "ProjectResource_userId_projectId_type_createdAt_idx" ON "ProjectResource"("userId", "projectId", "type", "createdAt");
CREATE INDEX "ProjectResource_userId_knowledgeEntryId_idx" ON "ProjectResource"("userId", "knowledgeEntryId");
CREATE INDEX "ProjectResource_userId_noteId_idx" ON "ProjectResource"("userId", "noteId");

ALTER TABLE "Project" ADD CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectTask" ADD CONSTRAINT "ProjectTask_userId_projectId_fkey" FOREIGN KEY ("userId", "projectId") REFERENCES "Project"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectTask" ADD CONSTRAINT "ProjectTask_userId_projectId_parentTaskId_fkey" FOREIGN KEY ("userId", "projectId", "parentTaskId") REFERENCES "ProjectTask"("userId", "projectId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectMilestone" ADD CONSTRAINT "ProjectMilestone_userId_projectId_fkey" FOREIGN KEY ("userId", "projectId") REFERENCES "Project"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectResource" ADD CONSTRAINT "ProjectResource_userId_projectId_fkey" FOREIGN KEY ("userId", "projectId") REFERENCES "Project"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectResource" ADD CONSTRAINT "ProjectResource_userId_knowledgeEntryId_fkey" FOREIGN KEY ("userId", "knowledgeEntryId") REFERENCES "KnowledgeEntry"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectResource" ADD CONSTRAINT "ProjectResource_userId_noteId_fkey" FOREIGN KEY ("userId", "noteId") REFERENCES "Note"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
