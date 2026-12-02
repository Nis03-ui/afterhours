import type { SessionState } from "./types";

export type ProtectedRouteDecision = "loading" | "allow" | "redirect" | "error";

export function getProtectedRouteDecision(
  state: SessionState,
): ProtectedRouteDecision {
  switch (state.status) {
    case "loading":
      return "loading";
    case "authenticated":
      return "allow";
    case "unauthenticated":
      return "redirect";
    case "error":
      return "error";
  }
}
