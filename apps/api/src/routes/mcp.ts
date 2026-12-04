import { timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

const router = Router();
const supportedProtocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Date must be a real calendar date in YYYY-MM-DD format.");

const categorySchema = z.enum(["MACHINE_LEARNING", "DSA", "UNIVERSITY", "PROJECT", "OTHER"]);
const statusSchema = z.enum(["TODO", "IN_PROGRESS", "COMPLETED"]);

const tools = [
  {
    name: "get_today",
    description: "Read the user's daily goals and completion status for a date. Defaults to today's date in Asia/Kathmandu.",
    inputSchema: { type: "object", properties: { date: { type: "string", description: "Local date in YYYY-MM-DD format; defaults to today in Nepal." } }, additionalProperties: false },
  },
  {
    name: "create_goal",
    description: "Create a one-off daily goal in After Hours. This is separate from recurring habits.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 200 },
        description: { type: "string", maxLength: 4000 },
        category: { type: "string", enum: ["MACHINE_LEARNING", "DSA", "UNIVERSITY", "PROJECT", "OTHER"] },
        date: { type: "string", description: "Local date in YYYY-MM-DD format; defaults to today in Nepal." },
        priority: { type: "string", enum: ["LOW", "NORMAL", "HIGH"] },
      },
      required: ["title", "category"],
      additionalProperties: false,
    },
  },
  {
    name: "update_goal",
    description: "Update a daily goal's status. Use COMPLETED only when the user confirms the work is complete.",
    inputSchema: {
      type: "object",
      properties: {
        goalId: { type: "string", format: "uuid" },
        status: { type: "string", enum: ["TODO", "IN_PROGRESS", "COMPLETED"] },
      },
      required: ["goalId", "status"],
      additionalProperties: false,
    },
  },
  {
    name: "record_exam",
    description: "Save an examination result in After Hours, including strengths, weaknesses, and examiner feedback.",
    inputSchema: {
      type: "object",
      properties: {
        subject: { type: "string", minLength: 1, maxLength: 120 },
        topic: { type: "string", minLength: 1, maxLength: 200 },
        score: { type: "number", minimum: 0 },
        maxScore: { type: "number", exclusiveMinimum: 0 },
        feedback: { type: "string", maxLength: 10000 },
        strengths: { type: "array", items: { type: "string", maxLength: 500 }, maxItems: 20 },
        weaknesses: { type: "array", items: { type: "string", maxLength: 500 }, maxItems: 20 },
        lessonDate: { type: "string", description: "Date of the lesson in YYYY-MM-DD format; defaults to today in Nepal." },
      },
      required: ["subject", "topic", "score", "maxScore"],
      additionalProperties: false,
    },
  },
  {
    name: "get_weak_areas",
    description: "Summarize recurring weak areas from the user's latest 20 saved examinations.",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 20 } }, additionalProperties: false },
  },
] as const;

function safeTokenMatch(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer);
}

