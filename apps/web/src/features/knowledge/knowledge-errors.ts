import { ApiError } from "@/lib/api-client";

export function getKnowledgeErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session has expired. Returning to sign in.";
    }
    if (error.status >= 500) {
      return "The knowledge service is temporarily unavailable. Please try again.";
    }
    return error.message;
  }
  return "We couldn't reach the knowledge service. Check your connection and try again.";
}
