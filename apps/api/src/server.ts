import { createServer } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";

const server = createServer(app);
const shutdownTimeoutMs = 10_000;
let shuttingDown = false;

server.on("error", (error) => {
  logger.fatal({ err: error }, "HTTP server error");
  process.exitCode = 1;
});

const port = env.PORT ?? env.API_PORT;

server.listen(port, () => {
  logger.info({ port }, "API server listening");
});

function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  logger.info({ signal }, "Graceful shutdown started");

  const timeout = setTimeout(() => {
    logger.error({ timeoutMs: shutdownTimeoutMs }, "Forcing remaining connections closed");
    server.closeAllConnections();
  }, shutdownTimeoutMs);
  timeout.unref();

  server.close(async (error) => {
    clearTimeout(timeout);

    if (error) {
      logger.error({ err: error }, "HTTP server shutdown failed");
      process.exitCode = 1;
    }

    try {
      await prisma.$disconnect();
      logger.info("HTTP server and database client shut down");
    } catch {
      logger.error("Database client shutdown failed");
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
