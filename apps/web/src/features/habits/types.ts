export type HabitCategory =
  | "DISCIPLINE"
  | "FOCUS"
  | "LEARNING"
  | "WELLNESS"
  | "FITNESS"
  | "ORGANIZATION";

export type HabitScheduleType = "DAILY" | "WEEKDAYS";

export interface Habit {
  id: string;
  name: string;
  description: string;
  category: HabitCategory;
  scheduleType: HabitScheduleType;
  weekdays: number[];
  xpReward: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HabitQuest {
  habit: Habit;
  completionId: string | null;
  completed: boolean;
  earnedXp: number;
  completedAt: string | null;
  correctedAt: string | null;
}

export interface TodayQuests {
  date: string;
  timeZone: string;
  quests: HabitQuest[];
  completedCount: number;
  scheduledCount: number;
  earnedXp: number;
}

export interface HabitXpTransaction {
  id: string;
  date: string;
  localDate?: string;
  createdAt: string;
  kind: "COMPLETION_AWARD" | "COMPLETION_REVERSAL";
  amount: number;
  category: HabitCategory;
  attribute: string;
  habit: { id: string; name: string };
}

export interface HabitProgression {
  totalXp: number;
  level: number;
  currentLevelXp: number;
  xpToNextLevel: number;
  levelProgressPercent: number;
  activeStreak: number;
  attributes: { name: string; xp: number }[];
  recentXp: HabitXpTransaction[];
  character: CharacterEvolution;
}

export type CharacterArchetype =
  | "PRODIGY"
  | "PREDATOR"
  | "IRON_WALL"
  | "PHANTOM"
  | "AWAKENING";

export type CharacterCondition =
  | "INSUFFICIENT_DATA"
  | "NO_SCHEDULED_QUESTS"
  | "RECOVERING"
  | "BUILDING"
  | "READY"
  | "PEAK";

export interface CharacterPerformanceMetric {
  rate: number | null;
  completed: number;
  opportunities: number;
  activeDays: number;
}

export interface CharacterPerformanceMetrics {
  completion: CharacterPerformanceMetric;
  consistency: CharacterPerformanceMetric;
  discipline: CharacterPerformanceMetric;
  focus: CharacterPerformanceMetric;
  learning: CharacterPerformanceMetric;
  fitness: CharacterPerformanceMetric;
  wellness: CharacterPerformanceMetric;
  strength: CharacterPerformanceMetric;
  intelligence: CharacterPerformanceMetric;
  activeDays: number;
  totalOpportunities: number;
  totalCompleted: number;
}

export interface CharacterEvolution {
  archetype: CharacterArchetype | null;
  condition: CharacterCondition;
  evidenceLevel: "FORMING" | "EMERGING" | "ESTABLISHED";
  current: CharacterPerformanceMetrics;
  previous: CharacterPerformanceMetrics | null;
  improvement: number | null;
  archetypeReason: string;
  strongestAttributes: { name: string; rate: number }[];
  needsWork: { name: string; rate: number } | null;
  evolutionAction: string;
  dailyPerformance: {
    date: string;
    rate: number | null;
    completed: number;
    opportunities: number;
  }[];
}

export interface HabitHistoryQuest {
  habitId: string;
  habitName: string;
  category: HabitCategory;
  completed: boolean;
  completionId: string | null;
  earnedXp: number;
}

export interface HabitHistoryDay {
  date: string;
  scheduledCount: number;
  completedCount: number;
  completionPercent: number;
  streakDay: boolean;
  streakRun: number;
  earnedXp: number;
  quests: HabitHistoryQuest[];
}

export interface HabitHistory {
  range: "week" | "month";
  timeZone: string;
  startDate: string;
  endDate: string;
  summary: {
    scheduledQuestCount: number;
    completedQuestCount: number;
    completionPercent: number;
    earnedXp: number;
    completedTrainingDays: number;
    longestStreakInRange: number;
  };
  days: HabitHistoryDay[];
  xpHistory: HabitXpTransaction[];
}
