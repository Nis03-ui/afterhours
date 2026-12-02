import type { NotebookFolder, NotebookNote } from "@/features/notebook/types";
import type {
  MathematicsDocument,
  MathematicsNoteKind,
} from "./mathematics-content";

export type MathematicsView =
  | "home"
  | "topic"
  | "formula-library"
  | "practice"
  | "search"
  | "editor";

export interface MathematicsNoteEntry {
  note: NotebookNote;
  document: MathematicsDocument;
  folderName: string | null;
}

export interface MathematicsFolderTree {
  root: NotebookFolder | null;
  folders: NotebookFolder[];
}

export type CreateMathematicsNote = (kind: MathematicsNoteKind) => void;
