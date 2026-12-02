import { Router, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  archiveAssessmentSchema,
  cloneRevisionSchema,
  createAssessmentSchema,
  createCriterionSchema,
  createQuestionSchema,
  createReferenceSchema,
  evaluationIdSchema,
  listAssessmentsQuerySchema,
  reorderQuestionsSchema,
  searchEvaluationReferencesQuerySchema,
  updateAssessmentRevisionSchema,
  updateCriterionSchema,
  updateQuestionSchema,
  archiveEvaluationSourceSchema,
  listEvaluationSourcesQuerySchema,
  sourceIdSchema,
  updateEvaluationSourceSchema,
  startAttemptSchema,
  saveAttemptAnswersSchema,
  submitAttemptSchema,
  gradeAttemptAnswerSchema,
} from "../schemas/evaluations.js";
import {
  cloneAssessmentRevision,
  createAssessment,
  createAssessmentQuestion,
  createAssessmentReference,
  createQuestionCriterion,
  deleteAssessmentQuestion,
  deleteAssessmentReference,
  deleteQuestionCriterion,
  EvaluationError,
  getAssessment,
  getAssessmentRevision,
  listAssessments,
  publishAssessmentRevision,
  reorderAssessmentQuestions,
  searchEvaluationReferences,
  setAssessmentArchived,
  updateAssessmentRevision,
  updateAssessmentQuestion,
  updateQuestionCriterion,
} from "../services/evaluations.js";
import {
  deleteEvaluationSource,
  getEvaluationSource,
  getEvaluationSourceFile,
  getEvaluationSourceText,
  listEvaluationSources,
  setEvaluationSourceArchived,
  updateEvaluationSource,
  uploadEvaluationSource,
  EVALUATION_SOURCE_MAX_BYTES,
  EvaluationSourceError,
} from "../services/evaluation-sources.js";
import {
  gradeEvaluationAttemptAnswer,
  getEvaluationAttempt,
  listEvaluationAttemptHistory,
  saveEvaluationAttemptAnswers,
  startEvaluationAttempt,
  submitEvaluationAttempt,
  EvaluationAttemptError,
} from "../services/evaluation-attempts.js";

const evaluationsRouter = Router();
evaluationsRouter.use(requireAuthentication);

const sourceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: EVALUATION_SOURCE_MAX_BYTES,
    files: 1,
  },
});

function getUserId(request: Request): string {
  if (!request.auth) {
    throw new Error("Authentication middleware did not set a user context.");
  }
  return request.auth.userId;
}

function sendInvalidRequest(response: Response): void {
  response.status(400).json({
    error: {
      code: "INVALID_REQUEST",
      message: "The request payload or query is invalid.",
    },
  });
}

function withEvaluationErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof EvaluationError) {
        response.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      next(error);
    }
  };
}

function withEvaluationSourceErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof EvaluationSourceError) {
        response.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      next(error);
    }
  };
}

function withEvaluationAttemptErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof EvaluationAttemptError) {
        response.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      next(error);
    }
  };
}

function parseId(value: unknown) {
  return evaluationIdSchema.safeParse(value);
}

evaluationsRouter.get(
  "/assessments",
  withEvaluationErrors(async (request, response) => {
    const parsed = listAssessmentsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await listAssessments(getUserId(request), parsed.data),
    );
  }),
);

evaluationsRouter.post(
  "/assessments",
  withEvaluationErrors(async (request, response) => {
    const parsed = createAssessmentSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      assessment: await createAssessment(getUserId(request), parsed.data),
    });
  }),
);

