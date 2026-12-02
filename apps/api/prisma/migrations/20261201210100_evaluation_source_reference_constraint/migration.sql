ALTER TABLE "AssessmentReference"
    DROP CONSTRAINT "AssessmentReference_type_fields_check";

ALTER TABLE "AssessmentReference"
    ADD CONSTRAINT "AssessmentReference_type_fields_check" CHECK (
        (
            "type" = 'EXTERNAL'
            AND "url" IS NOT NULL
            AND "noteId" IS NULL
            AND "knowledgeEntryId" IS NULL
            AND "sourceId" IS NULL
            AND "sourceContentSnapshot" IS NULL
            AND "sourceContentHash" IS NULL
            AND "sourceUpdatedAt" IS NULL
        )
        OR (
            "type" = 'NOTE'
            AND "url" IS NULL
            AND "noteId" IS NOT NULL
            AND "knowledgeEntryId" IS NULL
            AND "sourceId" IS NULL
        )
        OR (
            "type" = 'KNOWLEDGE_ENTRY'
            AND "url" IS NULL
            AND "noteId" IS NULL
            AND "knowledgeEntryId" IS NOT NULL
            AND "sourceId" IS NULL
        )
        OR (
            "type" = 'UPLOADED_SOURCE'
            AND "url" IS NULL
            AND "noteId" IS NULL
            AND "knowledgeEntryId" IS NULL
            AND "sourceId" IS NOT NULL
        )
    );
