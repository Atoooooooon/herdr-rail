// The two mods carry the same state.js; a drift between them breaks the shared state.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("mods/glass-rail-asks/state.js and mods/glass-rail-tabs/state.js are identical", () => {
  const a = fs.readFileSync(new URL("../mods/glass-rail-asks/state.js", import.meta.url), "utf8");
  const b = fs.readFileSync(new URL("../mods/glass-rail-tabs/state.js", import.meta.url), "utf8");
  assert.equal(a, b);
});

test("parse.js imports nothing from Herdr", () => {
  const src = fs.readFileSync(new URL("../mods/glass-rail-tabs/parse.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /from "herdr"/);
});

// Herdr only resolves imports inside each mod's directory.
test("status badges use the same theme opacity calculation as Review", async () => {
  const source = mod => fs.readFileSync(new URL(`../mods/glass-rail-${mod}/color.js`, import.meta.url), "utf8");
  for (const mod of ["agents", "pane"]) assert.equal(source(mod), source("review"));
  const { alpha } = await import("../mods/glass-rail-agents/color.js");
  assert.equal(alpha("#ffffff80", "26"), "#ffffff13");
  assert.equal(alpha("#fff", "26"), "#ffffff26");
  assert.equal(alpha("#ffffff", "26"), "#ffffff26");
});
