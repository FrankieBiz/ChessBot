import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreDecision } from "../analysis.js";
import { ACCURACY_MODEL_VERSION } from "../engine.js";
import { findBookMoves } from "../opening-book.js";
import { REVIEW_INDEX_KEY, deeperReviewSaved, describeGame, practiceRecord, savePracticeReview, saveReviewIndex } from "../review-record.js";
import { pvToSan, scoreGame, scoreMove } from "../review-scoring.js";
import { loadTraining } from "../training-store.js";
import { gameAccuracy } from "../weakness.js";
import { memoryArea, pgnOf, reviewOf } from "./fixtures/batch.js";

const RUY = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *";
function finished(pgn, options) {
  const game = reviewOf(pgn, options);
  const bookMoves = findBookMoves(game.positions);
  return { ...game, bookMoves, moveReviews: scoreGame({ ...game, bookMoves }) };
}

test("a move's review carries its grade, book move, reasons and readable lines", () => {
  const game = finished(pgnOf(RUY), { errors: [7] });
  assert.equal(game.moveReviews[0], null);
  const [best, bad] = [game.moveReviews[1], game.moveReviews[7]];
  assert.equal(best.classification.key, "best");
  assert.equal(best.bestSan, "e4");
  assert.ok(best.book, "1. e4 is a book move");
  assert.equal(best.reasons, null);
  assert.equal(best.provisional, false);
  assert.equal(bad.classification.key, "blunder");
  assert.equal(bad.book, null, "a losing move is never shown as book");
  assert.ok(bad.reasons, "an error is explained");
  assert.notEqual(bad.bestSan, "Ba4");
  assert.equal(bad.playedPvSan, "Ba4 Nf6");
  assert.equal(scoreMove(game, 7, { provisional: true }).provisional, true);
});

test("a move without a comparison isn't scored, and neither is one past the end", () => {
  const game = finished(pgnOf(RUY));
  assert.equal(scoreMove({ ...game, comparisons: game.comparisons.with(3, null) }, 3), null);
  assert.equal(scoreMove(game, game.positions.length), null);
});

test("scoring in order gives each move the loss of the one before it, as the page's own pass does", () => {
  const game = finished(pgnOf(RUY), { errors: [4, 5] });
  for (let ply = 1; ply < game.positions.length; ply++) {
    const { classification, winLoss } = scoreDecision(game.positions[ply - 1], game.positions[ply], game.comparisons[ply],
      game.moveReviews[ply - 1]?.winLoss ?? 0);
    assert.deepEqual([game.moveReviews[ply].classification.key, game.moveReviews[ply].winLoss], [classification.key, winLoss]);
  }
});

test("a set-up position with Black to move, a promotion and a mate at the end are scored", () => {
  const game = finished('[SetUp "1"]\n[FEN "8/8/8/8/8/k7/2p5/K7 b - - 0 40"]\n[Result "0-1"]\n\n40... c1=Q# 0-1');
  assert.equal(game.moveReviews.length, 2);
  assert.equal(game.moveReviews[1].bestSan, "c1=Q#");
  assert.equal(game.moveReviews[1].book, null);
});

test("a line stops at the first move that can't be played", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  assert.equal(pvToSan(start, ["e2e4", "e7e5", "e4e5", "g1f3"]), "e4 e5");
  assert.equal(pvToSan(start, ["e2e4", "e7e5"], 1), "e4");
  assert.equal(pvToSan(start, []), "");
  assert.equal(pvToSan(null, ["e2e4"]), "");
});

test("a game is described from its payload first, then its headers and moves", () => {
  const describe = (pgn, payload) => {
    const { headers, positions } = reviewOf(pgn);
    return describeGame({ payload, headers, positions });
  };
  const named = describe(pgnOf(RUY), { white: { username: "Someone" } });
  assert.deepEqual([named.whiteName, named.blackName, named.result], ["Someone", "Rival", "*"]);
  assert.match(named.opening, /^Ruy Lopez/, "named by its moves without a tag");
  assert.equal(describe(pgnOf(RUY, { ECO: "C60" }), {}).opening, "ECO C60");
  assert.equal(describe(pgnOf(RUY, { ECOUrl: "https://www.chess.com/openings/Ruy-Lopez-Opening-Morphy-Defense-4...Nf6" }), {}).opening,
    "Ruy Lopez Opening Morphy Defense");
  assert.equal(describe(pgnOf(RUY, { Opening: "Spanish Game" }), {}).opening, "Spanish Game");
  assert.equal(describe('[SetUp "1"]\n[FEN "8/8/8/8/8/k7/2p5/K7 b - - 0 40"]\n\n40... c1=Q# 0-1', {}).opening, "");
});

const ME_WHITE = { gameId: "123", pgn: pgnOf(RUY), timeClass: "blitz", timeControl: "180", endTime: 1_790_000_000, result: "1-0",
  opening: "Ruy Lopez", white: { username: "Me" }, black: { username: "Rival" } };
const save = (area, extra = {}) => {
  const game = finished(pgnOf(RUY), { errors: [7], ...extra.results });
  return savePracticeReview({ area, review: game, meta: ME_WHITE, headers: game.headers, playedColor: "w", depth: 12, now: () => 5, today: "2026-12-30", ...extra });
};

