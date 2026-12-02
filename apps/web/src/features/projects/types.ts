export type ProjectStatus =
  | "PLANNED"
  | "ACTIVE"
  | "ON_HOLD"
  | "COMPLETED"
  | "ARCHIVED";
export type ProjectPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type ProjectTaskStatus = "TODO" | "IN_PROGRESS" | "COMPLETED";
export type ProjectResourceType = "URL" | "KNOWLEDGE_ENTRY" | "NOTE" | "OTHER";

export interface Project {
  id: string;
  name: string;
  description: string;
  objective: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string | null;
  targetDate: string | null;
  createdAt: string;
  updatedAt: string;
  completedTasks: number;
  totalTasks: number;
  progress: number;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  userId: string;
  parentTaskId: string | null;
  title: string;
  description: string;
  status: ProjectTaskStatus;
  priority: ProjectPriority;
  dueDate: string | null;
  position: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestone {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  description: string;
  targetDate: string | null;
  status: "PLANNED" | "COMPLETED";
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectResource {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  type: ProjectResourceType;
  url: string | null;
  reference: string | null;
  knowledgeEntryId: string | null;
  noteId: string | null;
  internalResource: {
    id: string;
    title: string;
    updatedAt?: string;
    archivedAt: string | null;
    deletedAt?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends Project {
  tasks: ProjectTask[];
  milestones: ProjectMilestone[];
  resources: ProjectResource[];
}

export interface ProjectPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProjectPage {
  projects: Project[];
  pagination: ProjectPagination;
}

export interface ProjectQuery {
  page: number;
  limit: number;
  q?: string;
  status?: ProjectStatus;
  priority?: ProjectPriority;
  sort: "updatedAt" | "createdAt" | "name" | "targetDate" | "priority";
  order: "asc" | "desc";
}

export interface ProjectInput {
  name: string;
  description: string;
  objective: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string | null;
  targetDate: string | null;
}

export interface TaskInput {
  title: string;
  description: string;
  status: ProjectTaskStatus;
  priority: ProjectPriority;
  dueDate: string | null;
  position: number;
  parentTaskId: string | null;
}

export interface MilestoneInput {
  title: string;
  description: string;
  targetDate: string | null;
  status: "PLANNED" | "COMPLETED";
}

export type ResourceInput =
  | { title: string; type: "URL"; url: string }
  | { title: string; type: "KNOWLEDGE_ENTRY"; knowledgeEntryId: string }
  | { title: string; type: "NOTE"; noteId: string }
  | { title: string; type: "OTHER"; reference: string };

export interface ProjectReference {
  id: string;
  title: string;
  type: "KNOWLEDGE_ENTRY" | "NOTE";
  updatedAt: string;
}
