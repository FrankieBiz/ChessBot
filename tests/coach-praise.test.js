import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "../vendor/chess.js/chess.js";
import { generateLocalCoachInsight } from "../coach.js";
import { praiseFact, secondBestCost } from "../coach-praise.js";
import { CLASSIFICATIONS } from "../engine.js";
import { reviewTactics } from "../motifs.js";
import { parseUciMove } from "../variation.js";

const cp = (value) => ({ type: "cp", value });
const mate = (value) => ({ type: "mate", value });

/** The coach's text for a sound move: `pv` starts with it, `second` is Stockfish's second line. */
function coach(key, fen, pv, { best = "", previous = null, earlier, evaluation = cp(40), playedEval = evaluation, second = [], secondEval = null, phase = "middlegame", ...rest } = {}) {
  const game = new Chess(fen);
  const played = game.move(parseUciMove(pv[0]));
  const move = { san: played.san, uci: pv[0], from: played.from, to: played.to, color: played.color, piece: played.piece, captured: played.captured, promotion: played.promotion };
  const tactics = reviewTactics({ fenEarlier: earlier, fenBefore: fen, fenAfter: game.fen(), playedUci: pv[0], grade: key, playedPv: pv, bestPv: pv });
  return generateLocalCoachInsight({
    ChessClass: Chess, fenEarlier: earlier, fenBefore: fen, fenAfter: game.fen(), previousMove: previous, phase, move,
    evalBefore: { eval: evaluation, pv, secondPv: second, secondEval }, evalAfter: { eval: playedEval, bestMove: pv[1] },
    review: { classification: CLASSIFICATIONS[key], playedPv: pv, playedEval, bestSan: best || played.san, pvGap: 20, tactics },
    ...rest,
  });
}

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

