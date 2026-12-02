export interface ProgressTask {
  id: string;
  parentTaskId: string | null;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED";
}

export function calculateProjectProgress(tasks: ProgressTask[]): {
  completedTasks: number;
  totalTasks: number;
  progress: number;
} {
  const taskIdsWithChildren = new Set(
    tasks.flatMap((task) => (task.parentTaskId ? [task.parentTaskId] : [])),
  );
  const leafTasks = tasks.filter((task) => !taskIdsWithChildren.has(task.id));
  const completedTasks = leafTasks.filter(
    (task) => task.status === "COMPLETED",
  ).length;

  return {
    completedTasks,
    totalTasks: leafTasks.length,
    progress:
      leafTasks.length === 0
        ? 0
        : Math.round((completedTasks / leafTasks.length) * 100),
  };
}
