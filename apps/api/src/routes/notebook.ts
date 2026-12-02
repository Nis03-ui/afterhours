import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  createFolderSchema,
  createNoteSchema,
  listNotesQuerySchema,
  notebookIdSchema,
  searchNotesQuerySchema,
  updateFolderSchema,
  updateNoteSchema,
} from "../schemas/notebook.js";
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  getNote,
  listFolders,
  listNotes,
  NotebookError,
  searchNotes,
  updateFolder,
  updateNote,
} from "../services/notebook.js";

const notebookRouter = Router();

notebookRouter.use(requireAuthentication);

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

function withNotebookErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof NotebookError) {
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

notebookRouter.get(
  "/folders",
  withNotebookErrors(async (request, response) => {
    const folders = await listFolders(getUserId(request));
    response.status(200).json({ folders });
  }),
);

notebookRouter.post(
  "/folders",
  withNotebookErrors(async (request, response) => {
    const parsed = createFolderSchema.safeParse(request.body);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const folder = await createFolder(getUserId(request), parsed.data);
    response.status(201).json({ folder });
  }),
);

notebookRouter.patch(
  "/folders/:id",
  withNotebookErrors(async (request, response) => {
    const id = notebookIdSchema.safeParse(request.params.id);
    const parsed = updateFolderSchema.safeParse(request.body);

    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const folder = await updateFolder(
      getUserId(request),
      id.data,
      parsed.data,
    );
    response.status(200).json({ folder });
  }),
);

notebookRouter.delete(
  "/folders/:id",
  withNotebookErrors(async (request, response) => {
    const id = notebookIdSchema.safeParse(request.params.id);

    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }

    await deleteFolder(getUserId(request), id.data);
    response.status(204).end();
  }),
);

notebookRouter.get(
  "/notes",
  withNotebookErrors(async (request, response) => {
    const parsed = listNotesQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const result = await listNotes(getUserId(request), parsed.data);
    response.status(200).json(result);
  }),
);

notebookRouter.post(
  "/notes",
  withNotebookErrors(async (request, response) => {
    const parsed = createNoteSchema.safeParse(request.body);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const note = await createNote(getUserId(request), parsed.data);
    response.status(201).json({ note });
  }),
);

notebookRouter.get(
  "/notes/:id",
  withNotebookErrors(async (request, response) => {
    const id = notebookIdSchema.safeParse(request.params.id);

    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }

    const note = await getNote(getUserId(request), id.data);
    response.status(200).json({ note });
  }),
);

notebookRouter.patch(
  "/notes/:id",
  withNotebookErrors(async (request, response) => {
    const id = notebookIdSchema.safeParse(request.params.id);
    const parsed = updateNoteSchema.safeParse(request.body);

    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const note = await updateNote(
      getUserId(request),
      id.data,
      parsed.data,
    );
    response.status(200).json({ note });
  }),
);

notebookRouter.delete(
  "/notes/:id",
  withNotebookErrors(async (request, response) => {
    const id = notebookIdSchema.safeParse(request.params.id);

    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }

    await deleteNote(getUserId(request), id.data);
    response.status(204).end();
  }),
);

notebookRouter.get(
  "/search",
  withNotebookErrors(async (request, response) => {
    const parsed = searchNotesQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const result = await searchNotes(getUserId(request), parsed.data);
    response.status(200).json(result);
  }),
);

export default notebookRouter;
