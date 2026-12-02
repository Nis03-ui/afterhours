import { prisma } from "../lib/prisma.js";
import {
  evaluateCharacterPerformance,
  type PerformanceCategory,
  type QuestPerformanceRecord,
} from "../lib/character-evolution.js";
import type {
  CompleteHabitInput,
  CreateHabitInput,
  HabitHistoryQuery,
  UpdateHabitInput,
} from "../schemas/habits.js";

type HabitCategory = CreateHabitInput["category"];
type HabitAttribute =
  | "DISCIPLINE"
  | "FOCUS"
  | "CONSISTENCY"
  | "INTELLIGENCE"
  | "STRENGTH";
type HabitScheduleType = CreateHabitInput["scheduleType"];

function toPerformanceCategory(category: HabitCategory): PerformanceCategory {
  switch (category) {
    case "DISCIPLINE":
    case "FOCUS":
    case "LEARNING":
    case "WELLNESS":
    case "FITNESS":
    case "ORGANIZATION":
      return category;
  }
}

export class HabitError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const categoryAttribute: Record<HabitCategory, HabitAttribute> = {
  DISCIPLINE: "DISCIPLINE",
  FOCUS: "FOCUS",
  LEARNING: "INTELLIGENCE",
  WELLNESS: "CONSISTENCY",
  FITNESS: "STRENGTH",
  ORGANIZATION: "CONSISTENCY",
};

const attributes: HabitAttribute[] = [
  "DISCIPLINE",
  "FOCUS",
  "CONSISTENCY",
  "INTELLIGENCE",
  "STRENGTH",
];

const habitSelect = {
  id: true,
  name: true,
  description: true,
  category: true,
  scheduleType: true,
  weekdays: true,
  xpReward: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const habitNotFound = () =>
  new HabitError(404, "HABIT_NOT_FOUND", "Habit not found.");
const invalidSchedule = () =>
  new HabitError(
    400,
    "INVALID_SCHEDULE",
    "Choose at least one weekday for a selected-weekday schedule.",
  );
const completionConflict = () =>
  new HabitError(
    409,
    "COMPLETION_CONFLICT",
    "The quest changed concurrently. Refresh and try again.",
  );

function prismaErrorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function throwOnTransactionConflict(error: unknown): never {
  if (["P2002", "P2034"].includes(prismaErrorCode(error) ?? "")) {
    throw completionConflict();
  }
  throw error;
}

export function getLocalDateKey(
  timeZone: string,
  instant = new Date(),
): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
  if (!year || !month || !day) {
    throw new Error("Unable to calculate the local date.");
  }
  return `${year}-${month}-${day}`;
}

function dateKeyToDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function dateKeyFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDateKey(dateKey: string, days: number): string {
  const date = dateKeyToDate(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKeyFromDate(date);
}

function dateDistance(startDate: string, endDate: string): number {
  return Math.round(
    (dateKeyToDate(endDate).valueOf() - dateKeyToDate(startDate).valueOf()) /
      86_400_000,
  );
}

function isoWeekday(dateKey: string): number {
  const day = dateKeyToDate(dateKey).getUTCDay();
  return day === 0 ? 7 : day;
}

function isScheduled(
  scheduleType: HabitScheduleType,
  weekdays: number[],
  dateKey: string,
): boolean {
  return scheduleType === "DAILY" || weekdays.includes(isoWeekday(dateKey));
}

function levelForXp(totalXp: number): number {
  return Math.floor((1 + Math.sqrt(1 + 0.08 * totalXp)) / 2);
}

function xpAtLevel(level: number): number {
  return 50 * level * (level - 1);
}

async function getCharacterEvolution(userId: string, timeZone: string, today: string) {
  const firstDate = shiftDateKey(today, -27);
  const [habits, completions] = await Promise.all([
    prisma.habit.findMany({
      where: { userId },
      select: {
        id: true,
        category: true,
        scheduleType: true,
        weekdays: true,
        createdAt: true,
        archivedAt: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.habitCompletion.findMany({
      where: {
        userId,
        localDate: {
          gte: dateKeyToDate(firstDate),
          lte: dateKeyToDate(today),
        },
      },
      select: {
        habitId: true,
        localDate: true,
        isCompleted: true,
      },
    }),
  ]);
  const earliestHabitDate = habits.length
    ? getLocalDateKey(timeZone, habits[0]!.createdAt)
    : today;
  const availableDays = Math.min(
    28,
    Math.max(0, dateDistance(earliestHabitDate, today) + 1),
  );
  const completionByHabitAndDate = new Map(
    completions.map((completion) => [
      `${completion.habitId}:${dateKeyFromDate(completion.localDate)}`,
      completion.isCompleted,
    ]),
  );
  const previousRecords: QuestPerformanceRecord[] = [];
  const currentRecords: QuestPerformanceRecord[] = [];

  for (let offset = 27; offset >= 0; offset -= 1) {
    const date = shiftDateKey(today, -offset);
    for (const habit of habits) {
      const createdDate = getLocalDateKey(timeZone, habit.createdAt);
      const archivedDate = habit.archivedAt
        ? getLocalDateKey(timeZone, habit.archivedAt)
        : null;
      if (
        createdDate > date ||
        (archivedDate !== null && archivedDate < date) ||
        !isScheduled(habit.scheduleType, habit.weekdays, date)
      ) {
        continue;
      }

      const record: QuestPerformanceRecord = {
        date,
        category: toPerformanceCategory(habit.category),
        completed:
          completionByHabitAndDate.get(`${habit.id}:${date}`) ?? false,
      };
      if (offset >= 14) {
        previousRecords.push(record);
      } else {
        currentRecords.push(record);
      }
    }
  }

  return evaluateCharacterPerformance({
    current: currentRecords,
    previous: previousRecords,
    currentWindowDays: Math.min(14, availableDays),
    previousWindowDays: Math.min(14, Math.max(0, availableDays - 14)),
  });
}

function xpTransactionRecord(
  input: {
    userId: string;
    habitId: string;
    completionId: string;
    localDate: Date;
    transitionNumber: number;
    kind: "COMPLETION_AWARD" | "COMPLETION_REVERSAL";
    amount: number;
    category: HabitCategory;
  },
) {
  return {
    ...input,
    idempotencyKey: `completion:${input.completionId}:${input.transitionNumber}`,
    attribute: categoryAttribute[input.category],
  };
}

export async function listHabits(userId: string, archived: boolean) {
  return prisma.habit.findMany({
    where: { userId, archivedAt: archived ? { not: null } : null },
    select: habitSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function createHabit(userId: string, input: CreateHabitInput) {
  return prisma.habit.create({
    data: {
      userId,
      name: input.name,
      description: input.description,
      category: input.category,
      scheduleType: input.scheduleType,
      weekdays: input.weekdays,
      xpReward: input.xpReward,
    },
    select: habitSelect,
  });
}

export async function updateHabit(
  userId: string,
  id: string,
  input: UpdateHabitInput,
) {
  const current = await prisma.habit.findFirst({
    where: { userId, id },
    select: {
      scheduleType: true,
      weekdays: true,
    },
  });
  if (!current) throw habitNotFound();

  const scheduleType = input.scheduleType ?? current.scheduleType;
  const weekdays =
    input.weekdays ??
    (input.scheduleType === "DAILY" ? [] : current.weekdays);

  if (
    (scheduleType === "WEEKDAYS" && weekdays.length === 0) ||
    (scheduleType === "DAILY" && weekdays.length > 0) ||
    new Set(weekdays).size !== weekdays.length
  ) {
    throw invalidSchedule();
  }

  const data: {
    name?: string;
    description?: string;
    category?: HabitCategory;
    scheduleType?: HabitScheduleType;
    weekdays?: number[];
    xpReward?: number;
    archivedAt?: Date | null;
  } = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description;
  if (input.category !== undefined) data.category = input.category;
  if (input.scheduleType !== undefined) data.scheduleType = scheduleType;
  if (input.weekdays !== undefined || input.scheduleType !== undefined) {
    data.weekdays = weekdays;
  }
  if (input.xpReward !== undefined) data.xpReward = input.xpReward;
  if (input.archived !== undefined) {
    data.archivedAt = input.archived ? new Date() : null;
  }

  const updated = await prisma.habit.updateMany({
    where: { userId, id },
    data,
  });
  if (updated.count !== 1) throw habitNotFound();

  return prisma.habit.findFirstOrThrow({
    where: { userId, id },
    select: habitSelect,
  });
}

export async function deleteHabit(userId: string, id: string): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        const habit = await tx.habit.findFirst({
          where: { userId, id },
          select: { id: true },
        });
        if (!habit) throw habitNotFound();

        if ((await tx.habitCompletion.count({ where: { userId, habitId: id } })) > 0) {
          throw new HabitError(
            409,
            "HABIT_HAS_HISTORY",
            "Habits with completion history must be archived instead.",
          );
        }

        const deleted = await tx.habit.deleteMany({ where: { userId, id } });
        if (deleted.count !== 1) throw habitNotFound();
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    if (prismaErrorCode(error) === "P2003") {
      throw new HabitError(
        409,
        "HABIT_HAS_HISTORY",
        "Habits with completion history must be archived instead.",
      );
    }
    throw error;
  }
}

export async function getToday(userId: string, timeZone: string) {
  const dateKey = getLocalDateKey(timeZone);
  const localDate = dateKeyToDate(dateKey);
  const habits = await prisma.habit.findMany({
    where: { userId, archivedAt: null },
    select: habitSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const scheduledHabits = habits.filter((habit) =>
    isScheduled(habit.scheduleType, habit.weekdays, dateKey),
  );
  const completions = await prisma.habitCompletion.findMany({
    where: {
      userId,
      localDate,
      habitId: { in: scheduledHabits.map((habit) => habit.id) },
    },
    select: {
      id: true,
      habitId: true,
      isCompleted: true,
      xpReward: true,
      completedAt: true,
      correctedAt: true,
    },
  });
  const completionByHabit = new Map(
    completions.map((completion) => [completion.habitId, completion]),
  );

  const quests = scheduledHabits.map((habit) => {
    const completion = completionByHabit.get(habit.id);
    return {
      habit,
      completionId: completion?.id ?? null,
      completed: completion?.isCompleted ?? false,
      earnedXp: completion?.isCompleted ? completion.xpReward : 0,
      completedAt: completion?.completedAt ?? null,
      correctedAt: completion?.correctedAt ?? null,
    };
  });

  return {
    date: dateKey,
    timeZone,
    quests,
    completedCount: quests.filter((quest) => quest.completed).length,
    scheduledCount: quests.length,
    earnedXp: quests.reduce((sum, quest) => sum + quest.earnedXp, 0),
  };
}

export async function setTodayCompletion(
  userId: string,
  habitId: string,
  input: CompleteHabitInput,
) {
  const dateKey = getLocalDateKey(input.timeZone);
  const localDate = dateKeyToDate(dateKey);

  try {
    return await prisma.$transaction(
      async (tx) => {
        const habit = await tx.habit.findFirst({
          where: { id: habitId, userId },
          select: habitSelect,
        });
        if (!habit) throw habitNotFound();

        const existing = await tx.habitCompletion.findUnique({
          where: {
            userId_habitId_localDate: {
              userId,
              habitId,
              localDate,
            },
          },
        });

        if (input.completed && habit.archivedAt) {
          throw new HabitError(
            409,
            "HABIT_ARCHIVED",
            "Archived habits cannot be completed.",
          );
        }
        if (
          input.completed &&
          !isScheduled(habit.scheduleType, habit.weekdays, dateKey)
        ) {
          throw new HabitError(
            409,
            "HABIT_NOT_SCHEDULED",
            "This habit is not scheduled for today.",
          );
        }
        if (existing?.isCompleted === input.completed) {
          return {
            completion: existing,
            awardedXp: 0,
            changed: false,
          };
        }
        if (!input.completed && !existing) {
          throw new HabitError(
            404,
            "COMPLETION_NOT_FOUND",
            "There is no completion to correct for today.",
          );
        }

        let completion;
        if (!existing) {
          completion = await tx.habitCompletion.create({
            data: {
              userId,
              habitId,
              localDate,
              timeZone: input.timeZone,
              isCompleted: true,
              xpReward: habit.xpReward,
              category: habit.category,
              completedAt: new Date(),
              transitionCount: 1,
            },
          });
        } else {
          const nextTransition = existing.transitionCount + 1;
          const update = await tx.habitCompletion.updateMany({
            where: {
              id: existing.id,
              userId,
              isCompleted: !input.completed,
              transitionCount: existing.transitionCount,
            },
            data: {
              isCompleted: input.completed,
              transitionCount: nextTransition,
              ...(input.completed
                ? { completedAt: new Date() }
                : { correctedAt: new Date() }),
            },
          });
          if (update.count !== 1) throw completionConflict();
          completion = {
            ...existing,
            isCompleted: input.completed,
            transitionCount: nextTransition,
            ...(input.completed
              ? { completedAt: new Date() }
              : { correctedAt: new Date() }),
          };
        }

        const kind = input.completed
          ? "COMPLETION_AWARD"
          : "COMPLETION_REVERSAL";
        const amount = input.completed
          ? completion.xpReward
          : -completion.xpReward;
        await tx.habitXpTransaction.create({
          data: xpTransactionRecord({
            userId,
            habitId,
            completionId: completion.id,
            localDate,
            transitionNumber: completion.transitionCount,
            kind,
            amount,
            category: completion.category,
          }),
        });

        return {
          completion,
          awardedXp: amount,
          changed: true,
        };
      },
      { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 },
    );
  } catch (error) {
    throwOnTransactionConflict(error);
  }
}

async function calculateActiveStreak(
  userId: string,
  timeZone: string,
  today: string,
) {
  const habits = await prisma.habit.findMany({
    where: { userId, archivedAt: null },
    select: {
      id: true,
      scheduleType: true,
      weekdays: true,
      createdAt: true,
    },
  });
  if (habits.length === 0) return 0;

  const completions = await prisma.habitCompletion.findMany({
    where: {
      userId,
      isCompleted: true,
      localDate: { lte: dateKeyToDate(today) },
      habitId: { in: habits.map((habit) => habit.id) },
    },
    select: { habitId: true, localDate: true },
  });
  const completionDates = new Set(
    completions.map(
      (completion) =>
        `${completion.habitId}:${dateKeyFromDate(completion.localDate)}`,
    ),
  );
  const createdDateById = new Map(
    habits.map((habit) => [
      habit.id,
      getLocalDateKey(timeZone, habit.createdAt),
    ]),
  );

  let streak = 0;
  let cursor = today;
  while (true) {
    const scheduled = habits.filter(
      (habit) =>
        (createdDateById.get(habit.id) ?? today) <= cursor &&
        isScheduled(habit.scheduleType, habit.weekdays, cursor),
    );
    if (scheduled.length > 0) {
      const completed = scheduled.every((habit) =>
        completionDates.has(`${habit.id}:${cursor}`),
      );
      if (!completed) {
        if (cursor === today) {
          cursor = shiftDateKey(cursor, -1);
          continue;
        }
        break;
      }
      streak += 1;
    }

    const earliestCreated = [...createdDateById.values()].sort()[0];
    if (!earliestCreated || cursor <= earliestCreated) break;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export async function getProgression(userId: string, timeZone: string) {
  const today = getLocalDateKey(timeZone);
  const [
    xpResult,
    attributeResult,
    recentTransactions,
    activeStreak,
    character,
  ] =
    await Promise.all([
      prisma.habitXpTransaction.aggregate({
        where: { userId },
        _sum: { amount: true },
      }),
      prisma.habitXpTransaction.groupBy({
        by: ["attribute"],
        where: { userId },
        _sum: { amount: true },
      }),
      prisma.habitXpTransaction.findMany({
        where: { userId },
        select: {
          id: true,
          localDate: true,
          createdAt: true,
          kind: true,
          amount: true,
          category: true,
          attribute: true,
          habit: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
      }),
      calculateActiveStreak(userId, timeZone, today),
      getCharacterEvolution(userId, timeZone, today),
    ]);

  const totalXp = xpResult._sum.amount ?? 0;
  if (totalXp < 0) {
    throw new Error("The habit XP ledger has an invalid negative balance.");
  }
  const level = levelForXp(totalXp);
  const currentLevelXp = totalXp - xpAtLevel(level);
  const xpToNextLevel = xpAtLevel(level + 1) - xpAtLevel(level);
  const attributePoints = new Map(
    attributeResult.map((item) => [item.attribute, item._sum.amount ?? 0]),
  );

  return {
    totalXp,
    level,
    currentLevelXp,
    xpToNextLevel,
    levelProgressPercent:
      xpToNextLevel === 0
        ? 0
        : Math.floor((currentLevelXp / xpToNextLevel) * 100),
    activeStreak,
    character,
    attributes: attributes.map((attribute) => ({
      name: attribute,
      xp: attributePoints.get(attribute) ?? 0,
    })),
    recentXp: recentTransactions.map((transaction) => ({
      ...transaction,
      date: dateKeyFromDate(transaction.localDate),
    })),
  };
}

export async function getHabitHistory(
  userId: string,
  query: HabitHistoryQuery,
) {
  const today = getLocalDateKey(query.timeZone);
  const numberOfDays = query.range === "week" ? 7 : 30;
  const startDate = shiftDateKey(today, -(numberOfDays - 1));
  const start = dateKeyToDate(startDate);
  const end = dateKeyToDate(today);
  const habitWhere = {
    userId,
    ...(query.habitId ? { id: query.habitId } : {}),
  };
  const [habits, completions, transactions] = await Promise.all([
    prisma.habit.findMany({
      where: habitWhere,
      select: {
        id: true,
        name: true,
        category: true,
        scheduleType: true,
        weekdays: true,
        createdAt: true,
        archivedAt: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.habitCompletion.findMany({
      where: {
        userId,
        localDate: { gte: start, lte: end },
        ...(query.habitId ? { habitId: query.habitId } : {}),
      },
      select: {
        id: true,
        habitId: true,
        localDate: true,
        isCompleted: true,
        xpReward: true,
        completedAt: true,
        correctedAt: true,
        habit: { select: { id: true, name: true, category: true } },
      },
      orderBy: [{ localDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.habitXpTransaction.findMany({
      where: {
        userId,
        localDate: { gte: start, lte: end },
        ...(query.habitId ? { habitId: query.habitId } : {}),
      },
      select: {
        id: true,
        localDate: true,
        createdAt: true,
        kind: true,
        amount: true,
        category: true,
        attribute: true,
        habit: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ]);
  const completionMap = new Map(
    completions.map((completion) => [
      `${completion.habitId}:${dateKeyFromDate(completion.localDate)}`,
      completion,
    ]),
  );

  const days = [];
  let streakRun = 0;
  let scheduledQuestCount = 0;
  let completedQuestCount = 0;
  let earnedXp = 0;
  for (let offset = numberOfDays - 1; offset >= 0; offset -= 1) {
    const date = shiftDateKey(today, -offset);
    const scheduledHabits = habits.filter((habit) => {
      const createdDate = getLocalDateKey(query.timeZone, habit.createdAt);
      const archivedDate = habit.archivedAt
        ? getLocalDateKey(query.timeZone, habit.archivedAt)
        : null;
      return (
        createdDate <= date &&
        (!archivedDate || archivedDate >= date) &&
        isScheduled(habit.scheduleType, habit.weekdays, date)
      );
    });
    const quests = scheduledHabits.map((habit) => {
      const completion = completionMap.get(`${habit.id}:${date}`);
      return {
        habitId: habit.id,
        habitName: habit.name,
        category: habit.category,
        completed: completion?.isCompleted ?? false,
        completionId: completion?.id ?? null,
        earnedXp:
          completion?.isCompleted === true ? completion.xpReward : 0,
      };
    });
    const completedCount = quests.filter((quest) => quest.completed).length;
    const isStreakDay =
      quests.length > 0 && completedCount === scheduledHabits.length;
    if (isStreakDay) {
      streakRun += 1;
    } else if (quests.length > 0) {
      streakRun = 0;
    }

    const dayTransactions = transactions.filter(
      (transaction) => dateKeyFromDate(transaction.localDate) === date,
    );
    const dayXp = dayTransactions.reduce(
      (sum, transaction) => sum + transaction.amount,
      0,
    );
    scheduledQuestCount += quests.length;
    completedQuestCount += completedCount;
    earnedXp += dayXp;
    days.push({
      date,
      scheduledCount: quests.length,
      completedCount,
      completionPercent:
        quests.length === 0
          ? 0
          : Math.round((completedCount / quests.length) * 100),
      streakDay: isStreakDay,
      streakRun,
      earnedXp: dayXp,
      quests,
    });
  }

  return {
    range: query.range,
    timeZone: query.timeZone,
    startDate,
    endDate: today,
    summary: {
      scheduledQuestCount,
      completedQuestCount,
      completionPercent:
        scheduledQuestCount === 0
          ? 0
          : Math.round((completedQuestCount / scheduledQuestCount) * 100),
      earnedXp,
      completedTrainingDays: days.filter((day) => day.streakDay).length,
      longestStreakInRange: Math.max(0, ...days.map((day) => day.streakRun)),
    },
    days: days.reverse(),
    xpHistory: transactions.map((transaction) => ({
      ...transaction,
      date: dateKeyFromDate(transaction.localDate),
    })),
  };
}
