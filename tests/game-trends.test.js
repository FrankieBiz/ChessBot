import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCURACY_MODEL_VERSION } from "../engine.js";
import { accuracyTrend, openingFamily, openingResults, resultWord, trendPoints, trendScale, trendText, trendY } from "../game-trends.js";
import { summarizeGame } from "../weakness.js";

const game = (i, extra = {}) => ({
  gameKey: `g${i}`, reviewedAt: 100 - i, date: `2026-11-${String(i).padStart(2, "0")}`, color: "w", result: 1, opponent: "Rival",
  accuracy: 70 + i, accuracyVersion: ACCURACY_MODEL_VERSION, opening: "Sicilian Defense: Najdorf Variation", ...extra,
});
const games = (count, extra) => Array.from({ length: count }, (_, i) => game(i + 1, extra));

test("the trend is one point per game in the order they were played, not reviewed", () => {
  const trend = accuracyTrend([game(3), game(1), game(2, { date: "2026-01-01", endTime: Date.UTC(2026, 10, 2) / 1000 })]);
  assert.deepEqual(trend.points.map(({ gameKey }) => gameKey), ["g1", "g2", "g3"]);
  assert.equal(trend.average, 72);
  assert.equal(trend.latest, null);
  assert.equal(trendText(trend), "Average 72.0% over 3 games, from 71.0% to 73.0%.");
});

test("only the latest games on the current accuracy scale are charted", () => {
  const trend = accuracyTrend([...games(29), game(30, { accuracyVersion: undefined }), game(31, { date: "2026-12-01", accuracy: null })], 25);
  assert.equal(trend.points.length, 25);
  assert.equal(trend.points[0].gameKey, "g5");
  assert.equal(trend.points.at(-1).gameKey, "g29");
  // g20 to g29 against g10 to g19.
  assert.deepEqual([trend.latest, trend.before], [94.5, 84.5]);
  assert.match(trendText(trend), /The latest 10 average 94\.5%, the 10 before them 84\.5%\.$/);
  const none = accuracyTrend([]);
  assert.deepEqual([none.points, none.average], [[], null]);
  assert.equal(trendText(accuracyTrend([game(1)])), "One game so far, at 71.0%.");
  assert.equal(trendText(none), "No game has an accuracy on the current scale yet.");
});

test("the chart's scale runs in whole tens up to 100 and holds every point", () => {
  const at = (...values) => trendScale(values.map((accuracy) => ({ accuracy })));
  assert.deepEqual(at(83, 91), { low: 80, high: 100, lines: [100, 90, 80] });
  assert.deepEqual(at(61), { low: 50, high: 100, lines: [100, 80, 60] });
  assert.equal(at(0, 100).low, 0);
  assert.equal(at(100).low, 80);
  const scale = at(61);
  const points = trendPoints([{ accuracy: 100 }, { accuracy: 50 }, { accuracy: 75 }], scale, { width: 300, height: 120, left: 30, pad: 10 });
  assert.deepEqual(points.map(({ x, y }) => [x, y]), [[30, 10], [160, 110], [290, 60]]);
  assert.equal(trendPoints([{ accuracy: 75 }], scale, { width: 300, height: 120, left: 30, pad: 10 })[0].x, 160);
  assert.equal(trendY(100, scale, 120, 10), 10);
});

test("both sites' names lead to the same opening", () => {
  for (const [name, family] of [
    ["Sicilian Defense: Najdorf Variation", "Sicilian Defense"], ["Sicilian Defense Open 4.Nxd4 Nc6", "Sicilian Defense"],
    ["Ruy Lopez: Morphy Defense", "Ruy Lopez"], ["Ruy Lopez Opening Morphy Defense", "Ruy Lopez"], ["Italian Game Two Knights Defense", "Italian Game"],
    ["Queens Gambit Declined Exchange Variation", "Queens Gambit Declined"], ["London System", "London System"],
    ["Falkbeer Countergambit", "Falkbeer Countergambit"], ["Barnes Defence", "Barnes Defence"], ["ECO B20", "ECO B20"], ["", ""], [undefined, ""],
  ]) assert.equal(openingFamily(name), family);
});

test("openings are grouped by colour, need three games, and keep unknown results out of the score", () => {
  const results = openingResults([
    game(1), game(2, { result: 0.5 }), game(3, { result: null, opening: "Sicilian Defense Open" }), game(4, { accuracyVersion: 0, result: 0 }),
    ...["King's Indian Defense", "Kings Indian Defense Normal Variation", "Kings Indian Defense"].map((opening, i) => game(i + 5, { color: "b", opening, result: 0 })),
    game(8, { opening: "Bird Opening" }), game(9, { opening: "Bird Opening" }), game(10, { opening: "" }), game(11, { opening: undefined }),
  ]);
  assert.deepEqual(results.white, [{ name: "Sicilian Defense", games: 4, score: 0.5, accuracy: 72 }]);
  assert.deepEqual(results.black.map(({ name, games: count, score }) => [name, count, score]), [["Kings Indian Defense", 3, 0]]);
  assert.deepEqual([results.named, results.unknown], [9, 1]);
  assert.deepEqual(openingResults([]), { white: [], black: [], named: 0, unknown: 0 });
  assert.equal(openingResults(games(3, { result: null, accuracy: null })).white[0].score, null);
});

test("reviews from before openings were saved get theirs from the PGN's tags", () => {
  const old = (i, tags) => game(i, { opening: undefined, pgn: `${tags}\n\n1. e4 c5 *` });
  const results = openingResults([
    old(1, '[Opening "Sicilian Defense: Najdorf Variation"]'),
    old(2, '[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Open-2...d6-3.d4"]'),
    old(3, '[ECO "B90"]\n[Opening "Sicilian Defense"]'),
    old(4, '[Event "Casual"]'), old(5, '[Opening "<img src=x>"]'),
  ]);
  assert.deepEqual(results.white.map(({ name, games: count }) => [name, count]), [["Sicilian Defense", 3]]);
  assert.deepEqual([results.named, results.unknown], [3, 2]);
});

test("a summary says when a game has no opening, and older ones say nothing", () => {
  const base = { gameKey: "g", reviewedAt: 1, date: "2026-11-01", color: "w", result: 1, decisions: [], accuracy: 80 };
  assert.equal(summarizeGame({ ...base, opening: "Ruy Lopez" }).opening, "Ruy Lopez");
  assert.equal(summarizeGame({ ...base, opening: "" }).opening, "");
  assert.equal("opening" in summarizeGame(base), false);
  assert.equal(summarizeGame({ ...base, opening: "x".repeat(5000) }).opening.length, 160);
});

test("a result is a word", () => {
  assert.deepEqual([1, 0.5, 0, null, undefined].map(resultWord), ["Won", "Drew", "Lost", "—", "—"]);
});
