import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculatePerformanceMetrics,
  evaluateCharacterPerformance,
  type PerformanceCategory,
  type QuestPerformanceRecord,
} from "../src/lib/character-evolution.js";

const categories: PerformanceCategory[] = [
  "DISCIPLINE",
  "FOCUS",
  "LEARNING",
  "FITNESS",
  "WELLNESS",
];

function dates(count: number, start = "2026-10-01"): string[] {
  const startDate = new Date(`${start}T00:00:00.000Z`);
  return Array.from({ length: count }, (_value, index) => {
    const date = new Date(startDate);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

function categoryRecords(
  category: PerformanceCategory,
  successes: boolean[],
  activeDays = 10,
  start = "2026-10-01",
): QuestPerformanceRecord[] {
  const activeDates = dates(activeDays, start);
  return successes.map((completed, index) => ({
    date: activeDates[index % activeDays]!,
    category,
    completed,
  }));
}

function recordsFromRates(
  values: Partial<Record<PerformanceCategory, number>>,
  start = "2026-10-01",
): QuestPerformanceRecord[] {
  return categories.flatMap((category) => {
    const completedCount = values[category] ?? 0;
    return categoryRecords(
      category,
      Array.from({ length: 10 }, (_value, index) => index < completedCount),
      10,
      start,
    );
  });
}

function evaluate(
  current: QuestPerformanceRecord[],
  previous: QuestPerformanceRecord[] = [],
  currentWindowDays = 14,
  previousWindowDays = previous.length > 0 ? 14 : 0,
) {
  return evaluateCharacterPerformance({
    current,
    previous,
    currentWindowDays,
    previousWindowDays,
  });
}

test("the Prodigy is selected only from sufficiently strong learning performance", () => {
  const current = [
    ...categoryRecords(
      "LEARNING",
      Array.from({ length: 10 }, (_value, index) => index < 9),
    ),
    ...categoryRecords("DISCIPLINE", [true, true, true, true, false, false, false, false, false, false]),
    ...categoryRecords("FOCUS", [true, true, true, true, false, false, false, false, false, false]),
    ...categoryRecords("FITNESS", [true, true, true, true, false, false, false, false, false, false]),
    ...categoryRecords("WELLNESS", [true, true, true, true, false, false, false, false, false, false]),
  ];
  assert.equal(evaluate(current).archetype, "PRODIGY");
  assert.equal(evaluate(current).current.learning.rate, 0.9);
});

test("the Predator requires focused execution and adequate overall completion", () => {
  const current = [
    ...categoryRecords("FOCUS", [true, true, true, true, true, true, true, true, true, false]),
    ...categoryRecords("DISCIPLINE", [true, true, true, true, true, false, false, false, false, false]),
    ...categoryRecords("LEARNING", [true, true, true, true, true, false, false, false, false, false]),
    ...categoryRecords("FITNESS", Array(9).fill(true)),
    ...categoryRecords("WELLNESS", [true, true, true, true, true, false, false, false, false, false]),
  ];
  assert.equal(evaluate(current).archetype, "PREDATOR");
});

test("the Iron Wall is selected for discipline with consistent training days", () => {
  const activeDates = dates(10);
  const current: QuestPerformanceRecord[] = [
    ...Array.from({ length: 10 }, (_value, index) => ({
      date: activeDates[index]!,
      category: "DISCIPLINE" as const,
      completed: index !== 9,
    })),
    ...["FOCUS", "LEARNING", "FITNESS", "WELLNESS"].flatMap((category) =>
      [0, 0, 1, 2, 2].map((dayIndex, index) => ({
        date: activeDates[dayIndex]!,
        category: category as PerformanceCategory,
        completed: index < 2,
      })),
    ),
  ];
  const result = evaluate(current);
  assert.equal(result.archetype, "IRON_WALL");
  assert.ok(result.current.consistency.rate! >= 0.65);
});

test("the Phantom wins when measured attribute domains are balanced", () => {
  const current = recordsFromRates({
    DISCIPLINE: 8,
    FOCUS: 8,
    LEARNING: 8,
    FITNESS: 8,
    WELLNESS: 8,
  });
  assert.equal(evaluate(current).archetype, "PHANTOM");
});

test("the Awakening is selected for sustained improvement between measured periods", () => {
  const current = recordsFromRates({
    DISCIPLINE: 8,
    FOCUS: 8,
    LEARNING: 8,
    FITNESS: 8,
    WELLNESS: 8,
  });
  const previous = recordsFromRates({
    DISCIPLINE: 5,
    FOCUS: 5,
    LEARNING: 5,
    FITNESS: 5,
    WELLNESS: 5,
  }, "2026-09-17");
  const result = evaluate(current, previous);

  assert.equal(result.archetype, "AWAKENING");
  assert.equal(result.improvement, 0.3);
  assert.match(result.archetypeReason, /improved from 50% to 80%/);
});

test("equal archetype scores use a fixed tie-break order", () => {
  const current = [
    ...categoryRecords("LEARNING", Array.from({ length: 10 }, (_value, index) => index < 9)),
    ...categoryRecords("DISCIPLINE", Array.from({ length: 10 }, (_value, index) => index < 7)),
    ...categoryRecords("FOCUS", Array.from({ length: 10 }, (_value, index) => index < 7)),
    ...categoryRecords("FITNESS", Array.from({ length: 10 }, (_value, index) => index < 7)),
    ...categoryRecords("WELLNESS", Array.from({ length: 10 }, (_value, index) => index < 7)),
  ];
  const previous = [
    ...categoryRecords("LEARNING", [true, true, true, true, true, false, false, false, false, false], 10, "2026-09-17"),
    ...categoryRecords("DISCIPLINE", [true, true, true, true, true, false, false, false, false, false], 10, "2026-09-17"),
    ...categoryRecords("FOCUS", [true, true, true, true, true, false, false, false, false, false], 10, "2026-09-17"),
    ...categoryRecords("FITNESS", [true, true, true, true, true, true, false, false, false, false], 10, "2026-09-17"),
    ...categoryRecords("WELLNESS", [true, true, true, true, true, true, false, false, false, false], 10, "2026-09-17"),
  ];
  const results = Array.from({ length: 5 }, () => evaluate(current, previous));
  assert.ok(results.every((result) => result.archetype === "AWAKENING"));
});

test("archetype transitions wait for consecutive windows unless improvement qualifies", () => {
  const predator = [
    ...categoryRecords("FOCUS", Array.from({ length: 10 }, (_value, index) => index < 9)),
    ...categoryRecords("DISCIPLINE", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("LEARNING", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("FITNESS", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("WELLNESS", Array.from({ length: 10 }, (_value, index) => index < 6)),
  ];
  const prodigy = [
    ...categoryRecords("LEARNING", Array.from({ length: 10 }, (_value, index) => index < 9)),
    ...categoryRecords("DISCIPLINE", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("FOCUS", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("FITNESS", Array.from({ length: 10 }, (_value, index) => index < 6)),
    ...categoryRecords("WELLNESS", Array.from({ length: 10 }, (_value, index) => index < 6)),
  ];
  assert.equal(evaluate(predator).archetype, "PREDATOR");
  assert.equal(evaluate(prodigy, predator).archetype, "PREDATOR");
  assert.equal(evaluate(prodigy, prodigy).archetype, "PRODIGY");
});

test("insufficient history and empty schedules never become perfect performance", () => {
  const shortHistory = categoryRecords("LEARNING", Array(6).fill(true), 6);
  const early = evaluate(shortHistory, [], 6, 0);
  assert.equal(early.archetype, null);
  assert.equal(early.condition, "INSUFFICIENT_DATA");
  assert.equal(early.current.learning.rate, 1);
  assert.equal(early.improvement, null);

  const noQuests = evaluate([], [], 14, 14);
  assert.equal(noQuests.archetype, null);
  assert.equal(noQuests.condition, "NO_SCHEDULED_QUESTS");
  assert.equal(noQuests.current.completion.rate, null);
  assert.equal(noQuests.evolutionAction.includes("No additional habits"), false);
});

test("declines and corrected completions affect only recent performance metrics", () => {
  const previous = recordsFromRates({
    DISCIPLINE: 8,
    FOCUS: 8,
    LEARNING: 8,
    FITNESS: 8,
    WELLNESS: 8,
  }, "2026-09-17");
  const declined = recordsFromRates({
    DISCIPLINE: 5,
    FOCUS: 5,
    LEARNING: 5,
    FITNESS: 5,
    WELLNESS: 5,
  });
  const decline = evaluate(declined, previous);
  assert.equal(decline.improvement, -0.3);
  assert.equal(decline.condition, "RECOVERING");

  const beforeCorrection = [
    ...categoryRecords("LEARNING", Array(10).fill(true)),
    ...categoryRecords("DISCIPLINE", Array(10).fill(true)),
  ];
  const afterCorrection = beforeCorrection.map((record, index) =>
    index === 0 ? { ...record, completed: false } : record,
  );
  assert.equal(
    calculatePerformanceMetrics(beforeCorrection).completion.rate,
    1,
  );
  assert.equal(
    calculatePerformanceMetrics(afterCorrection).completion.rate,
    0.95,
  );
});
