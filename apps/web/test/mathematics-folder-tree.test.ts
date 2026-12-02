import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMathematicsFolderParents,
  getMathematicsFolders,
} from "../src/features/mathematics/folder-tree";
import type { NotebookFolder } from "../src/features/notebook/types";

function folder(
  id: string,
  name: string,
  parentId: string | null,
): NotebookFolder {
  return {
    id,
    name,
    parentId,
    createdAt: "2026-11-29T10:00:00.000Z",
    updatedAt: "2026-11-29T10:00:00.000Z",
  };
}

test("mathematics folder scope includes descendants and excludes other spaces", () => {
  const folders = [
    folder("math", "Mathematics", null),
    folder("linear-algebra", "Linear Algebra", "math"),
    folder("vectors", "Vectors", "linear-algebra"),
    folder("notebook", "Notebook", null),
    folder("journal", "Journal", "notebook"),
  ];

  assert.deepEqual(
    getMathematicsFolders("math", folders).map((item) => item.id),
    ["linear-algebra", "vectors"],
  );
});

test("folder scope traversal terminates if malformed data contains a cycle", () => {
  const folders = [
    folder("math", "Mathematics", null),
    folder("subject", "Subject", "math"),
    folder("topic", "Topic", "subject"),
    folder("cycle", "Cycle", "topic"),
    folder("subject", "Duplicate id", "cycle"),
  ];

  assert.deepEqual(
    getMathematicsFolders("math", folders).map((item) => item.id),
    ["cycle", "subject", "topic"],
  );
});

test("folder reorganization cannot move a subject inside itself or a descendant", () => {
  const folders = [
    folder("algebra", "Linear Algebra", "math"),
    folder("vectors", "Vectors", "algebra"),
    folder("bases", "Bases", "vectors"),
    folder("calculus", "Calculus", "math"),
  ];

  assert.deepEqual(
    getMathematicsFolderParents("algebra", folders).map((item) => item.id),
    ["calculus"],
  );
  assert.deepEqual(
    getMathematicsFolderParents("vectors", folders).map((item) => item.id),
    ["calculus", "algebra"],
  );
});
