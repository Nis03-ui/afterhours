import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMathematicsDocument,
  decodeMathematicsContent,
  encodeMathematicsContent,
  mathematicsSearchMarker,
  setMathematicsNoteKind,
} from "../src/features/mathematics/mathematics-content";
import { renderMathematics } from "../src/features/mathematics/equation-preview";

test("mathematics content round-trips typed sections and equations", () => {
  const document = createMathematicsDocument("derivation");
  document.sections.theorem = "For all x, x + 0 = x.";
  document.equations = [{ latex: "x + 0 = x", display: true }];

  assert.deepEqual(
    decodeMathematicsContent(encodeMathematicsContent(document)),
    document,
  );
});

test("mathematics note kind updates the searchable persisted marker", () => {
  const formula = setMathematicsNoteKind(
    createMathematicsDocument("explanation"),
    "formula",
  );

  assert.equal(formula.searchMarker, mathematicsSearchMarker("formula"));
  assert.match(encodeMathematicsContent(formula), /after-hours-math-v1:formula/);
});

test("legacy and unknown content is preserved as an editable explanation", () => {
  const plainText = "A limit describes nearby behavior.";
  assert.equal(
    decodeMathematicsContent(plainText).sections.explanation,
    plainText,
  );

  const unknownVersion = JSON.stringify({
    format: "after-hours-mathematics",
    version: 99,
    data: "keep me intact",
  });
  assert.equal(
    decodeMathematicsContent(unknownVersion).sections.explanation,
    unknownVersion,
  );
});

test("KaTeX renders inline and display expressions and degrades safely", () => {
  const inline = renderMathematics("x^2 + 1", false);
  const display = renderMathematics("\\int_0^1 x\\,dx", true);
  const invalid = renderMathematics("\\unknowncommand{x}", true);
  const unsafe = renderMathematics("<script>alert(1)</script>", false);

  assert.match(inline.html ?? "", /katex/);
  assert.match(display.html ?? "", /katex-display/);
  assert.equal(invalid.hasSyntaxError, true);
  assert.equal(unsafe.html?.includes("<script>"), false);
  assert.equal(unsafe.html?.includes("javascript:"), false);
});
