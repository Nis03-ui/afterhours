import type { HabitQuest } from "./types";

export interface CompletionResult {
  completion: { isCompleted: boolean };
  awardedXp: number;
  changed: boolean;
}

export function partitionQuests(quests: HabitQuest[]) {
  return {
    incomplete: quests.filter((quest) => !quest.completed),
    completed: quests.filter((quest) => quest.completed),
  };
}

export function completionFeedback(
  result: CompletionResult,
  requestedCompleted: boolean,
): string {
  if (result.changed) {
    return result.awardedXp > 0
      ? `Quest complete. +${result.awardedXp} XP earned.`
      : `Completion corrected. ${result.awardedXp} XP returned.`;
  }
  return result.completion.isCompleted === requestedCompleted
    ? requestedCompleted
      ? "This quest was already recorded."
      : "This quest is already marked incomplete."
    : "The quest changed on another request. Refresh to see the latest record.";
}
