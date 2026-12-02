"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useSession } from "@/features/auth/session-provider";
import { ApiError } from "@/lib/api-client";
import { habitApi, type HabitInput } from "./habit-api";
import {
  completionFeedback,
  partitionQuests,
} from "./habit-interactions";
import { getCharacterTheme } from "./character-theme";
import { CharacterHero } from "./character-hero";
import type {
  Habit,
  HabitCategory,
  HabitHistory,
  HabitProgression,
  TodayQuests,
} from "./types";

type Panel = "training" | "habits" | "progression" | "history";

const panels: { id: Panel; label: string; index: string }[] = [
  { id: "training", label: "Training", index: "01" },
  { id: "habits", label: "Habit library", index: "02" },
  { id: "progression", label: "Progression", index: "03" },
  { id: "history", label: "History", index: "04" },
];

const categoryLabels: Record<HabitCategory, string> = {
  DISCIPLINE: "Discipline",
  FOCUS: "Focus",
  LEARNING: "Learning",
  WELLNESS: "Wellness",
  FITNESS: "Fitness",
  ORGANIZATION: "Organization",
};

const weekDays = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

function getTimeZone(): string {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!timeZone) throw new Error("Your browser did not provide a time zone.");
  return timeZone;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "HABIT_HAS_HISTORY") {
      return "This habit has history and cannot be deleted. Archive it instead.";
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "The training service could not be reached. Please try again.";
}