evaluationsRouter.get(
  "/references",
  withEvaluationErrors(async (request, response) => {
    const parsed = searchEvaluationReferencesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await searchEvaluationReferences(getUserId(request), parsed.data),
    );
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/attempts",
  withEvaluationAttemptErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const parsed = startAttemptSchema.safeParse(request.body);
    if (!assessmentId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      attempt: await startEvaluationAttempt(
        getUserId(request),
        assessmentId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.get(
  "/assessments/:assessmentId/attempts",
  withEvaluationAttemptErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    if (!assessmentId.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await listEvaluationAttemptHistory(getUserId(request), assessmentId.data),
    );
  }),
);

evaluationsRouter.get(
  "/attempts/:attemptId",
  withEvaluationAttemptErrors(async (request, response) => {
    const attemptId = parseId(request.params.attemptId);
    if (!attemptId.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      attempt: await getEvaluationAttempt(getUserId(request), attemptId.data),
    });
  }),
);

evaluationsRouter.patch(
  "/attempts/:attemptId/answers",
  withEvaluationAttemptErrors(async (request, response) => {
    const attemptId = parseId(request.params.attemptId);
    const parsed = saveAttemptAnswersSchema.safeParse(request.body);
    if (!attemptId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      attempt: await saveEvaluationAttemptAnswers(
        getUserId(request),
        attemptId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.post(
  "/attempts/:attemptId/submit",
  withEvaluationAttemptErrors(async (request, response) => {
    const attemptId = parseId(request.params.attemptId);
    const parsed = submitAttemptSchema.safeParse(request.body);
    if (!attemptId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      attempt: await submitEvaluationAttempt(getUserId(request), attemptId.data),
    });
  }),
);

evaluationsRouter.patch(
  "/attempts/:attemptId/answers/:answerId/grade",
  withEvaluationAttemptErrors(async (request, response) => {
    const attemptId = parseId(request.params.attemptId);
    const answerId = parseId(request.params.answerId);
    const parsed = gradeAttemptAnswerSchema.safeParse(request.body);
    if (!attemptId.success || !answerId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      attempt: await gradeEvaluationAttemptAnswer(
        getUserId(request),
        attemptId.data,
        answerId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.post(
  "/sources",
  sourceUpload.single("file"),
  withEvaluationSourceErrors(async (request, response) => {
    if (!request.file) {
      response.status(400).json({
        error: { code: "INVALID_SOURCE_UPLOAD", message: "A PDF, DOCX, or TXT file is required." },
      });
      return;
    }
    const source = await uploadEvaluationSource(
      getUserId(request),
      request.file.originalname,
      request.file.buffer,
    );
    response.status(201).json({ source });
  }),
);

evaluationsRouter.get(
  "/sources",
  withEvaluationSourceErrors(async (request, response) => {
    const parsed = listEvaluationSourcesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await listEvaluationSources(getUserId(request), parsed.data),
    );
  }),
);

evaluationsRouter.get(
  "/sources/:sourceId",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      source: await getEvaluationSource(getUserId(request), id.data),
    });
  }),
);

evaluationsRouter.patch(
  "/sources/:sourceId",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    const parsed = updateEvaluationSourceSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      source: await updateEvaluationSource(getUserId(request), id.data, parsed.data),
    });
  }),
);

evaluationsRouter.patch(
  "/sources/:sourceId/archive",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    const parsed = archiveEvaluationSourceSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      source: await setEvaluationSourceArchived(
        getUserId(request),
        id.data,
        parsed.data.archived,
      ),
    });
  }),
);

evaluationsRouter.delete(
  "/sources/:sourceId",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteEvaluationSource(getUserId(request), id.data);
    response.status(204).end();
  }),
);

