import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireAuthentication } from "../middleware/authenticate.js";
import { createAuthRateLimiter } from "../middleware/auth-rate-limit.js";
import {
  createSessionToken,
  hashSessionToken,
  sessionCookieName,
  sessionCookieOptions,
  sessionLifetimeMs,
  readSessionToken,
} from "../lib/session-token.js";
import {
  hashPassword,
  performDummyPasswordHash,
  verifyPassword,
} from "../lib/password.js";
import { prisma } from "../lib/prisma.js";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());

const registrationSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(12).max(128),
  })
  .strict();

const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

const authRouter = Router();
const allowedWebOrigins = new Set(env.WEB_ORIGINS);
const isTrustedWebOrigin = (origin: string) =>
  allowedWebOrigins.has(origin) ||
  /^https:\/\/afterhours(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);

const registrationResponse = {
  message: "If registration was accepted, you can now sign in.",
};

const requireTrustedOrigin: RequestHandler = (request, response, next) => {
  const origin = request.get("origin");

  if (origin && !isTrustedWebOrigin(origin)) {
    response.status(403).json({
      error: {
        code: "ORIGIN_NOT_ALLOWED",
        message: "The request origin is not allowed.",
      },
    });
    return;
  }

  next();
};

function isDuplicateEmailError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "P2002"
  );
}

function sendInvalidRequest(response: Parameters<RequestHandler>[1]): void {
  response.status(400).json({
    error: {
      code: "INVALID_REQUEST",
      message: "The request payload is invalid.",
    },
  });
}

function sendInvalidCredentials(response: Parameters<RequestHandler>[1]): void {
  response.status(401).json({
    error: {
      code: "INVALID_CREDENTIALS",
      message: "Email or password is incorrect.",
    },
  });
}

authRouter.post(
  "/register",
  requireTrustedOrigin,
  createAuthRateLimiter("register"),
  async (request, response) => {
    const parsed = registrationSchema.safeParse(request.body);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);

    try {
      await prisma.user.create({
        data: {
          email: parsed.data.email,
          passwordHash,
        },
        select: { id: true },
      });
    } catch (error) {
      if (!isDuplicateEmailError(error)) {
        throw error;
      }
    }

    response.status(202).json(registrationResponse);
  },
);

authRouter.post(
  "/login",
  requireTrustedOrigin,
  createAuthRateLimiter("login"),
  async (request, response) => {
    const parsed = loginSchema.safeParse(request.body);

    if (!parsed.success) {
      sendInvalidRequest(response);
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        email: true,
        createdAt: true,
        passwordHash: true,
      },
    });

    if (!user) {
      await performDummyPasswordHash(parsed.data.password);
      sendInvalidCredentials(response);
      return;
    }

    const passwordMatches = await verifyPassword(
      user.passwordHash,
      parsed.data.password,
    );

    if (!passwordMatches) {
      sendInvalidCredentials(response);
      return;
    }

    const token = createSessionToken();
    const expiresAt = new Date(Date.now() + sessionLifetimeMs);

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashSessionToken(token),
        expiresAt,
      },
    });

    response.cookie(sessionCookieName, token, {
      ...sessionCookieOptions,
      expires: expiresAt,
      maxAge: sessionLifetimeMs,
    });
    response.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
      },
    });
  },
);

authRouter.get("/me", requireAuthentication, async (request, response) => {
  const userId = request.auth?.userId;

  if (!userId) {
    response.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      createdAt: true,
    },
  });

  if (!user) {
    response.clearCookie(sessionCookieName, sessionCookieOptions);
    response.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      },
    });
    return;
  }

  response.status(200).json({ user });
});

authRouter.post("/logout", requireTrustedOrigin, async (request, response) => {
  const token = readSessionToken(request.headers.cookie);

  if (token) {
    await prisma.session.deleteMany({
      where: { tokenHash: hashSessionToken(token) },
    });
  }

  response.clearCookie(sessionCookieName, sessionCookieOptions);
  response.status(204).end();
});

export default authRouter;
