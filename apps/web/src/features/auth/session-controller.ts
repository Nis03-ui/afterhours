import { ApiConfigurationError, ApiError } from "@/lib/api-client";
import { authApi } from "./auth-api";
import type {
  AuthUser,
  Credentials,
  RegistrationResponse,
  SessionState,
} from "./types";

export interface AuthApiPort {
  register(credentials: Credentials): Promise<RegistrationResponse>;
  login(credentials: Credentials): Promise<{ user: AuthUser }>;
  currentSession(): Promise<{ user: AuthUser }>;
  logout(): Promise<void>;
}

const loadingState: SessionState = { status: "loading" };
const networkErrorMessage =
  "We couldn't reach the server. Check your connection and try again.";
const apiErrorMessage =
  "We couldn't verify your session because the server returned an error. Please try again.";
const unknownErrorMessage =
  "We couldn't verify your session. Please try again.";

export class SessionController {
  private state: SessionState = loadingState;
  private readonly listeners = new Set<() => void>();
  private bootstrapPromise: Promise<void> | null = null;
  private bootstrapStarted = false;
  private requestVersion = 0;
  private pendingAuthActionVersion: number | null = null;
  private refreshInFlight: Promise<SessionState> | null = null;

  constructor(private readonly api: AuthApiPort = authApi) {}

  getSnapshot = (): SessionState => this.state;

  getServerSnapshot = (): SessionState => loadingState;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  bootstrap = (): Promise<void> => {
    if (this.bootstrapStarted) {
      return this.bootstrapPromise ?? Promise.resolve();
    }

    this.bootstrapStarted = true;
    this.bootstrapPromise = this.refreshSession().then(() => undefined);
    return this.bootstrapPromise;
  };

  refreshSession = async (): Promise<SessionState> => {
    if (this.pendingAuthActionVersion !== null) {
      return this.state;
    }

    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const requestVersion = ++this.requestVersion;
    return this.startRefresh(requestVersion);
  };

  revalidateSession = (): Promise<SessionState> => this.refreshSession();

  login = async (credentials: Credentials): Promise<void> => {
    const operationVersion = this.beginAuthAction();
    try {
      await this.api.login(credentials);
    } catch (error) {
      if (operationVersion === this.requestVersion) {
        await this.startRefresh(operationVersion);
      }
      this.finishAuthAction(operationVersion);
      throw error;
    }

    if (operationVersion !== this.requestVersion) {
      throw this.supersededOperationError();
    }

    try {
      const state = await this.startRefresh(operationVersion);
      if (operationVersion !== this.requestVersion) {
        throw this.supersededOperationError();
      }
      if (state.status !== "authenticated") {
        const error = new Error(
          "Sign-in succeeded, but the session could not be confirmed. Please try again.",
        );
        error.name = "SessionConfirmationError";
        throw error;
      }
    } finally {
      this.finishAuthAction(operationVersion);
    }
  };

  register = async (
    credentials: Credentials,
  ): Promise<RegistrationResponse> => {
    const response = await this.api.register(credentials);
    await this.refreshSession();
    return response;
  };

  logout = async (): Promise<void> => {
    const operationVersion = this.beginAuthAction();
    try {
      await this.api.logout();
      if (operationVersion === this.requestVersion) {
        this.setState({ status: "unauthenticated" });
      }
    } catch (error) {
      if (operationVersion === this.requestVersion) {
        await this.startRefresh(operationVersion);
      }
      throw error;
    } finally {
      this.finishAuthAction(operationVersion);
    }
  };

  private startRefresh(requestVersion: number): Promise<SessionState> {
    this.setState(loadingState);
    const promise = this.loadSession(requestVersion).finally(() => {
      if (this.refreshInFlight === promise) {
        this.refreshInFlight = null;
      }
    });
    this.refreshInFlight = promise;
    return promise;
  }

  private async loadSession(requestVersion: number): Promise<SessionState> {
    let nextState: SessionState;
    try {
      const { user } = await this.api.currentSession();
      nextState = { status: "authenticated", user };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        nextState = { status: "unauthenticated" };
      } else if (error instanceof ApiError) {
        nextState = {
          status: "error",
          kind: "api",
          message: apiErrorMessage,
          statusCode: error.status,
        };
      } else if (error instanceof ApiConfigurationError) {
        nextState = {
          status: "error",
          kind: "unknown",
          message: unknownErrorMessage,
        };
      } else if (error instanceof TypeError) {
        nextState = {
          status: "error",
          kind: "network",
          message: networkErrorMessage,
        };
      } else {
        nextState = {
          status: "error",
          kind: "unknown",
          message: unknownErrorMessage,
        };
      }
    }

    if (requestVersion === this.requestVersion) {
      this.setState(nextState);
    }

    return this.state;
  }

  private beginAuthAction(): number {
    const version = ++this.requestVersion;
    this.pendingAuthActionVersion = version;
    this.refreshInFlight = null;
    return version;
  }

  private finishAuthAction(version: number): void {
    if (this.pendingAuthActionVersion === version) {
      this.pendingAuthActionVersion = null;
    }
  }

  private supersededOperationError(): Error {
    const error = new Error(
      "A newer session change took precedence. Please try again.",
    );
    error.name = "SessionOperationSupersededError";
    return error;
  }

  private setState(state: SessionState): void {
    this.state = state;
    for (const listener of this.listeners) {
      listener();
    }
  }
}
