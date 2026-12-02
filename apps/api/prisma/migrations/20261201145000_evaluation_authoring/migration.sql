CREATE TYPE "EvaluationRevisionStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "EvaluationQuestionType" AS ENUM (
    'SHORT_ANSWER',
    'LONG_ANSWER',
    'MULTIPLE_CHOICE',
    'TRUE_FALSE',
    'NUMERICAL'
);
CREATE TYPE "EvaluationDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');
CREATE TYPE "EvaluationReferenceType" AS ENUM ('NOTE', 'KNOWLEDGE_ENTRY', 'EXTERNAL');

CREATE TABLE "EvaluationAssessment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvaluationAssessment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EvaluationAssessment_archive_check" CHECK ("archivedAt" IS NULL OR "archivedAt" >= "createdAt")
);

CREATE TABLE "EvaluationAssessmentRevision" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "EvaluationRevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "subject" VARCHAR(160) NOT NULL,
    "courseCode" VARCHAR(100),
    "institution" VARCHAR(160),
    "academicYear" VARCHAR(40),
    "publishedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvaluationAssessmentRevision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EvaluationAssessmentRevision_version_check" CHECK ("version" > 0),
    CONSTRAINT "EvaluationAssessmentRevision_publication_check" CHECK (
        ("status" = 'DRAFT' AND "publishedAt" IS NULL)
        OR ("status" = 'PUBLISHED' AND "publishedAt" IS NOT NULL)
    )
);

CREATE TABLE "AssessmentQuestion" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "type" "EvaluationQuestionType" NOT NULL,
    "maxMarks" DECIMAL(8,2) NOT NULL,
    "difficulty" "EvaluationDifficulty" NOT NULL,
    "choices" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssessmentQuestion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssessmentQuestion_position_check" CHECK ("position" >= 0),
    CONSTRAINT "AssessmentQuestion_marks_check" CHECK ("maxMarks" > 0),
    CONSTRAINT "AssessmentQuestion_choices_check" CHECK (
        ("type" = 'MULTIPLE_CHOICE' AND cardinality("choices") BETWEEN 2 AND 12)
        OR ("type" <> 'MULTIPLE_CHOICE' AND cardinality("choices") = 0)
    )
);

CREATE TABLE "QuestionCriterion" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "maxMarks" DECIMAL(8,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuestionCriterion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QuestionCriterion_position_check" CHECK ("position" >= 0),
    CONSTRAINT "QuestionCriterion_marks_check" CHECK ("maxMarks" > 0)
);

