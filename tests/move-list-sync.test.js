import assert from "node:assert/strict";
import { test } from "node:test";
import { MoveListSync } from "../move-list-sync.js";

// A 500-move game: 1000 plies, so 1001 positions.
const game = new Array(1001);

function tracked() {
  const counts = { rebuilds: 0, patched: [] };
  const sync = new MoveListSync({
    rebuild: () => { counts.rebuilds++; },
    patch: (ply) => { counts.patched.push(ply); return true; },
  });
  return { sync, counts };
}

test("the review's 100 ms ticks patch touched moves and never rebuild the whole list of a 500-move game", () => {
  const { sync, counts } = tracked();
  sync.full(game);
  // One second of ticks, as results arrive out of order from four engines.
  for (let tick = 0; tick < 10; tick++) {
    const touched = new Set();
    for (let result = 0; result < 8; result++) {
      const ply = 1 + ((tick * 97 + result * 131) % 1000);
      for (const p of [ply - 1, ply, ply + 1]) touched.add(p);
    }
    sync.update(game, touched);
  }
  assert.equal(counts.rebuilds, 1);
  assert.ok(counts.patched.length > 0 && counts.patched.length <= 10 * 8 * 3);
  assert.ok(counts.patched.every((ply) => ply >= 1 && ply <= 1000));
});

test("a tick for a list drawn from another game, or a cell missing on screen, falls back to one full rebuild", () => {
  const { sync, counts } = tracked();
  sync.update(game, new Set([5]));
  assert.equal(counts.rebuilds, 1, "nothing drawn yet");
  const next = new Array(1001);
  sync.update(next, new Set([5]));
  assert.equal(counts.rebuilds, 2, "a new game with the same length is still a new list");
  const missing = new MoveListSync({ rebuild: () => { counts.rebuilds++; }, patch: () => false });
  missing.full(next);
  missing.update(next, new Set([7, 8]));
  assert.equal(counts.rebuilds, 4);
});

test("stepping through a 500-move game marks only the old and new move, not every cell", () => {
  const marks = [];
  const sync = new MoveListSync({ rebuild: () => {}, patch: () => true, mark: (ply, active) => marks.push([ply, active]) });
  sync.full(game);
  for (let ply = 1; ply <= 200; ply++) sync.select(ply);
  assert.equal(marks.length, 1 + 2 * 199);
  assert.deepEqual(marks.slice(0, 3), [[1, true], [1, false], [2, true]]);
  sync.select(200);
  assert.equal(marks.length, 1 + 2 * 199, "selecting the same move again changes nothing");
  // A rebuilt list starts with no move marked, so the next selection marks one cell only.
  sync.full(game);
  sync.select(5);
  assert.deepEqual(marks.at(-1), [5, true]);
  assert.equal(marks.length, 2 + 2 * 199);
});
