import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { test } from "node:test";

const token = "after-hours-mcp-test-token-0123456789abcdef0123456789abcdef";
const email = `mcp-integration-${randomUUID()}@example.test`;
process.env.MCP_API_TOKEN = token;
process.env.MCP_USER_EMAIL = email;

const [{ default: app }, { prisma }] = await Promise.all([
  import("../src/app.js"),
  import("../src/lib/prisma.js"),
]);

test("MCP endpoint authenticates requests and persists account-scoped goals and examinations", async (t) => {
  const user = await prisma.user.create({
    data: { email, passwordHash: "not-used-by-mcp-integration-tests" },
    select: { id: true },
  });
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}/mcp`;
  const send = (body: unknown, authToken = token, method = "POST") =>
    fetch(baseUrl, {
      method,
      headers: {
        authorization: `Bearer ${authToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });

  try {
    await t.test("rejects missing or invalid bearer credentials", async () => {
      const missing = await fetch(baseUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      });
      assert.equal(missing.status, 401);
      assert.equal((await send({ jsonrpc: "2.0", id: 1, method: "initialize" }, "wrong-token")).status, 401);
      assert.equal((await send({}, token, "GET")).status, 405);
    });

    const initialized = await send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test-client", version: "1.0.0" } },
    });
    assert.equal(initialized.status, 200);
    assert.equal(initialized.headers.get("mcp-protocol-version"), "2025-11-25");
    assert.equal((await initialized.json()).result.protocolVersion, "2025-11-25");

    await t.test("advertises the five supported tools", async () => {
      const response = await send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.deepEqual(result.result.tools.map((item: { name: string }) => item.name), [
        "get_today", "create_goal", "update_goal", "record_exam", "get_weak_areas",
      ]);
    });

    let goalId = "";
    await t.test("creates, reads, and completes a daily goal", async () => {
      const created = await send({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "create_goal", arguments: {
          title: "Independently implement IQR analysis",
          category: "MACHINE_LEARNING",
          date: "2026-12-04",
        } },
      });
      assert.equal(created.status, 200);
      const createdResult = (await created.json()).result.structuredContent;
      assert.equal(createdResult.created, true);
      goalId = createdResult.goal.id;

      const read = await send({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "get_today", arguments: { date: "2026-12-04" } },
      });
      const readResult = (await read.json()).result.structuredContent;
      assert.equal(readResult.total, 1);
      assert.equal(readResult.goals[0].id, goalId);

      const updated = await send({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "update_goal", arguments: { goalId, status: "COMPLETED" } },
      });
      assert.equal((await updated.json()).result.structuredContent.goal.status, "COMPLETED");
    });

    await t.test("records exam results and aggregates recurring weak areas", async () => {
      const recorded = await send({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "record_exam", arguments: {
          subject: "Machine Learning",
          topic: "Exploratory Data Analysis",
          score: 7,
          maxScore: 10,
          strengths: ["Correctly identified skewness"],
          weaknesses: ["Interpreting box plots"],
          lessonDate: "2026-12-04",
        } },
      });
      assert.equal((await recorded.json()).result.structuredContent.saved, true);

      const weak = await send({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "get_weak_areas", arguments: {} },
      });
      const weakResult = (await weak.json()).result.structuredContent;
      assert.equal(weakResult.examinationsReviewed, 1);
      assert.equal(weakResult.recurringWeaknesses[0].area, "Interpreting box plots");
    });

    await t.test("rejects caller-supplied account identifiers", async () => {
      const response = await send({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "create_goal", arguments: {
          title: "Attempt cross-account write",
          category: "OTHER",
          userId: randomUUID(),
        } },
      });
      assert.equal((await response.json()).result.isError, true);
      assert.equal(await prisma.dailyGoal.count({ where: { userId: user.id } }), 1);
    });

    const notification = await send({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notification.status, 202);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.user.delete({ where: { id: user.id } });
  }
});