evaluationsRouter.get(
  "/sources/:sourceId/original",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    const result = await getEvaluationSourceFile(getUserId(request), id.data);
    response.setHeader("Content-Type", result.source.mimeType);
    response.setHeader("Content-Length", String(result.buffer.length));
    response.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(result.source.originalName)}`,
    );
    response.setHeader("Cache-Control", "private, no-store");
    response.status(200).send(result.buffer);
  }),
);

evaluationsRouter.get(
  "/sources/:sourceId/text",
  withEvaluationSourceErrors(async (request, response) => {
    const id = sourceIdSchema.safeParse(request.params.sourceId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await getEvaluationSourceText(getUserId(request), id.data),
    );
  }),
);

evaluationsRouter.get(
  "/assessments/:assessmentId",
  withEvaluationErrors(async (request, response) => {
    const id = parseId(request.params.assessmentId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      assessment: await getAssessment(getUserId(request), id.data),
    });
  }),
);

evaluationsRouter.patch(
  "/assessments/:assessmentId/archive",
  withEvaluationErrors(async (request, response) => {
    const id = parseId(request.params.assessmentId);
    const parsed = archiveAssessmentSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      assessment: await setAssessmentArchived(
        getUserId(request),
        id.data,
        parsed.data.archived,
      ),
    });
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/revisions",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const parsed = cloneRevisionSchema.safeParse(request.body);
    if (!assessmentId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      revision: await cloneAssessmentRevision(
        getUserId(request),
        assessmentId.data,
        parsed.data.sourceRevisionId,
      ),
    });
  }),
);

evaluationsRouter.get(
  "/assessments/:assessmentId/revisions/:revisionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    if (!assessmentId.success || !revisionId.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      revision: await getAssessmentRevision(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
      ),
    });
  }),
);

evaluationsRouter.patch(
  "/assessments/:assessmentId/revisions/:revisionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const parsed = updateAssessmentRevisionSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      revision: await updateAssessmentRevision(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/revisions/:revisionId/publish",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    if (!assessmentId.success || !revisionId.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await publishAssessmentRevision(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
      ),
    );
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/revisions/:revisionId/questions",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const parsed = createQuestionSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      question: await createAssessmentQuestion(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.put(
  "/assessments/:assessmentId/revisions/:revisionId/questions/order",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const parsed = reorderQuestionsSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      revision: await reorderAssessmentQuestions(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        parsed.data.questionIds,
      ),
    });
  }),
);

evaluationsRouter.patch(
  "/assessments/:assessmentId/revisions/:revisionId/questions/:questionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const questionId = parseId(request.params.questionId);
    const parsed = updateQuestionSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !questionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      question: await updateAssessmentQuestion(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        questionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.delete(
  "/assessments/:assessmentId/revisions/:revisionId/questions/:questionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const questionId = parseId(request.params.questionId);
    if (!assessmentId.success || !revisionId.success || !questionId.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      revision: await deleteAssessmentQuestion(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        questionId.data,
      ),
    });
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/revisions/:revisionId/questions/:questionId/criteria",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const questionId = parseId(request.params.questionId);
    const parsed = createCriterionSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !questionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      criterion: await createQuestionCriterion(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        questionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.patch(
  "/assessments/:assessmentId/revisions/:revisionId/questions/:questionId/criteria/:criterionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const questionId = parseId(request.params.questionId);
    const criterionId = parseId(request.params.criterionId);
    const parsed = updateCriterionSchema.safeParse(request.body);
    if (
      !assessmentId.success ||
      !revisionId.success ||
      !questionId.success ||
      !criterionId.success ||
      !parsed.success
    ) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      criterion: await updateQuestionCriterion(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        questionId.data,
        criterionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.delete(
  "/assessments/:assessmentId/revisions/:revisionId/questions/:questionId/criteria/:criterionId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const questionId = parseId(request.params.questionId);
    const criterionId = parseId(request.params.criterionId);
    if (
      !assessmentId.success ||
      !revisionId.success ||
      !questionId.success ||
      !criterionId.success
    ) {
      sendInvalidRequest(response);
      return;
    }
    await deleteQuestionCriterion(
      getUserId(request),
      assessmentId.data,
      revisionId.data,
      questionId.data,
      criterionId.data,
    );
    response.status(204).end();
  }),
);

evaluationsRouter.post(
  "/assessments/:assessmentId/revisions/:revisionId/references",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const parsed = createReferenceSchema.safeParse(request.body);
    if (!assessmentId.success || !revisionId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      reference: await createAssessmentReference(
        getUserId(request),
        assessmentId.data,
        revisionId.data,
        parsed.data,
      ),
    });
  }),
);

evaluationsRouter.delete(
  "/assessments/:assessmentId/revisions/:revisionId/references/:referenceId",
  withEvaluationErrors(async (request, response) => {
    const assessmentId = parseId(request.params.assessmentId);
    const revisionId = parseId(request.params.revisionId);
    const referenceId = parseId(request.params.referenceId);
    if (!assessmentId.success || !revisionId.success || !referenceId.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteAssessmentReference(
      getUserId(request),
      assessmentId.data,
      revisionId.data,
      referenceId.data,
    );
    response.status(204).end();
  }),
);

export default evaluationsRouter;
