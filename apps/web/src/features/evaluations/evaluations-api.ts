import { apiRequest } from "@/lib/api-client";
import type {
  AssessmentInput,
  EvaluationAssessment,
  EvaluationAssessmentPage,
  EvaluationQuestion,
  EvaluationReference,
  EvaluationReferenceSearchResult,
  EvaluationRevision,
  QuestionInput,
  ReferenceInput,
  EvaluationSource,
  EvaluationSourcePage,
  EvaluationSourceExtractionStatus,
  EvaluationAttempt,
  InterviewQuestion,
  InterviewCategory,
  InterviewSession,
} from "./types";

function buildQuery<T extends object>(values: T): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}

function assessmentPath(assessmentId: string): string {
  return `/evaluations/assessments/${encodeURIComponent(assessmentId)}`;
}

function revisionPath(assessmentId: string, revisionId: string): string {
  return `${assessmentPath(assessmentId)}/revisions/${encodeURIComponent(revisionId)}`;
}

export const evaluationsApi = {
  list(
    query: { page: number; limit: number; q?: string; subject?: string; archived?: boolean },
    signal?: AbortSignal,
  ): Promise<EvaluationAssessmentPage> {
    return apiRequest(`/evaluations/assessments?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  create(input: AssessmentInput): Promise<{
    assessment: { assessmentId: string; revision: EvaluationRevision };
  }> {
    return apiRequest("/evaluations/assessments", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  getAssessment(assessmentId: string, signal?: AbortSignal): Promise<{
    assessment: EvaluationAssessment;
  }> {
    return apiRequest(assessmentPath(assessmentId), {
      expectedStatus: 200,
      signal,
    });
  },

  getRevision(
    assessmentId: string,
    revisionId: string,
    signal?: AbortSignal,
  ): Promise<{ revision: EvaluationRevision }> {
    return apiRequest(revisionPath(assessmentId, revisionId), {
      expectedStatus: 200,
      signal,
    });
  },

  updateRevision(
    assessmentId: string,
    revisionId: string,
    input: Partial<AssessmentInput>,
  ): Promise<{ revision: EvaluationRevision }> {
    return apiRequest(revisionPath(assessmentId, revisionId), {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  cloneRevision(
    assessmentId: string,
    sourceRevisionId: string,
  ): Promise<{ revision: EvaluationRevision }> {
    return apiRequest(`${assessmentPath(assessmentId)}/revisions`, {
      method: "POST",
      body: { sourceRevisionId },
      expectedStatus: 201,
    });
  },

  createQuestion(
    assessmentId: string,
    revisionId: string,
    input: QuestionInput,
  ): Promise<{ question: EvaluationQuestion }> {
    return apiRequest(`${revisionPath(assessmentId, revisionId)}/questions`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateQuestion(
    assessmentId: string,
    revisionId: string,
    questionId: string,
    input: Partial<QuestionInput>,
  ): Promise<{ question: EvaluationQuestion }> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/${encodeURIComponent(questionId)}`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  reorderQuestions(
    assessmentId: string,
    revisionId: string,
    questionIds: string[],
  ): Promise<{ revision: EvaluationRevision }> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/order`,
      { method: "PUT", body: { questionIds }, expectedStatus: 200 },
    );
  },

  deleteQuestion(
    assessmentId: string,
    revisionId: string,
    questionId: string,
  ): Promise<{ revision: EvaluationRevision }> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/${encodeURIComponent(questionId)}`,
      { method: "DELETE", expectedStatus: 200 },
    );
  },

  createCriterion(
    assessmentId: string,
    revisionId: string,
    questionId: string,
    input: { description: string; maxMarks: number },
  ): Promise<{ criterion: EvaluationQuestion["criteria"][number] }> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/${encodeURIComponent(questionId)}/criteria`,
      { method: "POST", body: input, expectedStatus: 201 },
    );
  },

  updateCriterion(
    assessmentId: string,
    revisionId: string,
    questionId: string,
    criterionId: string,
    input: { description?: string; maxMarks?: number },
  ): Promise<{ criterion: EvaluationQuestion["criteria"][number] }> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/${encodeURIComponent(questionId)}/criteria/${encodeURIComponent(criterionId)}`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  deleteCriterion(
    assessmentId: string,
    revisionId: string,
    questionId: string,
    criterionId: string,
  ): Promise<void> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/questions/${encodeURIComponent(questionId)}/criteria/${encodeURIComponent(criterionId)}`,
      { method: "DELETE", expectNoContent: true },
    );
  },

  searchReferences(
    q: string,
    signal?: AbortSignal,
  ): Promise<{ references: EvaluationReferenceSearchResult[] }> {
    return apiRequest(`/evaluations/references?${buildQuery({ q })}`, {
      expectedStatus: 200,
      signal,
    });
  },

  createReference(
    assessmentId: string,
    revisionId: string,
    input: ReferenceInput,
  ): Promise<{ reference: EvaluationReference }> {
    return apiRequest(`${revisionPath(assessmentId, revisionId)}/references`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  deleteReference(
    assessmentId: string,
    revisionId: string,
    referenceId: string,
  ): Promise<void> {
    return apiRequest(
      `${revisionPath(assessmentId, revisionId)}/references/${encodeURIComponent(referenceId)}`,
      { method: "DELETE", expectNoContent: true },
    );
  },

  publish(
    assessmentId: string,
    revisionId: string,
  ): Promise<{ revision: EvaluationRevision; totalMarks: number }> {
    return apiRequest(`${revisionPath(assessmentId, revisionId)}/publish`, {
      method: "POST",
      expectedStatus: 200,
    });
  },

  archive(assessmentId: string, archived: boolean): Promise<{
    assessment: EvaluationAssessment;
  }> {
    return apiRequest(`${assessmentPath(assessmentId)}/archive`, {
      method: "PATCH",
      body: { archived },
      expectedStatus: 200,
    });
  },

  listSources(
    query: {
      page: number;
      limit: number;
      q?: string;
      archived?: boolean;
      extractionStatus?: EvaluationSourceExtractionStatus;
    },
    signal?: AbortSignal,
  ): Promise<EvaluationSourcePage> {
    return apiRequest(`/evaluations/sources?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  uploadSource(file: File): Promise<{ source: EvaluationSource }> {
    const form = new FormData();
    form.append("file", file);
    return apiRequest("/evaluations/sources", {
      method: "POST",
      body: form,
      expectedStatus: 201,
    });
  },

  getSource(sourceId: string): Promise<{ source: EvaluationSource }> {
    return apiRequest(`/evaluations/sources/${encodeURIComponent(sourceId)}`, {
      expectedStatus: 200,
    });
  },

  updateSource(sourceId: string, displayName: string): Promise<{ source: EvaluationSource }> {
    return apiRequest(`/evaluations/sources/${encodeURIComponent(sourceId)}`, {
      method: "PATCH",
      body: { displayName },
      expectedStatus: 200,
    });
  },

  archiveSource(sourceId: string, archived: boolean): Promise<{ source: EvaluationSource }> {
    return apiRequest(`/evaluations/sources/${encodeURIComponent(sourceId)}/archive`, {
      method: "PATCH",
      body: { archived },
      expectedStatus: 200,
    });
  },

  deleteSource(sourceId: string): Promise<void> {
    return apiRequest(`/evaluations/sources/${encodeURIComponent(sourceId)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  getSourceText(sourceId: string): Promise<{
    text: string;
    truncated: boolean;
    extractionStatus: EvaluationSourceExtractionStatus;
    extractionError: string | null;
  }> {
    return apiRequest(`/evaluations/sources/${encodeURIComponent(sourceId)}/text`, {
      expectedStatus: 200,
    });
  },

  startAttempt(assessmentId: string, revisionId: string): Promise<{ attempt: EvaluationAttempt }> {
    return apiRequest(`/evaluations/assessments/${encodeURIComponent(assessmentId)}/attempts`, {
      method: "POST",
      body: { revisionId },
      expectedStatus: 201,
    });
  },

  getAttempt(attemptId: string): Promise<{ attempt: EvaluationAttempt }> {
    return apiRequest(`/evaluations/attempts/${encodeURIComponent(attemptId)}`, {
      expectedStatus: 200,
    });
  },

  getAttemptHistory(assessmentId: string): Promise<{
    attempts: Array<{
      id: string;
      attemptNumber: number;
      status: string;
      startedAt: string;
      submittedAt: string | null;
      gradedAt: string | null;
      durationSeconds: number;
      score: number | null;
      percentage: number | null;
      totalMarks: number;
    }>;
    bestScore: number | null;
    latestScore: number | null;
    averageScore: number | null;
  }> {
    return apiRequest(`/evaluations/assessments/${encodeURIComponent(assessmentId)}/attempts`, {
      expectedStatus: 200,
    });
  },

  saveAttemptAnswers(
    attemptId: string,
    answers: Array<{ questionId: string; answerText?: string | null; selectedChoices?: string[] }>,
  ): Promise<{ attempt: EvaluationAttempt }> {
    return apiRequest(`/evaluations/attempts/${encodeURIComponent(attemptId)}/answers`, {
      method: "PATCH",
      body: { answers },
      expectedStatus: 200,
    });
  },

  submitAttempt(attemptId: string): Promise<{ attempt: EvaluationAttempt }> {
    return apiRequest(`/evaluations/attempts/${encodeURIComponent(attemptId)}/submit`, {
      method: "POST",
      body: {},
      expectedStatus: 200,
    });
  },

  gradeAttemptAnswer(
    attemptId: string,
    answerId: string,
    input: {
      awardedMarks: number;
      feedback: string;
      criterionGrades?: Array<{ criterionId: string; awardedMarks: number; feedback: string }>;
    },
  ): Promise<{ attempt: EvaluationAttempt }> {
    return apiRequest(
      `/evaluations/attempts/${encodeURIComponent(attemptId)}/answers/${encodeURIComponent(answerId)}/grade`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  listInterviewQuestions(
    query: { page: number; limit: number; q?: string; category?: InterviewCategory; difficulty?: "EASY" | "MEDIUM" | "HARD"; archived?: boolean },
  ): Promise<{ questions: InterviewQuestion[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    return apiRequest(`/evaluations/interview/questions?${buildQuery(query)}`, { expectedStatus: 200 });
  },

  createInterviewQuestion(input: Record<string, unknown>): Promise<{ question: InterviewQuestion }> {
    return apiRequest("/evaluations/interview/questions", { method: "POST", body: input, expectedStatus: 201 });
  },

  updateInterviewQuestion(questionId: string, input: Record<string, unknown>): Promise<{ question: InterviewQuestion }> {
    return apiRequest(`/evaluations/interview/questions/${encodeURIComponent(questionId)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  archiveInterviewQuestion(questionId: string, archived: boolean): Promise<{ question: InterviewQuestion }> {
    return apiRequest(`/evaluations/interview/questions/${encodeURIComponent(questionId)}/archive`, {
      method: "PATCH",
      body: { archived },
      expectedStatus: 200,
    });
  },

  createInterviewSession(input: {
    title: string;
    difficulty: "EASY" | "MEDIUM" | "HARD";
    durationMinutes: number;
    questionIds: string[];
  }): Promise<{ session: InterviewSession }> {
    return apiRequest("/evaluations/interview/sessions", { method: "POST", body: input, expectedStatus: 201 });
  },

  listInterviewSessions(): Promise<{ sessions: Array<{ id: string; title: string; status: string; difficulty: string; durationMinutes: number; startedAt: string; submittedAt: string | null; score: number | null; totalScore: number }> }> {
    return apiRequest("/evaluations/interview/sessions", { expectedStatus: 200 });
  },

  getInterviewSession(sessionId: string): Promise<{ session: InterviewSession }> {
    return apiRequest(`/evaluations/interview/sessions/${encodeURIComponent(sessionId)}`, { expectedStatus: 200 });
  },

  saveInterviewSubmission(sessionId: string, input: Record<string, unknown>): Promise<unknown> {
    return apiRequest(`/evaluations/interview/sessions/${encodeURIComponent(sessionId)}/submissions`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  submitInterviewSession(sessionId: string, input: Record<string, unknown>): Promise<{ session: InterviewSession }> {
    return apiRequest(`/evaluations/interview/sessions/${encodeURIComponent(sessionId)}/submit`, {
      method: "POST",
      body: input,
      expectedStatus: 200,
    });
  },

  getInterviewTopicProgress(): Promise<{ topics: Array<{ topic: string; averageScore: number; latestScore: number; evaluationCount: number }> }> {
    return apiRequest("/evaluations/interview/progress/topics", { expectedStatus: 200 });
  },
};
