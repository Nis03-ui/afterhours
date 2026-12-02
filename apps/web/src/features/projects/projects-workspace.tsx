"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api-client";
import { useSession } from "@/features/auth/session-provider";
import { projectsApi } from "./projects-api";
import type {
  MilestoneInput,
  Project,
  ProjectDetail,
  ProjectPriority,
  ProjectReference,
  ProjectResourceType,
  ProjectStatus,
  ProjectTask,
  ProjectTaskStatus,
  ProjectInput,
  ResourceInput,
  TaskInput,
} from "./types";

const pageSize = 20;
const priorityOptions: ProjectPriority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];
const statuses: ProjectStatus[] = ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"];

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Returning to sign in.";
    if (error.status >= 500) return "The projects service is temporarily unavailable. Please try again.";
    return error.message;
  }
  return "We couldn't reach the projects service. Check your connection and try again.";
}

function dateLabel(date: string | null): string {
  if (!date) return "No date set";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`));
}

function displayLabel(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}

function ProjectForm({
  initial,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  initial: Project | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (input: ProjectInput) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [objective, setObjective] = useState(initial?.objective ?? "");
  const [status, setStatus] = useState<ProjectStatus>(initial?.status ?? "PLANNED");
  const [priority, setPriority] = useState<ProjectPriority>(initial?.priority ?? "NORMAL");
  const [startDate, setStartDate] = useState(initial?.startDate?.slice(0, 10) ?? "");
  const [targetDate, setTargetDate] = useState(initial?.targetDate?.slice(0, 10) ?? "");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit({
      name,
      description,
      objective,
      status,
      priority,
      startDate: startDate || null,
      targetDate: targetDate || null,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-white/[0.08] bg-[#1D1F23] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] uppercase tracking-[0.2em] text-accent">Project brief</p>
          <h2 className="mt-1 font-serif text-2xl">{initial ? "Edit project" : "Create a project"}</h2>
        </div>
        <button type="button" onClick={onCancel} className="text-xs text-white/45 hover:text-white">Close</button>
      </div>
      <label className="block text-xs text-white/65">
        Name
        <input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} className="project-input mt-1.5" />
      </label>
      <label className="block text-xs text-white/65">
        Objective
        <textarea maxLength={20000} rows={2} value={objective} onChange={(event) => setObjective(event.target.value)} className="project-input mt-1.5 resize-y" placeholder="What does success look like?" />
      </label>
      <label className="block text-xs text-white/65">
        Description
        <textarea maxLength={20000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1.5 resize-y" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-white/65">
          Status
          <select value={status} onChange={(event) => setStatus(event.target.value as ProjectStatus)} className="project-input mt-1.5">
            {statuses.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
          </select>
        </label>
        <label className="text-xs text-white/65">
          Priority
          <select value={priority} onChange={(event) => setPriority(event.target.value as ProjectPriority)} className="project-input mt-1.5">
            {priorityOptions.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
          </select>
        </label>
        <label className="text-xs text-white/65">
          Start date
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="project-input mt-1.5" />
        </label>
        <label className="text-xs text-white/65">
          Target date
          <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className="project-input mt-1.5" />
        </label>
      </div>
      {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={saving} className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">{saving ? "Saving…" : "Save project"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/60">Cancel</button>
      </div>
    </form>
  );
}

function TaskForm({
  initial,
  tasks,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  initial: ProjectTask | null;
  tasks: ProjectTask[];
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (input: TaskInput) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [status, setStatus] = useState<ProjectTaskStatus>(initial?.status ?? "TODO");
  const [priority, setPriority] = useState<ProjectPriority>(initial?.priority ?? "NORMAL");
  const [dueDate, setDueDate] = useState(initial?.dueDate?.slice(0, 10) ?? "");
  const [parentTaskId, setParentTaskId] = useState(initial?.parentTaskId ?? "");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit({
      title,
      description,
      status,
      priority,
      dueDate: dueDate || null,
      parentTaskId: parentTaskId || null,
      position: initial?.position ?? tasks.length,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-accent/20 bg-[#202226] p-4">
      <p className="text-[9px] uppercase tracking-[0.18em] text-accent">{initial ? "Revise task" : "New task"}</p>
      <label className="block text-xs text-white/65">
        Task
        <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="project-input mt-1.5" />
      </label>
      <label className="block text-xs text-white/65">
        Notes
        <textarea maxLength={20000} rows={2} value={description} onChange={(event) => setDescription(event.target.value)} className="project-input mt-1.5 resize-y" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-white/65">
          Parent task
          <select value={parentTaskId} onChange={(event) => setParentTaskId(event.target.value)} className="project-input mt-1.5">
            <option value="">No parent</option>
            {tasks.filter((task) => task.id !== initial?.id).map((task) => (
              <option key={task.id} value={task.id}>{task.title}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-white/65">
          Status
          <select value={status} onChange={(event) => setStatus(event.target.value as ProjectTaskStatus)} className="project-input mt-1.5">
            {(["TODO", "IN_PROGRESS", "COMPLETED"] as const).map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
          </select>
        </label>
        <label className="text-xs text-white/65">
          Priority
          <select value={priority} onChange={(event) => setPriority(event.target.value as ProjectPriority)} className="project-input mt-1.5">
            {priorityOptions.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
          </select>
        </label>
        <label className="text-xs text-white/65">
          Due date
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="project-input mt-1.5" />
        </label>
      </div>
      {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={saving} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">{saving ? "Saving…" : "Save task"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Cancel</button>
      </div>
    </form>
  );
}

function ResourceForm({
  saving,
  onCancel,
  onSubmit,
}: {
  saving: boolean;
  onCancel: () => void;
  onSubmit: (input: ResourceInput) => void;
}) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ProjectResourceType>("URL");
  const [url, setUrl] = useState("");
  const [reference, setReference] = useState("");
  const [search, setSearch] = useState("");
  const [references, setReferences] = useState<ProjectReference[]>([]);
  const [selected, setSelected] = useState<ProjectReference | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function searchReferences() {
    if (!search.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const result = await projectsApi.searchReferences(search.trim());
      setReferences(result.references);
    } catch (reason) {
      setError(messageFor(reason));
    } finally {
      setSearching(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (type === "URL") onSubmit({ title, type, url });
    else if (type === "OTHER") onSubmit({ title, type, reference });
    else if (selected?.type === type) {
      onSubmit(type === "NOTE"
        ? { title, type, noteId: selected.id }
        : { title, type, knowledgeEntryId: selected.id });
    } else {
      setError("Search for and select an internal item first.");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-white/[0.08] bg-[#202226] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[9px] uppercase tracking-[0.18em] text-accent">Add a resource</p>
        <button type="button" onClick={onCancel} className="text-xs text-white/45">Close</button>
      </div>
      <label className="block text-xs text-white/65">
        Resource type
        <select value={type} onChange={(event) => { setType(event.target.value as ProjectResourceType); setSelected(null); setReferences([]); setError(null); }} className="project-input mt-1.5">
          <option value="URL">Web link</option>
          <option value="NOTE">Notebook note</option>
          <option value="KNOWLEDGE_ENTRY">Knowledge entry</option>
          <option value="OTHER">Other reference</option>
        </select>
      </label>
      <label className="block text-xs text-white/65">
        Label
        <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="project-input mt-1.5" />
      </label>
      {type === "URL" && (
        <label className="block text-xs text-white/65">URL<input type="url" required value={url} onChange={(event) => setUrl(event.target.value)} className="project-input mt-1.5" /></label>
      )}
      {type === "OTHER" && (
        <label className="block text-xs text-white/65">Reference<input required maxLength={1000} value={reference} onChange={(event) => setReference(event.target.value)} className="project-input mt-1.5" /></label>
      )}
      {(type === "NOTE" || type === "KNOWLEDGE_ENTRY") && (
        <div>
          <div className="flex gap-2">
            <input aria-label="Search internal resources" value={search} onChange={(event) => setSearch(event.target.value)} className="project-input min-w-0" placeholder="Search your library" />
            <button type="button" disabled={searching} onClick={() => void searchReferences()} className="rounded-lg border border-white/10 px-3 text-xs text-white/65 disabled:opacity-50">{searching ? "…" : "Search"}</button>
          </div>
          <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
            {references.filter((item) => item.type === type).map((item) => (
              <button type="button" key={item.id} onClick={() => { setSelected(item); if (!title) setTitle(item.title); }} className={`block w-full rounded-md px-2.5 py-2 text-left text-xs ${selected?.id === item.id ? "bg-accent/15 text-[#D8C6A7]" : "text-white/65 hover:bg-white/[0.04]"}`}>
                {item.title}
              </button>
            ))}
          </div>
          {selected && <p className="mt-2 text-[10px] text-accent">Selected: {selected.title}</p>}
        </div>
      )}
      {error && <p className="text-xs text-[#E1B7AE]" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={saving} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">{saving ? "Saving…" : "Save resource"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Cancel</button>
      </div>
    </form>
  );
}

export function ProjectsWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout, refreshSession } = useSession();
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<ProjectPriority | "">("");
  const [sort, setSort] = useState<ProjectQuerySort>("updatedAt");
  const [projects, setProjects] = useState<Project[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: pageSize, total: 0, totalPages: 0 });
  const [listLoadedQueryKey, setListLoadedQueryKey] = useState<string | null>(null);
  const [listError, setListError] = useState<{ key: string; message: string } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [detailFailure, setDetailFailure] = useState<{ id: string; message: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [listRevision, setListRevision] = useState(0);
  const [projectForm, setProjectForm] = useState<"create" | "edit" | null>(null);
  const [taskForm, setTaskForm] = useState<ProjectTask | "create" | null>(null);
  const [resourceForm, setResourceForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryKey = useMemo(() => JSON.stringify([page, search, statusFilter, priorityFilter, sort, listRevision]), [listRevision, page, priorityFilter, search, sort, statusFilter]);
  const listLoading = listLoadedQueryKey !== queryKey && listError?.key !== queryKey;
  const currentListError = listError?.key === queryKey ? listError.message : null;
  const currentDetail = detail?.id === selectedId ? detail : null;
  const currentDetailError = selectedId && detailFailure?.id === selectedId ? detailFailure.message : null;
  const detailLoading = selectedId !== null && currentDetail === null && currentDetailError === null;

  const handleError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) void refreshSession();
    return messageFor(error);
  }, [refreshSession]);

  useEffect(() => {
    const controller = new AbortController();
    void projectsApi.list({
      page,
      limit: pageSize,
      q: search || undefined,
      status: statusFilter || undefined,
      priority: priorityFilter || undefined,
      sort,
      order: sort === "name" ? "asc" : "desc",
    }, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setProjects(result.projects);
      setPagination(result.pagination);
      setSelectedId((current) => current && !result.projects.some((project) => project.id === current) ? null : current);
      setListLoadedQueryKey(queryKey);
      setListError(null);
      if (page > Math.max(result.pagination.totalPages, 1)) setPage(Math.max(result.pagination.totalPages, 1));
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setListError({ key: queryKey, message: handleError(error) });
        setListLoadedQueryKey(queryKey);
      }
    });
    return () => controller.abort();
  }, [handleError, page, priorityFilter, queryKey, search, sort, statusFilter]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void projectsApi.get(selectedId, controller.signal).then(({ project }) => {
      if (!controller.signal.aborted) {
        setDetail(project);
        setDetailFailure(null);
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setDetailFailure({ id: selectedId, message: handleError(error) });
    });
    return () => controller.abort();
  }, [handleError, revision, selectedId]);

  function refreshWorkspace() {
    setRevision((value) => value + 1);
    setListRevision((value) => value + 1);
  }

  async function saveProject(input: ProjectInput) {
    setSaving(true);
    setActionError(null);
    try {
      const result = projectForm === "edit" && detail
        ? await projectsApi.update(detail.id, input)
        : await projectsApi.create(input);
      setSelectedId(result.project.id);
      setProjectForm(null);
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    } finally {
      setSaving(false);
    }
  }

  async function saveTask(input: TaskInput) {
    if (!detail) return;
    setSaving(true);
    setActionError(null);
    try {
      if (taskForm && taskForm !== "create") {
        await projectsApi.updateTask(detail.id, taskForm.id, input);
      } else {
        await projectsApi.createTask(detail.id, input);
      }
      setTaskForm(null);
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    } finally {
      setSaving(false);
    }
  }

  async function setTaskStatus(task: ProjectTask, status: ProjectTaskStatus) {
    if (!detail) return;
    setActionError(null);
    try {
      await projectsApi.updateTask(detail.id, task.id, { status });
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    }
  }

  async function saveMilestone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const input: MilestoneInput = {
      title: String(formData.get("title") ?? ""),
      description: String(formData.get("description") ?? ""),
      targetDate: String(formData.get("targetDate") ?? "") || null,
      status: "PLANNED",
    };
    setSaving(true);
    try {
      await projectsApi.createMilestone(detail.id, input);
      form.reset();
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    } finally {
      setSaving(false);
    }
  }

  async function saveResource(input: ResourceInput) {
    if (!detail) return;
    setSaving(true);
    setActionError(null);
    try {
      await projectsApi.createResource(detail.id, input);
      setResourceForm(false);
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    } finally {
      setSaving(false);
    }
  }

  async function archiveProject() {
    if (!detail) return;
    const nextStatus: ProjectStatus = detail.status === "ARCHIVED" ? "PLANNED" : "ARCHIVED";
    if (nextStatus === "ARCHIVED" && !window.confirm("Archive this project? Its workspace will become read-only.")) return;
    try {
      await projectsApi.update(detail.id, { status: nextStatus });
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    }
  }

  async function deleteProject() {
    if (!detail || !window.confirm("Permanently delete this archived project and all its tasks, milestones, and resources?")) return;
    try {
      await projectsApi.delete(detail.id);
      setSelectedId(null);
      setDetail(null);
      setProjectForm(null);
      refreshWorkspace();
    } catch (error) {
      setActionError(handleError(error));
    }
  }

  async function logoutAndReturn() {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1480px] px-4 pb-12 sm:px-7 xl:px-10">
        <header className="flex min-h-[74px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] py-4">
          <div>
            <Link href="/" className="text-[9px] uppercase tracking-[0.2em] text-white/35 hover:text-accent">After Hours · Work</Link>
            <h1 className="mt-1 text-sm font-medium tracking-wide">Projects Workspace</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="max-w-[200px] truncate text-[10px] text-white/40">{userEmail}</span>
            <button type="button" onClick={() => void logoutAndReturn()} className="text-[10px] text-white/45 hover:text-white">Sign out</button>
          </div>
        </header>

        <section className="grid gap-4 py-6 sm:grid-cols-3">
          {[
            ["Active on page", projects.filter((project) => project.status === "ACTIVE").length.toString().padStart(2, "0")],
            ["Projects shown", pagination.total.toString().padStart(2, "0")],
            ["Completed on page", projects.filter((project) => project.status === "COMPLETED").length.toString().padStart(2, "0")],
          ].map(([label, value]) => (
            <div key={label} className="border-l border-accent/50 pl-4">
              <p className="text-[9px] uppercase tracking-[0.18em] text-white/40">{label}</p>
              <p className="mt-1 font-serif text-3xl">{value}</p>
            </div>
          ))}
        </section>

        {actionError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-3 py-2.5">
            <p className="text-xs text-[#E1B7AE]" role="alert">{actionError}</p>
            <button type="button" onClick={() => setActionError(null)} className="text-[10px] text-white/50">Dismiss</button>
          </div>
        )}

        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(330px,0.82fr)_minmax(0,1.18fr)]">
          <section className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-accent">A considered overview</p>
                <h2 className="mt-1 font-serif text-3xl">The work ahead</h2>
              </div>
              <button type="button" onClick={() => { setProjectForm("create"); setActionError(null); }} className="rounded-lg border border-accent/35 px-3 py-2 text-xs text-[#D8C6A7] hover:bg-accent/[0.08]">New project</button>
            </div>
            <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <form onSubmit={(event) => { event.preventDefault(); setSearch(searchText.trim()); setPage(1); }}>
                <input aria-label="Search projects" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search projects" className="project-input" />
              </form>
              <select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as ProjectStatus | ""); setPage(1); }} className="project-input">
                <option value="">Every status</option>
                {statuses.map((status) => <option key={status} value={status}>{displayLabel(status)}</option>)}
              </select>
              <select aria-label="Sort projects" value={sort} onChange={(event) => setSort(event.target.value as ProjectQuerySort)} className="project-input">
                <option value="updatedAt">Recently updated</option>
                <option value="targetDate">Target date</option>
                <option value="priority">Priority</option>
                <option value="name">Name</option>
                <option value="createdAt">Date created</option>
              </select>
            </div>
            <div className="mt-2 flex gap-2">
              <select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => { setPriorityFilter(event.target.value as ProjectPriority | ""); setPage(1); }} className="project-input max-w-48">
                <option value="">Every priority</option>
                {priorityOptions.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
              </select>
              <button type="button" onClick={() => { setSearchText(""); setSearch(""); setStatusFilter(""); setPriorityFilter(""); setPage(1); }} className="px-2 text-[10px] text-white/40 hover:text-white">Clear filters</button>
            </div>

            {projectForm === "create" && (
              <div className="mt-4">
                <ProjectForm initial={null} saving={saving} error={actionError} onCancel={() => { setProjectForm(null); setActionError(null); }} onSubmit={(input) => void saveProject(input)} />
              </div>
            )}

            <div className="mt-4 space-y-2">
              {listLoading ? (
                <div className="rounded-xl border border-white/[0.06] bg-[#1B1D21] px-4 py-10 text-center text-xs text-white/45" role="status">Gathering your projects…</div>
              ) : currentListError ? (
                <div className="rounded-xl border border-[#E1B7AE]/20 bg-[#1B1D21] px-4 py-8 text-center">
                  <p className="text-xs text-[#E1B7AE]" role="alert">{currentListError}</p>
                  <button type="button" onClick={() => setListRevision((value) => value + 1)} className="mt-3 text-[10px] text-white/60 underline">Try loading again</button>
                </div>
              ) : projects.length === 0 ? (
                <div className="rounded-xl border border-white/[0.06] bg-[#1B1D21] px-4 py-10 text-center">
                  <p className="font-serif text-xl">{search || statusFilter || priorityFilter ? "No projects match this view." : "Nothing underway, yet."}</p>
                  <p className="mt-2 text-xs leading-5 text-white/40">{search || statusFilter || priorityFilter ? "Adjust the search or filters to widen the view." : "Start with one clear outcome and build the next step from there."}</p>
                  {!search && !statusFilter && !priorityFilter && <button type="button" onClick={() => setProjectForm("create")} className="mt-4 text-xs text-[#D8C6A7]">Create your first project →</button>}
                </div>
              ) : projects.map((project) => (
                <button type="button" key={project.id} onClick={() => { setSelectedId(project.id); setProjectForm(null); setActionError(null); }} className={`block w-full rounded-xl border p-4 text-left transition-colors ${selectedId === project.id ? "border-accent/30 bg-[#222428]" : "border-white/[0.06] bg-[#1B1D21] hover:border-white/[0.12]"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-medium">{project.name}</h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/42">{project.objective || project.description || "No brief added."}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/[0.09] px-2 py-1 text-[9px] uppercase tracking-[0.1em] text-white/55">{displayLabel(project.status)}</span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 text-[10px] text-white/40">
                    <span>{displayLabel(project.priority)} priority</span>
                    <span>Target · {dateLabel(project.targetDate)}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full rounded-full bg-accent" style={{ width: `${project.progress}%` }} /></div>
                    <span className="text-[10px] tabular-nums text-[#D8C6A7]">{project.progress}%</span>
                  </div>
                </button>
              ))}
            </div>
            {pagination.totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between text-[10px] text-white/45">
                <span>Page {page} of {pagination.totalPages}</span>
                <div className="flex gap-2">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded border border-white/10 px-2 py-1 disabled:opacity-30">Previous</button>
                  <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((value) => value + 1)} className="rounded border border-white/10 px-2 py-1 disabled:opacity-30">Next</button>
                </div>
              </div>
            )}
          </section>

          <section className="min-w-0">
            {!selectedId ? (
              <div className="flex min-h-[410px] flex-col items-center justify-center rounded-xl border border-white/[0.055] bg-[#1B1D21] px-6 text-center">
                <span aria-hidden="true" className="font-serif text-4xl text-accent/70">◇</span>
                <h2 className="mt-4 font-serif text-2xl">Make progress legible.</h2>
                <p className="mt-2 max-w-sm text-xs leading-6 text-white/45">Choose a project to work through its next steps, milestones, and supporting material.</p>
              </div>
            ) : detailLoading ? (
              <div className="flex min-h-[410px] items-center justify-center rounded-xl border border-white/[0.055] bg-[#1B1D21] text-xs text-white/40" role="status">Opening your project…</div>
            ) : currentDetailError ? (
              <div className="flex min-h-[410px] flex-col items-center justify-center rounded-xl border border-white/[0.055] bg-[#1B1D21] px-6 text-center">
                <p className="text-xs text-[#E1B7AE]" role="alert">{currentDetailError}</p>
                <button type="button" onClick={() => { setDetailFailure(null); setRevision((value) => value + 1); }} className="mt-3 text-[10px] text-white/60 underline">Try loading again</button>
              </div>
            ) : currentDetail ? (
              projectForm === "edit" ? (
                <ProjectForm initial={currentDetail} saving={saving} error={actionError} onCancel={() => { setProjectForm(null); setActionError(null); }} onSubmit={(input) => void saveProject(input)} />
              ) : (
                <ProjectWorkspaceDetail
                  project={currentDetail}
                  taskForm={taskForm}
                  resourceForm={resourceForm}
                  saving={saving}
                  actionError={actionError}
                  onEdit={() => { setActionError(null); setProjectForm("edit"); }}
                  onArchive={() => void archiveProject()}
                  onDelete={() => void deleteProject()}
                  onNewTask={() => { setActionError(null); setTaskForm("create"); }}
                  onEditTask={(task) => { setActionError(null); setTaskForm(task); }}
                  onCancelTask={() => setTaskForm(null)}
                  onSaveTask={(input) => void saveTask(input)}
                  onTaskStatus={(task, status) => void setTaskStatus(task, status)}
                  onDeleteTask={(task) => {
                    if (window.confirm(`Delete “${task.title}”?`)) {
                      void projectsApi.deleteTask(currentDetail.id, task.id).then(refreshWorkspace).catch((error: unknown) => setActionError(handleError(error)));
                    }
                  }}
                  onSaveMilestone={(event) => void saveMilestone(event)}
                  onToggleMilestone={(milestone) => void projectsApi.updateMilestone(currentDetail.id, milestone.id, { status: milestone.status === "COMPLETED" ? "PLANNED" : "COMPLETED" }).then(refreshWorkspace).catch((error: unknown) => setActionError(handleError(error)))}
                  onDeleteMilestone={(milestone) => {
                    if (window.confirm(`Delete milestone “${milestone.title}”?`)) {
                      void projectsApi.deleteMilestone(currentDetail.id, milestone.id).then(refreshWorkspace).catch((error: unknown) => setActionError(handleError(error)));
                    }
                  }}
                  onNewResource={() => { setActionError(null); setResourceForm(true); }}
                  onCancelResource={() => setResourceForm(false)}
                  onSaveResource={(input) => void saveResource(input)}
                  onDeleteResource={(resourceId, title) => {
                    if (window.confirm(`Remove “${title}” from this project?`)) {
                      void projectsApi.deleteResource(currentDetail.id, resourceId).then(refreshWorkspace).catch((error: unknown) => setActionError(handleError(error)));
                    }
                  }}
                />
              )
            ) : null}
          </section>
        </div>
      </div>
    </main>
  );
}

