import test from "node:test";
import assert from "node:assert/strict";
import { GRADE_GLYPHS } from "../grade-icons.js";
import { CLASSIFICATIONS } from "../engine.js";

test("every grade, including book, has its own glyph", () => {
  for (const key of [...Object.keys(CLASSIFICATIONS), "book"]) {
    assert.ok(Array.isArray(GRADE_GLYPHS[key]) && GRADE_GLYPHS[key].length > 0, `missing glyph for ${key}`);
  }
});

test("no two grades share a glyph, so the set reads without colour", () => {
  const seen = new Map();
  for (const [key, shapes] of Object.entries(GRADE_GLYPHS)) {
    const signature = JSON.stringify(shapes);
    assert.ok(!seen.has(signature), `${key} repeats the glyph of ${seen.get(signature)}`);
    seen.set(signature, key);
  }
});
