import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  createMilestoneSchema,
  createProjectSchema,
  createResourceSchema,
  createTaskSchema,
  listProjectsQuerySchema,
  projectIdSchema,
  searchProjectReferencesQuerySchema,
  updateMilestoneSchema,
  updateProjectSchema,
  updateResourceSchema,
  updateTaskSchema,
} from "../schemas/projects.js";
import {
  createMilestone,
  createProject,
  createResource,
  createTask,
  deleteMilestone,
  deleteProject,
  deleteResource,
  deleteTask,
  getProject,
  listProjectTasks,
  listProjects,
  ProjectError,
  searchProjectReferences,
  updateMilestone,
  updateProject,
  updateResource,
  updateTask,
} from "../services/projects.js";

const projectsRouter = Router();
projectsRouter.use(requireAuthentication);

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

function withProjectErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof ProjectError) {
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
  return projectIdSchema.safeParse(value);
}

projectsRouter.get(
  "/references",
  withProjectErrors(async (request, response) => {
    const parsed = searchProjectReferencesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(
      await searchProjectReferences(getUserId(request), parsed.data),
    );
  }),
);

projectsRouter.get(
  "/",
  withProjectErrors(async (request, response) => {
    const parsed = listProjectsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(await listProjects(getUserId(request), parsed.data));
  }),
);

projectsRouter.post(
  "/",
  withProjectErrors(async (request, response) => {
    const parsed = createProjectSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      project: await createProject(getUserId(request), parsed.data),
    });
  }),
);

projectsRouter.get(
  "/:projectId",
  withProjectErrors(async (request, response) => {
    const id = parseId(request.params.projectId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json(await getProject(getUserId(request), id.data));
  }),
);

projectsRouter.patch(
  "/:projectId",
  withProjectErrors(async (request, response) => {
    const id = parseId(request.params.projectId);
    const parsed = updateProjectSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      project: await updateProject(getUserId(request), id.data, parsed.data),
    });
  }),
);

projectsRouter.delete(
  "/:projectId",
  withProjectErrors(async (request, response) => {
    const id = parseId(request.params.projectId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteProject(getUserId(request), id.data);
    response.status(204).end();
  }),
);

projectsRouter.get(
  "/:projectId/tasks",
  withProjectErrors(async (request, response) => {
    const id = parseId(request.params.projectId);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      tasks: await listProjectTasks(getUserId(request), id.data),
    });
  }),
);

projectsRouter.post(
  "/:projectId/tasks",
  withProjectErrors(async (request, response) => {
    const id = parseId(request.params.projectId);
    const parsed = createTaskSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      task: await createTask(getUserId(request), id.data, parsed.data),
    });
  }),
);

projectsRouter.patch(
  "/:projectId/tasks/:taskId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const taskId = parseId(request.params.taskId);
    const parsed = updateTaskSchema.safeParse(request.body);
    if (!projectId.success || !taskId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      task: await updateTask(
        getUserId(request),
        projectId.data,
        taskId.data,
        parsed.data,
      ),
    });
  }),
);

projectsRouter.delete(
  "/:projectId/tasks/:taskId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const taskId = parseId(request.params.taskId);
    if (!projectId.success || !taskId.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteTask(getUserId(request), projectId.data, taskId.data);
    response.status(204).end();
  }),
);

projectsRouter.post(
  "/:projectId/milestones",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const parsed = createMilestoneSchema.safeParse(request.body);
    if (!projectId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      milestone: await createMilestone(
        getUserId(request),
        projectId.data,
        parsed.data,
      ),
    });
  }),
);

projectsRouter.patch(
  "/:projectId/milestones/:milestoneId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const milestoneId = parseId(request.params.milestoneId);
    const parsed = updateMilestoneSchema.safeParse(request.body);
    if (!projectId.success || !milestoneId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      milestone: await updateMilestone(
        getUserId(request),
        projectId.data,
        milestoneId.data,
        parsed.data,
      ),
    });
  }),
);

projectsRouter.delete(
  "/:projectId/milestones/:milestoneId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const milestoneId = parseId(request.params.milestoneId);
    if (!projectId.success || !milestoneId.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteMilestone(getUserId(request), projectId.data, milestoneId.data);
    response.status(204).end();
  }),
);

projectsRouter.post(
  "/:projectId/resources",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const parsed = createResourceSchema.safeParse(request.body);
    if (!projectId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(201).json({
      resource: await createResource(
        getUserId(request),
        projectId.data,
        parsed.data,
      ),
    });
  }),
);

projectsRouter.patch(
  "/:projectId/resources/:resourceId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const resourceId = parseId(request.params.resourceId);
    const parsed = updateResourceSchema.safeParse(request.body);
    if (!projectId.success || !resourceId.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    response.status(200).json({
      resource: await updateResource(
        getUserId(request),
        projectId.data,
        resourceId.data,
        parsed.data,
      ),
    });
  }),
);

projectsRouter.delete(
  "/:projectId/resources/:resourceId",
  withProjectErrors(async (request, response) => {
    const projectId = parseId(request.params.projectId);
    const resourceId = parseId(request.params.resourceId);
    if (!projectId.success || !resourceId.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteResource(getUserId(request), projectId.data, resourceId.data);
    response.status(204).end();
  }),
);

export default projectsRouter;
