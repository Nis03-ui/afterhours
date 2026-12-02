import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError, apiRequest } from "../src/lib/api-client";
import { authApi } from "../src/features/auth/auth-api";
import { getProtectedRouteDecision } from "../src/features/auth/protected-route";
import {
  SessionController,
  type AuthApiPort,
} from "../src/features/auth/session-controller";
import type { AuthUser, SessionState } from "../src/features/auth/types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const originalNodeEnv = process.env.NODE_ENV;

function setNodeEnv(value: string | undefined): void {
  const environment = { ...process.env };
  if (value === undefined) {
    Reflect.deleteProperty(environment, "NODE_ENV");
  } else {
    Reflect.set(environment, "NODE_ENV", value);
  }
  Reflect.set(process, "env", environment);
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:4000";
  setNodeEnv("development");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiBaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  } else {
    process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  }
  setNodeEnv(originalNodeEnv);
});

const user: AuthUser = {
  id: "b75c672a-6907-4ee7-a8c0-7eb1af70c995",
  email: "reader@example.test",
  createdAt: "2026-11-29T00:00:00.000Z",
};

function fakeAuthApi(overrides: Partial<AuthApiPort> = {}): AuthApiPort {
  return {
    register: async () => ({
      message: "If registration was accepted, you can now sign in.",
    }),
    login: async () => ({ user }),
    currentSession: async () => ({ user }),
    logout: async () => undefined,
    ...overrides,
  };
}

test("API client includes credentials and parses typed JSON", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json({ user });
  };

  const response = await apiRequest<{ user: AuthUser }>("/auth/me", {
    expectedStatus: 200,
  });

  assert.equal(requestUrl, "http://localhost:4000/auth/me");
  assert.equal(requestInit?.credentials, "include");
  assert.deepEqual(response, { user });
});

test("API client rejects paths that can escape the configured origin", async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return Response.json({});
  };

  await assert.rejects(apiRequest("//other.example/auth/me"), TypeError);
  assert.equal(fetchCalled, false);
});

test("API client rejects HTTP origins in production", async () => {
  setNodeEnv("production");
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return Response.json({ user });
  };

  await assert.rejects(
    apiRequest("/auth/me"),
    (error: unknown) =>
      error instanceof Error &&
      error.name === "ApiConfigurationError" &&
      error.message.includes("HTTPS"),
  );
  assert.equal(fetchCalled, false);
});

test("API client permits localhost HTTP during development", async () => {
  setNodeEnv("development");
  globalThis.fetch = async () => Response.json({ user });

  assert.deepEqual(await apiRequest<{ user: AuthUser }>("/auth/me"), { user });
});

test("login sends the API contract and returns the user response", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json({ user }, { status: 200 });
  };

  const credentials = { email: "reader@example.test", password: "a-secure-password" };
  const response = await authApi.login(credentials);

  assert.equal(requestUrl, "http://localhost:4000/auth/login");
  assert.equal(requestInit?.method, "POST");
  assert.equal(requestInit?.credentials, "include");
  assert.equal(
    new Headers(requestInit?.headers).get("content-type"),
    "application/json",
  );
  assert.equal(requestInit?.body, JSON.stringify(credentials));
  assert.deepEqual(response, { user });
});

test("failed login preserves the API error status and message", async () => {
  globalThis.fetch = async () =>
    Response.json(
      {
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect.",
        },
      },
      { status: 401 },
    );

  await assert.rejects(
    authApi.login({ email: "reader@example.test", password: "wrong" }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === "INVALID_CREDENTIALS" &&
      error.message === "Email or password is incorrect.",
  );
});

test("registration uses the 202 response contract", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json(
      { message: "If registration was accepted, you can now sign in." },
      { status: 202 },
    );
  };

  const credentials = { email: "reader@example.test", password: "a-secure-password" };
  const response = await authApi.register(credentials);

  assert.equal(requestUrl, "http://localhost:4000/auth/register");
  assert.equal(requestInit?.method, "POST");
  assert.equal(requestInit?.credentials, "include");
  assert.equal(requestInit?.body, JSON.stringify(credentials));
  assert.equal(
    response.message,
    "If registration was accepted, you can now sign in.",
  );
});

test("current-session retrieval uses GET /auth/me and expects 200", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json({ user }, { status: 200 });
  };

  assert.deepEqual(await authApi.currentSession(), { user });
  assert.equal(requestUrl, "http://localhost:4000/auth/me");
  assert.equal(requestInit?.method, "GET");
  assert.equal(requestInit?.credentials, "include");
});

test("session bootstrap resolves authenticated and unauthenticated states once", async () => {
  let currentSessionCalls = 0;
  const authenticated = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        currentSessionCalls += 1;
        return { user };
      },
    }),
  );
  await Promise.all([authenticated.bootstrap(), authenticated.bootstrap()]);
  assert.deepEqual(authenticated.getSnapshot(), {
    status: "authenticated",
    user,
  });
  assert.equal(currentSessionCalls, 1);

  const unauthenticated = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
      },
    }),
  );
  await unauthenticated.bootstrap();
  assert.deepEqual(unauthenticated.getSnapshot(), {
    status: "unauthenticated",
  });
});

test("session refresh distinguishes network errors from API errors", async () => {
  const network = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        throw new TypeError("fetch failed: private network detail");
      },
    }),
  );
  await network.refreshSession();
  assert.deepEqual(network.getSnapshot(), {
    status: "error",
    kind: "network",
    message: "We couldn't reach the server. Check your connection and try again.",
  });

  const server = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        throw new ApiError(503, "DATABASE_UNAVAILABLE", "private database detail");
      },
    }),
  );
  await server.refreshSession();
  assert.deepEqual(server.getSnapshot(), {
    status: "error",
    kind: "api",
    message:
      "We couldn't verify your session because the server returned an error. Please try again.",
    statusCode: 503,
  });
  const serverState = server.getSnapshot();
  assert.equal(
    serverState.status === "error" && serverState.message.includes("private"),
    false,
  );
});

