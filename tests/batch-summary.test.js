import assert from "node:assert/strict";
import { test } from "node:test";
import { depthNote, mistakeText, progressText, recurringMeta, recurringMistakes, summarySentence, timeLeftText } from "../batch-summary.js";

const mistake = (theme, winLoss = 20, text = `${theme} ${winLoss}`) => ({ ply: 9, theme, winLoss, text });
const game = (id, ...mistakes) => ({ game: id, decisions: 40, mistakes });

test("types that come back are counted, rated and ranked, at most three", () => {
  const found = recurringMistakes([
    game(0, mistake("hanging"), mistake("hanging"), mistake("missed-mate"), mistake("king-safety")),
    game(1, mistake("hanging"), mistake("missed-mate"), mistake("king-safety"), mistake("development")),
    game(2, mistake("hanging"), mistake("missed-mate"), mistake("king-safety"), mistake("development"), mistake("development")),
  ]);
  assert.deepEqual(found.recurring.map(({ id, count, games }) => [id, count, games]), [["hanging", 4, 3], ["king-safety", 3, 3], ["missed-mate", 3, 3]]);
  assert.equal(found.recurring[0].label, "Left a piece hanging");
  assert.equal(recurringMeta(found.recurring[0], found.games), "4 times in 3 of 3 games · 3.3 per 100 moves");
  assert.equal(found.moves, 120);
});

test("a type needs three cases in two games to count as recurring", () => {
  const oneGame = recurringMistakes([game(0, mistake("hanging"), mistake("hanging"), mistake("hanging")), game(1)]);
  assert.deepEqual(oneGame.recurring, []);
  const twice = recurringMistakes([game(0, mistake("hanging")), game(1, mistake("hanging"))]);
  assert.deepEqual(twice.recurring, []);
  assert.equal(summarySentence(twice), "Nothing keeps coming back: no type of mistake came up 3 times across 2 games. 2 Mistakes, Misses and Blunders in 80 moves from 2 games.");
});

test("mistakes without a single tactic are mentioned, never offered as a type", () => {
  const found = recurringMistakes([game(0, mistake("positional"), mistake("positional")), game(1, mistake("positional"), mistake("hanging"))]);
  assert.deepEqual(found.recurring, []);
  assert.match(summarySentence(found), /3 of these had no single tactic behind them\.$/);
  assert.match(summarySentence(recurringMistakes([game(0, mistake("positional"))])), /1 Mistake, Miss or Blunder in 40 moves from 1 game\. 1 of these had no single tactic behind it\.$/);
});

test("examples are the costliest, from different games first", () => {
  const found = recurringMistakes([
    game("a", mistake("hanging", 60), mistake("hanging", 50), mistake("hanging", null)),
    game("b", mistake("hanging", 10)),
  ]);
  assert.deepEqual(found.recurring[0].examples.map(({ game: id, winLoss }) => [id, winLoss]), [["a", 60], ["b", 10], ["a", 50]]);
});

test("no games and no mistakes are said plainly", () => {
  assert.equal(summarySentence(recurringMistakes([])), "None of these games could be reviewed.");
  assert.equal(summarySentence(recurringMistakes([game(0)])), "No Mistakes, Misses or Blunders in 40 moves from 1 game.");
  assert.equal(recurringMistakes([{ game: 0, decisions: 0, mistakes: [] }]).moves, 0);
});

test("a move is written as in the games list", () => {
  assert.equal(mistakeText({ number: 18, color: "b", san: "Qb6" }, "Blunder"), "18…Qb6 · Blunder");
  assert.equal(mistakeText({ number: 5, color: "w", san: "Bb5" }), "5.Bb5");
});

test("the status line follows the batch", () => {
  const base = { phase: "running", total: 10, finished: 2, failed: [], position: 3, opponent: "Rival", moves: { done: 24, total: 71 }, engineReady: true, timeLeft: 130_000, error: "", player: { label: "Me" } };
  assert.equal(progressText(base), "Game 3 of 10 · vs Rival · move 24 of 71 · about 2 min left");
  assert.equal(progressText({ ...base, engineReady: false, moves: { done: 0, total: 71 }, timeLeft: null }), "Game 3 of 10 · vs Rival · starting Stockfish");
  assert.equal(progressText({ ...base, moves: null, timeLeft: null, opponent: "" }), "Game 3 of 10");
  assert.equal(progressText({ ...base, phase: "waiting" }), "Waiting while the open game is reviewed · 2 of 10 done");
  assert.equal(progressText({ ...base, phase: "paused" }), "Paused · 2 of 10 done");
  assert.equal(progressText({ ...base, phase: "paused", error: "Stockfish could not be loaded." }), "Stockfish could not be loaded. · 2 of 10 done");
  assert.equal(progressText({ ...base, phase: "offer" }), "8 of 10 games by Me still to review.");
  assert.equal(progressText({ ...base, phase: "done", finished: 10, failed: [{}] }), "9 games reviewed, 1 couldn't be.");
  assert.equal(progressText({ ...base, phase: "done", finished: 1 }), "1 game reviewed, 9 left out.");
  assert.equal(progressText({ ...base, phase: "idle" }), "");
  assert.equal(timeLeftText(20_000), "under a minute left");
  assert.equal(timeLeftText(null), "");
});

test("the depth note never promises more than the search's node budget", () => {
  assert.equal(depthNote(12, 12), "Fast pass. Open any game for the full depth.");
  assert.match(depthNote(16, 12), /^Searches up to 4 times as many positions/);
  assert.match(depthNote(20, 12), /^Searches up to 16 times/);
});
