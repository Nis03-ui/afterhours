import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  completeHabitSchema,
  createHabitSchema,
  habitHistoryQuerySchema,
  habitIdSchema,
  listHabitsQuerySchema,
  timeZoneQuerySchema,
  updateHabitSchema,
} from "../schemas/habits.js";
import {
  createHabit,
  deleteHabit,
  getHabitHistory,
  getProgression,
  getToday,
  HabitError,
  listHabits,
  setTodayCompletion,
  updateHabit,
} from "../services/habits.js";

const habitsRouter = Router();

habitsRouter.use(requireAuthentication);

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

function withHabitErrors(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof HabitError) {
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

habitsRouter.get(
  "/",
  withHabitErrors(async (request, response) => {
    const parsed = listHabitsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const habits = await listHabits(getUserId(request), parsed.data.archived);
    response.status(200).json({ habits });
  }),
);

habitsRouter.post(
  "/",
  withHabitErrors(async (request, response) => {
    const parsed = createHabitSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const habit = await createHabit(getUserId(request), parsed.data);
    response.status(201).json({ habit });
  }),
);

habitsRouter.get(
  "/today",
  withHabitErrors(async (request, response) => {
    const parsed = timeZoneQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const today = await getToday(getUserId(request), parsed.data.timeZone);
    response.status(200).json(today);
  }),
);

habitsRouter.get(
  "/progression",
  withHabitErrors(async (request, response) => {
    const parsed = timeZoneQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const progression = await getProgression(
      getUserId(request),
      parsed.data.timeZone,
    );
    response.status(200).json(progression);
  }),
);

habitsRouter.get(
  "/history",
  withHabitErrors(async (request, response) => {
    const parsed = habitHistoryQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const history = await getHabitHistory(getUserId(request), parsed.data);
    response.status(200).json(history);
  }),
);

habitsRouter.patch(
  "/:id",
  withHabitErrors(async (request, response) => {
    const id = habitIdSchema.safeParse(request.params.id);
    const parsed = updateHabitSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const habit = await updateHabit(getUserId(request), id.data, parsed.data);
    response.status(200).json({ habit });
  }),
);

habitsRouter.delete(
  "/:id",
  withHabitErrors(async (request, response) => {
    const id = habitIdSchema.safeParse(request.params.id);
    if (!id.success) {
      sendInvalidRequest(response);
      return;
    }
    await deleteHabit(getUserId(request), id.data);
    response.status(204).end();
  }),
);

habitsRouter.put(
  "/:id/completion",
  withHabitErrors(async (request, response) => {
    const id = habitIdSchema.safeParse(request.params.id);
    const parsed = completeHabitSchema.safeParse(request.body);
    if (!id.success || !parsed.success) {
      sendInvalidRequest(response);
      return;
    }
    const result = await setTodayCompletion(
      getUserId(request),
      id.data,
      parsed.data,
    );
    response.status(200).json(result);
  }),
);

export default habitsRouter;