test("a sound move is described by a fact the board shows", () => {
  const cases = [
    ["castles", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", ["e1g1", "e8g8"], "O-O castles the king."],
    ["develops", START, ["g1f3", "g8f6"], "Nf3 develops the knight.", { phase: "opening" }],
    ["open file", "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", ["a1e1", "g8f8"], "Re1 puts the rook on the open e-file."],
    ["passed pawn", "6k1/8/8/P7/8/8/8/6K1 w - - 0 1", ["a5a6", "g8f7"], "a6 pushes the passed pawn."],
    ["promotes", "6k1/P7/8/8/8/8/8/6K1 w - - 0 1", ["a7a8q", "g8f7"], "a8=Q+ promotes to a queen."],
    ["takes and promotes", "1n4k1/P7/8/8/8/8/8/6K1 w - - 0 1", ["a7b8r", "g8f7"], "axb8=R+ takes the knight and promotes to a rook."],
    ["centre", "6k1/ppp3pp/8/8/8/5N2/PPPP1PPP/6K1 w - - 0 1", ["f3e5", "g8f8"], "Ne5 brings the knight to the center."],
    ["moves out of check", "6k1/8/8/8/8/8/8/r5K1 w - - 0 1", ["g1f2", "a1a8"], "Kf2 moves the king out of check."],
  ];
  for (const [name, fen, pv, first, options] of cases) {
    const { text } = coach("best", fen, pv, options);
    assert.equal(text, `${first} It is Stockfish's top choice.`, name);
  }
});

test("a capture says what it takes, takes back or wins", () => {
  // The king takes the rook back, so this only trades.
  assert.match(coach("best", "1r6/2k5/8/8/8/8/8/1R4K1 w - - 0 1", ["b1b8", "c7b8"]).text, /^Rxb8 takes the rook\./);
  assert.match(coach("best", "6k1/8/8/3n4/4P3/8/7P/K7 w - - 0 2", ["e4d5", "g8f7"], {
    earlier: "6k1/8/1n6/3P4/4P3/8/7P/K7 b - - 0 1", previous: { uci: "b6d5", captured: "p" },
  }).text, /^exd5 takes back\./);
  assert.match(coach("best", "6k1/8/8/3n4/8/8/8/3RK3 w - - 0 1", ["d1d5", "g8f7"]).text, /^Rxd5 takes the undefended knight\./);
  // Good moves carry no named tactic, so the line's gain speaks.
  assert.match(coach("good", "6k1/8/8/3n4/8/8/8/3RK3 w - - 0 1", ["d1d5", "g8f7"], { best: "Rd3" }).text,
    /^Rxd5 wins a knight in Stockfish's line\. Stockfish prefers Rd3\.$/);
  // En passant names the pawn, not an empty square.
  assert.match(coach("best", "6k1/8/8/3pP3/8/8/8/6K1 w - d6 0 2", ["e5d6", "g8f7"]).text, /^exd6 (takes the pawn|wins a pawn in Stockfish's line)\./);
});

test("a stopped threat is one that was on the board and isn't any more", () => {
  const threat = "6k1/5ppp/8/8/8/8/r4PPP/6K1 w - - 0 1";
  assert.match(coach("best", threat, ["h2h3", "g8f8"]).text, /^h3 stops the threat of Ra1#\./);
  // A move that leaves the mate on the board says nothing about it.
  assert.doesNotMatch(coach("good", threat, ["g1h1", "g8f8"], { best: "h3" }).text, /threat of/);
});

test("an attacked piece that gets away, or is held, is named", () => {
  const attacked = "6k1/8/8/3p4/4N3/8/7P/6K1 w - - 0 1";
  assert.match(coach("best", attacked, ["e4c5", "g8f7"]).text, /^Nc5 moves the attacked knight to safety\./);
  assert.match(coach("best", "r5k1/8/8/8/8/N7/7P/1K6 w - - 0 1", ["b1b2", "g8f7"]).text, /^Kb2 keeps the knight on a3 safe\./);
  // Lost anyway in Stockfish's line, so it isn't called safe.
  assert.doesNotMatch(coach("best", attacked, ["e4c5", "g8f7", "h2h3", "f7e7"]).text, /undefended/);
});

test("when nothing is verified the coach says only where the move ranks", () => {
  assert.equal(coach("best", START, ["e2e4", "e7e5"]).text, "Stockfish's top choice.");
  assert.equal(coach("best", START, ["e2e4", "e7e5"], { best: "d4" }).text, "Stockfish rates e4 and d4 the same.");
  assert.equal(coach("excellent", START, ["d2d3", "e7e5"], { best: "e4" }).text, "Nearly as good as e4, Stockfish's top choice.");
  assert.equal(coach("good", START, ["d2d3", "e7e5"], { best: "e4" }).text, "A sound move. Stockfish prefers e4.");
  assert.equal(coach("excellent", START, ["d2d3", "e7e5"]).text, "A sound move.");
});

test("no praise is a fixed sentence about pressure, activity or style", () => {
  const canned = /seize|initiative|pressure|tucking|sharp|great shape|solid|accurate|advantage|practical|activity/i;
  for (const key of ["brilliant", "great", "best", "excellent", "good"]) {
    for (const [fen, pv] of [[START, ["e2e4", "e7e5"]], ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", ["e1g1", "e8g8"]], ["6k1/8/8/3n4/8/8/8/3RK3 w - - 0 1", ["d1d5"]]]) {
      const { title, text } = coach(key, fen, pv, { best: "Kh1" });
      assert.doesNotMatch(`${title} ${text}`, canned, key);
      assert.ok(text.length > 0);
    }
  }
});

test("a Great move says what the second-best move would have cost", () => {
  const scholar = "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3";
  const cost = (options) => coach("great", scholar, ["g7g6", "h5f3"], { evaluation: cp(-20), ...options }).text;
  assert.match(cost({ second: ["g8f6", "h5f7"], secondEval: mate(1) }), /^The next best move, Nf6, lets White checkmate on the next move\. g6 stops the threat of Qxf7#\.$/);
  assert.match(cost({ second: ["d8f6", "g1e2"], secondEval: cp(400) }), /^The next best move, Qf6, would have left you losing instead of about even\./);
  assert.match(cost({ second: ["d8f6", "g1e2"], secondEval: cp(400), you: false }), /would have left Black losing instead of about even\./);
  // Without a second line, only the gap is known.
  assert.match(cost({}), /^The next best move is clearly weaker\./);
});

test("a Great move whose alternative drops a piece names the piece", () => {
  // White's knight on e4 is attacked: Nc3 saves it, h3 leaves it.
  assert.equal(secondBestCost({
    fenBefore: "6k1/8/8/3p4/4N3/8/7P/6K1 w - - 0 1", color: "w", phase: "endgame", gap: 30,
    root: { eval: cp(300), pv: ["e4c3", "g8f7"], secondEval: cp(-100), secondPv: ["h2h3", "d5e4", "g1f2"] },
  }), "The next best move, h3, loses your knight.");
  assert.equal(secondBestCost({
    fenBefore: "6k1/5ppp/8/8/8/8/8/R3Q1K1 w - - 0 1", color: "w", phase: "endgame", gap: 30,
    root: { eval: mate(1), pv: ["a1a8"], secondEval: cp(900), secondPv: ["e1e7", "h7h6"] },
  }), "No other move forces checkmate.");
});

test("a Brilliant move says what it gives up and what it gets", () => {
  // Qb8+ Nxb8 Rd8#, the end of Morphy's opera game, without the named mate.
  const fen = "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16";
  const { text } = coach("brilliant", fen, ["b3b8", "d7b8", "d1d8"], { evaluation: mate(2), playedEval: mate(2) });
  assert.match(text, /^This forces a back-rank mate\. After Qb8\+ Nxb8, Rd8# mates/);
  // The end of the Evergreen game: the line's tactic isn't one the coach names, so the sacrifice is counted.
  const evergreen = "1r2k1r1/pbppnp1p/1b3P2/8/Q7/B1PB1q2/P4PPP/3R2K1 w - - 0 21";
  const queen = ["a4d7", "e8d7", "d3f5", "d7e8", "f5d7", "e8f8", "a3e7"];
  const sacrifice = coach("brilliant", evergreen, queen, { evaluation: mate(4), playedEval: mate(4) });
  assert.equal(sacrifice.text, "Qxd7+ gives up your queen for a pawn. After Kxd7, White forces checkmate in 3.");
  assert.equal(sacrifice.tag, "Sacrifice");
  assert.match(coach("brilliant", evergreen, queen.slice(0, 5), { evaluation: cp(300), you: false }).text,
    /^Qxd7\+ gives up White's queen for a pawn\. Stockfish still calls White (better|winning) \(\+3\.0\)\.$/);
});

test("a named tactic still comes first, and a Great one keeps its cost", () => {
  const fen = "2q3k1/8/8/3N4/8/8/8/6K1 w - - 0 1";
  const pv = ["d5e7", "g8f8", "e7c8"];
  const { text, tag } = coach("great", fen, pv, { evaluation: cp(300), second: ["d5c3", "c8c3"], secondEval: cp(-900) });
  assert.match(text, /^This is a knight fork\. Ne7\+ attacks the king on g8 and the queen on c8\./);
  assert.match(text, /The next best move, Nc3, loses your knight\.$/);
  assert.equal(tag, "Fork");
});

test("the text says your only when the reader made the move", () => {
  const tactics = reviewTactics({
    fenBefore: "3q2k1/8/8/3N4/8/8/8/6K1 b - - 0 1", fenAfter: "2q3k1/8/8/3N4/8/8/8/6K1 w - - 1 2", playedUci: "d8c8", grade: "blunder",
    playedPv: ["d8c8", "d5e7", "g8f8", "e7c8"], bestPv: ["d8d5"],
  });
  const say = (you) => generateLocalCoachInsight({
    move: { san: "Qc8", color: "b" }, you,
    review: { classification: CLASSIFICATIONS.blunder, winLoss: 60, bestSan: "Qxd5", tactics },
  });
  assert.match(say(true).text, /attacks your king on g8 and your queen on c8/);
  const named = say(false);
  assert.match(named.text, /attacks the king on g8 and the queen on c8/);
  assert.match(named.text, /Black missed a free capture\. .*Black would win/);
  assert.doesNotMatch(`${named.title} ${named.text}`, /\byou(r)?\b/i);
});

test("a fact is found for Black as well, from Black's side of the board", () => {
  assert.deepEqual(praiseFact({
    fenBefore: "6k1/8/8/4n3/3P4/8/7P/6K1 b - - 0 1", fenAfter: "6k1/8/2n5/8/3P4/8/7P/6K1 w - - 1 2",
    move: { san: "Nc6", uci: "e5c6", from: "e5", to: "c6", piece: "n", color: "b" }, playedPv: ["e5c6", "g1f2"], color: "b", phase: "endgame",
  }), { does: "moves the attacked knight to safety", kind: "threat" });
});
