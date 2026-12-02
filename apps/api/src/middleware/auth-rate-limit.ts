import { createHmac } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

export type AuthRateLimitScope = "register" | "login";

type RateLimitBucket = {
  requestCount: number;
  windowStartedAt: Date;
};

const windowMs = env.AUTH_RATE_LIMIT_WINDOW_SECONDS * 1_000;
let lastCleanupAt = 0;

export function rateLimitBucketKey(
  scope: AuthRateLimitScope,
  clientAddress: string,
  secret = env.AUTH_RATE_LIMIT_SECRET,
): string {
  return createHmac("sha256", secret)
    .update(`${scope}\0${clientAddress}`)
    .digest("hex");
}

async function pruneExpiredBuckets(): Promise<void> {
  const now = Date.now();

  if (now - lastCleanupAt < 60_000) {
    return;
  }

  await prisma.authRateLimitBucket.deleteMany({
    where: {
      windowStartedAt: {
        lt: new Date(now - windowMs * 2),
      },
    },
  });
  lastCleanupAt = now;
}

export function createAuthRateLimiter(
  scope: AuthRateLimitScope,
): RequestHandler {
  const limit =
    scope === "register"
      ? env.AUTH_REGISTER_MAX_ATTEMPTS
      : env.AUTH_LOGIN_MAX_ATTEMPTS;

  return async (request, response, next) => {
    const clientAddress =
      request.ip || request.socket.remoteAddress || "unknown";
    const key = rateLimitBucketKey(scope, clientAddress);
    const [bucket] = await prisma.$queryRaw<RateLimitBucket[]>`
      INSERT INTO "AuthRateLimitBucket" ("key", "windowStartedAt", "requestCount")
      VALUES (
        ${key},
        CURRENT_TIMESTAMP,
        1
      )
      ON CONFLICT ("key") DO UPDATE SET
        "requestCount" = CASE
          WHEN "AuthRateLimitBucket"."windowStartedAt" <=
            CURRENT_TIMESTAMP - make_interval(secs => ${env.AUTH_RATE_LIMIT_WINDOW_SECONDS}::double precision)
          THEN 1
          ELSE "AuthRateLimitBucket"."requestCount" + 1
        END,
        "windowStartedAt" = CASE
          WHEN "AuthRateLimitBucket"."windowStartedAt" <=
            CURRENT_TIMESTAMP - make_interval(secs => ${env.AUTH_RATE_LIMIT_WINDOW_SECONDS}::double precision)
          THEN CURRENT_TIMESTAMP
          ELSE "AuthRateLimitBucket"."windowStartedAt"
        END
      RETURNING "requestCount", "windowStartedAt"
    `;

    if (!bucket) {
      next(new Error("The authentication rate limiter did not return a bucket."));
      return;
    }

    await pruneExpiredBuckets();

    if (bucket.requestCount > limit) {
      const resetAt = bucket.windowStartedAt.getTime() + windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetAt - Date.now()) / 1_000),
      );

      response.setHeader("Retry-After", String(retryAfterSeconds));
      response.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many authentication attempts. Try again later.",
        },
      });
      return;
    }

    next();
  };
}
