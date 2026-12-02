export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface UserResponse {
  user: AuthUser;
}

export interface RegistrationResponse {
  message: string;
}

export type SessionState =
  | { status: "loading" }
  | { status: "authenticated"; user: AuthUser }
  | { status: "unauthenticated" }
  | {
      status: "error";
      kind: "network" | "api" | "unknown";
      message: string;
      statusCode?: number;
    };
