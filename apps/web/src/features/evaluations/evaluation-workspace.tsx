"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useSession } from "@/features/auth/session-provider";
import { ApiError } from "@/lib/api-client";
import { evaluationsApi } from "./evaluations-api";
import type {
  AssessmentInput,
  EvaluationAssessment,
  EvaluationAssessmentPage,
  EvaluationAssessmentSummary,
  EvaluationCriterion,
  EvaluationQuestion,
  EvaluationReference,
  EvaluationReferenceSearchResult,
  EvaluationRevision,
  EvaluationRevisionSummary,
  EvaluationQuestionType,
  EvaluationDifficulty,
  QuestionInput,
  EvaluationSource,
  EvaluationAttempt,
} from "./types";
import { CodingInterviewWorkspace } from "./coding-interview-workspace";

const pageSize = 20;
const questionTypes: { value: EvaluationQuestionType; label: string }[] = [
  { value: "SHORT_ANSWER", label: "Short answer" },
  { value: "LONG_ANSWER", label: "Long answer" },
  { value: "MULTIPLE_CHOICE", label: "Multiple choice" },
  { value: "TRUE_FALSE", label: "True / false" },
  { value: "NUMERICAL", label: "Numerical / problem-solving" },
];
const difficulties: { value: EvaluationDifficulty; label: string }[] = [
  { value: "EASY", label: "Easy" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HARD", label: "Hard" },
];

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Returning to sign in.";
    if (error.status >= 500) return "The evaluations service is temporarily unavailable. Please try again.";
    return error.message;
  }
  return "We couldn't reach the evaluations service. Check your connection and try again.";
}

function statusLabel(status: string): string {
  return status.toLowerCase();
}

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-white/[0.07] bg-[#1D1F23] ${className}`}>
      {children}
    </section>
  );
}

