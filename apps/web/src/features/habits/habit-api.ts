import { apiRequest } from "@/lib/api-client";
import type {
  Habit,
  HabitCategory,
  HabitHistory,
  HabitProgression,
  HabitScheduleType,
  TodayQuests,
} from "./types";

export interface HabitInput {
  name: string;
  description: string;
  category: HabitCategory;
  scheduleType: HabitScheduleType;
  weekdays: number[];
  xpReward: number;
}

function queryString(values: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, value);
  }
  return query.toString();
}

export const habitApi = {
  list(archived = false, signal?: AbortSignal): Promise<{ habits: Habit[] }> {
    return apiRequest(`/habits?${queryString({ archived: String(archived) })}`, {
      expectedStatus: 200,
      signal,
    });
  },

  create(input: HabitInput): Promise<{ habit: Habit }> {
    return apiRequest("/habits", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  update(
    id: string,
    input: Partial<HabitInput> & { archived?: boolean },
  ): Promise<{ habit: Habit }> {
    return apiRequest(`/habits/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  delete(id: string): Promise<void> {
    return apiRequest(`/habits/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  today(timeZone: string, signal?: AbortSignal): Promise<TodayQuests> {
    return apiRequest(`/habits/today?${queryString({ timeZone })}`, {
      expectedStatus: 200,
      signal,
    });
  },

  setCompletion(
    id: string,
    completed: boolean,
    timeZone: string,
  ): Promise<{
    completion: {
      id: string;
      isCompleted: boolean;
      transitionCount: number;
    };
    awardedXp: number;
    changed: boolean;
  }> {
    return apiRequest(`/habits/${encodeURIComponent(id)}/completion`, {
      method: "PUT",
      body: { completed, timeZone },
      expectedStatus: 200,
    });
  },

  progression(timeZone: string, signal?: AbortSignal): Promise<HabitProgression> {
    return apiRequest(`/habits/progression?${queryString({ timeZone })}`, {
      expectedStatus: 200,
      signal,
    });
  },

  history(
    range: "week" | "month",
    timeZone: string,
    habitId?: string,
    signal?: AbortSignal,
  ): Promise<HabitHistory> {
    return apiRequest(
      `/habits/history?${queryString({ range, timeZone, habitId })}`,
      { expectedStatus: 200, signal },
    );
  },
};