function todayInKathmandu(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function jsonRpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function resolveUserId(): Promise<string | null> {
  if (!env.MCP_USER_EMAIL) return null;
  const user = await prisma.user.findUnique({
    where: { email: env.MCP_USER_EMAIL },
    select: { id: true },
  });
  return user?.id ?? null;
}

async function runTool(name: string, rawArgs: unknown, userId: string): Promise<unknown> {
  if (name === "get_today") {
    const parsed = z.object({ date: dateSchema.optional() }).strict().safeParse(rawArgs ?? {});
    if (!parsed.success) throw new Error("Invalid date. Use YYYY-MM-DD.");
    const date = parsed.data.date ?? todayInKathmandu();
    const goals = await prisma.dailyGoal.findMany({
      where: { userId, localDate: new Date(`${date}T00:00:00.000Z`) },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true, title: true, description: true, category: true, status: true, priority: true, position: true, completedAt: true },
    });
    return { date, total: goals.length, completed: goals.filter((goal) => goal.status === "COMPLETED").length, goals };
  }

  if (name === "create_goal") {
    const parsed = z.object({
      title: z.string().trim().min(1).max(200),
      description: z.string().max(4000).optional().default(""),
      category: categorySchema,
      date: dateSchema.optional(),
      priority: z.enum(["LOW", "NORMAL", "HIGH"]).optional().default("NORMAL"),
    }).strict().safeParse(rawArgs);
    if (!parsed.success) throw new Error("Invalid goal details.");
    const date = parsed.data.date ?? todayInKathmandu();
    const position = await prisma.dailyGoal.count({ where: { userId, localDate: new Date(`${date}T00:00:00.000Z`) } });
    const goal = await prisma.dailyGoal.create({
      data: {
        userId,
        localDate: new Date(`${date}T00:00:00.000Z`),
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        priority: parsed.data.priority,
        position,
      },
      select: { id: true, title: true, category: true, status: true, priority: true, localDate: true },
    });
    return { created: true, goal };
  }

  if (name === "update_goal") {
    const parsed = z.object({ goalId: z.string().uuid(), status: statusSchema }).strict().safeParse(rawArgs);
    if (!parsed.success) throw new Error("A valid goalId and status are required.");
    const goal = await prisma.dailyGoal.update({
      where: { userId_id: { userId, id: parsed.data.goalId } },
      data: { status: parsed.data.status, completedAt: parsed.data.status === "COMPLETED" ? new Date() : null },
      select: { id: true, title: true, status: true, completedAt: true, localDate: true },
    });
    return { updated: true, goal };
  }

  if (name === "record_exam") {
    const parsed = z.object({
      subject: z.string().trim().min(1).max(120),
      topic: z.string().trim().min(1).max(200),
      score: z.number().finite().min(0),
      maxScore: z.number().finite().positive(),
      feedback: z.string().max(10000).optional().default(""),
      strengths: z.array(z.string().trim().min(1).max(500)).max(20).optional().default([]),
      weaknesses: z.array(z.string().trim().min(1).max(500)).max(20).optional().default([]),
      lessonDate: dateSchema.optional(),
    }).strict().refine((value) => value.score <= value.maxScore, "Score cannot exceed maxScore.").safeParse(rawArgs);
    if (!parsed.success) throw new Error("Invalid examination result. Check score, maxScore, and required fields.");
    const lessonDate = parsed.data.lessonDate ?? todayInKathmandu();
    const evaluation = await prisma.studyEvaluation.create({
      data: {
        userId,
        subject: parsed.data.subject,
        topic: parsed.data.topic,
        score: parsed.data.score,
        maxScore: parsed.data.maxScore,
        feedback: parsed.data.feedback,
        strengths: parsed.data.strengths,
        weaknesses: parsed.data.weaknesses,
        lessonDate: new Date(`${lessonDate}T00:00:00.000Z`),
      },
      select: { id: true, subject: true, topic: true, score: true, maxScore: true, feedback: true, strengths: true, weaknesses: true, lessonDate: true, evaluatedAt: true },
    });
    return { saved: true, evaluation };
  }

  if (name === "get_weak_areas") {
    const parsed = z.object({ limit: z.number().int().min(1).max(20).optional().default(20) }).strict().safeParse(rawArgs ?? {});
    if (!parsed.success) throw new Error("Invalid limit.");
    const evaluations = await prisma.studyEvaluation.findMany({
      where: { userId },
      orderBy: { evaluatedAt: "desc" },
      take: parsed.data.limit,
      select: { subject: true, topic: true, score: true, maxScore: true, weaknesses: true, evaluatedAt: true },
    });
    const counts = new Map<string, number>();
    for (const evaluation of evaluations) {
      for (const weakness of evaluation.weaknesses) {
        const key = weakness.trim();
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const recurringWeaknesses = [...counts.entries()]
      .map(([area, occurrences]) => ({ area, occurrences }))
      .sort((a, b) => b.occurrences - a.occurrences || a.area.localeCompare(b.area));
    return { examinationsReviewed: evaluations.length, recurringWeaknesses, recentEvaluations: evaluations };
  }

  throw new Error(`Unknown tool: ${name}`);
}

router.get("/", (_request: Request, response: Response) => {
  response.setHeader("Allow", "POST");
  response.status(405).json({ error: "MCP Streamable HTTP GET streams are not enabled; use POST." });
});

router.delete("/", (_request: Request, response: Response) => {
  response.setHeader("Allow", "POST");
  response.status(405).json({ error: "Stateless MCP sessions cannot be deleted." });
});

router.post("/", async (request: Request, response: Response) => {
  const configuredToken = env.MCP_API_TOKEN;
  if (!configuredToken) {
    response.status(404).json({ error: "Not found" });
    return;
  }

  const authorization = request.get("authorization") ?? "";
  const match = /^Bearer (.+)$/i.exec(authorization);
  if (!match || !safeTokenMatch(match[1] ?? "", configuredToken)) {
    response.status(401).setHeader("WWW-Authenticate", "Bearer").json({ error: "Unauthorized" });
    return;
  }

  const body = request.body as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown } | undefined;
  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    response.status(400).json(jsonRpcError(body?.id, -32600, "Invalid JSON-RPC request."));
    return;
  }

  const accept = request.get("accept") ?? "";
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
    response.status(406).json(jsonRpcError(body.id, -32600, "Accept must include application/json and text/event-stream."));
    return;
  }

  if (body.method !== "initialize") {
    const negotiatedHeader = request.get("MCP-Protocol-Version");
    if (!negotiatedHeader || !supportedProtocolVersions.includes(negotiatedHeader as (typeof supportedProtocolVersions)[number])) {
      response.status(400).json(jsonRpcError(body.id, -32600, "A supported MCP-Protocol-Version header is required after initialization."));
      return;
    }
    response.setHeader("MCP-Protocol-Version", negotiatedHeader);
  }

  if (body.method === "notifications/initialized" || body.method.startsWith("notifications/")) {
    response.status(202).end();
    return;
  }

  const userId = await resolveUserId();
  if (!userId) {
    response.status(503).json(jsonRpcError(body.id, -32603, "The configured After Hours account could not be found."));
    return;
  }

  if (body.method === "initialize") {
    const requested = (body.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
    const negotiated = typeof requested === "string" && supportedProtocolVersions.includes(requested as (typeof supportedProtocolVersions)[number])
      ? requested
      : supportedProtocolVersions[0];
    if (typeof requested === "string" && !supportedProtocolVersions.includes(requested as (typeof supportedProtocolVersions)[number])) {
      response.status(400).json(jsonRpcError(body.id, -32602, "Unsupported MCP protocol version."));
      return;
    }
    response.setHeader("MCP-Protocol-Version", negotiated);
    response.status(200).json({
      jsonrpc: "2.0",
      id: body.id ?? null,
      result: {
        protocolVersion: negotiated,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "after-hours", version: "1.0.0" },
        instructions: "Use After Hours as the source of truth for the user's daily goals and study examination history. Ask before creating or changing records; never mark a goal complete unless the user confirms completion.",
      },
    });
    return;
  }

  if (body.method === "ping") {
    response.status(200).json({ jsonrpc: "2.0", id: body.id ?? null, result: {} });
    return;
  }

  if (body.method === "tools/list") {
    response.status(200).json({ jsonrpc: "2.0", id: body.id ?? null, result: { tools } });
    return;
  }

  if (body.method === "tools/call") {
    const params = body.params as { name?: unknown; arguments?: unknown } | undefined;
    if (typeof params?.name !== "string") {
      response.status(200).json(jsonRpcError(body.id, -32602, "Tool name is required."));
      return;
    }
    try {
      const result = await runTool(params.name, params.arguments ?? {}, userId);
      response.status(200).json({
        jsonrpc: "2.0",
        id: body.id ?? null,
        result: {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tool execution failed.";
      response.status(200).json({
        jsonrpc: "2.0",
        id: body.id ?? null,
        result: { content: [{ type: "text", text: message }], isError: true },
      });
    }
    return;
  }

  response.status(200).json(jsonRpcError(body.id, -32601, "Method not found."));
});

export default router;
