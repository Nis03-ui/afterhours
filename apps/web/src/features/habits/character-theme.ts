import type { CSSProperties } from "react";
import type {
  CharacterArchetype,
  CharacterCondition,
} from "./types";

type ThemeArchetype = CharacterArchetype | "UNFORMED";

export interface CharacterTheme {
  archetype: ThemeArchetype;
  label: string;
  paletteLabel: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  accentBorder: string;
  aura: string;
  violet: string;
  auraOpacity: number;
  cssVariables: CSSProperties & {
    "--character-accent": string;
    "--character-accent-strong": string;
    "--character-accent-soft": string;
    "--character-accent-border": string;
    "--character-aura": string;
    "--character-violet": string;
    "--character-aura-opacity": string;
  };
}

const archetypePalettes: Record<
  ThemeArchetype,
  Omit<CharacterTheme, "archetype" | "auraOpacity" | "cssVariables">
> = {
  PRODIGY: {
    label: "The Prodigy",
    paletteLabel: "Blue-violet",
    accent: "#9B8CFF",
    accentStrong: "#C3B9FF",
    accentSoft: "rgba(155, 140, 255, 0.13)",
    accentBorder: "rgba(155, 140, 255, 0.34)",
    aura: "#8B7BFF",
    violet: "#B58DFF",
  },
  PREDATOR: {
    label: "The Predator",
    paletteLabel: "Electric blue",
    accent: "#39B8FF",
    accentStrong: "#91D8FF",
    accentSoft: "rgba(57, 184, 255, 0.13)",
    accentBorder: "rgba(57, 184, 255, 0.34)",
    aura: "#168BFF",
    violet: "#758BFF",
  },
  IRON_WALL: {
    label: "The Iron Wall",
    paletteLabel: "Steel blue",
    accent: "#7FA8C8",
    accentStrong: "#B3D0E6",
    accentSoft: "rgba(127, 168, 200, 0.13)",
    accentBorder: "rgba(127, 168, 200, 0.34)",
    aura: "#5B85AA",
    violet: "#8199B8",
  },
  PHANTOM: {
    label: "The Phantom",
    paletteLabel: "Deep navy",
    accent: "#8595BB",
    accentStrong: "#B7C2DF",
    accentSoft: "rgba(133, 149, 187, 0.13)",
    accentBorder: "rgba(133, 149, 187, 0.32)",
    aura: "#536C9D",
    violet: "#747BA6",
  },
  AWAKENING: {
    label: "The Awakening",
    paletteLabel: "Blue-violet surge",
    accent: "#7B9CFF",
    accentStrong: "#B3C5FF",
    accentSoft: "rgba(123, 156, 255, 0.14)",
    accentBorder: "rgba(123, 156, 255, 0.38)",
    aura: "#418EFF",
    violet: "#AA7DFF",
  },
  UNFORMED: {
    label: "Identity forming",
    paletteLabel: "After Hours",
    accent: "#B89B70",
    accentStrong: "#D4B991",
    accentSoft: "rgba(184, 155, 112, 0.10)",
    accentBorder: "rgba(184, 155, 112, 0.28)",
    aura: "#546B92",
    violet: "#756B94",
  },
};

const conditionIntensity: Record<CharacterCondition, number> = {
  INSUFFICIENT_DATA: 0.07,
  NO_SCHEDULED_QUESTS: 0.06,
  RECOVERING: 0.09,
  BUILDING: 0.14,
  READY: 0.2,
  PEAK: 0.28,
};

export function getCharacterTheme(
  archetype: CharacterArchetype | null,
  condition: CharacterCondition,
): CharacterTheme {
  const key = archetype ?? "UNFORMED";
  const palette = archetypePalettes[key];
  const auraOpacity = conditionIntensity[condition];

  return {
    ...palette,
    archetype: key,
    auraOpacity,
    cssVariables: {
      "--character-accent": palette.accent,
      "--character-accent-strong": palette.accentStrong,
      "--character-accent-soft": palette.accentSoft,
      "--character-accent-border": palette.accentBorder,
      "--character-aura": palette.aura,
      "--character-violet": palette.violet,
      "--character-aura-opacity": String(auraOpacity),
    },
  };
}

export const characterConditionLabels: Record<CharacterCondition, string> = {
  INSUFFICIENT_DATA: "History forming",
  NO_SCHEDULED_QUESTS: "No scheduled quests",
  RECOVERING: "Regrouping",
  BUILDING: "Building rhythm",
  READY: "Match ready",
  PEAK: "Peak condition",
};

export const characterConditionDescriptions: Record<
  CharacterCondition,
  string
> = {
  INSUFFICIENT_DATA:
    "A reliable condition reading needs at least seven days and five scheduled quest opportunities.",
  NO_SCHEDULED_QUESTS:
    "No quests were scheduled in this window. Your previous earned XP and attributes remain intact.",
  RECOVERING:
    "Recent completion is lower; earned XP and lifetime attributes are unchanged.",
  BUILDING:
    "Recent completion is developing across scheduled opportunities.",
  READY:
    "Recent completion and fully completed training days are holding steady.",
  PEAK:
    "Recent completion and fully completed training days are both high.",
};
