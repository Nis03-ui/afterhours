"use client";

import katex from "katex";
import { useMemo } from "react";

export interface MathRenderingResult {
  html: string | null;
  hasSyntaxError: boolean;
}

export function renderMathematics(
  latex: string,
  display: boolean,
): MathRenderingResult {
  if (!latex.trim()) return { html: null, hasSyntaxError: false };

  try {
    const html = katex.renderToString(latex, {
      displayMode: display,
      output: "htmlAndMathml",
      throwOnError: true,
      trust: false,
      maxExpand: 1000,
      maxSize: 20,
      strict: "ignore",
    });
    return { html, hasSyntaxError: false };
  } catch {
    try {
      return {
        html: katex.renderToString(latex, {
          displayMode: display,
          output: "htmlAndMathml",
          throwOnError: false,
          trust: false,
          maxExpand: 1000,
          maxSize: 20,
          strict: "ignore",
        }),
        hasSyntaxError: true,
      };
    } catch {
      return { html: null, hasSyntaxError: true };
    }
  }
}

export function EquationPreview({
  latex,
  display,
}: {
  latex: string;
  display: boolean;
}) {
  const result = useMemo(
    () => renderMathematics(latex, display),
    [display, latex],
  );

  if (!result.html) {
    return (
      <p className="text-xs text-white/35">
        {result.hasSyntaxError
          ? "This equation could not be rendered."
          : "Enter LaTeX to preview the equation."}
      </p>
    );
  }

  return (
    <div className="min-w-0">
      <div
        className={`overflow-x-auto rounded-lg border border-white/[0.07] bg-[#1D1F23] p-4 text-[#EAE5DB] ${
          display ? "text-center" : "inline-block max-w-full"
        }`}
      >
        <span dangerouslySetInnerHTML={{ __html: result.html }} />
      </div>
      {result.hasSyntaxError && (
        <p className="mt-2 text-[10px] text-[#D8A59A]" role="status">
          KaTeX could not parse part of this expression. The source remains
          editable.
        </p>
      )}
    </div>
  );
}
