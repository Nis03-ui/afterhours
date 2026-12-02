import { apiRequest } from "@/lib/api-client";
import type {
  Credentials,
  RegistrationResponse,
  UserResponse,
} from "./types";

export const authApi = {
  register(credentials: Credentials): Promise<RegistrationResponse> {
    return apiRequest<RegistrationResponse>("/auth/register", {
      method: "POST",
      body: credentials,
      expectedStatus: 202,
    });
  },

  login(credentials: Credentials): Promise<UserResponse> {
    return apiRequest<UserResponse>("/auth/login", {
      method: "POST",
      body: credentials,
      expectedStatus: 200,
    });
  },

  currentSession(): Promise<UserResponse> {
    return apiRequest<UserResponse>("/auth/me", {
      method: "GET",
      expectedStatus: 200,
    });
  },

  logout(): Promise<void> {
    return apiRequest("/auth/logout", {
      method: "POST",
      expectedStatus: 204,
      expectNoContent: true,
    });
  },
};
