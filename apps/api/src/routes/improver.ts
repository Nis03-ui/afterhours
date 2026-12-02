import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  addImproverFindingNoteSchema,
  createImproverReviewSchema,
  createManualFindingSchema,
  improverIdSchema,
  listImproverFindingsSchema,
  listImproverReviewsSchema,
  listImproverSourcesSchema,
  updateImproverFindingSchema,
} from "../schemas/improver.js";
import {
  addImproverFindingNote,
  createImproverReview,
  createManualImproverFinding,
  generateImproverReview,
  getImproverProviderStatus,
  getImproverReview,
  ImproverError,
  listImproverFindings,
  listImproverReviews,
  listImproverSources,
  setImproverFindingStatus,
} from "../services/improver.js";
import { ImproverProviderError } from "../services/improver-provider.js";

const router = Router();
router.use(requireAuthentication);

function userId(request: Request): string {
  if (!request.auth) {
    throw new Error("Authentication middleware did not set a user context.");
  }
  return request.auth.userId;
}

function invalid(response: Response): void {
  response.status(400).json({
    error: { code: "INVALID_REQUEST", message: "The request payload or query is invalid." },
  });
}

function withImproverErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof ImproverError || error instanceof ImproverProviderError) {
        response.status(error.status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      next(error);
    }
  };
}

router.get("/status", withImproverErrors(async (_request, response) => {
  response.status(200).json({ provider: getImproverProviderStatus() });
}));

router.get("/sources", withImproverErrors(async (request, response) => {
  const parsed = listImproverSourcesSchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.status(200).json(await listImproverSources(userId(request), parsed.data));
}));

router.get("/reviews", withImproverErrors(async (request, response) => {
  const parsed = listImproverReviewsSchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.status(200).json(await listImproverReviews(userId(request), parsed.data));
}));

router.post("/reviews", withImproverErrors(async (request, response) => {
  const parsed = createImproverReviewSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({
    review: await createImproverReview(userId(request), parsed.data),
  });
}));

router.get("/findings", withImproverErrors(async (request, response) => {
  const parsed = listImproverFindingsSchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.status(200).json(await listImproverFindings(userId(request), parsed.data));
}));

router.patch("/findings/:findingId", withImproverErrors(async (request, response) => {
  const id = improverIdSchema.safeParse(request.params.findingId);
  const parsed = updateImproverFindingSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.status(200).json({
    finding: await setImproverFindingStatus(userId(request), id.data, parsed.data.status),
  });
}));

router.post("/findings/:findingId/notes", withImproverErrors(async (request, response) => {
  const id = improverIdSchema.safeParse(request.params.findingId);
  const parsed = addImproverFindingNoteSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.status(201).json({
    event: await addImproverFindingNote(userId(request), id.data, parsed.data.note),
  });
}));

router.get("/reviews/:reviewId", withImproverErrors(async (request, response) => {
  const id = improverIdSchema.safeParse(request.params.reviewId);
  if (!id.success) return invalid(response);
  response.status(200).json(await getImproverReview(userId(request), id.data));
}));

router.post("/reviews/:reviewId/generate", withImproverErrors(async (request, response) => {
  const id = improverIdSchema.safeParse(request.params.reviewId);
  if (!id.success) return invalid(response);
  response.status(200).json(await generateImproverReview(userId(request), id.data));
}));

router.post("/reviews/:reviewId/findings", withImproverErrors(async (request, response) => {
  const id = improverIdSchema.safeParse(request.params.reviewId);
  const parsed = createManualFindingSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.status(201).json({
    finding: await createManualImproverFinding(userId(request), id.data, parsed.data),
  });
}));

export default router;
