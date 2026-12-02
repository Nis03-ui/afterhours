-- CreateTable
CREATE TABLE "KnowledgeTopic" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "parentId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "topicId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "summary" VARCHAR(2000) NOT NULL DEFAULT '',
    "keyConcepts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMPTZ(6),

    CONSTRAINT "KnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeTag" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "normalizedName" VARCHAR(50) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntryTag" (
    "userId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "KnowledgeEntryTag_pkey" PRIMARY KEY ("userId","entryId","tagId")
);

-- CreateTable
CREATE TABLE "KnowledgeSource" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "label" VARCHAR(120),
    "url" VARCHAR(2048) NOT NULL,
    "urlHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntryNoteReference" (
    "userId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "noteId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeEntryNoteReference_pkey" PRIMARY KEY ("userId","entryId","noteId")
);

-- CreateIndex
CREATE INDEX "KnowledgeTopic_userId_parentId_name_idx" ON "KnowledgeTopic"("userId", "parentId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeTopic_userId_id_key" ON "KnowledgeTopic"("userId", "id");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_userId_archivedAt_updatedAt_idx" ON "KnowledgeEntry"("userId", "archivedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_userId_topicId_archivedAt_updatedAt_idx" ON "KnowledgeEntry"("userId", "topicId", "archivedAt", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeEntry_userId_id_key" ON "KnowledgeEntry"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeTag_userId_id_key" ON "KnowledgeTag"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeTag_userId_normalizedName_key" ON "KnowledgeTag"("userId", "normalizedName");

-- CreateIndex
CREATE INDEX "KnowledgeEntryTag_userId_tagId_idx" ON "KnowledgeEntryTag"("userId", "tagId");

-- CreateIndex
CREATE INDEX "KnowledgeSource_userId_entryId_idx" ON "KnowledgeSource"("userId", "entryId");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeSource_userId_entryId_urlHash_key" ON "KnowledgeSource"("userId", "entryId", "urlHash");

-- CreateIndex
CREATE INDEX "KnowledgeEntryNoteReference_userId_noteId_idx" ON "KnowledgeEntryNoteReference"("userId", "noteId");

-- CreateIndex
CREATE UNIQUE INDEX "Note_userId_id_key" ON "Note"("userId", "id");

-- AddForeignKey
ALTER TABLE "KnowledgeTopic" ADD CONSTRAINT "KnowledgeTopic_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeTopic" ADD CONSTRAINT "KnowledgeTopic_userId_parentId_fkey" FOREIGN KEY ("userId", "parentId") REFERENCES "KnowledgeTopic"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntry" ADD CONSTRAINT "KnowledgeEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntry" ADD CONSTRAINT "KnowledgeEntry_userId_topicId_fkey" FOREIGN KEY ("userId", "topicId") REFERENCES "KnowledgeTopic"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeTag" ADD CONSTRAINT "KnowledgeTag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntryTag" ADD CONSTRAINT "KnowledgeEntryTag_userId_entryId_fkey" FOREIGN KEY ("userId", "entryId") REFERENCES "KnowledgeEntry"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntryTag" ADD CONSTRAINT "KnowledgeEntryTag_userId_tagId_fkey" FOREIGN KEY ("userId", "tagId") REFERENCES "KnowledgeTag"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_userId_entryId_fkey" FOREIGN KEY ("userId", "entryId") REFERENCES "KnowledgeEntry"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntryNoteReference" ADD CONSTRAINT "KnowledgeEntryNoteReference_userId_entryId_fkey" FOREIGN KEY ("userId", "entryId") REFERENCES "KnowledgeEntry"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeEntryNoteReference" ADD CONSTRAINT "KnowledgeEntryNoteReference_userId_noteId_fkey" FOREIGN KEY ("userId", "noteId") REFERENCES "Note"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