test("session revalidation deduplicates concurrent visibility refreshes", async () => {
  let resolveSession: ((value: { user: AuthUser }) => void) | undefined;
  let currentSessionCalls = 0;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: () => {
        currentSessionCalls += 1;
        return new Promise((resolve) => {
          resolveSession = resolve;
        });
      },
    }),
  );

  const first = controller.revalidateSession();
  const second = controller.revalidateSession();
  assert.equal(currentSessionCalls, 1);
  resolveSession?.({ user });
  await Promise.all([first, second]);
  assert.equal(controller.getSnapshot().status, "authenticated");
});

test("session controller refreshes after registration and login", async () => {
  let currentSessionCalls = 0;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        currentSessionCalls += 1;
        return { user };
      },
    }),
  );

  await controller.login({ email: user.email, password: "a-secure-password" });
  assert.equal(controller.getSnapshot().status, "authenticated");
  await controller.register({ email: user.email, password: "a-secure-password" });
  assert.equal(controller.getSnapshot().status, "authenticated");
  assert.equal(currentSessionCalls, 2);
});

test("logout clears the current session after the API returns", async () => {
  const controller = new SessionController(fakeAuthApi());
  await controller.bootstrap();
  assert.equal(controller.getSnapshot().status, "authenticated");

  await controller.logout();

  assert.deepEqual(controller.getSnapshot(), { status: "unauthenticated" });
});

test("refresh completing while logout is pending cannot restore authentication", async () => {
  let resolveSession: ((value: { user: AuthUser }) => void) | undefined;
  let logoutStarted: (() => void) | undefined;
  let finishLogout: (() => void) | undefined;
  let nextSession: Promise<{ user: AuthUser }> | null = null;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: () => nextSession ?? Promise.resolve({ user }),
      logout: () =>
        new Promise<void>((resolve) => {
          logoutStarted?.();
          finishLogout = resolve;
        }),
    }),
  );
  await controller.bootstrap();

  nextSession = new Promise((resolve) => {
    resolveSession = resolve;
  });
  const refresh = controller.refreshSession();
  const started = new Promise<void>((resolve) => {
    logoutStarted = resolve;
  });
  const logout = controller.logout();
  await started;
  resolveSession?.({ user });
  await refresh;
  assert.notEqual(controller.getSnapshot().status, "authenticated");

  finishLogout?.();
  await logout;
  assert.deepEqual(controller.getSnapshot(), { status: "unauthenticated" });
});

test("refresh completing after logout succeeds cannot restore authentication", async () => {
  let resolveSession: ((value: { user: AuthUser }) => void) | undefined;
  let nextSession: Promise<{ user: AuthUser }> | null = null;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: () => nextSession ?? Promise.resolve({ user }),
    }),
  );
  await controller.bootstrap();

  nextSession = new Promise((resolve) => {
    resolveSession = resolve;
  });
  const refresh = controller.refreshSession();
  await controller.logout();
  assert.deepEqual(controller.getSnapshot(), { status: "unauthenticated" });

  resolveSession?.({ user });
  await refresh;
  assert.deepEqual(controller.getSnapshot(), { status: "unauthenticated" });
});

test("an older refresh cannot overwrite the session established by login", async () => {
  const loggedInUser: AuthUser = {
    ...user,
    id: "c86c672a-6907-4ee7-a8c0-7eb1af70c995",
    email: "new-session@example.test",
  };
  let resolveOldSession: ((value: { user: AuthUser }) => void) | undefined;
  let sessionCalls = 0;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: () => {
        sessionCalls += 1;
        if (sessionCalls === 2) {
          return new Promise((resolve) => {
            resolveOldSession = resolve;
          });
        }
        return Promise.resolve({ user: loggedInUser });
      },
    }),
  );
  await controller.bootstrap();

  const oldRefresh = controller.refreshSession();
  await controller.login({ email: user.email, password: "a-secure-password" });
  resolveOldSession?.({ user });
  await oldRefresh;

  assert.deepEqual(controller.getSnapshot(), {
    status: "authenticated",
    user: loggedInUser,
  });
});

test("failed logout reconciles the session and still surfaces the logout error", async () => {
  const logoutError = new ApiError(503, "LOGOUT_UNAVAILABLE", "private detail");
  let currentSessionCalls = 0;
  const controller = new SessionController(
    fakeAuthApi({
      currentSession: async () => {
        currentSessionCalls += 1;
        return { user };
      },
      logout: async () => {
        throw logoutError;
      },
    }),
  );
  await controller.bootstrap();

  await assert.rejects(controller.logout(), (error: unknown) => error === logoutError);
  assert.equal(currentSessionCalls, 2);
  assert.deepEqual(controller.getSnapshot(), { status: "authenticated", user });
});

test("204 responses are returned as empty without JSON parsing", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(null, { status: 204 });
  };

  await assert.doesNotReject(
    authApi.logout(),
  );
  assert.equal(requestUrl, "http://localhost:4000/auth/logout");
  assert.equal(requestInit?.method, "POST");
  assert.equal(requestInit?.credentials, "include");
});

test("protected notebook access waits, redirects, allows, or reports errors", () => {
  const states: SessionState[] = [
    { status: "loading" },
    { status: "unauthenticated" },
    { status: "authenticated", user },
    {
      status: "error",
      kind: "network",
      message: "Session unavailable.",
    },
  ];

  assert.deepEqual(
    states.map(getProtectedRouteDecision),
    ["loading", "redirect", "allow", "error"],
  );
});
