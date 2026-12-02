"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api-client";
import { improverApi, type SourceSelection } from "./improver-api";
import type {
  ImproverDimension,
  ImproverFinding,
  ImproverFindingStatus,
  ImproverReview,
  ImproverReviewSummary,
  ImproverSeverity,
  ImproverSourceOption,
  ImproverSourceType,
} from "./types";

type View = "overview" | "new" | "history" | "findings";
type SelectableSourceType = Exclude<ImproverSourceType, "PASTED_TEXT">;

const sourceTypes: Array<{ value: SelectableSourceType; label: string }> = [
  { value: "NOTE", label: "Notebook" },
  { value: "MATHEMATICS_NOTE", label: "Mathematics" },
  { value: "KNOWLEDGE_ENTRY", label: "Knowledge" },
  { value: "PROJECT", label: "Projects" },
  { value: "EVALUATION_ANSWER", label: "Evaluation answers" },
  { value: "INTERVIEW_SUBMISSION", label: "Interview submissions" },
];

const dimensions: Array<{ value: ImproverDimension; label: string }> = [
  { value: "CORRECTNESS", label: "Correctness" },
  { value: "CLARITY", label: "Clarity & writing" },
  { value: "STRUCTURE", label: "Structure & organization" },
  { value: "TECHNICAL_DEPTH", label: "Technical depth" },
  { value: "MATHEMATICAL_REASONING", label: "Mathematical reasoning" },
  { value: "CODE_QUALITY", label: "Code quality" },
  { value: "COMPLETENESS", label: "Completeness" },
];

const severities: ImproverSeverity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

function label(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again to continue.";
    return error.message;
  }
  return "The Improver service could not be reached. Check your connection and try again.";
}

function buttonClass(active = false): string {
  return active
    ? "rounded-lg border border-accent/40 bg-accent/[0.12] px-3 py-2 text-xs text-[#D8C09D]"
    : "rounded-lg border border-white/[0.09] px-3 py-2 text-xs text-white/60 transition hover:border-accent/30 hover:text-foreground";
}