type ProjectQuerySort = "updatedAt" | "createdAt" | "name" | "targetDate" | "priority";

function ProjectWorkspaceDetail({
  project,
  taskForm,
  resourceForm,
  saving,
  actionError,
  onEdit,
  onArchive,
  onDelete,
  onNewTask,
  onEditTask,
  onCancelTask,
  onSaveTask,
  onTaskStatus,
  onDeleteTask,
  onSaveMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onNewResource,
  onCancelResource,
  onSaveResource,
  onDeleteResource,
}: {
  project: ProjectDetail;
  taskForm: ProjectTask | "create" | null;
  resourceForm: boolean;
  saving: boolean;
  actionError: string | null;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onNewTask: () => void;
  onEditTask: (task: ProjectTask) => void;
  onCancelTask: () => void;
  onSaveTask: (input: TaskInput) => void;
  onTaskStatus: (task: ProjectTask, status: ProjectTaskStatus) => void;
  onDeleteTask: (task: ProjectTask) => void;
  onSaveMilestone: (event: FormEvent<HTMLFormElement>) => void;
  onToggleMilestone: (milestone: ProjectDetail["milestones"][number]) => void;
  onDeleteMilestone: (milestone: ProjectDetail["milestones"][number]) => void;
  onNewResource: () => void;
  onCancelResource: () => void;
  onSaveResource: (input: ResourceInput) => void;
  onDeleteResource: (id: string, title: string) => void;
}) {
  const archived = project.status === "ARCHIVED";
  const taskMap = useMemo(() => new Map(project.tasks.map((task) => [task.id, task])), [project.tasks]);

  function taskDepth(task: ProjectTask): number {
    let depth = 0;
    let parentId = task.parentTaskId;
    const visited = new Set([task.id]);
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      depth += 1;
      parentId = taskMap.get(parentId)?.parentTaskId ?? null;
    }
    return Math.min(depth, 4);
  }

  return (
    <article className="rounded-xl border border-white/[0.055] bg-[#1B1D21]">
      <header className="border-b border-white/[0.06] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.2em] text-accent">Project workspace</p>
            <h2 className="mt-1 break-words font-serif text-3xl">{project.name}</h2>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-white/45">{project.objective || project.description || "A clear objective makes the next action easier to see."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onEdit} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65 hover:text-white">Edit</button>
            <button type="button" onClick={onArchive} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65 hover:text-white">{archived ? "Restore" : "Archive"}</button>
            {archived && <button type="button" onClick={onDelete} className="rounded-lg border border-[#E1B7AE]/25 px-3 py-2 text-[10px] text-[#E1B7AE]">Delete</button>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 text-[10px] text-white/45 sm:grid-cols-4">
          <div><p className="uppercase tracking-[0.12em] text-white/30">Status</p><p className="mt-1 text-white/75">{displayLabel(project.status)}</p></div>
          <div><p className="uppercase tracking-[0.12em] text-white/30">Priority</p><p className="mt-1 text-white/75">{displayLabel(project.priority)}</p></div>
          <div><p className="uppercase tracking-[0.12em] text-white/30">Starts</p><p className="mt-1 text-white/75">{dateLabel(project.startDate)}</p></div>
          <div><p className="uppercase tracking-[0.12em] text-white/30">Target</p><p className="mt-1 text-white/75">{dateLabel(project.targetDate)}</p></div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full rounded-full bg-accent" style={{ width: `${project.progress}%` }} /></div>
          <span className="text-[10px] text-[#D8C6A7]">{project.progress}% · {project.completedTasks}/{project.totalTasks} leaf tasks</span>
        </div>
      </header>

      <div className="space-y-6 p-5 sm:p-6">
        {actionError && <p className="rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] p-3 text-xs text-[#E1B7AE]" role="alert">{actionError}</p>}
        <section>
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-[9px] uppercase tracking-[0.18em] text-white/35">01 · Execution</p><h3 className="mt-1 font-serif text-2xl">Task list</h3></div>
            <button type="button" disabled={archived} onClick={onNewTask} className="rounded-lg border border-accent/30 px-3 py-2 text-[10px] text-[#D8C6A7] disabled:opacity-35">Add task</button>
          </div>
          <p className="mt-1 text-[10px] leading-5 text-white/35">Progress counts only tasks without subtasks; splitting a task replaces its single progress unit with its leaf subtasks.</p>
          {taskForm === "create" && <div className="mt-3"><TaskForm tasks={project.tasks} initial={null} saving={saving} error={null} onCancel={onCancelTask} onSubmit={onSaveTask} /></div>}
          <div className="mt-3 space-y-2">
            {project.tasks.length === 0 ? <p className="rounded-lg border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/40">No tasks yet. Add the next concrete action.</p> : project.tasks.map((task) => (
              <div key={task.id} className="rounded-lg border border-white/[0.06] bg-[#202226] p-3" style={{ marginLeft: `${taskDepth(task) * 14}px` }}>
                {taskForm && taskForm !== "create" && taskForm.id === task.id ? (
                  <TaskForm tasks={project.tasks} initial={task} saving={saving} error={null} onCancel={onCancelTask} onSubmit={onSaveTask} />
                ) : (
                  <div className="flex items-start gap-3">
                    <button type="button" disabled={archived} onClick={() => onTaskStatus(task, task.status === "COMPLETED" ? "IN_PROGRESS" : "COMPLETED")} aria-label={task.status === "COMPLETED" ? `Reopen ${task.title}` : `Complete ${task.title}`} className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${task.status === "COMPLETED" ? "border-accent bg-accent text-[#17191D]" : "border-white/25 text-transparent"} disabled:opacity-40`}>{task.status === "COMPLETED" ? "✓" : ""}</button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs ${task.status === "COMPLETED" ? "text-white/40 line-through" : "text-white/85"}`}>{task.title}</p>
                      {(task.description || task.dueDate) && <p className="mt-1 text-[10px] leading-4 text-white/38">{task.description}{task.dueDate ? `${task.description ? " · " : ""}Due ${dateLabel(task.dueDate)}` : ""}</p>}
                    </div>
                    <span className="hidden shrink-0 text-[9px] uppercase tracking-[0.1em] text-white/35 sm:block">{displayLabel(task.status)}</span>
                    <button type="button" disabled={archived} onClick={() => onEditTask(task)} className="text-[10px] text-white/40 hover:text-white disabled:opacity-30">Edit</button>
                    <button type="button" disabled={archived} onClick={() => onDeleteTask(task)} aria-label={`Delete ${task.title}`} className="text-[10px] text-white/35 hover:text-[#E1B7AE] disabled:opacity-30">×</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-[9px] uppercase tracking-[0.18em] text-white/35">02 · Waypoints</p><h3 className="mt-1 font-serif text-2xl">Milestones</h3></div>
          </div>
          <div className="mt-3 space-y-2">
            {project.milestones.map((milestone) => (
              <div key={milestone.id} className="flex items-start gap-3 rounded-lg border border-white/[0.06] bg-[#202226] p-3">
                <button type="button" disabled={archived} onClick={() => onToggleMilestone(milestone)} aria-label={milestone.status === "COMPLETED" ? `Reopen ${milestone.title}` : `Complete ${milestone.title}`} className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${milestone.status === "COMPLETED" ? "border-accent bg-accent text-[#17191D]" : "border-white/25 text-transparent"} disabled:opacity-40`}>{milestone.status === "COMPLETED" ? "✓" : ""}</button>
                <div className="min-w-0 flex-1"><p className="text-xs text-white/80">{milestone.title}</p><p className="mt-1 text-[10px] text-white/38">{dateLabel(milestone.targetDate)}{milestone.description ? ` · ${milestone.description}` : ""}</p></div>
                <button type="button" disabled={archived} onClick={() => onDeleteMilestone(milestone)} className="text-xs text-white/35 hover:text-[#E1B7AE] disabled:opacity-30">×</button>
              </div>
            ))}
            {project.milestones.length === 0 && <p className="text-xs text-white/40">No milestones have been set.</p>}
          </div>
          {!archived && (
            <form onSubmit={onSaveMilestone} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="grid gap-2 sm:grid-cols-[1fr_150px]">
                <input name="title" required maxLength={200} className="project-input" placeholder="Name a milestone" />
                <input name="targetDate" type="date" className="project-input" aria-label="Milestone target date" />
              </div>
              <button disabled={saving} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65 disabled:opacity-40">Add milestone</button>
              <input name="description" maxLength={20000} className="project-input sm:col-span-2" placeholder="Optional detail" />
            </form>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-[9px] uppercase tracking-[0.18em] text-white/35">03 · Reference</p><h3 className="mt-1 font-serif text-2xl">Resources</h3></div>
            <button type="button" disabled={archived} onClick={onNewResource} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65 disabled:opacity-35">Add resource</button>
          </div>
          {resourceForm && <div className="mt-3"><ResourceForm saving={saving} onCancel={onCancelResource} onSubmit={onSaveResource} /></div>}
          <div className="mt-3 space-y-2">
            {project.resources.map((resource) => (
              <div key={resource.id} className="flex items-start gap-3 rounded-lg border border-white/[0.06] bg-[#202226] p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white/80">{resource.title}</p>
                  <p className="mt-1 break-all text-[10px] text-white/38">
                    {resource.type === "URL" ? <a href={resource.url ?? "#"} target="_blank" rel="noreferrer" className="text-[#D8C6A7] underline underline-offset-2">{resource.url}</a> : resource.type === "OTHER" ? resource.reference : `${resource.type === "NOTE" ? "Notebook" : "Knowledge"} · ${resource.internalResource?.title ?? "Unavailable"}`}
                  </p>
                </div>
                <button type="button" disabled={archived} onClick={() => onDeleteResource(resource.id, resource.title)} aria-label={`Remove ${resource.title}`} className="text-xs text-white/35 hover:text-[#E1B7AE] disabled:opacity-30">×</button>
              </div>
            ))}
            {project.resources.length === 0 && <p className="text-xs text-white/40">Keep useful links and internal references alongside the work.</p>}
          </div>
        </section>
      </div>
    </article>
  );
}
