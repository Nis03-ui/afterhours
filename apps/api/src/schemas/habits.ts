import { z } from "zod";

const habitNameSchema = z.string().trim().min(1).max(80);
const habitDescriptionSchema = z.string().trim().max(500);
const weekdaysSchema = z.array(z.number().int().min(1).max(7)).max(7);
const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((timeZone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return true;
    } catch {
      return false;
    }
  });

function validateSchedule(
  value: { scheduleType?: string; weekdays?: number[] },
  context: z.RefinementCtx,
) {
  if (
    value.weekdays &&
    new Set(value.weekdays).size !== value.weekdays.length
  ) {
    context.addIssue({
      code: "custom",
      path: ["weekdays"],
      message: "Selected weekdays must be unique.",
    });
  }

  if (
    value.scheduleType === "DAILY" &&
    value.weekdays !== undefined &&
    value.weekdays.length > 0
  ) {
    context.addIssue({
      code: "custom",
      path: ["weekdays"],
      message: "Daily habits cannot include selected weekdays.",
    });
  }

  if (
    value.scheduleType === "WEEKDAYS" &&
    value.weekdays !== undefined &&
    value.weekdays.length === 0
  ) {
    context.addIssue({
      code: "custom",
      path: ["weekdays"],
      message: "Select at least one weekday.",
    });
  }
}

export const habitIdSchema = z.uuid();

export const createHabitSchema = z
  .object({
    name: habitNameSchema,
    description: habitDescriptionSchema.default(""),
    category: z.enum([
      "DISCIPLINE",
      "FOCUS",
      "LEARNING",
      "WELLNESS",
      "FITNESS",
      "ORGANIZATION",
    ]),
    scheduleType: z.enum(["DAILY", "WEEKDAYS"]),
    weekdays: weekdaysSchema.default([]),
    xpReward: z.number().int().min(1).max(100),
  })
  .strict()
  .superRefine(validateSchedule);

export const updateHabitSchema = z
  .object({
    name: habitNameSchema.optional(),
    description: habitDescriptionSchema.optional(),
    category: z
      .enum([
        "DISCIPLINE",
        "FOCUS",
        "LEARNING",
        "WELLNESS",
        "FITNESS",
        "ORGANIZATION",
      ])
      .optional(),
    scheduleType: z.enum(["DAILY", "WEEKDAYS"]).optional(),
    weekdays: weekdaysSchema.optional(),
    xpReward: z.number().int().min(1).max(100).optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0)
  .superRefine(validateSchedule);

export const listHabitsQuerySchema = z
  .object({
    archived: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .default(false),
  })
  .strict();

export const timeZoneQuerySchema = z
  .object({
    timeZone: timeZoneSchema,
  })
  .strict();

export const completeHabitSchema = z
  .object({
    completed: z.boolean(),
    timeZone: timeZoneSchema,
  })
  .strict();

export const habitHistoryQuerySchema = z
  .object({
    range: z.enum(["week", "month"]).default("week"),
    timeZone: timeZoneSchema,
    habitId: habitIdSchema.optional(),
  })
  .strict();

export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;
export type ListHabitsQuery = z.infer<typeof listHabitsQuerySchema>;
export type CompleteHabitInput = z.infer<typeof completeHabitSchema>;
export type HabitHistoryQuery = z.infer<typeof habitHistoryQuerySchema>;
