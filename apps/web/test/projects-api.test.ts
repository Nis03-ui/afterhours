import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "../src/lib/api-client";
import { projectsApi } from "../src/features/projects/projects-api";
import type {
  ProjectDetail,
  ProjectPage,
  ProjectTask,
  ProjectMilestone,
  ProjectResource,
} from "../src/features/projects/types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

const project: ProjectDetail = {
  id: "c733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  name: "Studio refresh",
  description: "A measured renovation.",
  objective: "Create a useful workspace.",
  status: "ACTIVE",
  priority: "HIGH",
  startDate: "2026-01-01T00:00:00.000Z",
  targetDate: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  completedTasks: 1,
  totalTasks: 2,
  progress: 50,
  tasks: [],
  milestones: [],
  resources: [],
};
const task: ProjectTask = {
  id: "d733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  projectId: project.id,
  userId: "e733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  parentTaskId: null,
  title: "Choose desk",
  description: "",
  status: "TODO",
  priority: "NORMAL",
  dueDate: null,
  position: 0,
  completedAt: null,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
};
const milestone: ProjectMilestone = {
  id: "f733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  projectId: project.id,
  userId: task.userId,
  title: "First review",
  description: "",
  targetDate: null,
  status: "PLANNED",
  completedAt: null,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
};
const resource: ProjectResource = {
  id: "a733f92a-1633-4f2c-9a9e-4ad132c1c50a",
  projectId: project.id,
  userId: task.userId,
  title: "Design notes",
  type: "NOTE",
  url: null,
  reference: null,
  knowledgeEntryId: null,
  noteId: task.id,
  internalResource: {
    id: task.id,
    title: "Design notes",
    archivedAt: null,
  },
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
};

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
  if (originalApiBaseUrl === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
  else process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
});

test("projects API sends authenticated CRUD requests and preserves query filters", async () => {
  const page: ProjectPage = {
    projects: [project],
    pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
  };
  const requests = installResponses([
    jsonResponse(page),
    jsonResponse({ project }),
    jsonResponse({ project }, 201),
    jsonResponse({ project }),
    jsonResponse({ task }, 201),
    jsonResponse({ task }),
    new Response(null, { status: 204 }),
    jsonResponse({ milestone }, 201),
    jsonResponse({ milestone }),
    new Response(null, { status: 204 }),
    jsonResponse({ resource }, 201),
    new Response(null, { status: 204 }),
    jsonResponse({ references: [{ id: task.id, title: "Design", type: "NOTE", updatedAt: project.updatedAt }] }),
    new Response(null, { status: 204 }),
  ]);
  const taskInput = {
    title: task.title,
    description: "",
    status: "TODO" as const,
    priority: "NORMAL" as const,
    dueDate: null,
    position: 0,
    parentTaskId: null,
  };

  assert.deepEqual(await projectsApi.list({
    page: 2,
    limit: 10,
    q: "studio & desk",
    status: "ACTIVE",
    priority: "HIGH",
    sort: "name",
    order: "asc",
  }), page);
  assert.deepEqual(await projectsApi.get(project.id), { project });
  assert.deepEqual(await projectsApi.create({
    name: project.name,
    description: project.description,
    objective: project.objective,
    status: project.status,
    priority: project.priority,
    startDate: "2026-01-01",
    targetDate: "2026-12-01",
  }), { project });
  assert.deepEqual(await projectsApi.update(project.id, { status: "ON_HOLD" }), { project });
  assert.deepEqual(await projectsApi.createTask(project.id, taskInput), { task });
  assert.deepEqual(await projectsApi.updateTask(project.id, task.id, { status: "COMPLETED" }), { task });
  await projectsApi.deleteTask(project.id, task.id);
  assert.deepEqual(await projectsApi.createMilestone(project.id, {
    title: milestone.title,
    description: "",
    targetDate: null,
    status: "PLANNED",
  }), { milestone });
  assert.deepEqual(await projectsApi.updateMilestone(project.id, milestone.id, { status: "COMPLETED" }), { milestone });
  await projectsApi.deleteMilestone(project.id, milestone.id);
  assert.deepEqual(await projectsApi.createResource(project.id, {
    title: resource.title,
    type: "NOTE",
    noteId: task.id,
  }), { resource });
  await projectsApi.deleteResource(project.id, resource.id);
  const references = await projectsApi.searchReferences("design & notes");
  await projectsApi.delete(project.id);

  assert.equal(requests[0]?.url.pathname, "/projects");
  assert.deepEqual(Object.fromEntries(requests[0]?.url.searchParams.entries() ?? []), {
    page: "2",
    limit: "10",
    q: "studio & desk",
    status: "ACTIVE",
    priority: "HIGH",
    sort: "name",
    order: "asc",
  });
  assert.deepEqual(references.references.map((item) => item.title), ["Design"]);
  assert.ok(requests.every(({ init }) => init?.credentials === "include"));
  assert.equal(requests[2]?.init?.body && JSON.parse(String(requests[2].init.body)).name, project.name);
  assert.equal(requests[5]?.init?.body, JSON.stringify({ status: "COMPLETED" }));
  assert.equal(requests[6]?.init?.method, "DELETE");
  assert.equal(requests[12]?.url.searchParams.get("q"), "design & notes");
  assert.equal(requests[13]?.url.pathname, `/projects/${project.id}`);
});

test("projects API exposes service errors without hiding their status", async () => {
  installResponses([
    jsonResponse({
      error: { code: "PROJECT_MUST_BE_ARCHIVED", message: "Archive first." },
    }, 409),
  ]);
  await assert.rejects(
    projectsApi.delete(project.id),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === "PROJECT_MUST_BE_ARCHIVED",
  );
});