function AssessmentForm({
  saving,
  error,
  onCancel,
  onSave,
}: {
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (input: AssessmentInput) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [institution, setInstitution] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [allowMultipleAttempts, setAllowMultipleAttempts] = useState(true);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave({
      title,
      description,
      subject,
      courseCode: courseCode.trim() || null,
      institution: institution.trim() || null,
      academicYear: academicYear.trim() || null,
      allowMultipleAttempts,
      timeLimitMinutes: timeLimitMinutes ? Number(timeLimitMinutes) : null,
    });
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 p-5">
      <div>
        <p className="text-[9px] uppercase tracking-[0.2em] text-accent">New assessment</p>
        <h2 className="mt-1 font-serif text-2xl">Set the subject and context.</h2>
      </div>
      <label className="block text-xs text-white/65">
        Title
        <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="project-input mt-1.5" />
      </label>
      <label className="block text-xs text-white/65">
        Subject
        <input required maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} className="project-input mt-1.5" />
      </label>
      <label className="block text-xs text-white/65">
        Description
        <textarea maxLength={20_000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1.5 resize-y" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-white/65">
          Course code
          <input maxLength={100} value={courseCode} onChange={(event) => setCourseCode(event.target.value)} className="project-input mt-1.5" />
        </label>
        <label className="block text-xs text-white/65">
          Academic year
          <input maxLength={40} value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} className="project-input mt-1.5" placeholder="2026–2027" />
        </label>
      </div>
      <label className="block text-xs text-white/65">
        Institution
        <input maxLength={160} value={institution} onChange={(event) => setInstitution(event.target.value)} className="project-input mt-1.5" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-xs text-white/65">
          <input type="checkbox" checked={allowMultipleAttempts} onChange={(event) => setAllowMultipleAttempts(event.target.checked)} />
          Allow multiple attempts
        </label>
        <label className="block text-xs text-white/65">
          Time limit (minutes)
          <input type="number" min="1" max="1440" value={timeLimitMinutes} onChange={(event) => setTimeLimitMinutes(event.target.value)} className="project-input mt-1.5" placeholder="Untimed" />
        </label>
      </div>
      {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={saving} className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">
          {saving ? "Creating…" : "Create assessment"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/60">
          Cancel
        </button>
      </div>
    </form>
  );
}

function RevisionMetadataForm({
  revision,
  disabled,
  saving,
  error,
  onSave,
}: {
  revision: EvaluationRevision;
  disabled: boolean;
  saving: boolean;
  error: string | null;
  onSave: (input: Partial<AssessmentInput>) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(revision.title);
  const [description, setDescription] = useState(revision.description);
  const [subject, setSubject] = useState(revision.subject);
  const [courseCode, setCourseCode] = useState(revision.courseCode ?? "");
  const [institution, setInstitution] = useState(revision.institution ?? "");
  const [academicYear, setAcademicYear] = useState(revision.academicYear ?? "");
  const [allowMultipleAttempts, setAllowMultipleAttempts] = useState(revision.allowMultipleAttempts);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(revision.timeLimitMinutes?.toString() ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave({
      title,
      description,
      subject,
      courseCode: courseCode.trim() || null,
      institution: institution.trim() || null,
      academicYear: academicYear.trim() || null,
    });
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Revision {revision.version}</p>
          <h2 className="mt-1 font-serif text-2xl">{disabled ? "Published assessment" : "Assessment details"}</h2>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.14em] ${disabled ? "border-[#B89B70]/25 text-accent" : "border-white/10 text-white/50"}`}>
          {statusLabel(revision.status)}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-white/65">
          Title
          <input required disabled={disabled} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
        <label className="block text-xs text-white/65">
          Subject
          <input required disabled={disabled} maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
      </div>
      <label className="block text-xs text-white/65">
        Description
        <textarea disabled={disabled} maxLength={20_000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1.5 resize-y disabled:opacity-60" />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-white/65">
          Course code
          <input disabled={disabled} maxLength={100} value={courseCode} onChange={(event) => setCourseCode(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
        <label className="block text-xs text-white/65">
          Institution
          <input disabled={disabled} maxLength={160} value={institution} onChange={(event) => setInstitution(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
        <label className="block text-xs text-white/65">
          Academic year
          <input disabled={disabled} maxLength={40} value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-xs text-white/65">
          <input type="checkbox" disabled={disabled} checked={allowMultipleAttempts} onChange={(event) => setAllowMultipleAttempts(event.target.checked)} />
          Allow multiple attempts
        </label>
        <label className="block text-xs text-white/65">
          Time limit (minutes)
          <input type="number" disabled={disabled} min="1" max="1440" value={timeLimitMinutes} onChange={(event) => setTimeLimitMinutes(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" placeholder="Untimed" />
        </label>
      </div>
      {revision.publishedAt && (
        <p className="text-[10px] text-white/40">
          Published {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(revision.publishedAt))}
        </p>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={saving} className="rounded-lg border border-accent/30 px-3 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.07] disabled:opacity-50">
            {saving ? "Saving…" : "Save details"}
          </button>
          {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
        </div>
      )}
    </form>
  );
}

function QuestionForm({
  initial,
  disabled,
  saving,
  error,
  onCancel,
  onSave,
}: {
  initial: EvaluationQuestion | null;
  disabled: boolean;
  saving: boolean;
  error: string | null;
  onCancel?: () => void;
  onSave: (input: QuestionInput) => Promise<boolean>;
}) {
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [type, setType] = useState<EvaluationQuestionType>(initial?.type ?? "SHORT_ANSWER");
  const [maxMarks, setMaxMarks] = useState(initial?.maxMarks.toString() ?? "");
  const [difficulty, setDifficulty] = useState<EvaluationDifficulty>(initial?.difficulty ?? "MEDIUM");
  const [choices, setChoices] = useState(initial?.choices.join("\n") ?? "");
  const [correctAnswer, setCorrectAnswer] = useState(initial?.correctAnswer ?? "");
  const [modelAnswer, setModelAnswer] = useState(initial?.modelAnswer ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave({
      prompt,
      type,
      maxMarks: Number(maxMarks),
      difficulty,
      choices: type === "MULTIPLE_CHOICE"
        ? choices.split("\n").map((choice) => choice.trim()).filter(Boolean)
        : [],
      correctAnswer: type === "MULTIPLE_CHOICE"
        ? correctAnswer
        : type === "TRUE_FALSE"
          ? correctAnswer.toUpperCase()
          : type === "NUMERICAL"
            ? correctAnswer
            : null,
      modelAnswer: modelAnswer.trim() || null,
    });
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-lg border border-white/[0.08] bg-[#202226] p-4">
      <p className="text-[9px] uppercase tracking-[0.18em] text-accent">
        {initial ? "Edit question" : "New question"}
      </p>
      <label className="block text-xs text-white/65">
        Prompt
        <textarea required disabled={disabled} maxLength={20_000} rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} className="project-input mt-1.5 resize-y disabled:opacity-60" />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-white/65">
          Question type
          <select disabled={disabled} value={type} onChange={(event) => setType(event.target.value as EvaluationQuestionType)} className="project-input mt-1.5 disabled:opacity-60">
            {questionTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="block text-xs text-white/65">
          Maximum marks
          <input required disabled={disabled} type="number" min="0.01" max="999999.99" step="0.01" value={maxMarks} onChange={(event) => setMaxMarks(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
        </label>
        <label className="block text-xs text-white/65">
          Difficulty
          <select disabled={disabled} value={difficulty} onChange={(event) => setDifficulty(event.target.value as EvaluationDifficulty)} className="project-input mt-1.5 disabled:opacity-60">
            {difficulties.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </div>
      {type === "MULTIPLE_CHOICE" && (
        <label className="block text-xs text-white/65">
          Choices <span className="text-white/35">(one per line)</span>
          <textarea required disabled={disabled} rows={4} value={choices} onChange={(event) => setChoices(event.target.value)} className="project-input mt-1.5 resize-y disabled:opacity-60" />
        </label>
      )}
      {(type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE" || type === "NUMERICAL") && (
        <label className="block text-xs text-white/65">
          Correct answer
          {type === "MULTIPLE_CHOICE" ? (
            <select required disabled={disabled} value={correctAnswer} onChange={(event) => setCorrectAnswer(event.target.value)} className="project-input mt-1.5 disabled:opacity-60">
              <option value="">Choose the correct choice</option>
              {choices.split("\n").map((choice) => choice.trim()).filter(Boolean).map((choice) => (
                <option key={choice} value={choice}>{choice}</option>
              ))}
            </select>
          ) : type === "TRUE_FALSE" ? (
            <select required disabled={disabled} value={correctAnswer} onChange={(event) => setCorrectAnswer(event.target.value)} className="project-input mt-1.5 disabled:opacity-60">
              <option value="">Choose</option>
              <option value="TRUE">True</option>
              <option value="FALSE">False</option>
            </select>
          ) : (
            <input required disabled={disabled} type="number" step="any" value={correctAnswer} onChange={(event) => setCorrectAnswer(event.target.value)} className="project-input mt-1.5 disabled:opacity-60" />
          )}
        </label>
      )}
      {(type === "SHORT_ANSWER" || type === "LONG_ANSWER") && (
        <label className="block text-xs text-white/65">
          Model answer
          <textarea disabled={disabled} maxLength={20_000} rows={3} value={modelAnswer} onChange={(event) => setModelAnswer(event.target.value)} className="project-input mt-1.5 resize-y disabled:opacity-60" />
        </label>
      )}
      {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={saving || disabled} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">
          {saving ? "Saving…" : initial ? "Save question" : "Add question"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function CriterionRow({
  criterion,
  disabled,
  saving,
  onSave,
  onDelete,
}: {
  criterion: EvaluationCriterion;
  disabled: boolean;
  saving: boolean;
  onSave: (input: { description: string; maxMarks: number }) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [description, setDescription] = useState(criterion.description);
  const [maxMarks, setMaxMarks] = useState(String(criterion.maxMarks));
  const changed = description !== criterion.description || Number(maxMarks) !== criterion.maxMarks;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({ description, maxMarks: Number(maxMarks) });
      }}
      className="grid gap-2 rounded-md border border-white/[0.05] bg-black/[0.08] p-2.5 sm:grid-cols-[minmax(0,1fr)_105px_auto]"
    >
      <label className="block text-[10px] text-white/50">
        Marking criterion
        <input required disabled={disabled} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1 text-[11px] disabled:opacity-60" />
      </label>
      <label className="block text-[10px] text-white/50">
        Max marks
        <input required disabled={disabled} type="number" min="0.01" max="999999.99" step="0.01" value={maxMarks} onChange={(event) => setMaxMarks(event.target.value)} className="project-input mt-1 text-[11px] disabled:opacity-60" />
      </label>
      {!disabled && (
        <div className="flex items-end gap-2">
          {changed && <button disabled={saving} className="rounded-md border border-accent/25 px-2 py-2 text-[10px] text-[#D8C6A7] disabled:opacity-50">Save</button>}
          <button type="button" disabled={saving} onClick={onDelete} className="rounded-md border border-white/[0.08] px-2 py-2 text-[10px] text-white/45 hover:text-[#E1B7AE] disabled:opacity-50">Remove</button>
        </div>
      )}
    </form>
  );
}

function CriteriaEditor({
  assessmentId,
  revisionId,
  question,
  disabled,
  busy,
  onAction,
}: {
  assessmentId: string;
  revisionId: string;
  question: EvaluationQuestion;
  disabled: boolean;
  busy: boolean;
  onAction: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [description, setDescription] = useState("");
  const [maxMarks, setMaxMarks] = useState("");
  const criteriaTotal = question.criteria.reduce((sum, item) => sum + item.maxMarks, 0);

  return (
    <div className="mt-4 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[9px] uppercase tracking-[0.16em] text-white/45">Marking criteria</p>
        <p className="text-[10px] text-white/40">
          {criteriaTotal.toFixed(2)} / {question.maxMarks.toFixed(2)} marks assigned
        </p>
      </div>
      {question.criteria.map((criterion) => (
        <CriterionRow
          key={criterion.id}
          criterion={criterion}
          disabled={disabled}
          saving={busy}
          onSave={(input) => onAction(() => evaluationsApi.updateCriterion(
            assessmentId, revisionId, question.id, criterion.id, input,
          ))}
          onDelete={() => void onAction(() => evaluationsApi.deleteCriterion(
            assessmentId, revisionId, question.id, criterion.id,
          ))}
        />
      ))}
      {!disabled && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onAction(() => evaluationsApi.createCriterion(
              assessmentId,
              revisionId,
              question.id,
              { description, maxMarks: Number(maxMarks) },
            ))) {
              setDescription("");
              setMaxMarks("");
            }
          }}
          className="grid gap-2 rounded-md border border-dashed border-white/[0.09] p-2.5 sm:grid-cols-[minmax(0,1fr)_105px_auto]"
        >
          <label className="block text-[10px] text-white/50">
            Add criterion
            <input required maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1 text-[11px]" placeholder="What earns these marks?" />
          </label>
          <label className="block text-[10px] text-white/50">
            Max marks
            <input required type="number" min="0.01" max="999999.99" step="0.01" value={maxMarks} onChange={(event) => setMaxMarks(event.target.value)} className="project-input mt-1 text-[11px]" />
          </label>
          <button disabled={busy} className="self-end rounded-md border border-accent/25 px-2.5 py-2 text-[10px] text-[#D8C6A7] disabled:opacity-50">Add</button>
        </form>
      )}
    </div>
  );
}

function ReferenceList({
  references,
  disabled,
  busy,
  onRemove,
}: {
  references: EvaluationReference[];
  disabled: boolean;
  busy: boolean;
  onRemove: (reference: EvaluationReference) => void;
}) {
  if (references.length === 0) {
    return <p className="text-xs text-white/40">No references linked to this revision yet.</p>;
  }

  return (
    <ul className="space-y-2">
      {references.map((reference) => (
        <li key={reference.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#202226] px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs text-white/80">{reference.title}</p>
            <p className="mt-1 text-[9px] uppercase tracking-[0.12em] text-white/35">
              {reference.type === "EXTERNAL"
                ? "External · content not captured"
                : reference.type === "NOTE"
                  ? "Notebook note"
                  : reference.type === "UPLOADED_SOURCE"
                    ? "Uploaded source"
                    : "Knowledge entry"}
              {reference.captured ? " · publication snapshot captured" : ""}
              {reference.sourceContentHash ? ` · ${reference.sourceContentHash.slice(0, 12)}` : ""}
            </p>
            {reference.url && (
              <a href={reference.url} target="_blank" rel="noreferrer" className="mt-1 block max-w-full truncate text-[10px] text-accent underline decoration-accent/30 underline-offset-2">
                {reference.url}
              </a>
            )}
          </div>
          {!disabled && (
            <button type="button" disabled={busy} onClick={() => onRemove(reference)} className="rounded-md border border-white/[0.08] px-2.5 py-1.5 text-[10px] text-white/50 hover:text-[#E1B7AE] disabled:opacity-50">
              Remove
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ReferenceEditor({
  assessmentId,
  revisionId,
  busy,
  onAction,
}: {
  assessmentId: string;
  revisionId: string;
  busy: boolean;
  onAction: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [search, setSearch] = useState("");
  const [references, setReferences] = useState<EvaluationReferenceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [externalTitle, setExternalTitle] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [externalError, setExternalError] = useState<string | null>(null);
  const [uploadedSources, setUploadedSources] = useState<EvaluationSource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void evaluationsApi
      .listSources({ page: 1, limit: 30, archived: false })
      .then((result) => {
        if (active) setUploadedSources(result.sources);
      })
      .catch(() => {
        if (active) setUploadedSources([]);
      })
      .finally(() => {
        if (active) setSourcesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revisionId]);

  async function searchSources(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!search.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const result = await evaluationsApi.searchReferences(search.trim());
      setReferences(result.references);
    } catch (error) {
      setSearchError(messageFor(error));
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <form onSubmit={(event) => void searchSources(event)} className="space-y-3 rounded-lg border border-white/[0.06] bg-[#202226] p-3.5">
        <div>
          <h3 className="text-xs font-medium text-white/80">Link Notebook or Knowledge</h3>
          <p className="mt-1 text-[10px] leading-5 text-white/40">Only active items in your account are searchable. Their content is captured when this revision is published.</p>
        </div>
        <div className="flex gap-2">
          <input aria-label="Search reference materials" value={search} onChange={(event) => setSearch(event.target.value)} className="project-input min-w-0" placeholder="Search notes and entries" />
          <button disabled={searching || !search.trim()} className="rounded-lg border border-white/10 px-3 text-xs text-white/65 disabled:opacity-40">{searching ? "…" : "Search"}</button>
        </div>
        {searchError && <p className="text-xs text-[#E1B7AE]" role="alert">{searchError}</p>}
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {references.map((reference) => (
            <button
              key={`${reference.type}-${reference.id}`}
              type="button"
              disabled={busy}
              onClick={() => void onAction(() => evaluationsApi.createReference(
                assessmentId,
                revisionId,
                { type: reference.type, sourceId: reference.id },
              ))}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs text-white/65 hover:bg-white/[0.04] disabled:opacity-45"
            >
              <span className="truncate">{reference.title}</span>
              <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-white/35">
                {reference.type === "NOTE" ? "Note" : "Knowledge"}
              </span>
            </button>
          ))}
          {references.length === 0 && !searchError && (
            <p className="px-2.5 py-2 text-[10px] text-white/30">Search to choose a reference.</p>
          )}
        </div>
      </form>
      <div className="space-y-3 rounded-lg border border-white/[0.06] bg-[#202226] p-3.5">
        <div>
          <h3 className="text-xs font-medium text-white/80">Link uploaded source</h3>
          <p className="mt-1 text-[10px] leading-5 text-white/40">Choose an active source from your private library.</p>
        </div>
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {sourcesLoading ? (
            <p className="px-2.5 py-2 text-[10px] text-white/30">Loading sources…</p>
          ) : uploadedSources.map((source) => (
            <button
              key={source.id}
              type="button"
              disabled={busy || source.extractionStatus === "PENDING" || source.extractionStatus === "PROCESSING"}
              onClick={() => void onAction(() => evaluationsApi.createReference(
                assessmentId,
                revisionId,
                { type: "UPLOADED_SOURCE", sourceId: source.id },
              ))}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs text-white/65 hover:bg-white/[0.04] disabled:opacity-45"
            >
              <span className="truncate">{source.displayName}</span>
              <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-white/35">
                {source.extractionStatus.toLowerCase()}
              </span>
            </button>
          ))}
          {!sourcesLoading && uploadedSources.length === 0 && (
            <p className="px-2.5 py-2 text-[10px] text-white/30">No uploaded sources yet.</p>
          )}
        </div>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setExternalError(null);
          try {
            new URL(externalUrl);
            if (!["http:", "https:"].includes(new URL(externalUrl).protocol)) {
              setExternalError("Use an HTTP or HTTPS URL.");
              return;
            }
          } catch {
            setExternalError("Enter a valid HTTP or HTTPS URL.");
            return;
          }
          if (await onAction(() => evaluationsApi.createReference(
            assessmentId,
            revisionId,
            { type: "EXTERNAL", title: externalTitle, url: externalUrl },
          ))) {
            setExternalTitle("");
            setExternalUrl("");
          }
        }}
        className="space-y-3 rounded-lg border border-white/[0.06] bg-[#202226] p-3.5"
      >
        <div>
          <h3 className="text-xs font-medium text-white/80">Add an external reference</h3>
          <p className="mt-1 text-[10px] leading-5 text-white/40">External content is not fetched or captured.</p>
        </div>
        <label className="block text-[10px] text-white/50">
          Title
          <input required maxLength={200} value={externalTitle} onChange={(event) => setExternalTitle(event.target.value)} className="project-input mt-1.5 text-xs" />
        </label>
        <label className="block text-[10px] text-white/50">
          URL
          <input required type="url" maxLength={2048} value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} className="project-input mt-1.5 text-xs" placeholder="https://" />
        </label>
        {externalError && <p className="text-xs text-[#E1B7AE]" role="alert">{externalError}</p>}
        <button disabled={busy} className="rounded-lg border border-accent/25 px-3 py-2 text-xs text-[#D8C6A7] disabled:opacity-50">Add external reference</button>
      </form>
    </div>
  );
}

function SourceLibrary() {
  const [sources, setSources] = useState<EvaluationSource[]>([]);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void evaluationsApi
      .listSources({ page: 1, limit: 30, q: query.trim() || undefined, archived: showArchived })
      .then((result) => {
        if (active) setSources(result.sources);
      })
      .catch((caught) => {
        if (active) setError(messageFor(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, revision, showArchived]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await evaluationsApi.uploadSource(file);
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(messageFor(caught));
    } finally {
      setUploading(false);
    }
  }

  async function renameSource(source: EvaluationSource) {
    const displayName = window.prompt("Source name", source.displayName)?.trim();
    if (!displayName) return;
    try {
      await evaluationsApi.updateSource(source.id, displayName);
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  async function setArchived(source: EvaluationSource) {
    try {
      await evaluationsApi.archiveSource(source.id, !source.archivedAt);
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  async function deleteSource(source: EvaluationSource) {
    if (!window.confirm(`Delete "${source.displayName}"? The uploaded file will be permanently removed unless it is attached to an assessment.`)) return;
    try {
      await evaluationsApi.deleteSource(source.id);
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  return (
    <section className="border-t border-white/[0.06] p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-lg">Source library</h2>
        <label className="cursor-pointer rounded-lg border border-accent/30 px-2.5 py-2 text-[10px] text-[#D8C6A7]">
          {uploading ? "Uploading…" : "Upload"}
          <input
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="hidden"
            disabled={uploading}
            onChange={(event) => void upload(event.target.files?.[0])}
          />
        </label>
      </div>
      <input
        aria-label="Search sources"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="project-input mt-3 text-[11px]"
        placeholder="Search uploaded sources"
      />
      <label className="mt-3 flex items-center gap-2 text-[10px] text-white/45">
        <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
        Show archived
      </label>
      {error && <p className="mt-3 text-[10px] text-[#E1B7AE]" role="alert">{error}</p>}
      {loading ? (
        <p className="py-4 text-center text-[10px] text-white/40" role="status">Loading sources…</p>
      ) : sources.length === 0 ? (
        <p className="py-4 text-center text-[10px] text-white/40">No uploaded sources.</p>
      ) : (
        <ul className="mt-3 max-h-[260px] space-y-2 overflow-y-auto">
          {sources.map((source) => (
            <li key={source.id} className="rounded-lg border border-white/[0.055] bg-[#202226] p-2.5">
              <p className="truncate text-[11px] text-white/80">{source.displayName}</p>
              <p className="mt-1 text-[9px] text-white/35">
                {source.mimeType.split("/").pop()} · {(source.sizeBytes / 1024).toFixed(1)} KB · {source.extractionStatus.toLowerCase()}
              </p>
              {source.extractionError && (
                <p className="mt-1 line-clamp-2 text-[9px] text-[#E1B7AE]">{source.extractionError}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => void renameSource(source)} className="text-[9px] text-white/50 hover:text-white/80">Rename</button>
                <button type="button" onClick={() => void setArchived(source)} className="text-[9px] text-white/50 hover:text-white/80">
                  {source.archivedAt ? "Restore" : "Archive"}
                </button>
                <button type="button" onClick={() => void deleteSource(source)} className="text-[9px] text-white/45 hover:text-[#E1B7AE]">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AssessmentListItem({
  assessment,
  selected,
  onSelect,
}: {
  assessment: EvaluationAssessmentSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  const latest = assessment.latestRevision;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-lg border px-3.5 py-3 text-left transition-colors ${
        selected
          ? "border-accent/30 bg-accent/[0.08]"
          : "border-white/[0.055] bg-[#202226] hover:border-white/[0.12]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-white/85">
          {latest?.title ?? "Untitled assessment"}
        </span>
        <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-white/35">
          {assessment.archivedAt ? "archived" : latest ? statusLabel(latest.status) : "draft"}
        </span>
      </div>
      <p className="mt-1.5 truncate text-[10px] text-white/40">{latest?.subject ?? "No subject"}</p>
      <p className="mt-2 text-[9px] text-white/30">
        {latest ? `Revision ${latest.version} · ${latest.questionCount} questions · ${latest.totalMarks.toFixed(2)} marks` : "No revisions"}
      </p>
    </button>
  );
}

function RevisionSelector({
  revisions,
  selectedId,
  onSelect,
}: {
  revisions: EvaluationRevisionSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {revisions.map((revision) => (
        <button
          key={revision.id}
          type="button"
          onClick={() => onSelect(revision.id)}
          className={`rounded-lg border px-3 py-2 text-left ${
            selectedId === revision.id
              ? "border-accent/30 bg-accent/[0.08] text-[#D8C6A7]"
              : "border-white/[0.07] text-white/55 hover:bg-white/[0.03]"
          }`}
        >
          <span className="block text-[10px]">Revision {revision.version}</span>
          <span className="mt-1 block text-[9px] uppercase tracking-[0.12em] opacity-60">{statusLabel(revision.status)}</span>
        </button>
      ))}
    </div>
  );
}

export function EvaluationWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout, refreshSession } = useSession();
  const [workspaceMode, setWorkspaceMode] = useState<"academic" | "coding">("academic");
  const [assessmentPage, setAssessmentPage] = useState<EvaluationAssessmentPage | null>(null);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<EvaluationAssessment | null>(null);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [revision, setRevision] = useState<EvaluationRevision | null>(null);
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [loadedListKey, setLoadedListKey] = useState<string | null>(null);
  const [listFailure, setListFailure] = useState<{ key: string; message: string } | null>(null);
  const [loadedAssessmentKey, setLoadedAssessmentKey] = useState<string | null>(null);
  const [assessmentFailure, setAssessmentFailure] = useState<{ key: string; message: string } | null>(null);
  const [loadedRevisionKey, setLoadedRevisionKey] = useState<string | null>(null);
  const [revisionFailure, setRevisionFailure] = useState<{ key: string; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [listRevision, setListRevision] = useState(0);
  const [detailRevision, setDetailRevision] = useState(0);
  const [contentRevision, setContentRevision] = useState(0);
  const [activeAttempt, setActiveAttempt] = useState<EvaluationAttempt | null>(null);
  const [attemptHistory, setAttemptHistory] = useState<Awaited<ReturnType<typeof evaluationsApi.getAttemptHistory>> | null>(null);
  const [attemptAnswers, setAttemptAnswers] = useState<Record<string, { answerText?: string | null; selectedChoices?: string[] }>>({});

  const reportUnauthorized = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
      }
      return messageFor(error);
    },
    [refreshSession],
  );

  const listRequestKey = JSON.stringify([page, searchQuery, showArchived, listRevision]);
  const assessmentRequestKey = `${selectedAssessmentId ?? ""}:${detailRevision}`;
  const revisionRequestKey = `${selectedAssessmentId ?? ""}:${selectedRevisionId ?? ""}:${contentRevision}`;
  const listLoading =
    loadedListKey !== listRequestKey && listFailure?.key !== listRequestKey;
  const listError =
    listFailure?.key === listRequestKey ? listFailure.message : null;
  const assessmentLoading =
    Boolean(selectedAssessmentId) &&
    loadedAssessmentKey !== assessmentRequestKey &&
    assessmentFailure?.key !== assessmentRequestKey;
  const revisionLoading =
    Boolean(selectedAssessmentId && selectedRevisionId) &&
    loadedRevisionKey !== revisionRequestKey &&
    revisionFailure?.key !== revisionRequestKey;
  const detailError =
    revisionFailure?.key === revisionRequestKey
      ? revisionFailure.message
      : assessmentFailure?.key === assessmentRequestKey
        ? assessmentFailure.message
        : null;

  useEffect(() => {
    const controller = new AbortController();
    void evaluationsApi
      .list(
        {
          page,
          limit: pageSize,
          q: searchQuery || undefined,
          archived: showArchived,
        },
        controller.signal,
      )
      .then((result) => {
        if (!controller.signal.aborted) {
          setAssessmentPage(result);
          setLoadedListKey(listRequestKey);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setListFailure({ key: listRequestKey, message: reportUnauthorized(error) });
        }
      });
    return () => controller.abort();
  }, [listRequestKey, page, reportUnauthorized, searchQuery, showArchived]);

  useEffect(() => {
    if (!selectedAssessmentId) return;
    const controller = new AbortController();
    void evaluationsApi
      .getAssessment(selectedAssessmentId, controller.signal)
      .then(({ assessment: loaded }) => {
        if (controller.signal.aborted) return;
        setAssessment(loaded);
        setLoadedAssessmentKey(assessmentRequestKey);
        setSelectedRevisionId((current) =>
          current && loaded.revisions.some((item) => item.id === current)
            ? current
            : loaded.revisions[0]?.id ?? null,
        );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAssessmentFailure({
            key: assessmentRequestKey,
            message: reportUnauthorized(error),
          });
        }
      });
    return () => controller.abort();
  }, [assessmentRequestKey, detailRevision, reportUnauthorized, selectedAssessmentId]);

  useEffect(() => {
    if (!selectedAssessmentId || !selectedRevisionId) return;
    const controller = new AbortController();
    void evaluationsApi
      .getRevision(selectedAssessmentId, selectedRevisionId, controller.signal)
      .then(({ revision: loaded }) => {
        if (!controller.signal.aborted) {
          setRevision(loaded);
          setLoadedRevisionKey(revisionRequestKey);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setRevisionFailure({
            key: revisionRequestKey,
            message: reportUnauthorized(error),
          });
        }
      });
    return () => controller.abort();
  }, [contentRevision, reportUnauthorized, revisionRequestKey, selectedAssessmentId, selectedRevisionId]);

  async function performAction(action: () => Promise<unknown>): Promise<boolean> {
    setSaving(true);
    setActionError(null);
    try {
      await action();
      setContentRevision((value) => value + 1);
      setDetailRevision((value) => value + 1);
      setListRevision((value) => value + 1);
      return true;
    } catch (error) {
      setActionError(reportUnauthorized(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!selectedAssessmentId) {
      return;
    }
    void evaluationsApi
      .getAttemptHistory(selectedAssessmentId)
      .then(setAttemptHistory)
      .catch(() => setAttemptHistory(null));
  }, [selectedAssessmentId, contentRevision]);

  async function createAssessment(input: AssessmentInput): Promise<boolean> {
    setCreating(true);
    setCreateError(null);
    try {
      const result = await evaluationsApi.create(input);
      setShowCreate(false);
      setSelectedAssessmentId(result.assessment.assessmentId);
      setSelectedRevisionId(result.assessment.revision.id);
      setRevision(result.assessment.revision);
      setAssessment(null);
      setShowQuestionForm(false);
      setEditingQuestionId(null);
      setDetailRevision((value) => value + 1);
      setListRevision((value) => value + 1);
      return true;
    } catch (error) {
      setCreateError(reportUnauthorized(error));
      return false;
    } finally {
      setCreating(false);
    }
  }

  async function logoutAndReturn() {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  const writable =
    Boolean(revision && revision.status === "DRAFT" && !assessment?.archivedAt);
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1480px] px-4 pb-10 sm:px-7 xl:px-10">
        <header className="flex min-h-[74px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] py-4">
          <div>
            <Link href="/" className="text-[9px] uppercase tracking-[0.2em] text-white/35 hover:text-accent">
              After Hours · Workspace
            </Link>
            <h1 className="mt-1 text-sm font-medium tracking-wide">Evaluation Workspace</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="max-w-[200px] truncate text-[10px] text-white/40">{userEmail}</span>
            <button type="button" onClick={() => void logoutAndReturn()} className="text-[10px] text-white/45 hover:text-white/80">Sign out</button>
          </div>
        </header>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setWorkspaceMode("academic")} className={`rounded-lg border px-3 py-2 text-xs ${workspaceMode === "academic" ? "border-accent/40 bg-accent/[0.08] text-[#D8C6A7]" : "border-white/10 text-white/55"}`}>
            Academic evaluations
          </button>
          <button type="button" onClick={() => setWorkspaceMode("coding")} className={`rounded-lg border px-3 py-2 text-xs ${workspaceMode === "coding" ? "border-accent/40 bg-accent/[0.08] text-[#D8C6A7]" : "border-white/10 text-white/55"}`}>
            Coding interviews
          </button>
        </div>

        {workspaceMode === "coding" ? (
          <CodingInterviewWorkspace />
        ) : (
        <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Panel className="h-fit overflow-hidden">
            <div className="border-b border-white/[0.06] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-xl">Assessments</h2>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => {
                    setShowCreate(true);
                    setCreateError(null);
                  }}
                  className="rounded-lg bg-accent px-2.5 py-2 text-[10px] font-medium text-[#1B1B1A] disabled:opacity-50"
                >
                  New
                </button>
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setPage(1);
                  setSearchQuery(searchText.trim());
                  setListRevision((value) => value + 1);
                }}
                className="mt-3 flex gap-2"
              >
                <input aria-label="Search assessments" value={searchText} onChange={(event) => setSearchText(event.target.value)} className="project-input min-w-0 text-[11px]" placeholder="Search assessments" />
                <button className="rounded-lg border border-white/10 px-2.5 text-[10px] text-white/55">Go</button>
              </form>
              <label className="mt-3 flex items-center gap-2 text-[10px] text-white/45">
                <input type="checkbox" checked={showArchived} onChange={(event) => { setShowArchived(event.target.checked); setPage(1); setSelectedAssessmentId(null); setSelectedRevisionId(null); setAssessment(null); setRevision(null); }} />
                Show archived
              </label>
            </div>
            <div className="space-y-2 p-3">
              {listLoading ? (
                <p className="px-2 py-5 text-center text-xs text-white/40" role="status">Loading assessments…</p>
              ) : listError ? (
                <div className="space-y-3 px-2 py-5 text-center">
                  <p className="text-xs text-[#E1B7AE]" role="alert">{listError}</p>
                  <button type="button" onClick={() => setListRevision((value) => value + 1)} className="text-[10px] text-white/60 underline">Try again</button>
                </div>
              ) : assessmentPage?.assessments.length ? (
                assessmentPage.assessments.map((item) => (
                  <AssessmentListItem
                    key={item.id}
                    assessment={item}
                    selected={selectedAssessmentId === item.id}
                    onSelect={() => {
                      setShowCreate(false);
                      setSelectedAssessmentId(item.id);
                      setSelectedRevisionId(null);
                      setAssessment(null);
                      setRevision(null);
                      setShowQuestionForm(false);
                      setEditingQuestionId(null);
                    }}
                  />
                ))
              ) : (
                <p className="px-2 py-6 text-center text-xs leading-5 text-white/40">
                  {showArchived ? "No archived assessments." : "No assessments yet. Create one to begin a grounded academic assessment."}
                </p>
              )}
              {assessmentPage && assessmentPage.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between px-1 pt-1 text-[10px] text-white/40">
                  <button type="button" disabled={page <= 1 || listLoading} onClick={() => setPage((value) => value - 1)} className="disabled:opacity-30">Previous</button>
                  <span>{page} / {assessmentPage.pagination.totalPages}</span>
                  <button type="button" disabled={page >= assessmentPage.pagination.totalPages || listLoading} onClick={() => setPage((value) => value + 1)} className="disabled:opacity-30">Next</button>
                </div>
              )}
            </div>
            <SourceLibrary />
          </Panel>

          <div className="min-w-0 space-y-4">
            {actionError && (
              <div className="rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3 text-xs text-[#E1B7AE]" role="alert">
                {actionError}
              </div>
            )}
            {showCreate ? (
              <Panel>
                <AssessmentForm
                  saving={creating}
                  error={createError}
                  onCancel={() => { setShowCreate(false); setCreateError(null); }}
                  onSave={createAssessment}
                />
              </Panel>
            ) : !selectedAssessmentId ? (
              <Panel className="flex min-h-[440px] flex-col items-center justify-center px-6 py-14 text-center">
                <span className="font-serif text-4xl text-accent/70" aria-hidden="true">◇</span>
                <h2 className="mt-5 font-serif text-2xl">Build an assessment with its sources attached.</h2>
                <p className="mt-2 max-w-md text-xs leading-6 text-white/45">
                  Create a versioned academic assessment, add questions and explicit marking criteria, then publish an immutable revision.
                </p>
                <button type="button" onClick={() => setShowCreate(true)} className="mt-6 rounded-lg border border-accent/35 px-4 py-2.5 text-xs text-[#D8C6A7] hover:bg-accent/[0.08]">
                  Create an assessment
                </button>
              </Panel>
            ) : assessmentLoading || revisionLoading ? (
              <Panel className="flex min-h-[440px] items-center justify-center">
                <p className="text-xs text-white/45" role="status">Opening assessment revision…</p>
              </Panel>
            ) : detailError ? (
              <Panel className="flex min-h-[440px] flex-col items-center justify-center px-6 text-center">
                <p className="max-w-md text-xs leading-5 text-[#E1B7AE]" role="alert">{detailError}</p>
                <button type="button" onClick={() => { setDetailRevision((value) => value + 1); setContentRevision((value) => value + 1); }} className="mt-4 text-[10px] text-white/60 underline">Try again</button>
              </Panel>
            ) : assessment && revision ? (
              <>
                <Panel className="p-5 sm:p-6">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.2em] text-accent">Academic assessment</p>
                      <h2 className="mt-1 font-serif text-2xl">{revision.title}</h2>
                      <p className="mt-1 text-xs text-white/40">{revision.subject}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {revision.status === "PUBLISHED" && !assessment.archivedAt && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void (async () => {
                            try {
                              const result = await evaluationsApi.startAttempt(assessment.id, revision.id);
                              setActiveAttempt(result.attempt);
                              setAttemptAnswers(Object.fromEntries(result.attempt.answers.map((answer) => [
                                answer.questionId,
                                { answerText: answer.answerText, selectedChoices: answer.selectedChoices },
                              ])));
                              setContentRevision((value) => value + 1);
                            } catch (error) {
                              setActionError(messageFor(error));
                            }
                          })()}
                          className="rounded-lg border border-accent/30 px-3 py-2 text-[10px] text-[#D8C6A7] hover:bg-accent/[0.07] disabled:opacity-50"
                        >
                          Start attempt
                        </button>
                      )}
                      {revision.status === "PUBLISHED" && !assessment.archivedAt && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void (async () => {
                            if (!window.confirm(`Create a new draft based on published revision ${revision.version}? The published revision will remain unchanged.`)) return;
                            const created = await performAction(async () => {
                              const result = await evaluationsApi.cloneRevision(assessment.id, revision.id);
                              setSelectedRevisionId(result.revision.id);
                            });
                            if (created) {
                              setContentRevision((value) => value + 1);
                              setDetailRevision((value) => value + 1);
                            }
                          })()}
                          className="rounded-lg border border-accent/30 px-3 py-2 text-[10px] text-[#D8C6A7] hover:bg-accent/[0.07] disabled:opacity-50"
                        >
                          Create draft from this revision
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void (async () => {
                          const nextArchived = !assessment.archivedAt;
                          const prompt = nextArchived
                            ? "Archive this assessment? Published revisions and their references will be preserved."
                            : "Restore this assessment for editing?";
                          if (!window.confirm(prompt)) return;
                          await performAction(() => evaluationsApi.archive(assessment.id, nextArchived));
                        })()}
                        className="rounded-lg border border-white/[0.09] px-3 py-2 text-[10px] text-white/55 hover:text-white/80 disabled:opacity-50"
                      >
                        {assessment.archivedAt ? "Restore assessment" : "Archive assessment"}
                      </button>
                    </div>
                  </div>
                  {assessment.archivedAt && (
                    <p className="mb-4 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[10px] text-white/45">
                      This assessment is archived. Its published revisions remain available in read-only mode.
                    </p>
                  )}
                  {assessment.revisions.length > 1 && (
                    <RevisionSelector
                      revisions={assessment.revisions}
                      selectedId={revision.id}
                      onSelect={(id) => {
                        setSelectedRevisionId(id);
                        setRevision(null);
                        setShowQuestionForm(false);
                        setEditingQuestionId(null);
                      }}
                    />
                  )}
                </Panel>

                {activeAttempt && (
                  <Panel className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Attempt {activeAttempt.attemptNumber}</p>
                        <h2 className="mt-1 font-serif text-2xl">{activeAttempt.snapshotTitle}</h2>
                        <p className="mt-1 text-[10px] text-white/40">
                          {activeAttempt.status.toLowerCase()}
                          {activeAttempt.deadlineAt ? ` · deadline ${new Date(activeAttempt.deadlineAt).toLocaleString()}` : " · untimed"}
                        </p>
                      </div>
                      {activeAttempt.status === "GRADED" && (
                        <p className="font-serif text-xl text-[#D8C6A7]">
                          {activeAttempt.score?.toFixed(2)} / {activeAttempt.snapshotTotalMarks.toFixed(2)}
                          {activeAttempt.percentage != null ? ` · ${activeAttempt.percentage.toFixed(1)}%` : ""}
                        </p>
                      )}
                    </div>
                    <div className="mt-5 space-y-3">
                      {activeAttempt.snapshot.questions.map((question) => {
                        const answer = activeAttempt.answers.find((item) => item.questionId === question.id);
                        const value = attemptAnswers[question.id] ?? {
                          answerText: answer?.answerText ?? null,
                          selectedChoices: answer?.selectedChoices ?? [],
                        };
                        const editable = activeAttempt.status === "IN_PROGRESS";
                        return (
                          <article key={question.id} className="rounded-lg border border-white/[0.06] bg-[#202226] p-4">
                            <p className="text-[9px] uppercase tracking-[0.15em] text-white/35">
                              Question {question.position + 1} · {question.type.toLowerCase().replaceAll("_", " ")} · {question.maxMarks.toFixed(2)} marks
                            </p>
                            <p className="mt-2 text-sm leading-6 text-white/80">{question.prompt}</p>
                            {question.type === "MULTIPLE_CHOICE" ? (
                              <div className="mt-3 space-y-2">
                                {question.choices.map((choice) => (
                                  <label key={choice} className="flex items-center gap-2 text-xs text-white/65">
                                    <input
                                      type="radio"
                                      disabled={!editable}
                                      checked={(value.selectedChoices ?? []).includes(choice)}
                                      onChange={() => setAttemptAnswers((current) => ({
                                        ...current,
                                        [question.id]: { answerText: null, selectedChoices: [choice] },
                                      }))}
                                    />
                                    {choice}
                                  </label>
                                ))}
                              </div>
                            ) : question.type === "TRUE_FALSE" ? (
                              <select
                                disabled={!editable}
                                value={value.answerText ?? ""}
                                onChange={(event) => setAttemptAnswers((current) => ({
                                  ...current,
                                  [question.id]: { answerText: event.target.value || null, selectedChoices: [] },
                                }))}
                                className="project-input mt-3 max-w-[220px]"
                              >
                                <option value="">Unanswered</option>
                                <option value="TRUE">True</option>
                                <option value="FALSE">False</option>
                              </select>
                            ) : (
                              <textarea
                                disabled={!editable}
                                rows={question.type === "SHORT_ANSWER" || question.type === "NUMERICAL" ? 2 : 5}
                                value={value.answerText ?? ""}
                                onChange={(event) => setAttemptAnswers((current) => ({
                                  ...current,
                                  [question.id]: { answerText: event.target.value, selectedChoices: [] },
                                }))}
                                className="project-input mt-3"
                              />
                            )}
                            {answer && (
                              <div className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] text-white/45">
                                <p>{answer.gradingStatus.toLowerCase().replaceAll("_", " ")} · {answer.awardedMarks.toFixed(2)} marks awarded</p>
                                {answer.feedback && <p className="mt-1">{answer.feedback}</p>}
                                {question.modelAnswer && <p className="mt-1 text-white/55">Model answer: {question.modelAnswer}</p>}
                              </div>
                            )}
                            {editable && answer?.gradingStatus === "PENDING" && (
                              <p className="mt-2 text-[9px] text-white/35">Manual grading pending submission</p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                    {activeAttempt.status === "IN_PROGRESS" && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void (async () => {
                            const result = await evaluationsApi.saveAttemptAnswers(
                              activeAttempt.id,
                              activeAttempt.snapshot.questions.map((question) => ({
                                questionId: question.id,
                                ...(attemptAnswers[question.id] ?? {}),
                              })),
                            );
                            setActiveAttempt(result.attempt);
                            setActionError(null);
                          })()}
                          className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65"
                        >
                          Save answers
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            if (!window.confirm("Submit this attempt? Answers cannot be changed afterward.")) return;
                            void (async () => {
                              await evaluationsApi.saveAttemptAnswers(
                                activeAttempt.id,
                                activeAttempt.snapshot.questions.map((question) => ({
                                  questionId: question.id,
                                  ...(attemptAnswers[question.id] ?? {}),
                                })),
                              );
                              const result = await evaluationsApi.submitAttempt(activeAttempt.id);
                              setActiveAttempt(result.attempt);
                              setContentRevision((value) => value + 1);
                            })();
                          }}
                          className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A]"
                        >
                          Submit attempt
                        </button>
                      </div>
                    )}
                    {(activeAttempt.status === "SUBMITTED" || activeAttempt.status === "GRADED") && (
                      <div className="mt-4 space-y-2">
                        {activeAttempt.answers.filter((answer) =>
                          answer.gradingStatus === "PENDING" ||
                          (activeAttempt.status === "SUBMITTED" && activeAttempt.answers.length > 0),
                        ).map((answer) => {
                          const question = activeAttempt.snapshot.questions.find((item) => item.id === answer.questionId);
                          if (!question || (question.type !== "SHORT_ANSWER" && question.type !== "LONG_ANSWER")) return null;
                          return (
                            <form
                              key={answer.id}
                              onSubmit={(event) => {
                                event.preventDefault();
                                const form = event.currentTarget;
                                const awarded = Number((form.elements.namedItem("awarded") as HTMLInputElement).value);
                                const feedback = String((form.elements.namedItem("feedback") as HTMLInputElement).value);
                                void evaluationsApi.gradeAttemptAnswer(activeAttempt.id, answer.id, {
                                  awardedMarks: awarded,
                                  feedback,
                                }).then((result) => setActiveAttempt(result.attempt));
                              }}
                              className="grid gap-2 rounded-md border border-white/[0.06] p-3 sm:grid-cols-[100px_minmax(0,1fr)_auto]"
                            >
                              <input name="awarded" type="number" min="0" max={question.maxMarks} step="0.01" defaultValue={answer.awardedMarks} className="project-input" aria-label="Awarded marks" />
                              <input name="feedback" maxLength={20_000} defaultValue={answer.feedback} className="project-input" aria-label="Feedback" placeholder="Feedback" />
                              <button className="rounded-lg border border-accent/25 px-3 text-xs text-[#D8C6A7]">Grade</button>
                            </form>
                          );
                        })}
                      </div>
                    )}
                  </Panel>
                )}

                {attemptHistory && (
                  <Panel className="p-5 sm:p-6">
                    <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Attempt history</p>
                    <div className="mt-3 flex flex-wrap gap-4 text-[10px] text-white/45">
                      <span>Best: {attemptHistory.bestScore?.toFixed(2) ?? "—"}</span>
                      <span>Latest: {attemptHistory.latestScore?.toFixed(2) ?? "—"}</span>
                      <span>Average: {attemptHistory.averageScore?.toFixed(2) ?? "—"}</span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {attemptHistory.attempts.map((attempt) => (
                        <button
                          key={attempt.id}
                          type="button"
                          onClick={() => void evaluationsApi.getAttempt(attempt.id).then((result) => {
                            setActiveAttempt(result.attempt);
                            setAttemptAnswers(Object.fromEntries(result.attempt.answers.map((answer) => [
                              answer.questionId,
                              { answerText: answer.answerText, selectedChoices: answer.selectedChoices },
                            ])));
                          })}
                          className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2 text-left text-[10px] text-white/55"
                        >
                          <span>Attempt {attempt.attemptNumber} · {attempt.status.toLowerCase()}</span>
                          <span>{attempt.score == null ? "No graded score" : `${attempt.score.toFixed(2)} / ${attempt.totalMarks.toFixed(2)} · ${attempt.percentage?.toFixed(1) ?? "—"}%`}</span>
                        </button>
                      ))}
                    </div>
                  </Panel>
                )}

                <Panel className="space-y-5 p-5 sm:p-6">
                  <RevisionMetadataForm
                    key={revision.id}
                    revision={revision}
                    disabled={!writable}
                    saving={saving}
                    error={actionError}
                    onSave={(input) => performAction(() => evaluationsApi.updateRevision(assessment.id, revision.id, input))}
                  />
                  {!writable && assessment.archivedAt === null && revision.status === "PUBLISHED" && (
                    <p className="rounded-lg border border-accent/15 bg-accent/[0.04] px-3 py-2.5 text-[10px] leading-5 text-white/45">
                      Published revisions are read-only. Create a new draft revision to make changes.
                    </p>
                  )}
                  {!writable && assessment.archivedAt !== null && revision.status === "DRAFT" && (
                    <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-[10px] leading-5 text-white/45">
                      This draft is read-only while its assessment is archived. Restore the assessment to continue editing.
                    </p>
                  )}
                </Panel>

                <Panel className="p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Assessment definition</p>
                      <h2 className="mt-1 font-serif text-2xl">Questions and marks</h2>
                    </div>
                    <div className="text-right">
                      <p className="font-serif text-xl text-[#D8C6A7]">{revision.totalMarks.toFixed(2)}</p>
                      <p className="text-[9px] uppercase tracking-[0.14em] text-white/35">Total marks</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {revision.questions.map((question, index) => (
                      <article key={question.id} className="rounded-lg border border-white/[0.06] bg-[#202226] p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[9px] uppercase tracking-[0.15em] text-white/35">
                              Question {index + 1} · {questionTypes.find((item) => item.value === question.type)?.label} · {statusLabel(question.difficulty)}
                            </p>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/80">{question.prompt}</p>
                            {question.choices.length > 0 && (
                              <ol className="mt-2 list-inside list-[upper-alpha] space-y-1 text-xs text-white/55">
                                {question.choices.map((choice, choiceIndex) => <li key={`${choiceIndex}-${choice}`}>{choice}</li>)}
                              </ol>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-xs text-[#D8C6A7]">{question.maxMarks.toFixed(2)} marks</span>
                            {writable && (
                              <>
                                <button type="button" disabled={saving || index === 0} onClick={() => void performAction(() => evaluationsApi.reorderQuestions(assessment.id, revision.id, revision.questions.map((item, position) => position === index ? revision.questions[index - 1]!.id : position === index - 1 ? revision.questions[index]!.id : item.id)))} aria-label={`Move question ${index + 1} up`} className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-white/50 disabled:opacity-30">↑</button>
                                <button type="button" disabled={saving || index === revision.questions.length - 1} onClick={() => void performAction(() => evaluationsApi.reorderQuestions(assessment.id, revision.id, revision.questions.map((item, position) => position === index ? revision.questions[index + 1]!.id : position === index + 1 ? revision.questions[index]!.id : item.id)))} aria-label={`Move question ${index + 1} down`} className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-white/50 disabled:opacity-30">↓</button>
                                <button type="button" disabled={saving} onClick={() => setEditingQuestionId(editingQuestionId === question.id ? null : question.id)} className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-white/55 disabled:opacity-40">Edit</button>
                                <button type="button" disabled={saving} onClick={() => void performAction(() => evaluationsApi.deleteQuestion(assessment.id, revision.id, question.id))} className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-white/45 hover:text-[#E1B7AE] disabled:opacity-40">Remove</button>
                              </>
                            )}
                          </div>
                        </div>
                        {editingQuestionId === question.id && writable && (
                          <div className="mt-4">
                            <QuestionForm
                              key={`${revision.id}-${question.id}`}
                              initial={question}
                              disabled={!writable}
                              saving={saving}
                              error={actionError}
                              onCancel={() => setEditingQuestionId(null)}
                              onSave={async (input) => {
                                const saved = await performAction(() => evaluationsApi.updateQuestion(assessment.id, revision.id, question.id, input));
                                if (saved) setEditingQuestionId(null);
                                return saved;
                              }}
                            />
                          </div>
                        )}
                        <CriteriaEditor
                          assessmentId={assessment.id}
                          revisionId={revision.id}
                          question={question}
                          disabled={!writable}
                          busy={saving}
                          onAction={performAction}
                        />
                      </article>
                    ))}
                    {revision.questions.length === 0 && (
                      <p className="rounded-lg border border-dashed border-white/[0.09] px-4 py-8 text-center text-xs text-white/40">
                        Add a question to begin. Each question needs at least one marking criterion before publication.
                      </p>
                    )}
                  </div>
                  {writable && (
                    <div className="mt-4">
                      {showQuestionForm ? (
                        <QuestionForm
                          key={`${revision.id}-new-question`}
                          initial={null}
                          disabled={!writable}
                          saving={saving}
                          error={actionError}
                          onCancel={() => setShowQuestionForm(false)}
                          onSave={async (input) => {
                            const created = await performAction(() => evaluationsApi.createQuestion(assessment.id, revision.id, input));
                            if (created) setShowQuestionForm(false);
                            return created;
                          }}
                        />
                      ) : (
                        <button type="button" disabled={saving} onClick={() => setShowQuestionForm(true)} className="rounded-lg border border-dashed border-accent/30 px-4 py-2.5 text-xs text-[#D8C6A7] hover:bg-accent/[0.05] disabled:opacity-50">
                          Add a question
                        </button>
                      )}
                    </div>
                  )}
                </Panel>

                <Panel className="space-y-4 p-5 sm:p-6">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Source material</p>
                    <h2 className="mt-1 font-serif text-2xl">References</h2>
                    <p className="mt-1 text-[10px] leading-5 text-white/40">
                      Internal references are linked to their owner-scoped source and captured at publication. External URLs are labels only; their content is not fetched.
                    </p>
                  </div>
                  <ReferenceList
                    references={revision.references}
                    disabled={!writable}
                    busy={saving}
                    onRemove={(reference) => void performAction(() => evaluationsApi.deleteReference(assessment.id, revision.id, reference.id))}
                  />
                  {writable && (
                    <ReferenceEditor
                      assessmentId={assessment.id}
                      revisionId={revision.id}
                      busy={saving}
                      onAction={performAction}
                    />
                  )}
                </Panel>

                {writable && (
                  <Panel className="flex flex-wrap items-center justify-between gap-4 border-accent/15 p-5 sm:p-6">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Ready to preserve this version?</p>
                      <h2 className="mt-1 font-serif text-xl">Publish revision {revision.version}</h2>
                      <p className="mt-1 text-[10px] text-white/40">Publishing locks its questions, criteria, and reference snapshots.</p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void (async () => {
                        const confirmed = window.confirm(
                          `Publish revision ${revision.version} with ${revision.questions.length} questions and ${revision.totalMarks.toFixed(2)} total marks? Published content cannot be edited.`,
                        );
                        if (!confirmed) return;
                        await performAction(() => evaluationsApi.publish(assessment.id, revision.id));
                      })()}
                      className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] disabled:opacity-50"
                    >
                      Publish revision
                    </button>
                  </Panel>
                )}
              </>
            ) : (
              <Panel className="flex min-h-[440px] items-center justify-center">
                <p className="text-xs text-white/40" role="status">Select a revision to edit or view.</p>
              </Panel>
            )}
          </div>
        </div>
        )}
      </div>
    </main>
  );
}
