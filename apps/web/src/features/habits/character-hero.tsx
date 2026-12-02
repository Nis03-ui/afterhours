import { CharacterAvatar } from "./character-avatar";
import {
  characterConditionDescriptions,
  characterConditionLabels,
  getCharacterTheme,
} from "./character-theme";
import type {
  CharacterArchetype,
  CharacterEvolution,
  HabitProgression,
} from "./types";

const archetypePersonality: Record<CharacterArchetype, string> = {
  PRODIGY:
    "Studies the shape of the field before the opening appears. Learning becomes anticipation; each read creates another option.",
  PREDATOR:
    "Cuts through distraction and commits to the decisive run. Focus is measured by completed work, not intent.",
  IRON_WALL:
    "Holds the line through repeatable effort. Discipline and completed training days build a composed, resilient presence.",
  PHANTOM:
    "Moves with the whole match in view. Balanced, evidenced performance matters more than a single standout category.",
  AWAKENING:
    "Turns a measured rise in completed quests into a new baseline. The change is earned across two consecutive windows.",
};

function percentage(value: number | null): string {
  return value === null ? "Not enough records" : `${Math.round(value * 100)}%`;
}

function developmentStage(level: number): string {
  if (level >= 10) return "Elite forward";
  if (level >= 5) return "Starting striker";
  if (level >= 2) return "First-team prospect";
  return "Rookie prospect";
}

function archetypeLabel(archetype: CharacterArchetype | null): string {
  if (!archetype) return "Identity forming";
  return archetype
    .split("_")
    .map((word) => word[0] + word.slice(1).toLowerCase())
    .join(" ");
}

function improvementLabel(value: number | null): string {
  if (value === null) return "No comparable prior window yet";
  const percentagePoints = Math.round(Math.abs(value) * 100);
  if (value >= 0.05) return `Up ${percentagePoints} points`;
  if (value <= -0.05) return `Down ${percentagePoints} points`;
  return "Holding steady";
}

function improvementDescription(value: number | null): string {
  if (value === null) {
    return "A prior 14-day window needs enough scheduled quests before change can be compared.";
  }
  if (value > 0) {
    return `Completion rate improved by ${Math.round(value * 100)} percentage points against the preceding measured window.`;
  }
  if (value < 0) {
    return `Completion rate changed by ${Math.round(value * 100)} percentage points against the preceding measured window. Earned XP and lifetime attributes are unaffected.`;
  }
  return "Completion rate matched the preceding measured window.";
}

function PerformanceBar({
  name,
  rate,
  opportunities,
}: {
  name: string;
  rate: number | null;
  opportunities: number;
}) {
  const percent = rate === null ? 0 : Math.round(rate * 100);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-[10px]">
        <span className="text-white/60">{name}</span>
        <span className="shrink-0 font-mono text-[var(--character-accent-strong)]">
          {rate === null ? "—" : `${percent}%`}
          <span className="ml-1 text-white/30">· {opportunities}</span>
        </span>
      </div>
      <div
        className="h-1 overflow-hidden rounded-full bg-white/[0.08]"
        role="progressbar"
        aria-label={`${name} completion`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-[var(--character-accent)] transition-[width] duration-500"
          style={{ width: rate === null ? "0%" : `${percent}%` }}
        />
      </div>
    </div>
  );
}

