// Recorded clocks are facts about the game. The prediction models' supported range must not decide who sees them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReviewGame } from "../analysis.js";
import { moveTimes } from "../eval-chart.js";
import * as practical from "../practical-model.js";
import { userDecisions } from "../weakness.js";

const game = (tags, clocks) => {
  const sans = ["e4", "e5", "Nf3", "Nc6"];
  const moves = sans.map((san, i) => `${i % 2 ? "" : `${i / 2 + 1}. `}${san} {[%clk ${clocks[i]}]}`).join(" ");
  return parseReviewGame(`${tags}\n\n${moves} *`).positions;
};
const LONG = ["0:29:50", "0:29:40", "0:29:00", "0:28:40"];

test("a time control of any length can be read, while the models keep their own range", () => {
  assert.deepEqual(practical.readTimeControl("1800+0"), { base: 1800, increment: 0 });
  assert.deepEqual(practical.readTimeControl("30"), { base: 30, increment: 0 });
  assert.deepEqual(practical.readTimeControl("0+1"), { base: 0, increment: 1 });
  for (const other of ["1/86400", "40/7200:3600", "0", "?", "-", "", null]) assert.equal(practical.readTimeControl(other), null);
  assert.equal(practical.parseTimeControl("1800+0"), null);
});

test("a long game keeps its clocks and move times, and still has no model context", () => {
  const positions = game('[TimeControl "1800+0"]', LONG);
  assert.equal(positions[4].practicalContext, null);
  assert.equal(positions[4].clock.whiteSeconds, 1740);
  assert.equal(positions[4].clock.blackSeconds, 1720);
  assert.deepEqual(moveTimes(positions), [null, 10, 20, 50, 60]);
});

test("clocks survive a missing TimeControl; the first moves have no known start", () => {
  const positions = game('[White "A"]', ["0:03:00", "0:03:00", "0:02:55", "0:02:58"]);
  assert.equal(positions[4].practicalContext.timeControl, null);
  assert.equal(positions[4].practicalContext.whiteSeconds, null);
  assert.equal(positions[4].clock.base, 180);
  assert.deepEqual(moveTimes(positions), [null, null, null, 5, 2]);
});

test("a daily game keeps its clocks for the export but claims no move times", () => {
  const positions = game('[TimeControl "1/86400"]', LONG);
  assert.equal(positions[1].clock.whiteSeconds, 1790);
  assert.equal(moveTimes(positions), null);
});

test("without a TimeControl, a rising clock reveals the increment", () => {
  // 3+2: Black's second move took no time, so the clock rose by the whole increment.
  const positions = game('[White "A"]', ["0:03:01", "0:03:00", "0:02:58", "0:03:02"]);
  assert.equal(positions[1].clock.increment, 2);
  assert.deepEqual(moveTimes(positions), [null, null, null, 5, 0]);
});

test("a game without clocks has none, whatever its time control says", () => {
  const { positions } = parseReviewGame('[TimeControl "300+0"]\n\n1. e4 e5 *');
  assert.ok(positions.every(({ clock }) => clock === null));
});

test("the low-clock report covers long games and games without a TimeControl", () => {
  const lowAt = (tags, clocks) => {
    const positions = game(tags, clocks);
    const root = { eval: { type: "cp", value: 0 }, winWhite: 50 };
    const review = { forced: false, classification: { key: "best" } };
    return userDecisions({
      positions, evals: positions.map(() => root), moveReviews: positions.map(() => review), playedColor: "w",
    }).map(({ lowClock }) => lowClock);
  };
  // The clock before White's second move: 2:50 of 30 minutes is low, 29:50 is not.
  assert.deepEqual(lowAt('[TimeControl "1800+0"]', ["0:02:50", "0:29:40", "0:02:40", "0:28:40"]), [null, true]);
  assert.deepEqual(lowAt('[TimeControl "1800+0"]', LONG), [null, false]);
  assert.deepEqual(lowAt('[White "A"]', ["0:00:12", "0:03:00", "0:00:10", "0:02:58"]), [null, true]);
});
