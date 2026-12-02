import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  archiveInterviewQuestionSchema,
  createInterviewSessionSchema,
  interviewIdSchema,
  interviewQuestionInputSchema,
  listInterviewQuestionsSchema,
  saveInterviewSubmissionSchema,
  submitInterviewSessionSchema,
} from "../schemas/coding-interviews.js";
import {
  createInterviewQuestion,
  createInterviewSession,
  getInterviewQuestion,
  getInterviewSession,
  getTopicProgress,
  InterviewError,
  listInterviewQuestions,
  listInterviewSessions,
  saveInterviewSubmission,
  setInterviewQuestionArchived,
  submitInterviewSession,
  updateInterviewQuestion,
} from "../services/coding-interviews.js";

const router = Router();
router.use(requireAuthentication);

function userId(request: Request) {
  if (!request.auth) throw new Error("Authentication middleware did not set a user context.");
  return request.auth.userId;
}

function invalid(response: Response) {
  response.status(400).json({
    error: { code: "INVALID_REQUEST", message: "The request payload or query is invalid." },
  });
}

function errors(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof InterviewError) {
        response.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      next(error);
    }
  };
}

router.get("/interview/questions", errors(async (request, response) => {
  const parsed = listInterviewQuestionsSchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.json(await listInterviewQuestions(userId(request), parsed.data));
}));

router.post("/interview/questions", errors(async (request, response) => {
  const parsed = interviewQuestionInputSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ question: await createInterviewQuestion(userId(request), parsed.data) });
}));

router.get("/interview/questions/:questionId", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.questionId);
  if (!id.success) return invalid(response);
  response.json({ question: await getInterviewQuestion(userId(request), id.data) });
}));

router.patch("/interview/questions/:questionId", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.questionId);
  const parsed = interviewQuestionInputSchema.partial().safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ question: await updateInterviewQuestion(userId(request), id.data, parsed.data) });
}));

router.patch("/interview/questions/:questionId/archive", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.questionId);
  const parsed = archiveInterviewQuestionSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({
    question: await setInterviewQuestionArchived(userId(request), id.data, parsed.data.archived),
  });
}));

router.post("/interview/sessions", errors(async (request, response) => {
  const parsed = createInterviewSessionSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ session: await createInterviewSession(userId(request), parsed.data) });
}));

router.get("/interview/sessions", errors(async (request, response) => {
  const status = ["IN_PROGRESS", "SUBMITTED", "EXPIRED"].includes(String(request.query.status))
    ? String(request.query.status) as "IN_PROGRESS" | "SUBMITTED" | "EXPIRED"
    : undefined;
  response.json({
    sessions: await listInterviewSessions(userId(request), {
      status,
      difficulty: typeof request.query.difficulty === "string" ? request.query.difficulty : undefined,
      category: typeof request.query.category === "string" ? request.query.category : undefined,
    }),
  });
}));

router.get("/interview/sessions/:sessionId", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.sessionId);
  if (!id.success) return invalid(response);
  response.json({ session: await getInterviewSession(userId(request), id.data) });
}));

router.patch("/interview/sessions/:sessionId/submissions", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.sessionId);
  const parsed = saveInterviewSubmissionSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json(await saveInterviewSubmission(userId(request), id.data, parsed.data));
}));

router.post("/interview/sessions/:sessionId/submit", errors(async (request, response) => {
  const id = interviewIdSchema.safeParse(request.params.sessionId);
  const parsed = submitInterviewSessionSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ session: await submitInterviewSession(userId(request), id.data, parsed.data) });
}));

router.get("/interview/progress/topics", errors(async (request, response) => {
  response.json({ topics: await getTopicProgress(userId(request)) });
}));

export default router;