CREATE TABLE "AssessmentReference" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "type" "EvaluationReferenceType" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "url" VARCHAR(2048),
    "noteId" UUID,
    "knowledgeEntryId" UUID,
    "sourceContentSnapshot" TEXT,
    "sourceContentHash" CHAR(64),
    "sourceUpdatedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssessmentReference_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssessmentReference_type_fields_check" CHECK (
        (
            "type" = 'EXTERNAL'
            AND "url" IS NOT NULL
            AND "noteId" IS NULL
            AND "knowledgeEntryId" IS NULL
            AND "sourceContentSnapshot" IS NULL
            AND "sourceContentHash" IS NULL
            AND "sourceUpdatedAt" IS NULL
        )
        OR (
            "type" = 'NOTE'
            AND "url" IS NULL
            AND "noteId" IS NOT NULL
            AND "knowledgeEntryId" IS NULL
        )
        OR (
            "type" = 'KNOWLEDGE_ENTRY'
            AND "url" IS NULL
            AND "noteId" IS NULL
            AND "knowledgeEntryId" IS NOT NULL
        )
    ),
    CONSTRAINT "AssessmentReference_snapshot_check" CHECK (
        ("sourceContentSnapshot" IS NULL AND "sourceContentHash" IS NULL AND "sourceUpdatedAt" IS NULL)
        OR ("sourceContentSnapshot" IS NOT NULL AND "sourceContentHash" IS NOT NULL AND "sourceUpdatedAt" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "EvaluationAssessment_userId_id_key" ON "EvaluationAssessment"("userId", "id");
CREATE INDEX "EvaluationAssessment_userId_archivedAt_updatedAt_idx" ON "EvaluationAssessment"("userId", "archivedAt", "updatedAt");

CREATE UNIQUE INDEX "EvaluationAssessmentRevision_userId_id_key" ON "EvaluationAssessmentRevision"("userId", "id");
CREATE UNIQUE INDEX "EvaluationAssessmentRevision_userId_assessmentId_version_key" ON "EvaluationAssessmentRevision"("userId", "assessmentId", "version");
CREATE INDEX "EvaluationAssessmentRevision_userId_assessmentId_version_idx" ON "EvaluationAssessmentRevision"("userId", "assessmentId", "version");
CREATE INDEX "EvaluationAssessmentRevision_userId_status_updatedAt_idx" ON "EvaluationAssessmentRevision"("userId", "status", "updatedAt");

CREATE UNIQUE INDEX "AssessmentQuestion_userId_id_key" ON "AssessmentQuestion"("userId", "id");
CREATE UNIQUE INDEX "AssessmentQuestion_userId_revisionId_position_key" ON "AssessmentQuestion"("userId", "revisionId", "position");
CREATE INDEX "AssessmentQuestion_userId_revisionId_position_idx" ON "AssessmentQuestion"("userId", "revisionId", "position");

CREATE UNIQUE INDEX "QuestionCriterion_userId_id_key" ON "QuestionCriterion"("userId", "id");
CREATE UNIQUE INDEX "QuestionCriterion_userId_questionId_position_key" ON "QuestionCriterion"("userId", "questionId", "position");
CREATE INDEX "QuestionCriterion_userId_questionId_position_idx" ON "QuestionCriterion"("userId", "questionId", "position");

CREATE UNIQUE INDEX "AssessmentReference_userId_id_key" ON "AssessmentReference"("userId", "id");
CREATE INDEX "AssessmentReference_userId_revisionId_createdAt_idx" ON "AssessmentReference"("userId", "revisionId", "createdAt");
CREATE INDEX "AssessmentReference_userId_noteId_idx" ON "AssessmentReference"("userId", "noteId");
CREATE INDEX "AssessmentReference_userId_knowledgeEntryId_idx" ON "AssessmentReference"("userId", "knowledgeEntryId");

ALTER TABLE "EvaluationAssessment"
    ADD CONSTRAINT "EvaluationAssessment_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvaluationAssessmentRevision"
    ADD CONSTRAINT "EvaluationAssessmentRevision_userId_assessmentId_fkey"
    FOREIGN KEY ("userId", "assessmentId")
    REFERENCES "EvaluationAssessment"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssessmentQuestion"
    ADD CONSTRAINT "AssessmentQuestion_userId_revisionId_fkey"
    FOREIGN KEY ("userId", "revisionId")
    REFERENCES "EvaluationAssessmentRevision"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionCriterion"
    ADD CONSTRAINT "QuestionCriterion_userId_questionId_fkey"
    FOREIGN KEY ("userId", "questionId")
    REFERENCES "AssessmentQuestion"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessmentReference"
    ADD CONSTRAINT "AssessmentReference_userId_revisionId_fkey"
    FOREIGN KEY ("userId", "revisionId")
    REFERENCES "EvaluationAssessmentRevision"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessmentReference"
    ADD CONSTRAINT "AssessmentReference_userId_noteId_fkey"
    FOREIGN KEY ("userId", "noteId")
    REFERENCES "Note"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssessmentReference"
    ADD CONSTRAINT "AssessmentReference_userId_knowledgeEntryId_fkey"
    FOREIGN KEY ("userId", "knowledgeEntryId")
    REFERENCES "KnowledgeEntry"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "assert_evaluation_revision_draft"(
    target_user_id UUID,
    target_revision_id UUID
) RETURNS VOID AS $$
DECLARE
    revision_status "EvaluationRevisionStatus";
BEGIN
    SELECT "status" INTO revision_status
    FROM "EvaluationAssessmentRevision"
    WHERE "userId" = target_user_id AND "id" = target_revision_id
    FOR UPDATE;

    IF revision_status = 'PUBLISHED' THEN
        RAISE EXCEPTION 'Published assessment revisions are immutable'
            USING ERRCODE = '23514';
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "guard_evaluation_revision_mutation"()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD."status" = 'PUBLISHED' THEN
        RAISE EXCEPTION 'Published assessment revisions are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "EvaluationAssessmentRevision_immutable"
BEFORE UPDATE OR DELETE ON "EvaluationAssessmentRevision"
FOR EACH ROW EXECUTE FUNCTION "guard_evaluation_revision_mutation"();

CREATE OR REPLACE FUNCTION "guard_evaluation_child_mutation"()
RETURNS TRIGGER AS $$
DECLARE
    old_revision_id UUID;
    new_revision_id UUID;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        IF TG_TABLE_NAME = 'QuestionCriterion' THEN
            SELECT "revisionId" INTO old_revision_id
            FROM "AssessmentQuestion"
            WHERE "userId" = OLD."userId" AND "id" = OLD."questionId";
        ELSE
            old_revision_id := OLD."revisionId";
        END IF;
        PERFORM "assert_evaluation_revision_draft"(OLD."userId", old_revision_id);
    END IF;

    IF TG_OP <> 'DELETE' THEN
        IF TG_TABLE_NAME = 'QuestionCriterion' THEN
            SELECT "revisionId" INTO new_revision_id
            FROM "AssessmentQuestion"
            WHERE "userId" = NEW."userId" AND "id" = NEW."questionId";
        ELSE
            new_revision_id := NEW."revisionId";
        END IF;
        PERFORM "assert_evaluation_revision_draft"(NEW."userId", new_revision_id);
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AssessmentQuestion_draft_only"
BEFORE INSERT OR UPDATE OR DELETE ON "AssessmentQuestion"
FOR EACH ROW EXECUTE FUNCTION "guard_evaluation_child_mutation"();
CREATE TRIGGER "QuestionCriterion_draft_only"
BEFORE INSERT OR UPDATE OR DELETE ON "QuestionCriterion"
FOR EACH ROW EXECUTE FUNCTION "guard_evaluation_child_mutation"();
CREATE TRIGGER "AssessmentReference_draft_only"
BEFORE INSERT OR UPDATE OR DELETE ON "AssessmentReference"
FOR EACH ROW EXECUTE FUNCTION "guard_evaluation_child_mutation"();

CREATE OR REPLACE FUNCTION "validate_question_criterion_total"()
RETURNS TRIGGER AS $$
DECLARE
    target_user_id UUID;
    target_question_id UUID;
    criterion_total DECIMAL(10,2);
    question_marks DECIMAL(8,2);
BEGIN
    IF TG_OP <> 'INSERT' THEN
        target_user_id := OLD."userId";
        target_question_id := OLD."questionId";
        SELECT COALESCE(SUM("maxMarks"), 0) INTO criterion_total
        FROM "QuestionCriterion"
        WHERE "userId" = target_user_id AND "questionId" = target_question_id;
        SELECT "maxMarks" INTO question_marks
        FROM "AssessmentQuestion"
        WHERE "userId" = target_user_id AND "id" = target_question_id;
        IF criterion_total > question_marks THEN
            RAISE EXCEPTION 'Criterion marks exceed question marks'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF TG_OP <> 'DELETE' THEN
        target_user_id := NEW."userId";
        target_question_id := NEW."questionId";
        SELECT COALESCE(SUM("maxMarks"), 0) INTO criterion_total
        FROM "QuestionCriterion"
        WHERE "userId" = target_user_id AND "questionId" = target_question_id;
        SELECT "maxMarks" INTO question_marks
        FROM "AssessmentQuestion"
        WHERE "userId" = target_user_id AND "id" = target_question_id;
        IF criterion_total > question_marks THEN
            RAISE EXCEPTION 'Criterion marks exceed question marks'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "QuestionCriterion_marks_total"
AFTER INSERT OR UPDATE OR DELETE ON "QuestionCriterion"
FOR EACH ROW EXECUTE FUNCTION "validate_question_criterion_total"();

CREATE OR REPLACE FUNCTION "validate_question_marks_against_criteria"()
RETURNS TRIGGER AS $$
DECLARE
    criterion_total DECIMAL(10,2);
BEGIN
    SELECT COALESCE(SUM("maxMarks"), 0) INTO criterion_total
    FROM "QuestionCriterion"
    WHERE "userId" = NEW."userId" AND "questionId" = NEW."id";

    IF criterion_total > NEW."maxMarks" THEN
        RAISE EXCEPTION 'Criterion marks exceed question marks'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AssessmentQuestion_marks_total"
BEFORE UPDATE OF "maxMarks" ON "AssessmentQuestion"
FOR EACH ROW EXECUTE FUNCTION "validate_question_marks_against_criteria"();

CREATE OR REPLACE FUNCTION "validate_evaluation_publication"()
RETURNS TRIGGER AS $$
DECLARE
    question_count INTEGER;
    missing_criteria_count INTEGER;
    invalid_criteria_count INTEGER;
    invalid_snapshot_count INTEGER;
BEGIN
    IF OLD."status" = 'DRAFT' AND NEW."status" = 'PUBLISHED' THEN
        SELECT COUNT(*) INTO question_count
        FROM "AssessmentQuestion"
        WHERE "userId" = NEW."userId" AND "revisionId" = NEW."id";

        IF question_count = 0 THEN
            RAISE EXCEPTION 'An assessment revision must contain questions before publication'
                USING ERRCODE = '23514';
        END IF;

        SELECT COUNT(*) INTO missing_criteria_count
        FROM "AssessmentQuestion" question
        WHERE question."userId" = NEW."userId"
          AND question."revisionId" = NEW."id"
          AND NOT EXISTS (
              SELECT 1 FROM "QuestionCriterion" criterion
              WHERE criterion."userId" = question."userId"
                AND criterion."questionId" = question."id"
          );
        IF missing_criteria_count > 0 THEN
            RAISE EXCEPTION 'Every assessment question needs marking criteria before publication'
                USING ERRCODE = '23514';
        END IF;

        SELECT COUNT(*) INTO invalid_criteria_count
        FROM (
            SELECT question."id"
            FROM "AssessmentQuestion" question
            JOIN "QuestionCriterion" criterion
              ON criterion."userId" = question."userId"
             AND criterion."questionId" = question."id"
            WHERE question."userId" = NEW."userId"
              AND question."revisionId" = NEW."id"
            GROUP BY question."id", question."maxMarks"
            HAVING SUM(criterion."maxMarks") > question."maxMarks"
        ) invalid;
        IF invalid_criteria_count > 0 THEN
            RAISE EXCEPTION 'Criterion marks exceed question marks'
                USING ERRCODE = '23514';
        END IF;

        SELECT COUNT(*) INTO invalid_snapshot_count
        FROM "AssessmentReference"
        WHERE "userId" = NEW."userId"
          AND "revisionId" = NEW."id"
          AND "type" <> 'EXTERNAL'
          AND (
              "sourceContentSnapshot" IS NULL
              OR "sourceContentHash" IS NULL
              OR "sourceUpdatedAt" IS NULL
          );
        IF invalid_snapshot_count > 0 THEN
            RAISE EXCEPTION 'Internal assessment references must be snapshotted before publication'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "EvaluationAssessmentRevision_validate_publication"
BEFORE UPDATE OF "status" ON "EvaluationAssessmentRevision"
FOR EACH ROW EXECUTE FUNCTION "validate_evaluation_publication"();
