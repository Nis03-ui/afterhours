import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  createKnowledgeEntrySchema,
  createKnowledgeTopicSchema,
  knowledgeIdParamSchema,
  listKnowledgeEntriesQuerySchema,
  searchKnowledgeReferencesQuerySchema,
  updateKnowledgeEntrySchema,
  updateKnowledgeTopicSchema,
} from "../schemas/knowledge.js";
import {
  createKnowledgeEntry,
  createKnowledgeTopic,
  deleteKnowledgeEntry,
  deleteKnowledgeTopic,
  getKnowledgeEntry,
  KnowledgeError,
  listKnowledgeEntries,
  listKnowledgeTopics,
  searchKnowledgeReferences,
  updateKnowledgeEntry,
  updateKnowledgeTopic,
} from "../services/knowledge.js";

const knowledgeRouter = Router();

knowledgeRouter.use(requireAuthentication);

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

function withKnowledgeErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof KnowledgeError) {
        response.status(error.status).json({
          error: {
            code: error.code,
            message: error.message,
          },
        });
        return;
      }
      next(error);
    }
  };
}

knowledgeRouter.get(
  "/topics",
  withKnowledgeErrors(async (request, response) => {
    const topics = await listKnowledgeTopics(getUserId(request));
    response.status(200).json({ topics });
  }),
);

knowledgeRouter.post(
  "/topics",
  withKnowledgeErrors(async (request, response) => {
    const parsed = createKnowledgeTopicSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const topic = await createKnowledgeTopic(getUserId(request), parsed.data);
    response.status(201).json({ topic });
  }),
);

knowledgeRouter.patch(
  "/topics/:id",
  withKnowledgeErrors(async (request, response) => {
    const id = knowledgeIdParamSchema.safeParse(request.params.id);
    const parsed = updateKnowledgeTopicSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const topic = await updateKnowledgeTopic(
      getUserId(request),
      id.data,
      parsed.data,
    );
    response.status(200).json({ topic });
  }),
);

knowledgeRouter.delete(
  "/topics/:id",
  withKnowledgeErrors(async (request, response) => {
    const id = knowledgeIdParamSchema.safeParse(request.params.id);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteKnowledgeTopic(getUserId(request), id.data);
    response.status(204).end();
  }),
);

knowledgeRouter.get(
  "/references",
  withKnowledgeErrors(async (request, response) => {
    const parsed = searchKnowledgeReferencesQuerySchema.safeParse(
      request.query,
    );
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const result = await searchKnowledgeReferences(
      getUserId(request),
      parsed.data,
    );
    response.status(200).json(result);
  }),
);

knowledgeRouter.get(
  "/entries",
  withKnowledgeErrors(async (request, response) => {
    const parsed = listKnowledgeEntriesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const result = await listKnowledgeEntries(
      getUserId(request),
      parsed.data,
    );
    response.status(200).json(result);
  }),
);

knowledgeRouter.post(
  "/entries",
  withKnowledgeErrors(async (request, response) => {
    const parsed = createKnowledgeEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const entry = await createKnowledgeEntry(getUserId(request), parsed.data);
    response.status(201).json({ entry });
  }),
);

knowledgeRouter.get(
  "/entries/:id",
  withKnowledgeErrors(async (request, response) => {
    const id = knowledgeIdParamSchema.safeParse(request.params.id);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    const entry = await getKnowledgeEntry(getUserId(request), id.data);
    response.status(200).json({ entry });
  }),
);

knowledgeRouter.patch(
  "/entries/:id",
  withKnowledgeErrors(async (request, response) => {
    const id = knowledgeIdParamSchema.safeParse(request.params.id);
    const parsed = updateKnowledgeEntrySchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const entry = await updateKnowledgeEntry(
      getUserId(request),
      id.data,
      parsed.data,
    );
    response.status(200).json({ entry });
  }),
);

knowledgeRouter.delete(
  "/entries/:id",
  withKnowledgeErrors(async (request, response) => {
    const id = knowledgeIdParamSchema.safeParse(request.params.id);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteKnowledgeEntry(getUserId(request), id.data);
    response.status(204).end();
  }),
);

export default knowledgeRouter;
