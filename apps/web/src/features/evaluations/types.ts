export type EvaluationRevisionStatus = "DRAFT" | "PUBLISHED";
export type EvaluationQuestionType =
  | "SHORT_ANSWER"
  | "LONG_ANSWER"
  | "MULTIPLE_CHOICE"
  | "TRUE_FALSE"
  | "NUMERICAL";
export type EvaluationDifficulty = "EASY" | "MEDIUM" | "HARD";
export type EvaluationReferenceType = "NOTE" | "KNOWLEDGE_ENTRY" | "EXTERNAL" | "UPLOADED_SOURCE";

export interface EvaluationCriterion {
  id: string;
  userId: string;
  questionId: string;
  position: number;
  description: string;
  maxMarks: number;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationQuestion {
  id: string;
  userId: string;
  revisionId: string;
  position: number;
  prompt: string;
  type: EvaluationQuestionType;
  maxMarks: number;
  difficulty: EvaluationDifficulty;
  choices: string[];
  correctAnswer: string | null;
  modelAnswer: string | null;
  createdAt: string;
  updatedAt: string;
  criteria: EvaluationCriterion[];
}

export interface EvaluationReference {
  id: string;
  type: EvaluationReferenceType;
  title: string;
  url: string | null;
  noteId: string | null;
  knowledgeEntryId: string | null;
  sourceId: string | null;
  sourceContentHash: string | null;
  sourceUpdatedAt: string | null;
  captured: boolean;
  createdAt: string;
}

export interface EvaluationRevision {
  id: string;
  userId: string;
  assessmentId: string;
  version: number;
  status: EvaluationRevisionStatus;
  title: string;
  description: string;
  subject: string;
  courseCode: string | null;
  institution: string | null;
  academicYear: string | null;
  allowMultipleAttempts?: boolean;
  timeLimitMinutes?: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  totalMarks: number;
  questions: EvaluationQuestion[];
  references: EvaluationReference[];
}

export interface EvaluationRevisionSummary {
  id: string;
  version: number;
  status: EvaluationRevisionStatus;
  title: string;
  subject: string;
  publishedAt: string | null;
  updatedAt: string;
  questionCount: number;
  totalMarks: number;
}

export interface EvaluationAssessment {
  id: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revisions: EvaluationRevisionSummary[];
}

export interface EvaluationAssessmentSummary {
  id: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestRevision: EvaluationRevisionSummary | null;
}

export interface EvaluationAssessmentPage {
  assessments: EvaluationAssessmentSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AssessmentInput {
  title: string;
  description: string;
  subject: string;
  courseCode: string | null;
  institution: string | null;
  academicYear: string | null;
  allowMultipleAttempts?: boolean;
  timeLimitMinutes?: number | null;
}

export interface QuestionInput {
  prompt: string;
  type: EvaluationQuestionType;
  maxMarks: number;
  difficulty: EvaluationDifficulty;
  choices: string[];
  correctAnswer?: string | null;
  modelAnswer?: string | null;
}

export type EvaluationSourceExtractionStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface EvaluationSource {
  id: string;
  originalName: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  extractionStatus: EvaluationSourceExtractionStatus;
  extractionError: string | null;
  extractionUpdatedAt: string | null;
  uploadedAt: string;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
}

export interface EvaluationSourcePage {
  sources: EvaluationSource[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type ReferenceInput =
  | { type: "NOTE"; sourceId: string }
  | { type: "KNOWLEDGE_ENTRY"; sourceId: string }
  | { type: "UPLOADED_SOURCE"; sourceId: string }
  | { type: "EXTERNAL"; title: string; url: string };

export interface EvaluationReferenceSearchResult {
  id: string;
  title: string;
  type: "NOTE" | "KNOWLEDGE_ENTRY";
  updatedAt: string;
}

export type EvaluationAttemptStatus = "IN_PROGRESS" | "SUBMITTED" | "GRADED" | "EXPIRED";

export interface EvaluationAttemptAnswer {
  id: string;
  questionId: string;
  position: number;
  questionSnapshot: unknown;
  answerText: string | null;
  selectedChoices: string[];
  gradingStatus: "PENDING" | "AUTO_GRADED" | "MANUAL_GRADED";
  awardedMarks: number;
  feedback: string;
  criterionGrades: unknown[];
  gradedAt: string | null;
  updatedAt: string;
}

export interface EvaluationAttempt {
  id: string;
  userId: string;
  assessmentId: string;
  revisionId: string;
  attemptNumber: number;
  status: EvaluationAttemptStatus;
  snapshot: {
    title: string;
    subject: string;
    totalMarks: number;
    questions: Array<{
      id: string;
      position: number;
      prompt: string;
      type: EvaluationQuestionType;
      maxMarks: number;
      difficulty: EvaluationDifficulty;
      choices: string[];
      correctAnswer?: string | null;
      modelAnswer?: string | null;
      criteria: Array<{ id: string; description: string; maxMarks: number }>;
    }>;
  };
  snapshotRevisionVersion: number;
  snapshotTitle: string;
  snapshotSubject: string;
  snapshotTotalMarks: number;
  timeLimitMinutes: number | null;
  deadlineAt: string | null;
  startedAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  score: number | null;
  percentage: number | null;
  answers: EvaluationAttemptAnswer[];
}

export type InterviewCategory =
  | "DATA_STRUCTURES_ALGORITHMS"
  | "PYTHON"
  | "C_SHARP"
  | "MACHINE_LEARNING"
  | "DEEP_LEARNING"
  | "COMPUTER_VISION"
  | "NLP"
  | "RAG_LLM"
  | "SYSTEM_DESIGN";

export interface InterviewQuestion {
  id: string;
  title: string;
  description: string;
  category: InterviewCategory;
  topic: string;
  difficulty: EvaluationDifficulty;
  constraints: string;
  examples: unknown[];
  inputDescription: string;
  outputDescription: string;
  starterCode: string;
  language: string;
  expectedConcepts: string[];
  rubric: Array<{ name: string; description: string; maxScore: number }>;
  referenceSolution?: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewSubmission {
  id: string;
  questionId: string;
  position: number;
  questionSnapshot: Record<string, unknown>;
  status: "SAVED" | "SUBMITTED";
  explanation: string;
  approach: string;
  code: string;
  language: string;
  timeComplexity: string;
  spaceComplexity: string;
  systemDesignNotes: string;
  testCases: unknown[];
  externalResults: unknown[];
  selfAssessment: unknown[];
  criterionScores: unknown[];
  feedback: string;
  improvementNotes: string;
  score: number | null;
  submittedAt: string | null;
  updatedAt: string;
}

export interface InterviewSession {
  id: string;
  title: string;
  difficulty: EvaluationDifficulty;
  durationMinutes: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED";
  snapshot: {
    title: string;
    difficulty: EvaluationDifficulty;
    durationMinutes: number;
    questions: Array<Record<string, unknown>>;
  };
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  score: number | null;
  totalScore: number;
  improvementNotes: string;
  submissions: InterviewSubmission[];
}
