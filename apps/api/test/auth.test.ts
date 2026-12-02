import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { AuthRateLimitScope } from "../src/middleware/auth-rate-limit.js";

const rateLimitSecret = randomBytes(32).toString("base64url");
const rateLimitScopes: AuthRateLimitScope[] = ["register", "login"];
process.env.AUTH_RATE_LIMIT_SECRET = rateLimitSecret;
process.env.AUTH_REGISTER_MAX_ATTEMPTS = "3";
process.env.AUTH_LOGIN_MAX_ATTEMPTS = "3";

const [
  { default: app },
  { env },
  { prisma },
  { createSessionToken, hashSessionToken, sessionCookieName },
  { rateLimitBucketKey },
] = await Promise.all([
  import("../src/app.js"),
  import("../src/config/env.js"),
  import("../src/lib/prisma.js"),
  import("../src/lib/session-token.js"),
  import("../src/middleware/auth-rate-limit.js"),
]);

const password = "test-only Notebook password 2026!";

test("authentication routes", async (t) => {
  const email = `auth-${randomUUID()}@example.com`;
  const server: Server = createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  let sessionCookie = "";
  let sessionToken = "";
  let registrationResponse: unknown;

  const postJson = (path: string, body: unknown, origin = env.WEB_ORIGIN) =>
    fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
      },
      body: JSON.stringify(body),
    });

  try {
    await t.test("allows only the configured credentialed browser origin", async () => {
      const preflight = await fetch(`${baseUrl}/auth/login`, {
        method: "OPTIONS",
        headers: {
          origin: env.WEB_ORIGIN,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      });

      assert.equal(preflight.status, 204);
      assert.equal(
        preflight.headers.get("access-control-allow-origin"),
        env.WEB_ORIGIN,
      );
      assert.equal(
        preflight.headers.get("access-control-allow-credentials"),
        "true",
      );

      const rejected = await postJson("/auth/register", {
        email,
        password,
      }, "https://untrusted.invalid");

      assert.equal(rejected.status, 403);
    });

    await t.test("rejects unauthenticated session retrieval", async () => {
      const response = await fetch(`${baseUrl}/auth/me`);
      assert.equal(response.status, 401);
    });

    await t.test("registers normalized email with a password hash", async () => {
      const response = await postJson("/auth/register", {
        email: `  ${email.toUpperCase()}  `,
        password,
      });
      registrationResponse = await response.json();

      assert.equal(response.status, 202);
      assert.deepEqual(registrationResponse, {
        message: "If registration was accepted, you can now sign in.",
      });

      const user = await prisma.user.findUnique({
        where: { email },
        select: { email: true, passwordHash: true },
      });
      assert.ok(user);
      assert.equal(user.email, email);
      assert.match(user.passwordHash, /^\$argon2id\$/);
    });

    await t.test("handles duplicate registration without revealing account existence", async () => {
      const response = await postJson("/auth/register", {
        email,
        password,
      });

      assert.equal(response.status, 202);
      assert.deepEqual(await response.json(), registrationResponse);
    });

    await t.test("rejects malformed registration payloads", async () => {
      const response = await postJson("/auth/register", {
        email,
        password: "short",
        userId: randomUUID(),
      });

      assert.equal(response.status, 400);
      assert.equal(
        (await response.json()).error.message,
        "The request payload is invalid.",
      );
    });

    await t.test("returns the same response for unknown users and bad passwords", async () => {
      const wrongPassword = await postJson("/auth/login", {
        email,
        password: "incorrect password 2026!",
      });
      const unknownUser = await postJson("/auth/login", {
        email: `missing-${randomUUID()}@example.com`,
        password,
      });

      assert.equal(wrongPassword.status, 401);
      assert.equal(unknownUser.status, 401);
      assert.deepEqual(await wrongPassword.json(), await unknownUser.json());
    });

    await t.test("logs in with a secure cookie and stores only its hash", async () => {
      const response = await postJson("/auth/login", { email, password });
      const body = await response.json();
      const setCookie = response.headers.get("set-cookie");

      assert.equal(response.status, 200);
      assert.ok(setCookie);
      assert.match(setCookie, /;\s*HttpOnly/i);
      assert.match(setCookie, /;\s*Secure/i);
      assert.match(setCookie, /;\s*SameSite=Lax/i);
      assert.match(setCookie, /;\s*Path=\//i);
      assert.match(setCookie, /;\s*Max-Age=604800/i);
      assert.equal(body.user.email, email);
      assert.equal("passwordHash" in body.user, false);
      assert.equal("token" in body, false);

      const cookiePair = setCookie.split(";")[0];
      assert.ok(cookiePair);
      assert.ok(cookiePair.startsWith(`${sessionCookieName}=`));
      sessionToken = cookiePair.slice(sessionCookieName.length + 1);
      sessionCookie = cookiePair;

      const storedSession = await prisma.session.findUnique({
        where: { tokenHash: hashSessionToken(sessionToken) },
        select: { tokenHash: true },
      });
      assert.ok(storedSession);
      assert.notEqual(storedSession.tokenHash, sessionToken);
    });

    await t.test("returns the authenticated user and ignores client identity", async () => {
      const response = await fetch(
        `${baseUrl}/auth/me?userId=${randomUUID()}`,
        {
          headers: {
            cookie: sessionCookie,
            origin: env.WEB_ORIGIN,
          },
        },
      );
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.user.email, email);
      assert.equal("passwordHash" in body.user, false);
      assert.equal(
        response.headers.get("access-control-allow-origin"),
        env.WEB_ORIGIN,
      );
    });

    await t.test("rejects expired sessions", async () => {
      const expiredToken = createSessionToken();
      const user = await prisma.user.findUniqueOrThrow({
        where: { email },
        select: { id: true },
      });

      await prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashSessionToken(expiredToken),
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      const response = await fetch(`${baseUrl}/auth/me`, {
        headers: {
          cookie: `${sessionCookieName}=${expiredToken}`,
          origin: env.WEB_ORIGIN,
        },
      });

      assert.equal(response.status, 401);
      assert.match(response.headers.get("set-cookie") ?? "", /;\s*HttpOnly/i);
    });

    await t.test("revokes the session and clears the cookie on logout", async () => {
      const tokenHash = hashSessionToken(sessionToken);
      const response = await fetch(`${baseUrl}/auth/logout`, {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          origin: env.WEB_ORIGIN,
        },
      });

      assert.equal(response.status, 204);
      assert.match(response.headers.get("set-cookie") ?? "", /;\s*HttpOnly/i);
      assert.match(response.headers.get("set-cookie") ?? "", /;\s*Expires=/i);
      assert.equal(
        await prisma.session.findUnique({ where: { tokenHash } }),
        null,
      );

      const meResponse = await fetch(`${baseUrl}/auth/me`, {
        headers: { cookie: sessionCookie },
      });
      assert.equal(meResponse.status, 401);
    });

    await t.test("limits registration and login attempts with Retry-After", async () => {
      const registration = await postJson("/auth/register", {
        email: `limited-${randomUUID()}@example.com`,
        password,
      });
      assert.equal(registration.status, 429);
      assert.ok(Number(registration.headers.get("retry-after")) > 0);
      assert.equal(
        (await registration.json()).error.code,
        "RATE_LIMITED",
      );

      const login = await postJson("/auth/login", { email, password });
      assert.equal(login.status, 429);
      assert.ok(Number(login.headers.get("retry-after")) > 0);
      assert.equal((await login.json()).error.code, "RATE_LIMITED");
    });
  } finally {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.authRateLimitBucket.deleteMany({
      where: {
        key: {
          in: rateLimitScopes.map((scope) =>
            rateLimitBucketKey(
              scope,
              "127.0.0.1",
              rateLimitSecret,
            ),
          ),
        },
      },
    });
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.$disconnect();
  }
});
