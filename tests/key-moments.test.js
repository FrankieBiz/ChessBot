import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_KEY_MOMENTS, keyMoments, nextMoment, previousMoment, puzzleLine, resultHeadline, savedPuzzles, walkButton, walkProgress,
} from "../key-moments.js";

const entry = (ply, key, before = 50, after = 50) => ({ ply, color: ply % 2 ? "w" : "b", key, before, after, priority: before - after });

test("the walk holds the player's errors, the opponent's decisive ones and the standout moves, in game order", () => {
  const entries = [
    null, entry(5, "best"), entry(8, "mistake", 20, 8), entry(9, "mistake", 60, 45), entry(12, "blunder", 55, 10), entry(15, "great"), entry(18, "brilliant"),
    entry(21, "inaccuracy", 60, 52),
  ];
  assert.deepEqual(keyMoments(entries, { playedColor: "w" }), [
    { ply: 9, color: "w", key: "mistake" }, { ply: 12, color: "b", key: "blunder" }, { ply: 15, color: "w", key: "great" }, { ply: 18, color: "b", key: "brilliant" },
  ]);
});

test("a long list keeps the largest moments, and always the move the review opened on", () => {
  const entries = Array.from({ length: 20 }, (_, index) => entry(index * 2 + 1, "mistake", 90, 80 - index));
  const moments = keyMoments(entries, { playedColor: "w", lead: 1 });
  assert.equal(moments.length, MAX_KEY_MOMENTS);
  assert.equal(moments[0].ply, 1);
  assert.deepEqual(moments.slice(1).map(({ ply }) => ply), [27, 29, 31, 33, 35, 37, 39]);
});

test("a lead the walk would leave out is added, and a PGN nobody owns counts both sides", () => {
  assert.deepEqual(keyMoments([entry(8, "mistake", 20, 8)], { playedColor: "w" }), []);
  assert.equal(keyMoments([entry(8, "mistake", 20, 8)], { playedColor: "w", lead: 8 }).length, 1);
  assert.equal(keyMoments([entry(8, "mistake", 20, 8), entry(9, "mistake", 60, 45)]).length, 2);
});

const moments = [{ ply: 9 }, { ply: 12 }, { ply: 30 }];

test("the walk steps forward and back between moments from any move", () => {
  assert.equal(nextMoment(moments, 0).ply, 9);
  assert.equal(nextMoment(moments, 9).ply, 12);
  assert.equal(nextMoment(moments, 13).ply, 30);
  assert.equal(nextMoment(moments, 30), null);
  assert.equal(previousMoment(moments, 30).ply, 12);
  assert.equal(previousMoment(moments, 9), null);
});

test("progress counts the moments reached", () => {
  assert.equal(walkProgress(moments, 0), "0 of 3");
  assert.equal(walkProgress(moments, 12), "2 of 3");
  assert.equal(walkProgress(moments, 29), "2 of 3");
  assert.equal(walkProgress(moments, 77), "3 of 3");
  assert.equal(walkProgress([], 5), "");
});

test("the main button goes to the next moment, then the recap, then back to the start", () => {
  assert.deepEqual(walkButton({ moments, ply: 9, graded: true }), { kind: "moment", label: "Next key moment", ply: 12 });
  assert.equal(walkButton({ moments, ply: 30, graded: true }).kind, "recap");
  assert.equal(walkButton({ moments, ply: 30, graded: true, recap: true }).kind, "start");
  assert.equal(walkButton({ moments: [], ply: 0, graded: true }).kind, "recap");
  // While moves are still being graded another moment can appear, so the walk hasn't ended.
  assert.deepEqual(walkButton({ moments, ply: 30, graded: false }), { kind: "wait", label: "Next key moment", disabled: true });
});

test("the result is told from the player's side when it is known", () => {
  assert.equal(resultHeadline("1-0", "w"), "You won");
  assert.equal(resultHeadline("1-0", "b"), "You lost");
  assert.equal(resultHeadline("1/2-1/2", "b"), "You drew");
  assert.equal(resultHeadline("0-1"), "Black won");
  assert.equal(resultHeadline("1/2-1/2"), "The game was drawn");
  assert.equal(resultHeadline("*", "w"), "End of the review");
});

const puzzle = (gameKey, due, mastered = false) => ({ gameKey, schedule: { due, mastered } });

test("the recap says how many puzzles were saved and when they return", () => {
  const days = { today: "2026-12-30", tomorrow: "2026-12-31", day: (date) => `(${date})` };
  const line = (puzzles) => puzzleLine(savedPuzzles(puzzles, "g"), days);
  assert.equal(line([puzzle("other", "2026-12-31")]), "");
  assert.equal(line([puzzle("g", "2026-12-31")]), "1 mistake saved as a puzzle. It comes back tomorrow.");
  assert.equal(line([puzzle("g", "2026-12-31"), puzzle("g", "2026-12-31")]), "2 mistakes saved as puzzles. They come back tomorrow.");
  assert.equal(line([puzzle("g", "2027-01-06"), puzzle("g", "2027-01-02")]), "2 mistakes saved as puzzles. The first comes back on (2027-01-02).");
  assert.equal(line([puzzle("g", "2026-12-28"), puzzle("g", "2026-12-28")]), "2 mistakes saved as puzzles. They are ready to practice now.");
  assert.equal(line([puzzle("g", "2026-12-30"), puzzle("g", "2027-01-02")]), "2 mistakes saved as puzzles. The first is ready to practice now.");
  assert.equal(line([puzzle("g", null, true)]), "1 mistake saved as a puzzle. You have mastered it.");
  assert.equal(line([puzzle("g", null, true), puzzle("g", "2026-12-31")]), "2 mistakes saved as puzzles. The first comes back tomorrow.");
});
