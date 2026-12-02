import type { ErrorRequestHandler } from "express";
import { logger } from "../lib/logger.js";

const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const errorStatus =
    error instanceof Error && "status" in error ? error.status : undefined;
  const status =
    typeof errorStatus === "number" && errorStatus >= 400 && errorStatus < 500
      ? errorStatus
      : 500;
  const code =
    status === 400
      ? "INVALID_REQUEST"
      : status === 413
        ? "PAYLOAD_TOO_LARGE"
        : "INTERNAL_SERVER_ERROR";
  const message =
    status === 400
      ? "The request could not be processed."
      : status === 413
        ? "The request body is too large."
        : "An unexpected error occurred.";
  const candidateErrorCode =
    error instanceof Error && "code" in error ? error.code : undefined;
  const errorCode =
    typeof candidateErrorCode === "string" &&
    /^[A-Z0-9_]{1,64}$/.test(candidateErrorCode)
      ? candidateErrorCode
      : "UNCLASSIFIED_ERROR";

  const log = {
    errorCode,
    method: request.method,
    path: request.path,
    status,
  };

  if (status >= 500) {
    logger.error(log, "Request failed");
  } else {
    logger.warn(log, "Request rejected");
  }

  response.status(status).json({
    error: {
      code,
      message,
    },
  });
};

export default errorHandler;