function EvolutionTimeline({ character }: { character: CharacterEvolution }) {
  if (character.dailyPerformance.length === 0) {
    return (
      <p className="mt-4 text-xs leading-5 text-white/40">
        Daily evolution appears when scheduled quest records are available. No
        values are inferred for unscheduled days.
      </p>
    );
  }

  return (
    <ol
      aria-label="Recent daily quest completion history"
      className="mt-5 grid grid-cols-7 gap-x-2 gap-y-3 sm:grid-cols-14"
    >
      {character.dailyPerformance.map((day) => {
        const height =
          day.rate === null ? 0 : Math.max(8, Math.round(day.rate * 100));
        return (
          <li key={day.date} className="min-w-0 text-center">
            <div className="flex h-12 items-end justify-center">
              <span
                title={`${day.date}: ${percentage(day.rate)}; ${day.completed} of ${day.opportunities} quests`}
                aria-label={`${day.date}: ${percentage(day.rate)}, ${day.completed} of ${day.opportunities} scheduled quests`}
                className={`block w-full max-w-5 rounded-t-sm ${
                  day.rate === null
                    ? "bg-white/[0.05]"
                    : "bg-[var(--character-accent)]"
                }`}
                style={{
                  height: day.rate === null ? "4px" : `${height}%`,
                  opacity:
                    day.rate === null
                      ? 1
                      : 0.35 + (character.current.activeDays > 0 ? day.rate * 0.55 : 0),
                }}
              />
            </div>
            <span className="mt-1 block truncate text-[8px] text-white/35">
              {day.date.slice(8)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function CharacterHero({
  progression,
}: {
  progression: HabitProgression;
}) {
  const { character } = progression;
  const theme = getCharacterTheme(character.archetype, character.condition);
  const strongestAttributes =
    character.strongestAttributes.length > 0
      ? character.strongestAttributes
      : [];
  const comparisonLabel = improvementLabel(character.improvement);
  const conditionDescription =
    characterConditionDescriptions[character.condition];

  return (
    <section
      aria-labelledby="character-heading"
      className="relative isolate overflow-hidden rounded-3xl border border-[color:var(--character-accent-border)] bg-[#0c1522]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(ellipse at 23% 42%, color-mix(in srgb, var(--character-aura) 23%, transparent), transparent 42%), radial-gradient(ellipse at 82% 0%, color-mix(in srgb, var(--character-violet) 9%, transparent), transparent 44%)",
        }}
      />
      <div className="grid gap-5 p-5 sm:p-7 xl:grid-cols-[minmax(260px,0.82fr)_minmax(0,1.18fr)] xl:gap-8 xl:p-9">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.055] bg-[#080e18]/55 px-4 py-5 text-center sm:flex-row sm:gap-4 sm:text-left xl:flex-col xl:gap-1 xl:py-7 xl:text-center">
          <CharacterAvatar theme={theme} condition={character.condition} />
          <div className="mt-3 sm:mt-0 xl:mt-2">
            <p className="text-[9px] uppercase tracking-[0.24em] text-[var(--character-accent-strong)]">
              Original character · forward 09
            </p>
            <h3 className="mt-1 font-serif text-3xl tracking-[0.08em] text-[#EAE5DB]">
              KAIRO VALE
            </h3>
            <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-white/40">
              {developmentStage(progression.level)}
            </p>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[9px] uppercase tracking-[0.22em] text-[var(--character-accent)]">
                Character evolution · {theme.paletteLabel} aura
              </p>
              <h2
                id="character-heading"
                className="mt-2 font-serif text-3xl leading-tight sm:text-4xl"
              >
                {archetypeLabel(character.archetype)}
              </h2>
            </div>
            <span className="rounded-full border border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] px-3 py-1.5 text-[9px] uppercase tracking-[0.14em] text-[var(--character-accent-strong)]">
              {characterConditionLabels[character.condition]}
            </span>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/55">
            {character.archetype
              ? archetypePersonality[character.archetype]
              : "Kairo's playing identity is still taking shape. It will be derived from scheduled quest records, never assigned from habit creation or a single standout day."}
          </p>

          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.06] bg-[#08101b]/75 p-3">
              <p className="text-[8px] uppercase tracking-[0.18em] text-white/35">
                Level
              </p>
              <p className="mt-1 font-mono text-xl text-[#EAE5DB]">
                {progression.level}
              </p>
              <p className="text-[9px] text-white/35">
                {progression.currentLevelXp} / {progression.xpToNextLevel} XP
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-[#08101b]/75 p-3">
              <p className="text-[8px] uppercase tracking-[0.18em] text-white/35">
                Lifetime XP
              </p>
              <p className="mt-1 font-mono text-xl text-[var(--character-accent-strong)]">
                {progression.totalXp.toLocaleString()}
              </p>
              <p className="text-[9px] text-white/35">Earned ledger total</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-[#08101b]/75 p-3">
              <p className="text-[8px] uppercase tracking-[0.18em] text-white/35">
                14-day condition
              </p>
              <p className="mt-1 font-mono text-xl text-[#EAE5DB]">
                {percentage(character.current.completion.rate)}
              </p>
              <p className="text-[9px] text-white/35">
                {character.current.totalCompleted} /{" "}
                {character.current.totalOpportunities} scheduled quests
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] uppercase tracking-[0.2em] text-white/40">
                  Recent attribute profile
                </p>
                <span className="text-[9px] text-white/30">
                  {character.current.activeDays} active days
                </span>
              </div>
              <div className="mt-3 space-y-3">
                <PerformanceBar
                  name="Discipline"
                  rate={character.current.discipline.rate}
                  opportunities={character.current.discipline.opportunities}
                />
                <PerformanceBar
                  name="Focus"
                  rate={character.current.focus.rate}
                  opportunities={character.current.focus.opportunities}
                />
                <PerformanceBar
                  name="Intelligence · Learning"
                  rate={character.current.learning.rate}
                  opportunities={character.current.learning.opportunities}
                />
                <PerformanceBar
                  name="Strength · Fitness"
                  rate={character.current.fitness.rate}
                  opportunities={character.current.fitness.opportunities}
                />
                <PerformanceBar
                  name="Consistency · Wellness + Organization"
                  rate={character.current.wellness.rate}
                  opportunities={character.current.wellness.opportunities}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.055] bg-[#080e18]/55 p-4">
              <p className="text-[9px] uppercase tracking-[0.2em] text-[var(--character-accent)]">
                Performance readout
              </p>
              <p className="mt-2 text-xs leading-5 text-white/65">
                {character.archetypeReason ||
                  "Performance evidence is still forming."}
              </p>
              <p className="mt-3 text-[10px] text-white/45">
                Condition · {conditionDescription}
              </p>
              <div className="mt-4 border-t border-white/[0.06] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[9px] uppercase tracking-[0.16em] text-white/35">
                    Previous 14 days
                  </p>
                  <span
                    className="text-[10px] text-[var(--character-accent-strong)]"
                    aria-label={`Performance change: ${comparisonLabel}`}
                  >
                    {comparisonLabel}
                  </span>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-white/40">
                  {improvementDescription(character.improvement)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.055] bg-[#080e18]/45 p-4">
              <p className="text-[9px] uppercase tracking-[0.18em] text-white/35">
                Strongest measured attributes
              </p>
              {strongestAttributes.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {strongestAttributes.map((attribute) => (
                    <li
                      key={attribute.name}
                      className="rounded-full border border-[color:var(--character-accent-border)] bg-[var(--character-accent-soft)] px-2.5 py-1 text-[10px] text-[var(--character-accent-strong)]"
                    >
                      {attribute.name} · {attribute.rate}%
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-white/40">
                  Not enough scheduled activity to rank attributes.
                </p>
              )}
            </div>
            <div className="rounded-xl border border-white/[0.055] bg-[#080e18]/45 p-4">
              <p className="text-[9px] uppercase tracking-[0.18em] text-white/35">
                Next useful action
              </p>
              <p className="mt-2 text-xs leading-5 text-white/60">
                {character.evolutionAction}
              </p>
              {character.needsWork && (
                <p className="mt-2 text-[10px] text-white/35">
                  Measured gap · {character.needsWork.name}{" "}
                  {character.needsWork.rate}%
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.07] pt-5 xl:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-white/40">
                Recent evolution history
              </p>
              <p className="mt-1 text-xs text-white/55">
                Daily completion from scheduled quest opportunities
              </p>
            </div>
            <p className="text-[9px] text-white/35">
              Lifetime attributes persist independently of current condition.
            </p>
          </div>
          <EvolutionTimeline character={character} />
        </div>
      </div>
    </section>
  );
}
