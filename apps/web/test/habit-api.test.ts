import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "../src/lib/api-client";
import { habitApi } from "../src/features/habits/habit-api";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

function installResponses(responses: Response[]) {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    const response = responses.shift();
    if (!response) throw new Error("Unexpected API request.");
    return response;
  };
  return requests;
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiBaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  } else {
    process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  }
});

test("habit API uses authenticated CRUD and safe deletion contracts", async () => {
  const habit = {
    id: "47a74403-7732-4c12-9470-b050cd54f3d9",
    name: "Read a proof",
    description: "",
    category: "LEARNING",
    scheduleType: "WEEKDAYS",
    weekdays: [1, 3, 5],
    xpReward: 20,
    archivedAt: null,
    createdAt: "2026-11-30T12:00:00.000Z",
    updatedAt: "2026-11-30T12:00:00.000Z",
  };
  const requests = installResponses([
    jsonResponse({ habits: [habit] }),
    jsonResponse({ habits: [] }),
    jsonResponse({ habit }, 201),
    jsonResponse({ habit }),
    new Response(null, { status: 204 }),
  ]);

  assert.deepEqual(await habitApi.list(false), { habits: [habit] });
  assert.deepEqual(await habitApi.list(true), { habits: [] });
  assert.deepEqual(
    await habitApi.create({
      name: habit.name,
      description: "",
      category: "LEARNING",
      scheduleType: "WEEKDAYS",
      weekdays: [1, 3, 5],
      xpReward: 20,
    }),
    { habit },
  );
  assert.deepEqual(
    await habitApi.update(habit.id, { archived: true }),
    { habit },
  );
  await habitApi.delete(habit.id);

  assert.deepEqual(
    requests.map(({ url, init }) => [
      url.pathname,
      url.searchParams.get("archived"),
      init?.method ?? "GET",
      init?.credentials,
    ]),
    [
      ["/habits", "false", "GET", "include"],
      ["/habits", "true", "GET", "include"],
      ["/habits", null, "POST", "include"],
      [`/habits/${habit.id}`, null, "PATCH", "include"],
      [`/habits/${habit.id}`, null, "DELETE", "include"],
    ],
  );
});

test("daily quest requests preserve time-zone and completion correction payloads", async () => {
  const response = {
    date: "2026-12-01",
    timeZone: "Asia/Kathmandu",
    quests: [],
    completedCount: 0,
    scheduledCount: 0,
    earnedXp: 0,
  };
  const requests = installResponses([
    jsonResponse(response),
    jsonResponse({
      completion: {
        id: "46fdd5ba-52c7-4ab5-91d1-7aa1059ba129",
        isCompleted: false,
        transitionCount: 2,
      },
      awardedXp: -20,
      changed: true,
    }),
  ]);

  assert.deepEqual(await habitApi.today("Asia/Kathmandu"), response);
  const correction = await habitApi.setCompletion(
    "47a74403-7732-4c12-9470-b050cd54f3d9",
    false,
    "Asia/Kathmandu",
  );
  assert.equal(correction.awardedXp, -20);
  assert.equal(correction.completion.isCompleted, false);
  assert.equal(
    requests[0]?.url.searchParams.get("timeZone"),
    "Asia/Kathmandu",
  );
  assert.equal(requests[1]?.init?.method, "PUT");
  assert.equal(
    requests[1]?.init?.body,
    JSON.stringify({ completed: false, timeZone: "Asia/Kathmandu" }),
  );
  assert.equal(requests[1]?.init?.credentials, "include");
});

test("progression and history requests encode filters and retain service errors", async () => {
  const progression = {
    totalXp: 20,
    level: 1,
    currentLevelXp: 20,
    xpToNextLevel: 100,
    levelProgressPercent: 20,
    activeStreak: 1,
    attributes: [{ name: "INTELLIGENCE", xp: 20 }],
    recentXp: [],
  };
  const history = {
    range: "month",
    timeZone: "UTC",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    summary: {
      scheduledQuestCount: 1,
      completedQuestCount: 1,
      completionPercent: 100,
      earnedXp: 20,
      completedTrainingDays: 1,
      longestStreakInRange: 1,
    },
    days: [],
    xpHistory: [],
  };
  const requests = installResponses([
    jsonResponse(progression),
    jsonResponse(history),
    jsonResponse(
      {
        error: {
          code: "HABIT_HAS_HISTORY",
          message: "Archive this habit instead.",
        },
      },
      409,
    ),
  ]);

  assert.deepEqual(await habitApi.progression("UTC"), progression);
  assert.deepEqual(
    await habitApi.history(
      "month",
      "UTC",
      "47a74403-7732-4c12-9470-b050cd54f3d9",
    ),
    history,
  );
  assert.equal(requests[0]?.url.pathname, "/habits/progression");
  assert.equal(requests[0]?.url.searchParams.get("timeZone"), "UTC");
  assert.deepEqual(
    Object.fromEntries(requests[1]?.url.searchParams.entries() ?? []),
    {
      range: "month",
      timeZone: "UTC",
      habitId: "47a74403-7732-4c12-9470-b050cd54f3d9",
    },
  );
  await assert.rejects(habitApi.delete("habit-id"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    assert.equal(error.code, "HABIT_HAS_HISTORY");
    return true;
  });
});
