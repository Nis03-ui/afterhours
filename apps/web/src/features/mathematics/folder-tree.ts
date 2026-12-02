import type { NotebookFolder } from "@/features/notebook/types";

export function getMathematicsFolders(
  rootId: string,
  folders: NotebookFolder[],
): NotebookFolder[] {
  const childrenByParent = new Map<string, NotebookFolder[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const children = childrenByParent.get(folder.parentId) ?? [];
    children.push(folder);
    childrenByParent.set(folder.parentId, children);
  }

  const descendants: NotebookFolder[] = [];
  const pending = [...(childrenByParent.get(rootId) ?? [])];
  const visited = new Set<string>([rootId]);
  while (pending.length > 0) {
    const folder = pending.shift()!;
    if (visited.has(folder.id)) continue;
    visited.add(folder.id);
    descendants.push(folder);
    pending.push(...(childrenByParent.get(folder.id) ?? []));
  }
  return descendants.sort((left, right) =>
    left.name.localeCompare(right.name),
  );
}

export function getMathematicsFolderParents(
  folderId: string,
  folders: NotebookFolder[],
): NotebookFolder[] {
  const childrenByParent = new Map<string, NotebookFolder[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const children = childrenByParent.get(folder.parentId) ?? [];
    children.push(folder);
    childrenByParent.set(folder.parentId, children);
  }

  const descendants = new Set<string>([folderId]);
  const pending = [folderId];
  while (pending.length > 0) {
    const parentId = pending.pop();
    if (!parentId) continue;
    for (const child of childrenByParent.get(parentId) ?? []) {
      if (descendants.has(child.id)) continue;
      descendants.add(child.id);
      pending.push(child.id);
    }
  }

  return folders
    .filter((folder) => !descendants.has(folder.id))
    .sort((left, right) => left.name.localeCompare(right.name));
}
