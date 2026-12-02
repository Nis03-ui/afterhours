import { Router } from "express";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";

const healthRouter = Router();

healthRouter.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

healthRouter.get("/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.status(200).json({ status: "ready", database: "ok" });
  } catch (error) {
    logger.warn(
      { errorType: error instanceof Error ? error.name : typeof error },
      "Database readiness check failed",
    );
    response.status(503).json({ status: "not_ready", database: "unavailable" });
  }
});

export default healthRouter;
