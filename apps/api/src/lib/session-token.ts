import { createHash, randomBytes } from "node:crypto";

export const sessionCookieName = "__Host-afterhours_session";
export const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
export const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readSessionToken(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  const prefix = `${sessionCookieName}=`;
  const matchingCookies = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(prefix));

  if (matchingCookies.length !== 1) {
    return undefined;
  }

  const matchingCookie = matchingCookies[0];

  if (!matchingCookie) {
    return undefined;
  }

  const token = matchingCookie.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}
