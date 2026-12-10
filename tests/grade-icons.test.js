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

test("the 12px set has its own drawing for every grade, and no two share one", async () => {
  const { GRADE_GLYPHS_SMALL } = await import("../grade-icons.js");
  const keys = [...Object.keys(CLASSIFICATIONS), "book"];
  assert.deepEqual(Object.keys(GRADE_GLYPHS_SMALL).sort(), keys.sort());
  const seen = new Set();
  for (const key of keys) {
    const signature = JSON.stringify(GRADE_GLYPHS_SMALL[key]);
    assert.ok(!seen.has(signature), `${key} repeats another small glyph`);
    seen.add(signature);
  }
});

test("paired 12px glyphs keep at least one unit of clear space between their parts, inside the grid", async () => {
  const { SMALL_PAIR_INK } = await import("../grade-icons.js");
  assert.deepEqual(Object.keys(SMALL_PAIR_INK).sort(), ["blunder", "brilliant", "inaccuracy"]);
  for (const [key, [left, right]] of Object.entries(SMALL_PAIR_INK)) {
    assert.ok(right[0] - left[1] >= 1, `${key}: the gap is ${(right[0] - left[1]).toFixed(2)} units`);
    assert.ok(left[0] >= 0 && right[1] <= 12, `${key} leaves the 12-unit grid`);
  }
});

test("Excellent is a double tick, distinct from Good's single tick", () => {
  const excellent = JSON.stringify(GRADE_GLYPHS.excellent);
  assert.equal((excellent.match(/M/g) ?? []).length, 2);
  assert.notEqual(excellent, JSON.stringify(GRADE_GLYPHS.good));
});
