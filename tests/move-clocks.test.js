import assert from "node:assert/strict";
import { test } from "node:test";
import { clockText, clocksAt } from "../move-clocks.js";

const timeControl = { base: 300, increment: 0 };
const at = (whiteSeconds, blackSeconds) => ({ practicalContext: { timeControl, whiteSeconds, blackSeconds } });

test("both strips show the clock as it stood at the move", () => {
  const positions = [at(null, null), at(299, null), at(299, 296), at(280, 296), at(280, 250)];
  assert.deepEqual(clocksAt(positions, 0), { w: 300, b: 300 });
  assert.deepEqual(clocksAt(positions, 1), { w: 299, b: 300 });
  assert.deepEqual(clocksAt(positions, 3), { w: 280, b: 296 });
  assert.deepEqual(clocksAt(positions, 99), { w: 280, b: 250 });
});

test("a move without a clock keeps the last known one", () => {
  assert.deepEqual(clocksAt([at(null, null), at(299, null), at(299, 296), at(null, 296)], 3), { w: 299, b: 296 });
});

test("a game without clocks shows none", () => {
  assert.equal(clocksAt([at(null, null), at(null, null)], 1), null);
  assert.equal(clocksAt([{ practicalContext: null }, {}], 1), null);
  // Clocks without a time control still show, once a side has moved.
  const loose = [{ practicalContext: { timeControl: null, whiteSeconds: null, blackSeconds: null } },
    { practicalContext: { timeControl: null, whiteSeconds: 80, blackSeconds: null } }];
  assert.deepEqual(clocksAt(loose, 1), { w: 80, b: null });
});

test("clocks round down and show tenths near the end", () => {
  assert.equal(clockText(299.4), "4:59");
  assert.equal(clockText(3725), "1:02:05");
  assert.equal(clockText(60), "1:00");
  assert.equal(clockText(20), "0:20");
  assert.equal(clockText(19.99), "0:19.9");
  assert.equal(clockText(8.4), "0:08.4");
  assert.equal(clockText(0), "0:00.0");
  assert.equal(clockText(null), "");
});
