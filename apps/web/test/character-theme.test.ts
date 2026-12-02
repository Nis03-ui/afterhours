import assert from "node:assert/strict";
import { test } from "node:test";
import {
  characterConditionLabels,
  getCharacterTheme,
} from "../src/features/habits/character-theme";
import type {
  CharacterArchetype,
  CharacterCondition,
} from "../src/features/habits/types";

const archetypes: CharacterArchetype[] = [
  "PRODIGY",
  "PREDATOR",
  "IRON_WALL",
  "PHANTOM",
  "AWAKENING",
];

test("every archetype maps to a distinct centralized accent and aura palette", () => {
  const themes = archetypes.map((archetype) =>
    getCharacterTheme(archetype, "READY"),
  );
  assert.equal(new Set(themes.map((theme) => theme.accent)).size, 5);
  assert.ok(themes.every((theme) => theme.accent.startsWith("#")));
  assert.ok(
    themes.every(
      (theme) =>
        theme.cssVariables["--character-accent"] === theme.accent &&
        theme.cssVariables["--character-aura"] === theme.aura,
    ),
  );
  assert.equal(
    getCharacterTheme("PRODIGY", "READY").paletteLabel,
    "Blue-violet",
  );
  assert.equal(
    getCharacterTheme("PREDATOR", "READY").paletteLabel,
    "Electric blue",
  );
  assert.equal(
    getCharacterTheme("IRON_WALL", "READY").paletteLabel,
    "Steel blue",
  );
  assert.equal(
    getCharacterTheme("PHANTOM", "READY").paletteLabel,
    "Deep navy",
  );
  assert.equal(
    getCharacterTheme("AWAKENING", "READY").paletteLabel,
    "Blue-violet surge",
  );
});

test("condition changes aura intensity while insufficient data preserves the base identity", () => {
  const conditions: CharacterCondition[] = [
    "INSUFFICIENT_DATA",
    "NO_SCHEDULED_QUESTS",
    "RECOVERING",
    "BUILDING",
    "READY",
    "PEAK",
  ];
  const intensities = conditions.map(
    (condition) => getCharacterTheme("PREDATOR", condition).auraOpacity,
  );
  assert.equal(new Set(intensities).size, conditions.length);
  assert.ok(
    getCharacterTheme("PREDATOR", "PEAK").auraOpacity >
      getCharacterTheme("PREDATOR", "RECOVERING").auraOpacity,
  );

  const unformed = getCharacterTheme(null, "INSUFFICIENT_DATA");
  assert.equal(unformed.archetype, "UNFORMED");
  assert.equal(unformed.accent, "#B89B70");
  assert.equal(
    characterConditionLabels.INSUFFICIENT_DATA,
    "History forming",
  );
});
