import { apiRequest } from "@/lib/api-client";
import type {
  MilestoneInput,
  ProjectDetail,
  ProjectInput,
  ProjectPage,
  ProjectQuery,
  ProjectReference,
  ProjectResource,
  ProjectTask,
  ResourceInput,
  TaskInput,
  ProjectMilestone,
} from "./types";

function buildQuery<T extends object>(values: T): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}

export const projectsApi = {
  list(query: ProjectQuery, signal?: AbortSignal): Promise<ProjectPage> {
    return apiRequest(`/projects?${buildQuery(query)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  get(id: string, signal?: AbortSignal): Promise<{ project: ProjectDetail }> {
    return apiRequest(`/projects/${encodeURIComponent(id)}`, {
      expectedStatus: 200,
      signal,
    });
  },

  create(input: ProjectInput): Promise<{ project: Omit<ProjectDetail, "tasks" | "milestones" | "resources"> }> {
    return apiRequest("/projects", {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  update(
    id: string,
    input: Partial<ProjectInput>,
  ): Promise<{ project: Omit<ProjectDetail, "tasks" | "milestones" | "resources"> }> {
    return apiRequest(`/projects/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
      expectedStatus: 200,
    });
  },

  delete(id: string): Promise<void> {
    return apiRequest(`/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
      expectNoContent: true,
    });
  },

  createTask(projectId: string, input: TaskInput): Promise<{ task: ProjectTask }> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}/tasks`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateTask(
    projectId: string,
    taskId: string,
    input: Partial<TaskInput>,
  ): Promise<{ task: ProjectTask }> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  deleteTask(projectId: string, taskId: string): Promise<void> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      { method: "DELETE", expectNoContent: true },
    );
  },

  createMilestone(
    projectId: string,
    input: MilestoneInput,
  ): Promise<{ milestone: ProjectMilestone }> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}/milestones`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateMilestone(
    projectId: string,
    milestoneId: string,
    input: Partial<MilestoneInput>,
  ): Promise<{ milestone: ProjectMilestone }> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  deleteMilestone(projectId: string, milestoneId: string): Promise<void> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
      { method: "DELETE", expectNoContent: true },
    );
  },

  createResource(
    projectId: string,
    input: ResourceInput,
  ): Promise<{ resource: ProjectResource }> {
    return apiRequest(`/projects/${encodeURIComponent(projectId)}/resources`, {
      method: "POST",
      body: input,
      expectedStatus: 201,
    });
  },

  updateResource(
    projectId: string,
    resourceId: string,
    input: Partial<ResourceInput>,
  ): Promise<{ resource: ProjectResource }> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: "PATCH", body: input, expectedStatus: 200 },
    );
  },

  deleteResource(projectId: string, resourceId: string): Promise<void> {
    return apiRequest(
      `/projects/${encodeURIComponent(projectId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: "DELETE", expectNoContent: true },
    );
  },

  searchReferences(
    q: string,
    signal?: AbortSignal,
  ): Promise<{ references: ProjectReference[] }> {
    return apiRequest(`/projects/references?${buildQuery({ q })}`, {
      expectedStatus: 200,
      signal,
    });
  },
};
