import express from "express";
import { pinoHttp } from "pino-http";
import errorHandler from "./middleware/error-handler.js";
import { logger } from "./lib/logger.js";
import { env } from "./config/env.js";
import authRouter from "./routes/auth.js";
import healthRouter from "./routes/health.js";
import habitsRouter from "./routes/habits.js";
import notebookRouter from "./routes/notebook.js";
import knowledgeRouter from "./routes/knowledge.js";
import projectsRouter from "./routes/projects.js";
import evaluationsRouter from "./routes/evaluations.js";
import codingInterviewsRouter from "./routes/coding-interviews.js";
import financeRouter from "./routes/finance.js";
import improverRouter from "./routes/improver.js";
import mcpRouter from "./routes/mcp.js";

const app = express();
const allowedWebOrigins = new Set(env.WEB_ORIGINS);
const isTrustedWebOrigin = (origin: string) =>
  allowedWebOrigins.has(origin) ||
  /^https:\/\/afterhours(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);

app.disable("x-powered-by");
app.use(
  pinoHttp({
    logger,
    serializers: {
      req: (request) => ({
        method: request.method,
        path: request.url?.split("?")[0] ?? "/",
      }),
      res: (response) => ({ statusCode: response.statusCode }),
    },
    customErrorObject: (request, response) => ({
      method: request.method,
      path: request.url?.split("?")[0] ?? "/",
      statusCode: response.statusCode,
    }),
    customErrorMessage: (_request, response) =>
      response.statusCode >= 500 ? "Request failed" : "Request rejected",
  }),
);

app.use((request, response, next) => {
  response.vary("Origin");
  const origin = request.get("origin");

  if (origin && isTrustedWebOrigin(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");

    if (request.method === "OPTIONS") {
      response.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      );
      response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, MCP-Protocol-Version");
      response.status(204).end();
      return;
    }
  }

  next();
});

app.use(express.json({ limit: "1mb" }));

app.use("/auth", authRouter);
app.use("/notebook", notebookRouter);
app.use("/habits", habitsRouter);
app.use("/knowledge", knowledgeRouter);
app.use("/projects", projectsRouter);
app.use("/evaluations", evaluationsRouter);
app.use("/evaluations", codingInterviewsRouter);
app.use("/finance", financeRouter);
app.use("/improver", improverRouter);
app.use("/mcp", mcpRouter);
app.use(healthRouter);

app.use((_request, response) => {
  response.status(404).json({
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "The requested route was not found.",
    },
  });
});

app.use(errorHandler);

export default app;
