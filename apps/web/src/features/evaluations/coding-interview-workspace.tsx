"use client";

import { useEffect, useState, type FormEvent } from "react";
import { evaluationsApi } from "./evaluations-api";
import type { InterviewCategory, InterviewQuestion, InterviewSession } from "./types";

const categories: Array<{ value: InterviewCategory; label: string }> = [
  { value: "DATA_STRUCTURES_ALGORITHMS", label: "Data Structures and Algorithms" },
  { value: "PYTHON", label: "Python" },
  { value: "C_SHARP", label: "C#" },
  { value: "MACHINE_LEARNING", label: "Machine Learning" },
  { value: "DEEP_LEARNING", label: "Deep Learning" },
  { value: "COMPUTER_VISION", label: "Computer Vision" },
  { value: "NLP", label: "NLP" },
  { value: "RAG_LLM", label: "RAG and LLM applications" },
  { value: "SYSTEM_DESIGN", label: "System Design" },
];

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-white/[0.07] bg-[#1D1F23] ${className}`}>{children}</section>;
}

export function CodingInterviewWorkspace() {
  const [tab, setTab] = useState<"library" | "session" | "history">("library");
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [sessions, setSessions] = useState<Array<{ id: string; title: string; status: string; difficulty: string; durationMinutes: number; startedAt: string; submittedAt: string | null; score: number | null; totalScore: number }>>([]);
  const [topics, setTopics] = useState<Array<{ topic: string; averageScore: number; latestScore: number; evaluationCount: number }>>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<InterviewCategory | "">("");
  const [difficulty, setDifficulty] = useState<"" | "EASY" | "MEDIUM" | "HARD">("");
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<InterviewQuestion | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState("");

  async function loadQuestions() {
    try {
      const result = await evaluationsApi.listInterviewQuestions({
        page: 1,
        limit: 100,
        q: q || undefined,
        category: category || undefined,
        difficulty: difficulty || undefined,
        archived: showArchived,
      });
      setQuestions(result.questions);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load interview questions.");
    }
  }

  useEffect(() => {
    void evaluationsApi
      .listInterviewQuestions({
        page: 1,
        limit: 100,
        q: q || undefined,
        category: category || undefined,
        difficulty: difficulty || undefined,
        archived: showArchived,
      })
      .then((result) => setQuestions(result.questions))
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load interview questions."));
  }, [q, category, difficulty, showArchived]);
  useEffect(() => {
    if (tab !== "history") return;
    void Promise.all([
      evaluationsApi.listInterviewSessions(),
      evaluationsApi.getInterviewTopicProgress(),
    ])
      .then(([history, progress]) => {
        setSessions(history.sessions);
        setTopics(progress.topics);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load interview history."));
  }, [tab]);

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      title: String(form.get("title") ?? ""),
      description: String(form.get("description") ?? ""),
      category: String(form.get("category") ?? "DATA_STRUCTURES_ALGORITHMS"),
      topic: String(form.get("topic") ?? ""),
      difficulty: String(form.get("difficulty") ?? "MEDIUM"),
      constraints: String(form.get("constraints") ?? ""),
      examples: [],
      inputDescription: String(form.get("inputDescription") ?? ""),
      outputDescription: String(form.get("outputDescription") ?? ""),
      starterCode: String(form.get("starterCode") ?? ""),
      language: String(form.get("language") ?? "typescript"),
      expectedConcepts: String(form.get("expectedConcepts") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
      rubric: [],
      referenceSolution: String(form.get("referenceSolution") ?? ""),
    };
    try {
      if (editing) await evaluationsApi.updateInterviewQuestion(editing.id, input);
      else await evaluationsApi.createInterviewQuestion(input);
      setEditing(null);
      setShowEditor(false);
      await loadQuestions();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the question.");
    }
  }

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!selected.length) {
      setError("Select at least one interview question.");
      return;
    }
    try {
      const result = await evaluationsApi.createInterviewSession({
        title: String(form.get("title") ?? "Coding interview"),
        difficulty: String(form.get("difficulty") ?? "MEDIUM") as "EASY" | "MEDIUM" | "HARD",
        durationMinutes: Number(form.get("durationMinutes") ?? 60),
        questionIds: selected,
      });
      setSession(result.session);
      setActiveQuestionId(result.session.submissions[0]?.questionId ?? null);
      setTab("session");
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the session.");
    }
  }

  async function saveSubmission(questionId: string) {
    if (!session) return;
    const submission = session.submissions.find((item) => item.questionId === questionId);
    if (!submission) return;
    setSavedFeedback("Saving...");
    try {
      await evaluationsApi.saveInterviewSubmission(session.id, {
        questionId,
        explanation: submission.explanation,
        approach: submission.approach,
        code: submission.code,
        language: submission.language,
        timeComplexity: submission.timeComplexity,
        spaceComplexity: submission.spaceComplexity,
        systemDesignNotes: submission.systemDesignNotes,
        testCases: submission.testCases,
        externalResults: submission.externalResults,
        selfAssessment: submission.selfAssessment,
      });
      setSavedFeedback("Saved");
    } catch (caught) {
      setSavedFeedback(caught instanceof Error ? caught.message : "Save failed");
    }
  }

  function updateSubmission(questionId: string, field: string, value: unknown) {
    setSession((current) => current ? {
      ...current,
      submissions: current.submissions.map((item) => item.questionId === questionId ? { ...item, [field]: value } : item),
    } : current);
  }

  async function submitSession() {
    if (!session) return;
    if (!window.confirm("Submit this interview? Reference solutions and session results will be unlocked.")) return;
    try {
      const result = await evaluationsApi.submitInterviewSession(session.id, {
        selfEvaluation: session.submissions.map((submission) => {
          const snapshot = submission.questionSnapshot as { rubric?: Array<{ name: string; maxScore: number }> };
          return {
            questionId: submission.questionId,
            criterionScores: (snapshot.rubric ?? []).map((criterion) => ({ name: criterion.name, score: 0, feedback: "" })),
            feedback: submission.feedback,
            improvementNotes: submission.improvementNotes,
          };
        }),
      });
      setSession(result.session);
      setSavedFeedback("Submitted");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit the session.");
    }
  }

  const activeSubmission = session?.submissions.find((item) => item.questionId === activeQuestionId);
  const activeSnapshot = activeSubmission?.questionSnapshot as Record<string, unknown> | undefined;

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["library", "session", "history"] as const).map((item) => (
          <button key={item} type="button" onClick={() => setTab(item)} className={`rounded-lg border px-3 py-2 text-xs ${tab === item ? "border-accent/40 bg-accent/[0.08] text-[#D8C6A7]" : "border-white/10 text-white/55"}`}>
            {item === "library" ? "Question library" : item === "session" ? "Interview workspace" : "History and progress"}
          </button>
        ))}
      </div>
      {error && <Panel className="px-4 py-3 text-xs text-[#E1B7AE]">{error}</Panel>}

      {tab === "library" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Panel className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Reusable question library</p>
                <h2 className="mt-1 font-serif text-2xl">Coding interviews</h2>
              </div>
              <button type="button" onClick={() => { setEditing(null); setShowEditor(true); }} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A]">New question</button>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_120px]">
              <input value={q} onChange={(event) => setQ(event.target.value)} className="project-input text-xs" placeholder="Search title, topic, or description" />
              <select value={category} onChange={(event) => setCategory(event.target.value as InterviewCategory | "")} className="project-input text-xs">
                <option value="">All categories</option>
                {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as "" | "EASY" | "MEDIUM" | "HARD")} className="project-input text-xs">
                <option value="">All levels</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
              </select>
            </div>
            <label className="mt-3 flex items-center gap-2 text-[10px] text-white/45"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />Show archived</label>
            <div className="mt-4 space-y-2">
              {questions.map((question) => (
                <article key={question.id} className="rounded-lg border border-white/[0.07] bg-black/[0.08] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-medium">{question.title}</h3>
                      <p className="mt-1 text-[10px] text-white/45">{categories.find((item) => item.value === question.category)?.label} · {question.topic} · {question.difficulty.toLowerCase()}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={Boolean(question.archivedAt)} onClick={() => { setEditing(question); setShowEditor(true); }} className="text-[10px] text-accent disabled:opacity-30">Edit</button>
                      <button type="button" onClick={() => void evaluationsApi.archiveInterviewQuestion(question.id, !question.archivedAt).then(loadQuestions)} className="text-[10px] text-white/50">
                        {question.archivedAt ? "Restore" : "Archive"}
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-5 text-white/55">{question.description}</p>
                </article>
              ))}
              {!questions.length && <p className="py-10 text-center text-xs text-white/40">No interview questions match these filters.</p>}
            </div>
          </Panel>
          <Panel className="h-fit p-4">
            <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Session setup</p>
            <form onSubmit={(event) => void createSession(event)} className="mt-3 space-y-3">
              <label className="block text-xs text-white/60">Title<input name="title" required defaultValue="Mock coding interview" className="project-input mt-1.5" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-white/60">Difficulty<select name="difficulty" className="project-input mt-1.5"><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label>
                <label className="block text-xs text-white/60">Minutes<input name="durationMinutes" type="number" min="1" max="1440" defaultValue="60" className="project-input mt-1.5" /></label>
              </div>
              <p className="text-[10px] text-white/40">{selected.length} question(s) selected</p>
              <button className="w-full rounded-lg bg-accent px-3 py-2.5 text-xs font-medium text-[#1B1B1A]">Start session</button>
            </form>
            <div className="mt-4 max-h-[360px] space-y-1 overflow-y-auto">
              {questions.filter((question) => !question.archivedAt).map((question) => (
                <label key={question.id} className="flex items-start gap-2 rounded-md px-2 py-2 text-[11px] text-white/65 hover:bg-white/[0.03]">
                  <input type="checkbox" checked={selected.includes(question.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, question.id] : current.filter((id) => id !== question.id))} />
                  <span>{question.title}</span>
                </label>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === "session" && (
        session ? (
          <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            <Panel className="h-fit p-3">
              <p className="px-2 text-[9px] uppercase tracking-[0.18em] text-accent">Questions</p>
              {session.submissions.map((submission, index) => (
                <button key={submission.id} type="button" onClick={() => setActiveQuestionId(submission.questionId)} className={`mt-1 w-full rounded-md px-2 py-2 text-left text-[11px] ${activeQuestionId === submission.questionId ? "bg-accent/[0.08] text-[#D8C6A7]" : "text-white/55"}`}>
                  {index + 1}. {(submission.questionSnapshot.title as string) ?? "Question"}
                </button>
              ))}
            </Panel>
            {activeSubmission && (
              <Panel className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.18em] text-accent">{String(activeSnapshot?.category ?? "").replaceAll("_", " ").toLowerCase()}
                    </p>
                    <h2 className="mt-1 font-serif text-2xl">{String(activeSnapshot?.title ?? "")}</h2>
                  </div>
                  <div className="text-right text-[10px] text-white/45"><p>{session.status.toLowerCase().replaceAll("_", " ")}</p>{savedFeedback && <p>{savedFeedback}</p>}</div>
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-white/75">{String(activeSnapshot?.description ?? "")}</p>
                {Boolean(activeSnapshot?.constraints) && <p className="mt-3 text-xs leading-5 text-white/45"><strong className="text-white/65">Constraints:</strong> {String(activeSnapshot?.constraints)}</p>}
                {session.status === "SUBMITTED" && Boolean(activeSnapshot?.referenceSolution) && (
                  <div className="mt-4 rounded-lg border border-accent/20 bg-accent/[0.04] p-3"><p className="text-[9px] uppercase tracking-[0.18em] text-accent">Reference solution</p><pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs text-white/70">{String(activeSnapshot?.referenceSolution)}</pre></div>
                )}
                <div className="mt-5 grid gap-3 md:grid-cols-2">
                  <label className="text-xs text-white/60">Approach<textarea rows={4} disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.approach} onChange={(event) => updateSubmission(activeSubmission.questionId, "approach", event.target.value)} className="project-input mt-1.5 resize-y" /></label>
                  <label className="text-xs text-white/60">Explanation<textarea rows={4} disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.explanation} onChange={(event) => updateSubmission(activeSubmission.questionId, "explanation", event.target.value)} className="project-input mt-1.5 resize-y" /></label>
                  <label className="text-xs text-white/60 md:col-span-2">Code
                    <div className="mt-1.5 flex gap-2">
                      <select disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.language} onChange={(event) => updateSubmission(activeSubmission.questionId, "language", event.target.value)} className="project-input w-40">
                        <option value="typescript">TypeScript</option><option value="python">Python</option><option value="csharp">C#</option><option value="javascript">JavaScript</option>
                      </select>
                      <input disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.timeComplexity} onChange={(event) => updateSubmission(activeSubmission.questionId, "timeComplexity", event.target.value)} className="project-input" placeholder="Time complexity" />
                      <input disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.spaceComplexity} onChange={(event) => updateSubmission(activeSubmission.questionId, "spaceComplexity", event.target.value)} className="project-input" placeholder="Space complexity" />
                    </div>
                    <textarea rows={14} disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.code} onChange={(event) => updateSubmission(activeSubmission.questionId, "code", event.target.value)} className="project-input mt-2 resize-y font-mono text-xs" />
                  </label>
                  <label className="text-xs text-white/60 md:col-span-2">System-design decisions<textarea rows={3} disabled={session.status !== "IN_PROGRESS"} value={activeSubmission.systemDesignNotes} onChange={(event) => updateSubmission(activeSubmission.questionId, "systemDesignNotes", event.target.value)} className="project-input mt-1.5 resize-y" /></label>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {session.status === "IN_PROGRESS" && <>
                    <button type="button" onClick={() => void saveSubmission(activeSubmission.questionId)} className="rounded-lg border border-accent/30 px-3 py-2 text-xs text-[#D8C6A7]">Save submission</button>
                    <button type="button" onClick={() => void submitSession()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A]">Submit session</button>
                  </>}
                  {session.status === "SUBMITTED" && activeSubmission.score != null && <p className="text-xs text-accent">Session score: {session.score?.toFixed(1)} / {session.totalScore}</p>}
                </div>
              </Panel>
            )}
          </div>
        ) : <Panel className="flex min-h-[300px] items-center justify-center text-xs text-white/40">Create or resume an interview session from the setup panel.</Panel>
      )}

      {tab === "history" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Panel className="p-5">
            <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Interview history</p>
            <div className="mt-3 space-y-2">
              {sessions.map((item) => (
                <button key={item.id} type="button" onClick={() => void evaluationsApi.getInterviewSession(item.id).then((result) => { setSession(result.session); setActiveQuestionId(result.session.submissions[0]?.questionId ?? null); setTab("session"); })} className="w-full rounded-lg border border-white/[0.07] p-3 text-left hover:border-accent/20">
                  <div className="flex justify-between gap-3"><p className="text-sm">{item.title}</p><p className="text-[10px] text-white/45">{item.status.toLowerCase()}</p></div>
                  <p className="mt-1 text-[10px] text-white/40">{item.difficulty.toLowerCase()} · {item.durationMinutes} min · {item.score == null ? "not scored" : `${item.score.toFixed(1)} / ${item.totalScore}`}</p>
                </button>
              ))}
              {!sessions.length && <p className="py-8 text-center text-xs text-white/40">No interview sessions yet.</p>}
            </div>
          </Panel>
          <Panel className="p-4">
            <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Topic performance</p>
            <div className="mt-3 space-y-3">
              {topics.map((topic) => <div key={topic.topic} className="rounded-md border border-white/[0.06] p-2.5"><p className="text-xs">{topic.topic}</p><p className="mt-1 text-[10px] text-white/45">Average {topic.averageScore.toFixed(1)} · Latest {topic.latestScore.toFixed(1)} · {topic.evaluationCount} evaluation(s)</p></div>)}
              {!topics.length && <p className="text-xs text-white/40">Completed evaluations will appear here.</p>}
            </div>
          </Panel>
        </div>
      )}

      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Panel className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-5">
            <form onSubmit={(event) => void saveQuestion(event)} className="space-y-3">
              <div className="flex items-center justify-between"><h2 className="font-serif text-2xl">{editing ? "Edit interview question" : "New interview question"}</h2><button type="button" onClick={() => { setShowEditor(false); setEditing(null); }} className="text-xs text-white/50">Close</button></div>
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-white/60">Title<input name="title" required maxLength={200} defaultValue={editing?.title ?? ""} className="project-input mt-1.5" /></label><label className="text-xs text-white/60">Topic<input name="topic" required maxLength={160} defaultValue={editing?.topic ?? ""} className="project-input mt-1.5" /></label></div>
              <label className="block text-xs text-white/60">Problem description<textarea name="description" required rows={5} defaultValue={editing?.description ?? ""} className="project-input mt-1.5 resize-y" /></label>
              <div className="grid gap-3 sm:grid-cols-3"><label className="text-xs text-white/60">Category<select name="category" defaultValue={editing?.category ?? "DATA_STRUCTURES_ALGORITHMS"} className="project-input mt-1.5">{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="text-xs text-white/60">Difficulty<select name="difficulty" defaultValue={editing?.difficulty ?? "MEDIUM"} className="project-input mt-1.5"><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label><label className="text-xs text-white/60">Language<input name="language" maxLength={40} defaultValue={editing?.language ?? "typescript"} className="project-input mt-1.5" /></label></div>
              <label className="block text-xs text-white/60">Constraints<textarea name="constraints" rows={3} defaultValue={editing?.constraints ?? ""} className="project-input mt-1.5 resize-y" /></label>
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-white/60">Input description<textarea name="inputDescription" rows={3} defaultValue={editing?.inputDescription ?? ""} className="project-input mt-1.5 resize-y" /></label><label className="text-xs text-white/60">Output description<textarea name="outputDescription" rows={3} defaultValue={editing?.outputDescription ?? ""} className="project-input mt-1.5 resize-y" /></label></div>
              <label className="block text-xs text-white/60">Starter code<textarea name="starterCode" rows={5} defaultValue={editing?.starterCode ?? ""} className="project-input mt-1.5 resize-y font-mono text-xs" /></label>
              <label className="block text-xs text-white/60">Expected concepts (comma separated)<input name="expectedConcepts" defaultValue={editing?.expectedConcepts.join(", ") ?? ""} className="project-input mt-1.5" /></label>
              <label className="block text-xs text-white/60">Reference solution (hidden before submission)<textarea name="referenceSolution" rows={6} defaultValue={editing?.referenceSolution ?? ""} className="project-input mt-1.5 resize-y font-mono text-xs" /></label>
              <button className="rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-[#1B1B1A]">{editing ? "Save changes" : "Create question"}</button>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
