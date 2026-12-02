import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import {
  createSessionToken,
  hashSessionToken,
  sessionCookieName,
  sessionLifetimeMs,
} from "../src/lib/session-token.js";
import { getLocalDateKey } from "../src/services/habits.js";

type TestUser = { id: string; cookie: string };
const testEmailPrefix = `habit-api-test-${randomUUID()}-`;

async function createTestUser(): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      email: `${testEmailPrefix}${randomUUID()}@example.test`,
      passwordHash: "not-used-by-habit-integration-tests",
    },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + sessionLifetimeMs),
    },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

function isoWeekday(dateKey: string): number {
  const weekday = new Date(`${dateKey}T00:00:00.000Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

test("local dates follow the requested time zone across a UTC day boundary", () => {
  const instant = new Date("2026-11-30T23:30:00.000Z");
  assert.equal(getLocalDateKey("UTC", instant), "2026-11-30");
  assert.equal(getLocalDateKey("Asia/Kathmandu", instant), "2026-12-01");
  assert.equal(getLocalDateKey("Pacific/Honolulu", instant), "2026-11-30");
});

test("habit API enforces ownership, scheduling, completion, ledger and progression rules", async (t) => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const send = (
    path: string,
    cookie: string | undefined,
    method = "GET",
    body?: unknown,
  ) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  try {
    const preflight = await fetch(
      `${baseUrl}/habits/00000000-0000-4000-8000-000000000000/completion`,
      {
        method: "OPTIONS",
        headers: {
          origin: env.WEB_ORIGIN,
          "access-control-request-method": "PUT",
          "access-control-request-headers": "content-type",
        },
      },
    );
    assert.equal(preflight.status, 204);
    assert.ok(
      preflight.headers
        .get("access-control-allow-methods")
        ?.split(",")
        .map((method) => method.trim())
        .includes("PUT"),
    );

    const unauthenticated = await send("/habits", undefined);
    assert.equal(unauthenticated.status, 401);
    const unauthenticatedCreate = await send(
      "/habits",
      undefined,
      "POST",
      { name: "No session" },
    );
    assert.equal(unauthenticatedCreate.status, 401);

    const userA = await createTestUser();
    const userB = await createTestUser();

    const today = getLocalDateKey("UTC");
    const weekday = isoWeekday(today);
    const nextWeekday = weekday === 7 ? 1 : weekday + 1;
    const createHabit = async (
      cookie: string,
      input: {
        name: string;
        category: string;
        xpReward: number;
        scheduleType?: "DAILY" | "WEEKDAYS";
        weekdays?: number[];
      },
    ) =>
      send("/habits", cookie, "POST", {
        description: "",
        scheduleType: "DAILY",
        weekdays: [],
        ...input,
      });

    const created = await createHabit(userA.cookie, {
      name: "Read a proof",
      category: "LEARNING",
      xpReward: 25,
    });
    assert.equal(created.status, 201);
    const learningHabit = (await created.json()).habit;

    const selectedWeekday = await createHabit(userA.cookie, {
      name: "Weekly review",
      category: "ORGANIZATION",
      xpReward: 10,
      scheduleType: "WEEKDAYS",
      weekdays: [nextWeekday],
    });
    assert.equal(selectedWeekday.status, 201);
    const weekdayHabit = (await selectedWeekday.json()).habit;

    const invalidSchedule = await createHabit(userA.cookie, {
      name: "Duplicate days",
      category: "FOCUS",
      xpReward: 10,
      scheduleType: "WEEKDAYS",
      weekdays: [weekday, weekday],
    });
    assert.equal(invalidSchedule.status, 400);

    const invalidZone = await send("/habits/today?timeZone=not-a-zone", userA.cookie);
    assert.equal(invalidZone.status, 400);

    const todayBefore = await send("/habits/today?timeZone=UTC", userA.cookie);
    const todayBody = await todayBefore.json();
    assert.equal(todayBody.date, today);
    assert.ok(
      todayBody.quests.some(
        (quest: { habit: { id: string } }) =>
          quest.habit.id === learningHabit.id,
      ),
    );
    assert.ok(
      !todayBody.quests.some(
        (quest: { habit: { id: string } }) =>
          quest.habit.id === weekdayHabit.id,
      ),
    );
    const unscheduledCompletion = await send(
      `/habits/${weekdayHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal(unscheduledCompletion.status, 409);

    const updated = await send(
      `/habits/${weekdayHabit.id}`,
      userA.cookie,
      "PATCH",
      {
        name: "Weekly review, refined",
        category: "DISCIPLINE",
        xpReward: 15,
        scheduleType: "WEEKDAYS",
        weekdays: [weekday],
      },
    );
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).habit.name, "Weekly review, refined");

    const invalidUpdate = await send(
      `/habits/${weekdayHabit.id}`,
      userA.cookie,
      "PATCH",
      { scheduleType: "WEEKDAYS", weekdays: [] },
    );
    assert.equal(invalidUpdate.status, 400);

    const todayAfterEdit = await send(
      "/habits/today?timeZone=UTC",
      userA.cookie,
    );
    assert.ok(
      (await todayAfterEdit.json()).quests.some(
        (quest: { habit: { id: string } }) =>
          quest.habit.id === weekdayHabit.id,
      ),
    );

    const foreignList = await send("/habits", userB.cookie);
    assert.deepEqual((await foreignList.json()).habits, []);
    const foreignProgression = await send(
      "/habits/progression?timeZone=UTC",
      userB.cookie,
    );
    const isolatedProgression = await foreignProgression.json();
    assert.equal(isolatedProgression.totalXp, 0);
    assert.equal(isolatedProgression.character.archetype, null);
    assert.equal(
      isolatedProgression.character.current.completion.rate,
      null,
    );
    for (const [method, path, body] of [
      ["PATCH", `/habits/${learningHabit.id}`, { name: "Intrude" }],
      [
        "PUT",
        `/habits/${learningHabit.id}/completion`,
        { completed: true, timeZone: "UTC" },
      ],
      ["DELETE", `/habits/${learningHabit.id}`, undefined],
    ] as const) {
      const response = await send(path, userB.cookie, method, body);
      assert.equal(response.status, 404);
    }

    const localToday = getLocalDateKey("Asia/Kathmandu");
    const localQuest = await send(
      "/habits/today?timeZone=Asia%2FKathmandu",
      userA.cookie,
    );
    assert.equal((await localQuest.json()).date, localToday);

    const firstCompletion = await send(
      `/habits/${learningHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal(firstCompletion.status, 200);
    assert.equal((await firstCompletion.json()).awardedXp, 25);
    const duplicateCompletion = await send(
      `/habits/${learningHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal((await duplicateCompletion.json()).changed, false);

    const correction = await send(
      `/habits/${learningHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: false, timeZone: "UTC" },
    );
    assert.equal((await correction.json()).awardedXp, -25);
    const duplicateCorrection = await send(
      `/habits/${learningHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: false, timeZone: "UTC" },
    );
    assert.equal((await duplicateCorrection.json()).changed, false);

    const restoredCompletion = await send(
      `/habits/${learningHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal((await restoredCompletion.json()).awardedXp, 25);

    const categories = [
      ["FOCUS", "Train attention", 15],
      ["WELLNESS", "Protect recovery", 10],
      ["FITNESS", "Strength session", 10],
      ["ORGANIZATION", "Plan tomorrow", 10],
    ] as const;
    const categoryHabits = [];
    for (const [category, name, xpReward] of categories) {
      const response = await createHabit(userA.cookie, {
        name,
        category,
        xpReward,
      });
      assert.equal(response.status, 201);
      categoryHabits.push((await response.json()).habit);
    }

    const disciplineCompletion = await send(
      `/habits/${weekdayHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal(disciplineCompletion.status, 200);
    for (const habit of categoryHabits) {
      const response = await send(
        `/habits/${habit.id}/completion`,
        userA.cookie,
        "PUT",
        { completed: true, timeZone: "UTC" },
      );
      assert.equal(response.status, 200);
    }

    const progressionResponse = await send(
      "/habits/progression?timeZone=UTC",
      userA.cookie,
    );
    assert.equal(progressionResponse.status, 200);
    const progression = await progressionResponse.json();
    assert.equal(progression.totalXp, 85);
    assert.deepEqual(
      Object.fromEntries(
        progression.attributes.map(
          (attribute: { name: string; xp: number }) => [
            attribute.name,
            attribute.xp,
          ],
        ),
      ),
      {
        DISCIPLINE: 15,
        FOCUS: 15,
        CONSISTENCY: 20,
        INTELLIGENCE: 25,
        STRENGTH: 10,
      },
    );
    assert.equal(progression.level, 1);
    assert.equal(progression.currentLevelXp, 85);
    assert.equal(progression.xpToNextLevel, 100);
    assert.ok(progression.activeStreak >= 1);

    const historyResponse = await send(
      "/habits/history?range=week&timeZone=UTC",
      userA.cookie,
    );
    assert.equal(historyResponse.status, 200);
    const history = await historyResponse.json();
    assert.equal(history.endDate, today);
    assert.ok(history.summary.scheduledQuestCount >= 6);
    assert.ok(
      history.xpHistory.some(
        (transaction: { kind: string; amount: number }) =>
          transaction.kind === "COMPLETION_REVERSAL" &&
          transaction.amount === -25,
      ),
    );

    const learningCompletion = await prisma.habitCompletion.findUniqueOrThrow({
      where: {
        userId_habitId_localDate: {
          userId: userA.id,
          habitId: learningHabit.id,
          localDate: new Date(`${today}T00:00:00.000Z`),
        },
      },
    });
    const learningTransactions = await prisma.habitXpTransaction.findMany({
      where: { userId: userA.id, completionId: learningCompletion.id },
      orderBy: { transitionNumber: "asc" },
    });
    assert.deepEqual(
      learningTransactions.map((transaction) => [
        transaction.kind,
        transaction.amount,
        transaction.transitionNumber,
      ]),
      [
        ["COMPLETION_AWARD", 25, 1],
        ["COMPLETION_REVERSAL", -25, 2],
        ["COMPLETION_AWARD", 25, 3],
      ],
    );
    await assert.rejects(
      prisma.habitXpTransaction.updateMany({
        where: { id: learningTransactions[0]?.id },
        data: { amount: 99 },
      }),
    );

    const rollbackHabitResponse = await createHabit(userA.cookie, {
      name: "Transaction rollback probe",
      category: "FOCUS",
      xpReward: 15,
    });
    const rollbackHabit = (await rollbackHabitResponse.json()).habit;
    await send(
      `/habits/${rollbackHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    await send(
      `/habits/${rollbackHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: false, timeZone: "UTC" },
    );
    const rollbackCompletion = await prisma.habitCompletion.findUniqueOrThrow({
      where: {
        userId_habitId_localDate: {
          userId: userA.id,
          habitId: rollbackHabit.id,
          localDate: new Date(`${today}T00:00:00.000Z`),
        },
      },
    });
    await prisma.habitXpTransaction.create({
      data: {
        userId: userA.id,
        habitId: rollbackHabit.id,
        completionId: rollbackCompletion.id,
        localDate: rollbackCompletion.localDate,
        transitionNumber: 99,
        idempotencyKey: `completion:${rollbackCompletion.id}:3`,
        kind: "COMPLETION_AWARD",
        amount: 1,
        category: "FOCUS",
        attribute: "FOCUS",
      },
    });
    const balanceBeforeFailedRequest = await prisma.habitXpTransaction.aggregate({
      where: { userId: userA.id },
      _sum: { amount: true },
    });
    const failedCompletion = await send(
      `/habits/${rollbackHabit.id}/completion`,
      userA.cookie,
      "PUT",
      { completed: true, timeZone: "UTC" },
    );
    assert.equal(failedCompletion.status, 409);
    const completionAfterFailure = await prisma.habitCompletion.findUniqueOrThrow(
      { where: { id: rollbackCompletion.id } },
    );
    assert.equal(completionAfterFailure.isCompleted, false);
    assert.equal(completionAfterFailure.transitionCount, 2);
    const balanceAfterFailedRequest = await prisma.habitXpTransaction.aggregate({
      where: { userId: userA.id },
      _sum: { amount: true },
    });
    assert.equal(
      balanceAfterFailedRequest._sum.amount,
      balanceBeforeFailedRequest._sum.amount,
    );

    const unsafeDelete = await send(
      `/habits/${learningHabit.id}`,
      userA.cookie,
      "DELETE",
    );
    assert.equal(unsafeDelete.status, 409);
    const archived = await send(
      `/habits/${learningHabit.id}`,
      userA.cookie,
      "PATCH",
      { archived: true },
    );
    assert.equal((await archived.json()).habit.archivedAt !== null, true);
    const archivedList = await send("/habits?archived=true", userA.cookie);
    assert.ok(
      (await archivedList.json()).habits.some(
        (habit: { id: string }) => habit.id === learningHabit.id,
      ),
    );

    const safeDelete = await send(
      `/habits/${weekdayHabit.id}`,
      userA.cookie,
      "DELETE",
    );
    assert.equal(safeDelete.status, 409);

    const disposable = await createHabit(userA.cookie, {
      name: "Unstarted practice",
      category: "DISCIPLINE",
      xpReward: 5,
    });
    const disposableHabit = (await disposable.json()).habit;
    const deleted = await send(
      `/habits/${disposableHabit.id}`,
      userA.cookie,
      "DELETE",
    );
    assert.equal(deleted.status, 204);
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        const users = await tx.user.findMany({
          where: { email: { startsWith: testEmailPrefix } },
          select: { id: true },
        });
        const ids = users.map((user) => user.id);
        if (ids.length > 0) {
          await tx.$executeRaw`ALTER TABLE "HabitXpTransaction" DISABLE TRIGGER "HabitXpTransaction_append_only"`;
          await tx.habitXpTransaction.deleteMany({
            where: { userId: { in: ids } },
          });
          await tx.habitCompletion.deleteMany({
            where: { userId: { in: ids } },
          });
          await tx.habit.deleteMany({ where: { userId: { in: ids } } });
          await tx.session.deleteMany({ where: { userId: { in: ids } } });
          await tx.user.deleteMany({ where: { id: { in: ids } } });
          await tx.$executeRaw`ALTER TABLE "HabitXpTransaction" ENABLE TRIGGER "HabitXpTransaction_append_only"`;
        }
      }, { maxWait: 10_000, timeout: 60_000 });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      await prisma.$disconnect();
    }
  }
});
