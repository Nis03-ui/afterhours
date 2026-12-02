import assert from "node:assert/strict";
import { test } from "node:test";
import {
  completionFeedback,
  partitionQuests,
} from "../src/features/habits/habit-interactions";
import type { HabitQuest } from "../src/features/habits/types";

const quest = (
  id: string,
  completed: boolean,
): HabitQuest => ({
  habit: {
    id,
    name: `Habit ${id}`,
    description: "",
    category: "FOCUS",
    scheduleType: "DAILY",
    weekdays: [],
    xpReward: 20,
    archivedAt: null,
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
  },
  completionId: completed ? `completion-${id}` : null,
  completed,
  earnedXp: completed ? 20 : 0,
  completedAt: completed ? "2026-11-30T10:00:00.000Z" : null,
  correctedAt: null,
});

test("daily quest interaction keeps incomplete and completed lists separate", () => {
  const grouped = partitionQuests([
    quest("one", false),
    quest("two", true),
    quest("three", false),
  ]);
  assert.deepEqual(
    grouped.incomplete.map((item) => item.habit.id),
    ["one", "three"],
  );
  assert.deepEqual(
    grouped.completed.map((item) => item.habit.id),
    ["two"],
  );
  assert.deepEqual(partitionQuests([]), { incomplete: [], completed: [] });
});

test("completion feedback reflects awards, corrections, and idempotent retries", () => {
  assert.equal(
    completionFeedback(
      {
        completion: { isCompleted: true },
        awardedXp: 20,
        changed: true,
      },
      true,
    ),
    "Quest complete. +20 XP earned.",
  );
  assert.equal(
    completionFeedback(
      {
        completion: { isCompleted: false },
        awardedXp: -20,
        changed: true,
      },
      false,
    ),
    "Completion corrected. -20 XP returned.",
  );
  assert.equal(
    completionFeedback(
      {
        completion: { isCompleted: true },
        awardedXp: 0,
        changed: false,
      },
      true,
    ),
    "This quest was already recorded.",
  );
  assert.match(
    completionFeedback(
      {
        completion: { isCompleted: false },
        awardedXp: 0,
        changed: false,
      },
      true,
    ),
    /changed on another request/,
  );
});
