import type { RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import {
  hashSessionToken,
  readSessionToken,
  sessionCookieName,
  sessionCookieOptions,
} from "../lib/session-token.js";

export const requireAuthentication: RequestHandler = async (
  request,
  response,
  next,
) => {
  const token = readSessionToken(request.headers.cookie);

  if (!token) {
    response.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
    },
  });

  if (!session || session.expiresAt.getTime() <= Date.now()) {
    response.clearCookie(sessionCookieName, sessionCookieOptions);
    response.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  request.auth = {
    userId: session.userId,
    sessionId: session.id,
  };
  next();
};