function formatDay(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

function formatDateTime(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function scheduleLabel(habit: Pick<Habit, "scheduleType" | "weekdays">): string {
  if (habit.scheduleType === "DAILY") return "Every day";
  return weekDays
    .filter((day) => habit.weekdays.includes(day.value))
    .map((day) => day.label)
    .join(" · ");
}

function fetchHabitSnapshot(
  range: "week" | "month",
  habitId: string | undefined,
  signal?: AbortSignal,
) {
  return Promise.resolve().then(() => {
    const timeZone = getTimeZone();
    return Promise.all([
      habitApi.list(false, signal),
      habitApi.list(true, signal),
      habitApi.today(timeZone, signal),
      habitApi.progression(timeZone, signal),
      habitApi.history(range, timeZone, habitId, signal),
    ]);
  });
}

function xpLabel(amount: number): string {
  return `${amount > 0 ? "+" : ""}${amount} XP`;
}

function HabitForm({
  initial,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: Habit | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (input: HabitInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState<HabitCategory>(
    initial?.category ?? "DISCIPLINE",
  );
  const [scheduleType, setScheduleType] = useState<"DAILY" | "WEEKDAYS">(
    initial?.scheduleType ?? "DAILY",
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    initial?.weekdays ?? [],
  );
  const [xpReward, setXpReward] = useState(initial?.xpReward ?? 20);

  function toggleWeekday(value: number) {
    setWeekdays((current) =>
      current.includes(value)
        ? current.filter((day) => day !== value)
        : [...current, value].sort((left, right) => left - right),
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSubmit({
      name,
      description,
      category,
      scheduleType,
      weekdays: scheduleType === "DAILY" ? [] : weekdays,
      xpReward,
    });
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-[color:var(--character-accent-border)] bg-[#111a29] p-5 sm:p-6"
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
            Habit profile
          </p>
          <h3 className="mt-1 font-serif text-2xl text-[#EAE5DB]">
            {initial ? "Refine the practice" : "Set a new standard"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-2 text-xs text-white/55 hover:bg-white/[0.05] hover:text-white"
        >
          Close
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs text-white/60 sm:col-span-2">
          Habit name
          <input
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-[#0c1421] px-3 text-sm text-white outline-none focus:border-[var(--character-accent)]"
            placeholder="Read for thirty minutes"
          />
        </label>
        <label className="text-xs text-white/60 sm:col-span-2">
          Description <span className="text-white/35">· optional</span>
          <textarea
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-[#0c1421] px-3 py-2.5 text-sm text-white outline-none focus:border-[var(--character-accent)]"
            placeholder="What does showing up look like?"
          />
        </label>
        <label className="text-xs text-white/60">
          Training category
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as HabitCategory)
            }
            className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-[#0c1421] px-3 text-sm text-white outline-none focus:border-[var(--character-accent)]"
          >
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-white/60">
          XP reward · 1–100
          <input
            type="number"
            min={1}
            max={100}
            step={1}
            required
            value={xpReward}
            onChange={(event) => setXpReward(Number(event.target.value))}
            className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-[#0c1421] px-3 text-sm text-white outline-none focus:border-[var(--character-accent)]"
          />
        </label>
        <fieldset className="sm:col-span-2">
          <legend className="text-xs text-white/60">Schedule</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["DAILY", "WEEKDAYS"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scheduleType === value}
                onClick={() => {
                  setScheduleType(value);
                  if (value === "DAILY") setWeekdays([]);
                }}
                className={`rounded-lg px-3 py-2 text-xs transition ${
                  scheduleType === value
                    ? "bg-[var(--character-accent-soft)] text-[var(--character-accent-strong)] ring-1 ring-[color:var(--character-accent-border)]"
                    : "bg-white/[0.04] text-white/55 hover:text-white"
                }`}
              >
                {value === "DAILY" ? "Every day" : "Selected weekdays"}
              </button>
            ))}
          </div>
          {scheduleType === "WEEKDAYS" && (
            <div className="mt-3 flex flex-wrap gap-2">
              {weekDays.map((day) => (
                <label
                  key={day.value}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                    weekdays.includes(day.value)
                      ? "border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] text-[var(--character-accent-strong)]"
                      : "border-white/10 text-white/55"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={weekdays.includes(day.value)}
                    onChange={() => toggleWeekday(day.value)}
                    className="accent-[var(--character-accent)]"
                  />
                  {day.label}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-4 py-2.5 text-xs text-white/55 hover:text-white"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || (scheduleType === "WEEKDAYS" && weekdays.length === 0)}
          className="rounded-lg bg-[var(--character-accent)] px-4 py-2.5 text-xs font-semibold text-[#07101b] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Saving…" : initial ? "Save changes" : "Create habit"}
        </button>
      </div>
    </form>
  );
}

function ProgressBar({
  value,
  max,
  color = "bg-[var(--character-accent)]",
}: {
  value: number;
  max: number;
  color?: string;
}) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${color}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function XpList({ entries }: { entries: HabitProgression["recentXp"] }) {
  if (entries.length === 0) {
    return (
      <p className="py-5 text-sm text-white/45">
        XP records will appear after your first completed quest.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-white/[0.06]">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex items-center justify-between gap-4 py-3"
        >
          <div className="min-w-0">
            <p className="truncate text-sm text-[#EAE5DB]">
              {entry.habit.name}
            </p>
            <p className="mt-1 text-[11px] text-white/40">
              {entry.kind === "COMPLETION_REVERSAL"
                ? "Completion corrected"
                : categoryLabels[entry.category]}{" "}
              · {formatDateTime(entry.createdAt)}
            </p>
          </div>
          <span
            className={`shrink-0 text-sm font-medium ${
              entry.amount < 0
                ? "text-white/45"
                : "text-[var(--character-accent-strong)]"
            }`}
          >
            {xpLabel(entry.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function HabitWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout } = useSession();
  const [panel, setPanel] = useState<Panel>("training");
  const [habits, setHabits] = useState<Habit[]>([]);
  const [archivedHabits, setArchivedHabits] = useState<Habit[]>([]);
  const [today, setToday] = useState<TodayQuests | null>(null);
  const [progression, setProgression] = useState<HabitProgression | null>(null);
  const [history, setHistory] = useState<HabitHistory | null>(null);
  const [historyRange, setHistoryRange] = useState<"week" | "month">("week");
  const [historyHabitId, setHistoryHabitId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null | undefined>(
    undefined,
  );
  const [pendingQuestId, setPendingQuestId] = useState<string | null>(null);

  const applySnapshot = useCallback(
    ([
      activeResult,
      archivedResult,
      todayResult,
      progressionResult,
      historyResult,
    ]: Awaited<ReturnType<typeof fetchHabitSnapshot>>) => {
      setHabits(activeResult.habits);
      setArchivedHabits(archivedResult.habits);
      setToday(todayResult);
      setProgression(progressionResult);
      setHistory(historyResult);
    },
    [],
  );

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const snapshot = await fetchHabitSnapshot(
          historyRange,
          historyHabitId || undefined,
          signal,
        );
        if (signal?.aborted) return;
        setError(null);
        applySnapshot(snapshot);
      } catch (loadError) {
        if (signal?.aborted) return;
        setError(getErrorMessage(loadError));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [applySnapshot, historyHabitId, historyRange],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchHabitSnapshot(
      historyRange,
      historyHabitId || undefined,
      controller.signal,
    )
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        setError(null);
        applySnapshot(snapshot);
      })
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(loadError));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [applySnapshot, historyHabitId, historyRange, refreshKey]);

  const { incomplete: completeQuests, completed: completedQuests } = useMemo(
    () => partitionQuests(today?.quests ?? []),
    [today],
  );
  const currentHabits = showArchived ? archivedHabits : habits;
  const maxAttributeXp = Math.max(
    0,
    ...(progression?.attributes.map((attribute) => attribute.xp) ?? []),
  );
  const characterTheme = getCharacterTheme(
    progression?.character.archetype ?? null,
    progression?.character.condition ?? "INSUFFICIENT_DATA",
  );

  async function runMutation(
    action: () => Promise<void>,
    message?: string,
  ) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await action();
      if (message) setFeedback(message);
      await loadData();
    } catch (mutationError) {
      setError(getErrorMessage(mutationError));
    } finally {
      setBusy(false);
    }
  }

  async function saveHabit(input: HabitInput) {
    await runMutation(async () => {
      if (editingHabit) {
        await habitApi.update(editingHabit.id, input);
      } else {
        await habitApi.create(input);
      }
      setEditingHabit(undefined);
    }, editingHabit ? "Habit updated." : "Habit added to your training.");
  }

  async function toggleCompletion(habitId: string, completed: boolean) {
    setPendingQuestId(habitId);
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await habitApi.setCompletion(
        habitId,
        completed,
        getTimeZone(),
      );
      setFeedback(completionFeedback(result, completed));
      await loadData();
    } catch (mutationError) {
      setError(getErrorMessage(mutationError));
    } finally {
      setPendingQuestId(null);
      setBusy(false);
    }
  }

  function deleteHabit(habit: Habit) {
    if (
      window.confirm(
        `Delete "${habit.name}"? Habits with completion history must be archived.`,
      )
    ) {
      void runMutation(
        () => habitApi.delete(habit.id),
        "Habit deleted.",
      );
    }
  }

  async function signOut() {
    try {
      await logout();
      router.replace("/login");
    } catch {
      setError("Sign out could not be completed. Please try again.");
    }
  }

  function retry() {
    setLoading(true);
    setRefreshKey((current) => current + 1);
  }

  function changeHistoryRange(range: "week" | "month") {
    setLoading(true);
    setHistoryRange(range);
  }

  function changeHistoryHabit(habitId: string) {
    setLoading(true);
    setHistoryHabitId(habitId);
  }

  const pageTitle =
    panels.find((item) => item.id === panel)?.label ?? "Training";

  return (
    <div
      className="min-h-screen bg-[#080e18] text-[#EAE5DB]"
      style={characterTheme.cssVariables}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 76% 0%, color-mix(in srgb, var(--character-aura) 15%, transparent), transparent 38%)",
        }}
      />
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[252px] flex-col border-r border-white/[0.06] bg-[#0b111c]/95 px-5 py-7 backdrop-blur lg:flex">
        <Link href="/" className="mb-12 flex items-center gap-3 px-2">
          <span className="flex size-9 items-center justify-center rounded-full border border-[color:var(--character-accent-border)] font-serif text-xl text-[var(--character-accent-strong)]">
            a
          </span>
          <span>
            <span className="block text-[13px] font-medium tracking-[0.14em]">
              AFTER HOURS
            </span>
            <span className="mt-1 block text-[9px] uppercase tracking-[0.24em] text-white/35">
              Training ground
            </span>
          </span>
        </Link>
        <p className="mb-3 px-3 text-[9px] uppercase tracking-[0.24em] text-white/35">
          Personal training
        </p>
        <nav aria-label="Habit Tracker sections" className="flex flex-col gap-1">
          {panels.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPanel(item.id)}
              aria-current={panel === item.id ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-3 text-left text-[13px] transition ${
                panel === item.id
                  ? "bg-[var(--character-accent-soft)] text-[var(--character-accent-strong)]"
                  : "text-white/55 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <span className="font-mono text-[10px] text-[var(--character-accent)]">
                {item.index}
              </span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/[0.07] pt-5">
          <p className="truncate px-2 text-xs text-white/70">{userEmail}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-3 w-full rounded-lg px-3 py-2 text-left text-xs text-white/40 hover:bg-white/[0.04] hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="relative min-h-screen lg:ml-[252px]">
        <div className="mx-auto max-w-[1480px] px-4 pb-14 sm:px-7 lg:px-11">
          <header className="flex min-h-[82px] items-center justify-between gap-3 border-b border-white/[0.07]">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[color:var(--character-accent-border)] font-serif text-lg text-[var(--character-accent-strong)] lg:hidden">
                a
              </span>
              <div>
                <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--character-accent)]">
                  After Hours · Habit Tracker
                </p>
                <h1 className="mt-1 text-sm font-medium">{pageTitle}</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={retry}
              aria-label="Refresh training data"
              className="rounded-lg border border-white/10 px-3 py-2 text-[11px] text-white/55 hover:border-[color:var(--character-accent-border)] hover:text-white"
            >
              Refresh
            </button>
          </header>

          <nav
            aria-label="Habit Tracker sections"
            className="grid grid-cols-4 gap-1 border-b border-white/[0.07] py-2 lg:hidden"
          >
            {panels.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPanel(item.id)}
                aria-current={panel === item.id ? "page" : undefined}
                className={`rounded-lg px-1 py-2.5 text-[10px] ${
                  panel === item.id
                    ? "bg-[var(--character-accent-soft)] text-[var(--character-accent-strong)]"
                    : "text-white/45"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <section className="flex flex-col justify-between gap-5 py-8 sm:flex-row sm:items-end sm:py-10">
            <div>
              <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--character-accent)]">
                {today ? formatDay(today.date) : "Daily training"}
              </p>
              <h2 className="mt-2 font-serif text-3xl font-normal tracking-[-0.03em] sm:text-[40px]">
                Earn your next level<span className="text-[var(--character-accent)]">.</span>
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-white/45">
                Progress is recorded one deliberate rep at a time.
              </p>
            </div>
            {progression && (
              <div className="flex items-center gap-3 rounded-xl border border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] px-4 py-3">
                <span className="flex size-10 items-center justify-center rounded-full border border-[color:var(--character-accent-border)] font-mono text-sm text-[var(--character-accent-strong)]">
                  {progression.level}
                </span>
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">
                    Current level
                  </p>
                  <p className="mt-1 text-sm font-medium text-white">
                    {progression.totalXp.toLocaleString()} total XP
                  </p>
                </div>
              </div>
            )}
          </section>

          {error && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300/20 bg-red-300/[0.06] px-4 py-3"
            >
              <p className="text-sm text-red-100/85">{error}</p>
              <button
                type="button"
                onClick={retry}
                className="rounded-lg border border-red-100/20 px-3 py-2 text-xs text-red-100 hover:bg-red-100/[0.06]"
              >
                Retry
              </button>
            </div>
          )}
          {feedback && (
            <p
              role="status"
              className="mb-5 rounded-xl border border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] px-4 py-3 text-sm text-[var(--character-accent-strong)]"
            >
              {feedback}
            </p>
          )}

          {loading && !today ? (
            <div
              className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-14 text-center text-sm text-white/45"
              role="status"
            >
              Loading your training record…
            </div>
          ) : error && !today ? (
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-14 text-center">
              <p className="text-sm text-white/55">
                Your training data is not available yet.
              </p>
              <button
                type="button"
                onClick={retry}
                className="mt-4 rounded-lg bg-[var(--character-accent)] px-4 py-2 text-xs font-semibold text-[#07101b]"
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              {panel === "training" && today && progression && (
                <div className="space-y-6">
                  <CharacterHero progression={progression} />
                  <TrainingPanel
                    habits={habits}
                    today={today}
                    progression={progression}
                    completeQuests={completeQuests}
                    completedQuests={completedQuests}
                    pendingQuestId={pendingQuestId}
                    onCreate={() => {
                      setPanel("habits");
                      setEditingHabit(null);
                    }}
                    onToggle={(id, completed) =>
                      void toggleCompletion(id, completed)
                    }
                  />
                </div>
              )}
              {panel === "habits" && (
                <section className="space-y-5">
                  {editingHabit !== undefined ? (
                    <HabitForm
                      key={editingHabit?.id ?? "new-habit"}
                      initial={editingHabit}
                      busy={busy}
                      onCancel={() => setEditingHabit(undefined)}
                      onSubmit={saveHabit}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">
                          Build your routine
                        </p>
                        <h3 className="mt-1 font-serif text-2xl">
                          Habits that shape your game
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingHabit(null)}
                        className="rounded-lg bg-[var(--character-accent)] px-4 py-2.5 text-xs font-semibold text-[#07101b] hover:brightness-110"
                      >
                        Create habit
                      </button>
                    </div>
                  )}
                  {editingHabit === undefined && (
                    <>
                      <div className="flex gap-2 border-b border-white/[0.07]">
                        {[
                          { label: "Active", value: false },
                          { label: "Archived", value: true },
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => setShowArchived(item.value)}
                            aria-pressed={showArchived === item.value}
                            className={`border-b-2 px-3 py-3 text-xs ${
                              showArchived === item.value
                                ? "border-[var(--character-accent)] text-[var(--character-accent-strong)]"
                                : "border-transparent text-white/40"
                            }`}
                          >
                            {item.label} (
                            {item.value ? archivedHabits.length : habits.length})
                          </button>
                        ))}
                      </div>
                      {currentHabits.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-white/10 px-5 py-14 text-center">
                          <p className="font-serif text-xl text-white/75">
                            {showArchived
                              ? "No archived habits."
                              : "Your training plan starts here."}
                          </p>
                          {!showArchived && (
                            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/40">
                              Add a practice, choose its schedule, and set a
                              measured XP reward.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="grid gap-3 xl:grid-cols-2">
                          {currentHabits.map((habit) => (
                            <HabitCard
                              key={habit.id}
                              habit={habit}
                              busy={busy}
                              onEdit={() => setEditingHabit(habit)}
                              onArchive={() =>
                                void runMutation(
                                  () =>
                                    habitApi.update(habit.id, {
                                      archived: !showArchived,
                                    }).then(() => undefined),
                                  showArchived
                                    ? "Habit restored."
                                    : "Habit archived.",
                                )
                              }
                              onDelete={() => deleteHabit(habit)}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
              {panel === "progression" && progression && (
                <ProgressionPanel
                  progression={progression}
                  maxAttributeXp={maxAttributeXp}
                />
              )}
              {panel === "history" && history && (
                <HistoryPanel
                  history={history}
                  range={historyRange}
                  habitId={historyHabitId}
                  habits={[...habits, ...archivedHabits]}
                  onRangeChange={changeHistoryRange}
                  onHabitChange={changeHistoryHabit}
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function TrainingPanel({
  habits,
  today,
  progression,
  completeQuests,
  completedQuests,
  pendingQuestId,
  onCreate,
  onToggle,
}: {
  habits: Habit[];
  today: TodayQuests;
  progression: HabitProgression;
  completeQuests: TodayQuests["quests"];
  completedQuests: TodayQuests["quests"];
  pendingQuestId: string | null;
  onCreate: () => void;
  onToggle: (id: string, completed: boolean) => void;
}) {
  const progress =
    today.scheduledCount > 0
      ? Math.round((today.completedCount / today.scheduledCount) * 100)
      : 0;
  const maxAttributeXp = Math.max(
    0,
    ...progression.attributes.map((attribute) => attribute.xp),
  );
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total XP"
          value={progression.totalXp.toLocaleString()}
          detail={`Level ${progression.level}`}
        />
        <MetricCard
          label="Current streak"
          value={`${progression.activeStreak} ${progression.activeStreak === 1 ? "day" : "days"}`}
          detail="Consecutive completed training days"
        />
        <MetricCard
          label="Today"
          value={`${today.completedCount} / ${today.scheduledCount}`}
          detail={
            today.scheduledCount === 0
              ? "No quests scheduled"
              : `${progress}% complete`
          }
        />
        <MetricCard
          label="XP earned today"
          value={today.earnedXp.toLocaleString()}
          detail="Net XP from today's quests"
        />
      </div>

      {habits.length === 0 && (
        <div className="rounded-2xl border border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] p-6 sm:p-8">
          <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
            First session
          </p>
          <h3 className="mt-2 font-serif text-2xl">No habits on the board yet.</h3>
          <p className="mt-2 max-w-lg text-sm leading-6 text-white/45">
            Set a practice and schedule. Your quests, XP, streaks, and
            attributes will grow from real completions.
          </p>
          <button
            type="button"
            onClick={onCreate}
            className="mt-5 rounded-lg bg-[var(--character-accent)] px-4 py-2.5 text-xs font-semibold text-[#07101b]"
          >
            Create first habit
          </button>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
        <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
                Daily quests
              </p>
              <h3 className="mt-1 font-serif text-2xl">Today&apos;s work</h3>
            </div>
            <p className="text-xs text-white/45">
              {today.completedCount} of {today.scheduledCount} completed
            </p>
          </div>
          <ProgressBar value={today.completedCount} max={today.scheduledCount} />

          {today.scheduledCount === 0 ? (
            <div className="py-10 text-center">
              <p className="font-serif text-xl text-white/70">
                No quests scheduled today.
              </p>
              <p className="mt-2 text-sm text-white/40">
                {habits.length === 0
                  ? "Create a habit to begin your training."
                  : "Use the space to recover; your next scheduled session will appear here."}
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-6">
              <QuestList
                title="Still in play"
                quests={completeQuests}
                pendingQuestId={pendingQuestId}
                onToggle={onToggle}
              />
              <QuestList
                title="Completed"
                quests={completedQuests}
                pendingQuestId={pendingQuestId}
                onToggle={onToggle}
              />
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5 sm:p-6">
          <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
            Attribute profile
          </p>
          <h3 className="mt-1 font-serif text-2xl">Earned, not assigned</h3>
          <div className="mt-5 space-y-4">
            {progression.attributes.map((attribute) => (
              <div key={attribute.name}>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="text-white/65">
                    {attribute.name[0] +
                      attribute.name.slice(1).toLowerCase()}
                  </span>
                  <span className="font-mono text-[var(--character-accent-strong)]">
                    {attribute.xp} XP
                  </span>
                </div>
                <ProgressBar value={attribute.xp} max={maxAttributeXp} />
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5 sm:p-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
              Ledger
            </p>
            <h3 className="mt-1 font-serif text-2xl">Recent XP</h3>
          </div>
          <p className="text-[10px] text-white/35">Latest 10 records</p>
        </div>
        <XpList entries={progression.recentXp} />
      </section>
    </div>
  );
}

function QuestList({
  title,
  quests,
  pendingQuestId,
  onToggle,
}: {
  title: string;
  quests: TodayQuests["quests"];
  pendingQuestId: string | null;
  onToggle: (id: string, completed: boolean) => void;
}) {
  return (
    <section>
      <h4 className="mb-2 text-[9px] uppercase tracking-[0.18em] text-white/35">
        {title} <span>({quests.length})</span>
      </h4>
      {quests.length === 0 ? (
        <p className="rounded-lg bg-white/[0.025] px-3 py-3 text-xs text-white/35">
          {title === "Completed"
            ? "Nothing completed yet."
            : "Every quest is complete."}
        </p>
      ) : (
        <ul className="space-y-2">
          {quests.map((quest) => (
            <li
              key={quest.habit.id}
              className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#0b121d] p-3"
            >
              <button
                type="button"
                aria-label={
                  quest.completed
                    ? `Correct completion of ${quest.habit.name}`
                    : `Complete ${quest.habit.name}`
                }
                onClick={() =>
                  onToggle(quest.habit.id, !quest.completed)
                }
                disabled={pendingQuestId === quest.habit.id}
                className={`flex size-9 shrink-0 items-center justify-center rounded-full border text-sm transition disabled:opacity-50 ${
                  quest.completed
                    ? "border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] text-[var(--character-accent-strong)]"
                    : "border-white/15 text-white/35 hover:border-[color:var(--character-accent-border)] hover:text-[var(--character-accent-strong)]"
                }`}
              >
                {pendingQuestId === quest.habit.id
                  ? "…"
                  : quest.completed
                    ? "✓"
                    : "○"}
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm ${
                    quest.completed
                      ? "text-white/55 line-through"
                      : "text-white/85"
                  }`}
                >
                  {quest.habit.name}
                </p>
                <p className="mt-1 truncate text-[10px] text-white/35">
                  {categoryLabels[quest.habit.category]} ·{" "}
                  {quest.completed
                    ? `${quest.earnedXp} XP earned`
                    : `${quest.habit.xpReward} XP`}
                </p>
              </div>
              {quest.completed && (
                <span className="shrink-0 text-[10px] text-[var(--character-accent-strong)]">
                  Correct
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5">
      <p className="text-[9px] uppercase tracking-[0.2em] text-white/40">
        {label}
      </p>
      <p className="mt-3 font-mono text-2xl tracking-tight text-[#EAE5DB]">
        {value}
      </p>
      <p className="mt-1 text-[10px] text-white/35">{detail}</p>
    </article>
  );
}

function HabitCard({
  habit,
  busy,
  onEdit,
  onArchive,
  onDelete,
}: {
  habit: Habit;
  busy: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const archived = habit.archivedAt !== null;
  return (
    <article className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.18em] text-[var(--character-accent)]">
            {categoryLabels[habit.category]} · {scheduleLabel(habit)}
          </p>
          <h3 className="mt-2 font-serif text-xl text-white">{habit.name}</h3>
          {habit.description && (
            <p className="mt-2 text-sm leading-5 text-white/45">
              {habit.description}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-lg border border-[color:var(--character-accent-border)] px-2.5 py-1.5 font-mono text-xs text-[var(--character-accent-strong)]">
          {habit.xpReward} XP
        </span>
      </div>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
        <button
          type="button"
          onClick={onEdit}
          className="rounded-lg border border-white/10 px-3 py-2 text-[11px] text-white/60 hover:border-white/20 hover:text-white"
        >
          Edit
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onArchive}
          className="rounded-lg border border-[color:var(--character-accent-border)] px-3 py-2 text-[11px] text-[var(--character-accent-strong)] hover:bg-[var(--character-accent-soft)] disabled:opacity-50"
        >
          {archived ? "Restore" : "Archive"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="ml-auto rounded-lg px-3 py-2 text-[11px] text-white/35 hover:bg-red-300/[0.06] hover:text-red-100 disabled:opacity-50"
        >
          Delete
        </button>
      </div>
    </article>
  );
}

function ProgressionPanel({
  progression,
  maxAttributeXp,
}: {
  progression: HabitProgression;
  maxAttributeXp: number;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
      <section className="rounded-2xl border border-[color:var(--character-accent-border)] bg-[#101824]/90 p-6 sm:p-8">
        <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
          Current progression
        </p>
        <div className="mt-4 flex items-end gap-3">
          <span className="font-mono text-6xl leading-none text-[var(--character-accent-strong)]">
            {progression.level}
          </span>
          <span className="pb-1 text-sm text-white/45">Level</span>
        </div>
        <p className="mt-5 text-sm text-white/60">
          {progression.currentLevelXp} / {progression.xpToNextLevel} XP to level{" "}
          {progression.level + 1}
        </p>
        <div className="mt-3">
          <ProgressBar
            value={progression.currentLevelXp}
            max={progression.xpToNextLevel}
          />
        </div>
        <p className="mt-5 text-xs leading-5 text-white/40">
          Level thresholds rise with each level. XP comes only from completed
          scheduled quests and is adjusted by an auditable ledger.
        </p>
      </section>
      <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-6">
        <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
          Attribute progression
        </p>
        <h3 className="mt-1 font-serif text-2xl">Training profile</h3>
        <div className="mt-6 space-y-5">
          {progression.attributes.map((attribute) => (
            <div key={attribute.name}>
              <div className="mb-2 flex justify-between text-xs">
                <span className="text-white/65">
                  {attribute.name[0] +
                    attribute.name.slice(1).toLowerCase()}
                </span>
                <span className="font-mono text-[var(--character-accent-strong)]">
                  {attribute.xp} XP
                </span>
              </div>
              <ProgressBar value={attribute.xp} max={maxAttributeXp} />
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5 sm:p-6 xl:col-span-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
              Recent progression records
            </p>
            <h3 className="mt-1 font-serif text-2xl">XP ledger</h3>
          </div>
          <span className="text-xs text-white/40">
            {progression.totalXp.toLocaleString()} net XP
          </span>
        </div>
        <XpList entries={progression.recentXp} />
      </section>
    </div>
  );
}

function HistoryPanel({
  history,
  range,
  habitId,
  habits,
  onRangeChange,
  onHabitChange,
}: {
  history: HabitHistory;
  range: "week" | "month";
  habitId: string;
  habits: Habit[];
  onRangeChange: (range: "week" | "month") => void;
  onHabitChange: (habitId: string) => void;
}) {
  const hasRecords =
    history.summary.scheduledQuestCount > 0 ||
    history.xpHistory.length > 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
            Review the work
          </p>
          <h3 className="mt-1 font-serif text-2xl">Training history</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="history-range">
            History range
          </label>
          <select
            id="history-range"
            value={range}
            onChange={(event) =>
              onRangeChange(event.target.value as "week" | "month")
            }
            className="h-10 rounded-lg border border-white/10 bg-[#101824] px-3 text-xs text-white/75 outline-none focus:border-[var(--character-accent)]"
          >
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </select>
          <label className="sr-only" htmlFor="history-habit">
            Filter by habit
          </label>
          <select
            id="history-habit"
            value={habitId}
            onChange={(event) => onHabitChange(event.target.value)}
            className="h-10 max-w-[190px] rounded-lg border border-white/10 bg-[#101824] px-3 text-xs text-white/75 outline-none focus:border-[var(--character-accent)]"
          >
            <option value="">All habits</option>
            {habits.map((habit) => (
              <option key={habit.id} value={habit.id}>
                {habit.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Quest completion"
          value={`${history.summary.completionPercent}%`}
          detail={`${history.summary.completedQuestCount} / ${history.summary.scheduledQuestCount} quests`}
        />
        <MetricCard
          label="Net XP"
          value={history.summary.earnedXp.toLocaleString()}
          detail={`Across ${range === "week" ? "7" : "30"} local days`}
        />
        <MetricCard
          label="Training days"
          value={String(history.summary.completedTrainingDays)}
          detail="All scheduled quests completed"
        />
        <MetricCard
          label="Longest run"
          value={`${history.summary.longestStreakInRange} days`}
          detail="Within this selected period"
        />
      </div>

      {!hasRecords ? (
        <div className="rounded-2xl border border-dashed border-white/10 px-5 py-14 text-center">
          <p className="font-serif text-xl text-white/70">No history yet.</p>
          <p className="mt-2 text-sm text-white/40">
            Scheduled quests and XP transactions will appear here as you train.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.75fr)]">
          <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5">
            <h4 className="font-serif text-xl">Daily record</h4>
            <div className="mt-4 space-y-3">
              {[...history.days].reverse().map((day) => (
                <article
                  key={day.date}
                  className="rounded-xl border border-white/[0.06] bg-[#0b121d] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-white/80">{formatDay(day.date)}</p>
                    <div className="flex items-center gap-3 text-[10px] text-white/40">
                      <span>
                        {day.completedCount}/{day.scheduledCount} quests
                      </span>
                      <span>{day.earnedXp} net XP</span>
                      {day.streakDay && (
                        <span className="text-[var(--character-accent-strong)]">
                          {day.streakRun} day run
                        </span>
                      )}
                    </div>
                  </div>
                  {day.scheduledCount > 0 && (
                    <ul className="mt-3 divide-y divide-white/[0.05]">
                      {day.quests.map((quest) => (
                        <li
                          key={quest.habitId}
                          className="flex items-center justify-between gap-3 py-2 text-xs"
                        >
                          <span className="truncate text-white/55">
                            {quest.completed ? "✓" : "·"} {quest.habitName}
                          </span>
                          <span
                            className={
                              quest.completed
                                ? "shrink-0 text-[var(--character-accent-strong)]"
                                : "shrink-0 text-white/30"
                            }
                          >
                            {quest.completed
                              ? `${quest.earnedXp} XP`
                              : "Incomplete"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-white/[0.07] bg-[#101824]/90 p-5">
            <h4 className="font-serif text-xl">XP transactions</h4>
            {history.xpHistory.length === 0 ? (
              <p className="py-6 text-sm text-white/40">
                No XP transactions in this period.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {history.xpHistory.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs text-white/70">
                        {entry.habit.name}
                      </p>
                      <p className="mt-1 text-[10px] text-white/35">
                        {formatDateTime(entry.createdAt)} ·{" "}
                        {entry.kind === "COMPLETION_REVERSAL"
                          ? "Correction"
                          : categoryLabels[entry.category]}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-xs ${
                        entry.amount < 0
                          ? "text-white/45"
                          : "text-[var(--character-accent-strong)]"
                      }`}
                    >
                      {xpLabel(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