test("a saved review holds the summary, the opening and a puzzle for each mistake", async () => {
  const area = memoryArea();
  const seen = [];
  assert.equal(await save(area, { onSummary: (summaries) => seen.push(summaries) }), "saved");
  const { games, puzzles } = await loadTraining(area);
  const game = games.get("chesscom:123");
  assert.equal(game.opening, "Ruy Lopez");
  assert.equal(game.opponent, "Rival");
  assert.equal(game.result, 1);
  assert.equal(game.depth, 12);
  assert.equal(game.reviewedAt, 5);
  assert.equal(game.pgn, ME_WHITE.pgn);
  assert.equal(game.accuracyVersion, ACCURACY_MODEL_VERSION);
  assert.deepEqual(game.mistakes.map(({ ply }) => ply), [7]);
  assert.deepEqual([...puzzles.keys()], ["chesscom:123:7"]);
  assert.equal(seen[0].current.gameKey, "chesscom:123");
  assert.deepEqual(seen[0].history, []);
});

test("the review is read before the first wait, because the page reuses its arrays", async () => {
  const area = memoryArea();
  const game = finished(pgnOf(RUY), { errors: [7] });
  const saving = savePracticeReview({ area, review: game, meta: ME_WHITE, playedColor: "w", depth: 12 });
  game.moveReviews.fill(null);
  game.evals.fill(null);
  await saving;
  assert.equal((await loadTraining(area)).puzzles.size, 1);
});

test("a deeper review is kept, unless it is for the other side or on an older accuracy scale", async () => {
  const area = memoryArea();
  await save(area, { depth: 16 });
  assert.equal(await save(area, { depth: 12, now: () => 9 }), "kept");
  assert.equal((await loadTraining(area)).games.get("chesscom:123").depth, 16);
  assert.equal(await save(area, { depth: 16, now: () => 9 }), "saved", "the same depth replaces it");
  assert.equal((await loadTraining(area)).games.get("chesscom:123").reviewedAt, 5, "and keeps its place in the report");
  const saved = { color: "w", depth: 16, accuracyVersion: ACCURACY_MODEL_VERSION };
  assert.equal(deeperReviewSaved(saved, { color: "w", depth: 12 }), true);
  assert.equal(deeperReviewSaved(saved, { color: "b", depth: 12 }), false);
  assert.equal(deeperReviewSaved({ ...saved, accuracyVersion: undefined }, { color: "w", depth: 12 }), false);
  assert.equal(deeperReviewSaved(undefined, { color: "w", depth: 12 }), false);
});

test("nothing is written for a superseded run or over newer practice data", async () => {
  const area = memoryArea();
  assert.equal(await save(area, { isStale: () => true }), "stale");
  assert.equal(area.data.size, 0);
  const newer = memoryArea({ "training:version": 99 });
  assert.equal(await save(newer), "newer-data");
  assert.deepEqual([...newer.data.keys()], ["training:version"]);
});

test("a game with no known opponent or opening still makes a record", () => {
  const game = finished(pgnOf("1. e4 *"));
  const { game: record } = practiceRecord({ review: game, meta: { pgn: "x", result: "*" }, playedColor: "b", depth: 12, today: "2026-12-30" });
  assert.deepEqual([record.opponent, record.opening, record.result, record.date, record.decisions], ["", "", null, "2026-12-30", 0]);
});

test("the games list remembers site games, for both sides, and skips pasted ones", async () => {
  const area = memoryArea({ [REVIEW_INDEX_KEY]: { 9: { reviewedAt: 1 } } });
  const game = finished(pgnOf(RUY), { errors: [7] });
  const base = { area, positions: game.positions, moveReviews: game.moveReviews, depth: 12, now: () => 7 };
  const index = await saveReviewIndex({ ...base, gameId: "123" });
  assert.deepEqual(Object.keys(index).sort(), ["123", "9"]);
  assert.equal(index[123].flagged.w.san, "Ba4");
  assert.equal(index[123].flagged.b, null);
  for (const color of ["w", "b"]) {
    const { accuracy } = gameAccuracy({ ...game, playedColor: color });
    assert.equal(index[123].accuracy[color], Math.round(accuracy * 10) / 10);
  }
  assert.ok((await saveReviewIndex({ ...base, gameId: "lichess:abcdEFGH" }))["lichess:abcdEFGH"]);
  assert.equal(await saveReviewIndex({ ...base, gameId: "manual-1" }), null);
  assert.equal(await saveReviewIndex({ ...base, gameId: "124", isStale: () => true }), null);
  assert.equal((await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY][124], undefined);
});

test("two reviews that finish together both stay in the games list", async () => {
  const area = memoryArea();
  const { positions, moveReviews } = finished(pgnOf(RUY));
  await Promise.all(["1", "2", "3"].map((gameId) => saveReviewIndex({ area, gameId, positions, moveReviews, depth: 12 })));
  assert.deepEqual(Object.keys((await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY]), ["1", "2", "3"]);
});
