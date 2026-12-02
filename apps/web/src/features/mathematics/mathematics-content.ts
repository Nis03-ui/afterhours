export const mathematicsRootName = "Mathematics";
export const mathematicsFormat = "after-hours-mathematics";

export type MathematicsNoteKind =
  | "derivation"
  | "formula"
  | "worked-example"
  | "practice"
  | "explanation";

export type MathematicsSection =
  | "definitions"
  | "theorem"
  | "derivation"
  | "example"
  | "explanation"
  | "question"
  | "solution"
  | "mistakes"
  | "corrections";

export interface MathematicsEquation {
  latex: string;
  display: boolean;
}

export type MathematicsSections = Record<MathematicsSection, string>;

export interface MathematicsDocument {
  format: typeof mathematicsFormat;
  version: 1;
  kind: MathematicsNoteKind;
  searchMarker: string;
  sections: MathematicsSections;
  equations: MathematicsEquation[];
}

const kinds: MathematicsNoteKind[] = [
  "derivation",
  "formula",
  "worked-example",
  "practice",
  "explanation",
];

const sections: MathematicsSection[] = [
  "definitions",
  "theorem",
  "derivation",
  "example",
  "explanation",
  "question",
  "solution",
  "mistakes",
  "corrections",
];

export const mathematicsSectionLabels: Record<MathematicsSection, string> = {
  definitions: "Definitions",
  theorem: "Theorem or result",
  derivation: "Derivation",
  example: "Worked example",
  explanation: "Personal explanation",
  question: "Question",
  solution: "Worked solution",
  mistakes: "Mistakes to remember",
  corrections: "Corrections",
};

export const mathematicsSectionsByKind: Record<
  MathematicsNoteKind,
  MathematicsSection[]
> = {
  derivation: ["definitions", "theorem", "derivation", "explanation"],
  formula: ["definitions", "explanation"],
  "worked-example": ["definitions", "example", "derivation", "explanation"],
  practice: ["question", "solution", "explanation", "mistakes", "corrections"],
  explanation: ["definitions", "theorem", "derivation", "example", "explanation"],
};

export function mathematicsSearchMarker(kind: MathematicsNoteKind): string {
  return `after-hours-math-v1:${kind}`;
}

export function createMathematicsDocument(
  kind: MathematicsNoteKind,
): MathematicsDocument {
  const contentSections = Object.fromEntries(
    sections.map((section) => [section, ""]),
  ) as MathematicsSections;

  return {
    format: mathematicsFormat,
    version: 1,
    kind,
    searchMarker: mathematicsSearchMarker(kind),
    sections: contentSections,
    equations: kind === "formula" ? [{ latex: "", display: true }] : [],
  };
}

function isMathematicsNoteKind(value: unknown): value is MathematicsNoteKind {
  return typeof value === "string" && kinds.includes(value as MathematicsNoteKind);
}

function decodeStructuredContent(value: unknown): MathematicsDocument | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<MathematicsDocument>;
  if (
    candidate.format !== mathematicsFormat ||
    candidate.version !== 1 ||
    !isMathematicsNoteKind(candidate.kind) ||
    candidate.searchMarker !== mathematicsSearchMarker(candidate.kind) ||
    typeof candidate.sections !== "object" ||
    candidate.sections === null ||
    !Array.isArray(candidate.equations)
  ) {
    return null;
  }

  const parsedSections = {} as MathematicsSections;
  for (const section of sections) {
    const text = candidate.sections[section];
    if (typeof text !== "string") return null;
    parsedSections[section] = text;
  }

  const equations: MathematicsEquation[] = [];
  for (const equation of candidate.equations) {
    if (
      typeof equation !== "object" ||
      equation === null ||
      !("latex" in equation) ||
      typeof equation.latex !== "string" ||
      !("display" in equation) ||
      typeof equation.display !== "boolean"
    ) {
      return null;
    }
    equations.push({ latex: equation.latex, display: equation.display });
  }

  return {
    format: mathematicsFormat,
    version: 1,
    kind: candidate.kind,
    searchMarker: candidate.searchMarker,
    sections: parsedSections,
    equations,
  };
}

export function decodeMathematicsContent(content: string): MathematicsDocument {
  try {
    const structured = decodeStructuredContent(JSON.parse(content) as unknown);
    if (structured) return structured;
  } catch {
    // Existing plain-text notebook notes remain readable as explanations.
  }

  const legacyDocument = createMathematicsDocument("explanation");
  legacyDocument.sections.explanation = content;
  return legacyDocument;
}

export function encodeMathematicsContent(
  document: MathematicsDocument,
): string {
  return JSON.stringify({
    ...document,
    format: mathematicsFormat,
    version: 1,
    searchMarker: mathematicsSearchMarker(document.kind),
  });
}

export function setMathematicsNoteKind(
  document: MathematicsDocument,
  kind: MathematicsNoteKind,
): MathematicsDocument {
  return {
    ...document,
    kind,
    searchMarker: mathematicsSearchMarker(kind),
  };
}

export function mathematicsNoteTitle(kind: MathematicsNoteKind): string {
  switch (kind) {
    case "derivation":
      return "New derivation";
    case "formula":
      return "New formula";
    case "worked-example":
      return "New worked example";
    case "practice":
      return "New practice note";
    case "explanation":
      return "New explanation";
  }
}
