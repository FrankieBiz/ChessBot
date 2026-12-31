// Practice on day one: a review saved puzzles, none is due yet, and the page must still have something to do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OUTCOMES } from "../deck.js";
import { emptyProgress } from "../progress.js";
import { earlyReport, hasPractised, hasSolved, newMistakes, newMistakesLead, newMistakesRecap } from "../practice-start.js";

const TODAY = "2026-12-30";
const puzzle = (id, { gameKey = "g1", winLoss = 30, createdAt = TODAY, theme = "hanging", ...schedule } = {}) => ({
  id, gameKey, winLoss, createdAt, theme,
  schedule: { step: 0, due: "2026-12-31", mastered: false, attempts: 0, lapses: 0, lastResult: null, lastReviewed: null, ...schedule },
});
const ids = (list) => list.map(({ id }) => id);

test("new mistakes are the saved puzzles nobody has tried and that aren't due yet", () => {
  const puzzles = [
    puzzle("new"), puzzle("due", { due: TODAY }), puzzle("tried", { attempts: 1, lastResult: "pass" }),
    puzzle("mastered", { mastered: true, due: null, attempts: 5 }),
  ];
  assert.deepEqual(ids(newMistakes(puzzles, TODAY)), ["new"]);
  assert.deepEqual(newMistakes([], TODAY), []);
  assert.deepEqual(newMistakes([puzzle("undated", { due: undefined })], TODAY), [], "a card without a date has no next review to name");
});

test("the latest game comes first, with its costliest mistake on the board", () => {
  const puzzles = [
    puzzle("old", { gameKey: "g0", createdAt: "2026-12-29", winLoss: 90 }),
    puzzle("small", { winLoss: 12 }), puzzle("big", { winLoss: 47, theme: "allowed-tactic" }),
  ];
  assert.equal(newMistakes(puzzles, TODAY)[0].id, "big");
  assert.equal(newMistakes(puzzles, TODAY).length, 3);
});

test("the lead counts the mistakes and names the next due date", () => {
  assert.deepEqual(newMistakesLead({ shown: 5, total: 5, nextDue: "Dec 31" }), {
    title: "Practice your 5 new mistakes now", note: "Extra practice: your schedule stays the same. Next review due Dec 31.",
  });
  assert.equal(newMistakesLead({ shown: 1, total: 1, nextDue: "Dec 31" }).title, "Practice your new mistake now");
  assert.equal(newMistakesLead({ shown: 20, total: 31, nextDue: "Dec 31" }).title, "Practice 20 of your 31 new mistakes now");
});

test("the recap says what was found and that nothing was scheduled or earned", () => {
  const outcomes = new Map([["a", OUTCOMES.pass], ["b", OUTCOMES.fail], ["c", OUTCOMES.unverified], ["d", OUTCOMES.pass]]);
  assert.equal(newMistakesRecap(outcomes, { nextDue: "Dec 31" }),
    "You found 2 of 3 on the first try. Your schedule hasn't changed: next review due Dec 31.");
  assert.equal(newMistakesRecap(new Map([["c", OUTCOMES.unverified]]), { nextDue: "Dec 31" }), "Your schedule hasn't changed: next review due Dec 31.");
});

test("someone who never practised is told apart from someone who is caught up", () => {
  assert.equal(hasPractised([puzzle("a")], emptyProgress()), false);
  assert.equal(hasPractised([puzzle("a", { attempts: 1 })], emptyProgress()), true);
  // The puzzles of an earlier practice day can be gone.
  assert.equal(hasPractised([puzzle("a")], { ...emptyProgress(), solves: 2 }), true);
  assert.equal(hasPractised([puzzle("a")], null), false);
});

test("level and momentum wait for the first earned solve", () => {
  assert.equal(hasSolved(emptyProgress()), false);
  assert.equal(hasSolved(null), false);
  assert.equal(hasSolved({ ...emptyProgress(), solves: 1 }), true);
});

test("before five games the report shows the groups so far, marked as early", () => {
  const game = (gameKey, ...themes) => ({ gameKey, reviewedAt: 1, mistakes: themes.map((theme, ply) => ({ ply, theme })) });
  const early = earlyReport([game("g1", "hanging", "missed-mate", "hanging"), game("g2", "hanging")]);
  assert.equal(early.note, "An early look at 2 games. The full report needs 5, and these groups can change.");
  assert.deepEqual(early.rows, [
    { id: "hanging", label: "Left a piece hanging", count: 3, games: 2 }, { id: "missed-mate", label: "Missed checkmate", count: 1, games: 1 },
  ]);
  assert.equal(earlyReport([game("g1", "hanging")]).note, "An early look at 1 game. The full report needs 5, and these groups can change.");
  assert.equal(earlyReport([game("g1")]), null, "no mistakes, nothing to group");
  assert.equal(earlyReport([]), null);
  assert.equal(earlyReport([{ gameKey: "old" }]), null, "a record without mistakes doesn't break the page");
  assert.equal(earlyReport(Array.from({ length: 5 }, (_, i) => game(`g${i}`, "hanging"))), null, "the full report takes over");
});