function FindingCard({
  finding,
  onStatus,
  onNote,
}: {
  finding: ImproverFinding;
  onStatus: (id: string, status: ImproverFindingStatus) => void;
  onNote: (id: string, note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  async function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!note.trim()) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      await onNote(finding.id, note.trim());
      setNote("");
    } catch (error) {
      setNoteError(errorMessage(error));
    } finally {
      setSavingNote(false);
    }
  }

  const actions: Array<{ text: string; status: ImproverFindingStatus }> =
    finding.status === "OPEN"
      ? [
          { text: "Accept", status: "ACCEPTED" },
          { text: "Reject", status: "REJECTED" },
          { text: "Resolve", status: "RESOLVED" },
        ]
      : finding.status === "ACCEPTED"
        ? [{ text: "Resolve", status: "RESOLVED" }, { text: "Reopen", status: "OPEN" }]
        : [{ text: "Reopen", status: "OPEN" }];

  return (
    <article className="rounded-xl border border-white/[0.07] bg-[#202226] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[9px] uppercase tracking-[0.16em] text-accent">{label(finding.severity)}</span>
            <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[9px] uppercase tracking-wide text-white/45">{label(finding.dimension)}</span>
            <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[9px] uppercase tracking-wide text-white/45">{finding.origin === "AI" ? "AI review" : "Manual"}</span>
            <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[9px] uppercase tracking-wide text-white/55">{label(finding.status)}</span>
          </div>
          <h3 className="mt-2 text-base font-medium text-foreground">{finding.title}</h3>
          <p className="mt-1 text-[10px] text-white/40">Evidence from: {finding.sourceSnapshot.title}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {actions.map((action) => (
            <button key={action.status} type="button" className={buttonClass()} onClick={() => onStatus(finding.id, action.status)}>
              {action.text}
            </button>
          ))}
        </div>
      </div>

      <blockquote className="mt-4 whitespace-pre-wrap border-l-2 border-accent/40 pl-3 text-xs leading-5 text-[#D1C9BC]">
        {finding.evidence}
      </blockquote>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="text-[9px] uppercase tracking-[0.16em] text-white/40">What may be improved</p>
          <p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-white/70">{finding.explanation}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-[0.16em] text-white/40">Suggested next step</p>
          <p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-white/70">{finding.suggestion}</p>
        </div>
      </div>

      <div className="mt-4 border-t border-white/[0.06] pt-3">
        <p className="text-[9px] uppercase tracking-[0.16em] text-white/40">Review trail</p>
        <div className="mt-2 space-y-2">
          {finding.events.map((event) => (
            <p key={event.id} className="text-[10px] leading-4 text-white/45">
              {dateLabel(event.createdAt)} · {event.type === "NOTE_ADDED"
                ? `Note: ${event.note}`
                : event.type === "STATUS_CHANGED"
                  ? `${label(event.fromStatus ?? "")} → ${label(event.toStatus ?? "")}`
                  : "Finding recorded"}
            </p>
          ))}
        </div>
        <form onSubmit={submitNote} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor={`finding-note-${finding.id}`}>Add a finding note</label>
          <input
            id={`finding-note-${finding.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={10_000}
            placeholder="Add a note to this finding"
            className="project-input min-h-9 flex-1"
          />
          <button disabled={savingNote || !note.trim()} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65 disabled:opacity-40">
            {savingNote ? "Saving…" : "Add note"}
          </button>
        </form>
        {noteError && <p className="mt-2 text-xs text-[#E1B7AE]" role="alert">{noteError}</p>}
      </div>
    </article>
  );
}

export function ImproverWorkspace({ userEmail }: { userEmail: string }) {
  const [view, setView] = useState<View>("overview");
  const [provider, setProvider] = useState<{ configured: boolean; provider: string | null; model: string | null; message: string } | null>(null);
  const [reviews, setReviews] = useState<ImproverReviewSummary[]>([]);
  const [activeReview, setActiveReview] = useState<ImproverReview | null>(null);
  const [findings, setFindings] = useState<ImproverFinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState("");
  const [findingStatus, setFindingStatus] = useState<ImproverFindingStatus | "">("");
  const [findingSeverity, setFindingSeverity] = useState<ImproverSeverity | "">("");
  const [findingDimension, setFindingDimension] = useState<ImproverDimension | "">("");

  const [reviewTitle, setReviewTitle] = useState("");
  const [selectedDimensions, setSelectedDimensions] = useState<ImproverDimension[]>(["CORRECTNESS", "CLARITY"]);
  const [sourceType, setSourceType] = useState<SelectableSourceType>("NOTE");
  const [sourceQuery, setSourceQuery] = useState("");
  const [sourceOptions, setSourceOptions] = useState<ImproverSourceOption[]>([]);
  const [sourceLoading, setSourceLoading] = useState(true);
  const [selectedSources, setSelectedSources] = useState<SourceSelection[]>([]);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [manualSourceId, setManualSourceId] = useState("");
  const [manualDimension, setManualDimension] = useState<ImproverDimension>("CORRECTNESS");
  const [manualSeverity, setManualSeverity] = useState<ImproverSeverity>("MEDIUM");
  const [manualTitle, setManualTitle] = useState("");
  const [manualEvidence, setManualEvidence] = useState("");
  const [manualExplanation, setManualExplanation] = useState("");
  const [manualSuggestion, setManualSuggestion] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [savingManual, setSavingManual] = useState(false);

  const summary = useMemo(() => ({
    reviews: reviews.length,
    findings: reviews.reduce((total, review) => total + review._count.findings, 0),
    completed: reviews.filter((review) => review.status === "COMPLETED").length,
  }), [reviews]);

  const loadReviews = useCallback(async (filters: {
    q?: string;
    status?: string;
    findingStatus?: ImproverFindingStatus;
  } = {}) => {
    const result = await improverApi.reviews({ ...filters, page: 1, limit: 50 });
    setReviews(result.reviews);
  }, []);

  const loadReview = useCallback(async (id: string) => {
    setDetailLoading(true);
    setGlobalError(null);
    try {
      const result = await improverApi.getReview(id);
      setActiveReview(result.review);
      setManualSourceId((current) =>
        result.review.sources.some((source) => source.id === current)
          ? current
          : result.review.sources[0]?.id ?? "",
      );
      setManualDimension(result.review.dimensions[0] ?? "CORRECTNESS");
      setView("history");
    } catch (error) {
      setGlobalError(errorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([improverApi.providerStatus(), improverApi.reviews({ page: 1, limit: 50 })])
      .then(([providerResult, reviewResult]) => {
        if (!active) return;
        setProvider(providerResult.provider);
        setReviews(reviewResult.reviews);
        setGlobalError(null);
      })
      .catch((error: unknown) => {
        if (active) setGlobalError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (view !== "new") return;
    let active = true;
    improverApi.sources({ type: sourceType, q: sourceQuery || undefined, page: 1, limit: 30 })
      .then((result) => {
        if (active) setSourceOptions(result.sources);
      })
      .catch((error: unknown) => {
        if (active) setCreateError(errorMessage(error));
      })
      .finally(() => {
        if (active) setSourceLoading(false);
      });
    return () => { active = false; };
  }, [sourceQuery, sourceType, view]);

  async function runReviewSearch(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setLoading(true);
    setGlobalError(null);
    try {
      await loadReviews({
        q: search || undefined,
        status: historyStatus || undefined,
        findingStatus: findingStatus || undefined,
      });
    } catch (error) {
      setGlobalError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  async function loadFindings(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setLoading(true);
    setGlobalError(null);
    try {
      const result = await improverApi.findings({
        q: search || undefined,
        status: findingStatus || undefined,
        severity: findingSeverity || undefined,
        dimension: findingDimension || undefined,
        page: 1,
        limit: 50,
      });
      setFindings(result.findings);
    } catch (error) {
      setGlobalError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  function toggleSource(option: ImproverSourceOption) {
    setSelectedSources((current) => {
      const exists = current.some((source) =>
        source.type === option.type && "sourceId" in source && source.sourceId === option.id,
      );
      if (exists) {
        return current.filter((source) =>
          !(source.type === option.type && "sourceId" in source && source.sourceId === option.id),
        );
      }
      if (current.length >= 10) {
        setCreateError("A review can include up to 10 sources.");
        return current;
      }
      setCreateError(null);
      return [...current, { type: option.type, sourceId: option.id }];
    });
  }

  function addPastedSource() {
    if (!pasteTitle.trim() || !pasteContent.trim()) {
      setCreateError("Add a title and text before including pasted material.");
      return;
    }
    if (selectedSources.some((source) => source.type === "PASTED_TEXT")) {
      setCreateError("Only one pasted-text source can be included in a review.");
      return;
    }
    if (selectedSources.length >= 10) {
      setCreateError("A review can include up to 10 sources.");
      return;
    }
    setSelectedSources((current) => [
      ...current,
      { type: "PASTED_TEXT", title: pasteTitle.trim(), content: pasteContent.trim() },
    ]);
    setPasteTitle("");
    setPasteContent("");
    setCreateError(null);
  }

  function removeSelectedSource(index: number) {
    setSelectedSources((current) => current.filter((_, sourceIndex) => sourceIndex !== index));
  }

  async function createReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const result = await improverApi.createReview({
        title: reviewTitle.trim() || undefined,
        dimensions: selectedDimensions,
        sources: selectedSources,
      });
      setActiveReview(result.review);
      setManualSourceId(result.review.sources[0]?.id ?? "");
      setManualDimension(result.review.dimensions[0] ?? "CORRECTNESS");
      setReviewTitle("");
      setSelectedSources([]);
      setView("history");
      await loadReviews();
    } catch (error) {
      setCreateError(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  async function generateReview() {
    if (!activeReview) return;
    setGenerating(true);
    setGlobalError(null);
    try {
      const result = await improverApi.generate(activeReview.id);
      setActiveReview(result.review);
      await loadReviews();
    } catch (error) {
      setGlobalError(errorMessage(error));
      try {
        const refreshed = await improverApi.getReview(activeReview.id);
        setActiveReview(refreshed.review);
        await loadReviews();
      } catch {
        // The original request error remains visible; refresh failures are not substituted.
      }
    } finally {
      setGenerating(false);
    }
  }

  async function addManualFinding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeReview) return;
    setSavingManual(true);
    setManualError(null);
    try {
      await improverApi.createManualFinding(activeReview.id, {
        sourceSnapshotId: manualSourceId,
        dimension: manualDimension,
        severity: manualSeverity,
        title: manualTitle.trim(),
        evidence: manualEvidence.trim(),
        explanation: manualExplanation.trim(),
        suggestion: manualSuggestion.trim(),
      });
      setManualTitle("");
      setManualEvidence("");
      setManualExplanation("");
      setManualSuggestion("");
      await loadReview(activeReview.id);
      await loadReviews();
    } catch (error) {
      setManualError(errorMessage(error));
    } finally {
      setSavingManual(false);
    }
  }

  async function changeFindingStatus(id: string, status: ImproverFindingStatus) {
    try {
      await improverApi.setFindingStatus(id, status);
      if (activeReview?.findings.some((finding) => finding.id === id)) {
        setActiveReview((await improverApi.getReview(activeReview.id)).review);
      }
      if (view === "findings") await loadFindings();
      await loadReviews();
    } catch (error) {
      setGlobalError(errorMessage(error));
    }
  }

  async function addFindingNote(id: string, note: string) {
    await improverApi.addFindingNote(id, note);
    if (activeReview?.findings.some((finding) => finding.id === id)) {
      setActiveReview((await improverApi.getReview(activeReview.id)).review);
    }
    if (view === "findings") await loadFindings();
  }

  const selectedSourceLabel = (source: SourceSelection) => {
    if (source.type === "PASTED_TEXT") return source.title;
    const option = sourceOptions.find((item) => item.type === source.type && item.id === source.sourceId);
    return option?.title ?? `${sourceTypes.find((item) => item.value === source.type)?.label ?? source.type} · selected`;
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1320px] px-4 pb-14 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] py-5">
          <div>
            <Link href="/" className="text-[9px] uppercase tracking-[0.22em] text-white/40 hover:text-accent">After Hours / Workspace</Link>
            <h1 className="mt-2 font-serif text-3xl tracking-tight sm:text-4xl">AI Improver<span className="text-accent">.</span></h1>
            <p className="mt-1 text-xs text-white/45">Evidence-led reviews, selected by you.</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-white/70">{userEmail}</p>
            <p className="mt-1 text-[10px] text-white/35">Original work is never changed by a review.</p>
          </div>
        </header>

        <nav aria-label="Improver navigation" className="mt-5 flex flex-wrap gap-2">
          {([
            ["overview", "Overview"],
            ["new", "New review"],
            ["history", "Review history"],
            ["findings", "Findings"],
          ] as Array<[View, string]>).map(([key, text]) => (
            <button key={key} type="button" className={buttonClass(view === key)} onClick={() => {
              setView(key);
              setGlobalError(null);
              if (key === "history") setActiveReview(null);
              if (key === "new") setSourceLoading(true);
              if (key === "findings") void loadFindings();
              if (key === "history") void runReviewSearch();
            }}>
              {text}
            </button>
          ))}
        </nav>

        {provider && (
          <section aria-label="AI provider configuration" className={`mt-5 rounded-xl border p-4 ${provider.configured ? "border-accent/20 bg-accent/[0.05]" : "border-white/[0.07] bg-[#202226]"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Provider status</p>
                <p className="mt-1 text-xs text-white/70">{provider.message}</p>
              </div>
              {provider.configured && <p className="text-[10px] text-white/45">{provider.provider} · {provider.model}</p>}
            </div>
          </section>
        )}

        {globalError && <p className="mt-4 rounded-lg border border-[#A96B5C]/25 bg-[#A96B5C]/[0.08] px-4 py-3 text-xs text-[#E1B7AE]" role="alert">{globalError}</p>}

        {loading && !provider ? (
          <p className="py-16 text-center text-sm text-white/45" role="status">Opening your review space…</p>
        ) : view === "overview" ? (
          <section className="mt-8 space-y-7">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Reviews in view", summary.reviews],
                ["Findings recorded", summary.findings],
                ["Completed reviews", summary.completed],
              ].map(([title, count]) => (
                <article key={title} className="rounded-xl border border-white/[0.06] bg-[#202226] p-4">
                  <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">{title}</p>
                  <p className="mt-2 font-serif text-3xl text-[#EAE5DB]">{count}</p>
                </article>
              ))}
            </div>
            <section className="rounded-2xl border border-white/[0.06] bg-[#202226] p-5 sm:p-7">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.2em] text-accent">A deliberate review</p>
                  <h2 className="mt-2 max-w-xl font-serif text-2xl leading-tight sm:text-3xl">Choose a piece of work. Ask for a closer look.</h2>
                  <p className="mt-3 max-w-2xl text-xs leading-5 text-white/50">Only material you select or paste is included. Each review keeps its own snapshot, so later edits to your source do not rewrite review history.</p>
                </div>
                <button type="button" onClick={() => setView("new")} className="shrink-0 rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] hover:bg-[#C8AA7D]">Compose a review</button>
              </div>
            </section>
            <section>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">Recent work</p>
                  <h2 className="mt-1 font-serif text-xl">Your review history</h2>
                </div>
                <button type="button" onClick={() => { setActiveReview(null); setView("history"); void runReviewSearch(); }} className="text-xs text-accent hover:text-[#D3B991]">View all</button>
              </div>
              {reviews.length ? (
                <div className="mt-3 divide-y divide-white/[0.06] rounded-xl border border-white/[0.06] bg-[#202226] px-4">
                  {reviews.slice(0, 5).map((review) => (
                    <button key={review.id} type="button" onClick={() => void loadReview(review.id)} className="flex w-full flex-wrap items-center justify-between gap-3 py-4 text-left">
                      <span>
                        <span className="block text-sm text-white/80">{review.title}</span>
                        <span className="mt-1 block text-[10px] text-white/40">{dateLabel(review.createdAt)} · {review._count.sources} sources · {review._count.findings} findings</span>
                      </span>
                      <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[9px] uppercase tracking-wide text-white/55">{label(review.status)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-white/40">No reviews yet. Select material to make the first one.</div>
              )}
            </section>
          </section>
        ) : view === "new" ? (
          <section className="mt-8 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
            <form onSubmit={createReview} className="space-y-5 rounded-2xl border border-white/[0.06] bg-[#202226] p-5 sm:p-7">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-accent">New review</p>
                <h2 className="mt-1 font-serif text-2xl">Set the scope</h2>
                <p className="mt-2 text-xs leading-5 text-white/45">Choose specific source items. Nothing else in your workspace will be reviewed.</p>
              </div>
              <label className="block text-xs text-white/60">
                Review title <span className="text-white/35">(optional)</span>
                <input value={reviewTitle} onChange={(event) => setReviewTitle(event.target.value)} maxLength={200} placeholder="A short name for this review" className="project-input mt-1.5" />
              </label>

              <fieldset>
                <legend className="text-xs text-white/60">Review dimensions</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {dimensions.map((dimension) => (
                    <label key={dimension.value} className="flex items-center gap-2 rounded-lg border border-white/[0.06] px-3 py-2.5 text-xs text-white/65">
                      <input
                        type="checkbox"
                        checked={selectedDimensions.includes(dimension.value)}
                        onChange={(event) => setSelectedDimensions((current) =>
                          event.target.checked
                            ? [...current, dimension.value]
                            : current.filter((item) => item !== dimension.value),
                        )}
                        className="accent-[#B89B70]"
                      />
                      {dimension.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <section className="border-t border-white/[0.06] pt-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-white/65">Select source items</p>
                    <p className="mt-1 text-[10px] text-white/40">Up to 10 per review · choose exact items below</p>
                  </div>
                  <select value={sourceType} onChange={(event) => {
                    setSourceLoading(true);
                    setSourceType(event.target.value as SelectableSourceType);
                  }} className="project-input w-auto min-w-[180px]">
                    {sourceTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </div>
                <label className="mt-3 block">
                  <span className="sr-only">Search selected source type</span>
                  <input value={sourceQuery} onChange={(event) => {
                    setSourceLoading(true);
                    setSourceQuery(event.target.value);
                  }} placeholder={`Search ${sourceTypes.find((type) => type.value === sourceType)?.label.toLowerCase()}`} className="project-input" />
                </label>
                <div className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-lg border border-white/[0.06] p-2">
                  {sourceLoading ? <p className="p-3 text-xs text-white/40" role="status">Loading selectable items…</p>
                    : sourceOptions.length ? sourceOptions.map((option) => {
                      const checked = selectedSources.some((item) =>
                        item.type === option.type && "sourceId" in item && item.sourceId === option.id,
                      );
                      return (
                        <label key={option.id} className="flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-white/[0.035]">
                          <input type="checkbox" checked={checked} onChange={() => toggleSource(option)} className="mt-0.5 accent-[#B89B70]" />
                          <span className="min-w-0">
                            <span className="block truncate text-xs text-white/75">{option.title}</span>
                            <span className="mt-1 block text-[9px] text-white/35">Updated {dateLabel(option.updatedAt)}</span>
                          </span>
                        </label>
                      );
                    }) : <p className="p-3 text-xs text-white/40">No selectable items found for this source type.</p>}
                </div>
              </section>

              <section className="border-t border-white/[0.06] pt-5">
                <p className="text-xs text-white/65">Or paste a passage</p>
                <label className="mt-3 block text-[10px] text-white/45">
                  Passage title
                  <input value={pasteTitle} onChange={(event) => setPasteTitle(event.target.value)} maxLength={200} className="project-input mt-1" placeholder="e.g. Draft introduction" />
                </label>
                <label className="mt-2 block text-[10px] text-white/45">
                  Selected text <span>(up to 30,000 characters)</span>
                  <textarea value={pasteContent} onChange={(event) => setPasteContent(event.target.value)} maxLength={30_000} rows={5} className="project-input mt-1 resize-y" placeholder="Paste only the material you want reviewed." />
                </label>
                <button type="button" onClick={addPastedSource} className="mt-2 text-[10px] text-accent hover:text-[#D3B991]">Add pasted text to selection</button>
              </section>
              {createError && <p role="alert" className="rounded-lg border border-[#A96B5C]/25 bg-[#A96B5C]/[0.08] px-3 py-2 text-xs text-[#E1B7AE]">{createError}</p>}
              <button disabled={creating || selectedSources.length === 0 || selectedDimensions.length === 0} className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] disabled:opacity-40">
                {creating ? "Capturing snapshots…" : "Create review"}
              </button>
            </form>

            <aside className="h-fit rounded-2xl border border-white/[0.06] bg-[#202226] p-5">
              <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Included material</p>
              <p className="mt-1 text-xs text-white/45">This list is the complete scope for the review.</p>
              {selectedSources.length ? (
                <ol className="mt-4 space-y-2">
                  {selectedSources.map((source, index) => (
                    <li key={`${source.type}:${index}`} className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.06] px-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-xs text-white/75">{selectedSourceLabel(source)}</span>
                        <span className="mt-1 block text-[9px] uppercase tracking-wide text-white/35">{label(source.type)}</span>
                      </span>
                      <button type="button" onClick={() => removeSelectedSource(index)} className="text-[10px] text-white/40 hover:text-[#E1B7AE]" aria-label={`Remove ${selectedSourceLabel(source)}`}>Remove</button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 rounded-lg border border-dashed border-white/[0.1] p-4 text-xs text-white/40">Choose source items or add one pasted passage.</p>
              )}
              <p className="mt-4 border-t border-white/[0.06] pt-4 text-[10px] leading-4 text-white/40">Snapshots preserve this exact review scope. Review generation never edits the original material.</p>
            </aside>
          </section>
        ) : view === "history" ? (
          <section className="mt-8 space-y-5">
            {!activeReview ? (
              <>
                <div>
                  <p className="text-[9px] uppercase tracking-[0.2em] text-accent">Past sessions</p>
                  <h2 className="mt-1 font-serif text-2xl">Review history</h2>
                </div>
                <form onSubmit={runReviewSearch} className="grid gap-2 rounded-xl border border-white/[0.06] bg-[#202226] p-3 sm:grid-cols-[1fr_180px_180px_auto]">
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reviews" className="project-input" />
                  <select value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)} className="project-input">
                    <option value="">All review states</option>
                    {["READY", "COMPLETED", "FAILED"].map((item) => <option key={item} value={item}>{label(item)}</option>)}
                  </select>
                  <select value={findingStatus} onChange={(event) => setFindingStatus(event.target.value as ImproverFindingStatus | "")} className="project-input">
                    <option value="">Any finding status</option>
                    {["OPEN", "ACCEPTED", "REJECTED", "RESOLVED"].map((item) => <option key={item} value={item}>{label(item)}</option>)}
                  </select>
                  <button className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70">Search</button>
                </form>
                {reviews.length ? (
                  <div className="space-y-2">
                    {reviews.map((review) => (
                      <button key={review.id} type="button" onClick={() => void loadReview(review.id)} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#202226] p-4 text-left hover:border-accent/25">
                        <span>
                          <span className="block text-sm text-white/80">{review.title}</span>
                          <span className="mt-1 block text-[10px] text-white/40">{dateLabel(review.createdAt)} · {review._count.sources} selected sources · {review._count.findings} findings</span>
                        </span>
                        <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[9px] uppercase tracking-wide text-white/55">{label(review.status)}</span>
                      </button>
                    ))}
                  </div>
                ) : <p className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-white/40">No reviews match these filters.</p>}
              </>
            ) : (
              <ReviewDetail
                review={activeReview}
                providerConfigured={provider?.configured ?? false}
                generating={generating}
                onGenerate={generateReview}
                onBack={() => setActiveReview(null)}
                onStatus={changeFindingStatus}
                onNote={addFindingNote}
                onManualSubmit={addManualFinding}
                manualSourceId={manualSourceId}
                setManualSourceId={setManualSourceId}
                manualDimension={manualDimension}
                setManualDimension={setManualDimension}
                manualSeverity={manualSeverity}
                setManualSeverity={setManualSeverity}
                manualTitle={manualTitle}
                setManualTitle={setManualTitle}
                manualEvidence={manualEvidence}
                setManualEvidence={setManualEvidence}
                manualExplanation={manualExplanation}
                setManualExplanation={setManualExplanation}
                manualSuggestion={manualSuggestion}
                setManualSuggestion={setManualSuggestion}
                savingManual={savingManual}
                manualError={manualError}
              />
            )}
            {detailLoading && <p className="text-center text-xs text-white/40" role="status">Loading review snapshot…</p>}
          </section>
        ) : (
          <section className="mt-8 space-y-5">
            <div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-accent">Across reviews</p>
              <h2 className="mt-1 font-serif text-2xl">Findings</h2>
            </div>
            <form onSubmit={loadFindings} className="grid gap-2 rounded-xl border border-white/[0.06] bg-[#202226] p-3 sm:grid-cols-2 lg:grid-cols-[1fr_170px_170px_200px_auto]">
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search evidence and suggestions" className="project-input" />
              <select value={findingStatus} onChange={(event) => setFindingStatus(event.target.value as ImproverFindingStatus | "")} className="project-input">
                <option value="">All statuses</option>
                {["OPEN", "ACCEPTED", "REJECTED", "RESOLVED"].map((item) => <option key={item} value={item}>{label(item)}</option>)}
              </select>
              <select value={findingSeverity} onChange={(event) => setFindingSeverity(event.target.value as ImproverSeverity | "")} className="project-input">
                <option value="">All severities</option>
                {severities.map((item) => <option key={item} value={item}>{label(item)}</option>)}
              </select>
              <select value={findingDimension} onChange={(event) => setFindingDimension(event.target.value as ImproverDimension | "")} className="project-input">
                <option value="">Dimension filter</option>
                {dimensions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <button className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70">Search</button>
            </form>
            {findings.length ? (
              <div className="space-y-3">
                {findings.map((finding) => (
                  <div key={finding.id}>
                    {finding.review && <button type="button" onClick={() => void loadReview(finding.review!.id)} className="mb-1.5 text-[10px] text-accent hover:text-[#D3B991]">{finding.review.title} ↗</button>}
                    <FindingCard finding={finding} onStatus={changeFindingStatus} onNote={addFindingNote} />
                  </div>
                ))}
              </div>
            ) : <p className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-white/40">No findings match these filters.</p>}
          </section>
        )}
      </div>
    </main>
  );
}

function ReviewDetail({
  review,
  providerConfigured,
  generating,
  onGenerate,
  onBack,
  onStatus,
  onNote,
  onManualSubmit,
  manualSourceId,
  setManualSourceId,
  manualDimension,
  setManualDimension,
  manualSeverity,
  setManualSeverity,
  manualTitle,
  setManualTitle,
  manualEvidence,
  setManualEvidence,
  manualExplanation,
  setManualExplanation,
  manualSuggestion,
  setManualSuggestion,
  savingManual,
  manualError,
}: {
  review: ImproverReview;
  providerConfigured: boolean;
  generating: boolean;
  onGenerate: () => void;
  onBack: () => void;
  onStatus: (id: string, status: ImproverFindingStatus) => void;
  onNote: (id: string, note: string) => Promise<void>;
  onManualSubmit: (event: FormEvent<HTMLFormElement>) => void;
  manualSourceId: string;
  setManualSourceId: (value: string) => void;
  manualDimension: ImproverDimension;
  setManualDimension: (value: ImproverDimension) => void;
  manualSeverity: ImproverSeverity;
  setManualSeverity: (value: ImproverSeverity) => void;
  manualTitle: string;
  setManualTitle: (value: string) => void;
  manualEvidence: string;
  setManualEvidence: (value: string) => void;
  manualExplanation: string;
  setManualExplanation: (value: string) => void;
  manualSuggestion: string;
  setManualSuggestion: (value: string) => void;
  savingManual: boolean;
  manualError: string | null;
}) {
  const [expandedSource, setExpandedSource] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="text-[10px] text-accent hover:text-[#D3B991]">← Review history</button>
          <p className="mt-3 text-[9px] uppercase tracking-[0.18em] text-accent">{label(review.status)} · {dateLabel(review.createdAt)}</p>
          <h2 className="mt-1 font-serif text-2xl">{review.title}</h2>
          <p className="mt-1 text-[10px] text-white/40">{review.sources.length} selected snapshots · {review.findings.length} findings</p>
        </div>
        {review.status !== "COMPLETED" && (
          <button
            type="button"
            onClick={onGenerate}
            disabled={!providerConfigured || generating || review.status === "GENERATING"}
            title={!providerConfigured ? "No provider is configured; manual review remains available." : undefined}
            className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {generating || review.status === "GENERATING" ? "Reviewing selected material…" : review.status === "FAILED" ? "Try AI review again" : "Generate AI review"}
          </button>
        )}
      </div>

      <section className="rounded-xl border border-white/[0.06] bg-[#202226] p-4">
        <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">Dimensions selected</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {review.dimensions.map((dimension) => <span key={dimension} className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[9px] text-white/55">{dimensions.find((item) => item.value === dimension)?.label ?? label(dimension)}</span>)}
        </div>
      </section>

      <section>
        <h3 className="font-serif text-xl">Source snapshots</h3>
        <div className="mt-3 space-y-2">
          {review.sources.map((source) => (
            <article key={source.id} className="rounded-xl border border-white/[0.06] bg-[#202226]">
              <button type="button" aria-expanded={expandedSource === source.id} onClick={() => setExpandedSource((current) => current === source.id ? null : source.id)} className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left">
                <span>
                  <span className="block text-xs text-white/75">{source.title}</span>
                  <span className="mt-1 block text-[9px] uppercase tracking-wide text-white/40">{label(source.sourceType)} · sha256 {source.contentHash.slice(0, 12)}</span>
                </span>
                <span className="text-[10px] text-accent">{expandedSource === source.id ? "Hide snapshot" : "View snapshot"}</span>
              </button>
              {expandedSource === source.id && (
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap border-t border-white/[0.06] p-4 text-[11px] leading-5 text-white/60">{source.contentSnapshot}</pre>
              )}
            </article>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">Review output</p>
            <h3 className="mt-1 font-serif text-xl">Findings and evidence</h3>
          </div>
          <span className="text-[10px] text-white/40">{review.findings.length} total</span>
        </div>
        {review.findings.length ? (
          <div className="mt-3 space-y-3">
            {review.findings.map((finding) => <FindingCard key={finding.id} finding={finding} onStatus={onStatus} onNote={onNote} />)}
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-white/[0.1] p-6 text-center text-xs text-white/45">
            {review.status === "COMPLETED" ? "The provider returned no findings for this review." : "No findings yet. Generate an AI review when available, or record a manual finding below."}
          </p>
        )}
      </section>

      <form onSubmit={onManualSubmit} className="space-y-3 rounded-xl border border-accent/15 bg-[#202226] p-4 sm:p-5">
        <div>
          <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Manual review</p>
          <h3 className="mt-1 font-serif text-lg">Add your own finding</h3>
          <p className="mt-1 text-[10px] text-white/40">Evidence must be an exact excerpt from the selected snapshot.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <select required value={manualSourceId} onChange={(event) => setManualSourceId(event.target.value)} className="project-input">
            {review.sources.map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}
          </select>
          <select value={manualDimension} onChange={(event) => setManualDimension(event.target.value as ImproverDimension)} className="project-input">
            {review.dimensions.map((dimension) => <option key={dimension} value={dimension}>{dimensions.find((item) => item.value === dimension)?.label ?? label(dimension)}</option>)}
          </select>
          <select value={manualSeverity} onChange={(event) => setManualSeverity(event.target.value as ImproverSeverity)} className="project-input">
            {severities.map((severity) => <option key={severity} value={severity}>{label(severity)}</option>)}
          </select>
        </div>
        <input required value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} maxLength={200} className="project-input" placeholder="Finding title" />
        <textarea required value={manualEvidence} onChange={(event) => setManualEvidence(event.target.value)} rows={2} maxLength={10_000} className="project-input resize-y" placeholder="Exact source excerpt" />
        <textarea required value={manualExplanation} onChange={(event) => setManualExplanation(event.target.value)} rows={2} maxLength={10_000} className="project-input resize-y" placeholder="Explain the problem" />
        <textarea required value={manualSuggestion} onChange={(event) => setManualSuggestion(event.target.value)} rows={2} maxLength={10_000} className="project-input resize-y" placeholder="Suggest a specific improvement" />
        {manualError && <p className="text-xs text-[#E1B7AE]" role="alert">{manualError}</p>}
        <button disabled={savingManual || !manualSourceId} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/70 disabled:opacity-40">{savingManual ? "Saving finding…" : "Save manual finding"}</button>
      </form>
    </div>
  );
}
