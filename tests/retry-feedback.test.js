import assert from "node:assert/strict";
import { test } from "node:test";
import { StepTimer, describeWrongTry, solveReason } from "../retry-feedback.js";

const cp = (value) => ({ type: "cp", value });
const mate = (value) => ({ type: "mate", value });
const compare = (rootPv, rootEval, playedPv, playedEval) => ({
  root: { pv: rootPv, eval: rootEval }, played: { pv: playedPv, eval: playedEval },
});

// The Greek gift, declined by Stockfish: 7. Bxh7+ Kxh7 leaves White a bishop short.
const GREEK = {
  fenBefore: "rnbq1rk1/pppnbppp/4p3/3pP3/3P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 6 7", uci: "d3h7", color: "w", phase: "opening",
  best: { uci: "h2h4", san: "h4" }, loss: 25,
  comparison: compare(["h2h4", "f7f5"], cp(280), ["d3h7", "g8h7", "d1d3", "h7g8", "h4h5"], cp(-50)),
};

test("a wrong try is refuted by the reply, in words, with the numbers in small print", () => {
  const wrong = describeWrongTry(GREEK);
  assert.equal(wrong.text, "Bxh7+ doesn't work: Kxh7 takes the bishop, which nothing protected. Black wins your bishop for a pawn.");
  assert.deepEqual({ ...wrong.reply, fen: wrong.reply.fen.split(" ")[0] },
    { uci: "g8h7", san: "Kxh7", from: "g8", to: "h7", fen: "rnbq1r2/pppnbppk/4p3/3pP3/3P4/2N2N2/PPP2PPP/R1BQK2R" });
  assert.equal(wrong.detail, "7. Bxh7+ Kxh7 8. Qd3+ Kg8 · Evaluation -0.5 instead of +2.8");
  assert.doesNotMatch(wrong.text, /points|expected score|\d\.\d/);
});

test("the capture alone says it when that piece is the whole loss", () => {
  const wrong = describeWrongTry({
    fenBefore: "6k1/8/8/2b5/8/8/7P/Q6K w - - 0 1", uci: "a1d4", color: "w", phase: "endgame", best: { uci: "a1a8", san: "Qa8+" }, loss: 60,
    comparison: compare(["a1a8", "g8g7"], cp(600), ["a1d4", "c5d4", "h1g2", "g8f7"], cp(-300)),
  });
  assert.equal(wrong.text, "Qd4 doesn't work: Bxd4 takes the queen, which nothing protected.");
});

test("the game move is named as the game move", () => {
  assert.match(describeWrongTry({ ...GREEK, gameMove: true }).text, /^Bxh7\+ is what you played in the game: Kxh7 takes the bishop/);
  assert.match(describeWrongTry({ ...GREEK, gameMove: true, you: false }).text,
    /^Bxh7\+ is what White played in the game: .* Black wins White's bishop for a pawn\.$/);
});

test("a try that allows mate says so", () => {
  const scholar = {
    fenBefore: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3", color: "b", phase: "opening",
    best: { uci: "g7g6", san: "g6" }, loss: 60,
  };
  const wrong = describeWrongTry({ ...scholar, uci: "g8f6", comparison: compare(["g7g6"], cp(-20), ["g8f6", "h5f7"], mate(1)) });
  assert.equal(wrong.text, "Nf6 doesn't work: Qxf7# is checkmate.");
  const slower = describeWrongTry({ ...scholar, uci: "d8g5", comparison: compare(["g7g6"], cp(-20), ["d8g5", "h5f7", "e8d8", "f7f8"], mate(2)) });
  assert.equal(slower.text, "Qg5 doesn't work: White forces checkmate in 2, starting with Qxf7+.");
});

test("without a verified cause, the reply is shown and nothing is invented", () => {
  const wrong = describeWrongTry({
    fenBefore: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", uci: "g2g4", color: "w", phase: "opening",
    best: { uci: "e2e4", san: "e4" }, loss: 12, comparison: compare(["e2e4", "e7e5"], cp(30), ["g2g4", "d7d5", "h2h3", "e7e5"], cp(-120)),
  });
  assert.equal(wrong.text, "g4 isn't the move: Black's best reply is d5, and your position gets worse.");
  assert.equal(wrong.reply.san, "d5");
});

test("the small print stops before the player's next move could be the answer", () => {
  // White can still play the better move a turn later, so the line ends at the reply.
  const wrong = describeWrongTry({
    fenBefore: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", uci: "g2g4", color: "w", phase: "opening",
    best: { uci: "e2e4", san: "e4" }, loss: 12, comparison: compare(["e2e4", "e7e5"], cp(30), ["g2g4", "d7d5", "e2e4", "d5e4"], cp(-120)),
  });
  assert.equal(wrong.detail.split(" · ")[0], "1. g4 d5");
  assert.doesNotMatch(wrong.text, /e4/);
});

test("a missed-mate drill says how the king escapes", () => {
  const drill = { color: "w", phase: "endgame", target: 1, best: { uci: "a1a8", san: "Ra8#" }, loss: 0 };
  const root = [["a1a8"], mate(1)];
  const say = (fenBefore, uci, pv, evaluation) => describeWrongTry({ ...drill, fenBefore, uci, comparison: compare(...root, pv, evaluation) }).text;
  const board = "6k1/5ppp/8/8/8/8/8/R3Q1K1 w - - 0 1";
  assert.equal(say(board, "a1a7", ["a1a7", "h7h6"], cp(900)),
    "Ra7 doesn't mate: Black has time for h6, and Stockfish finds no forced mate after it.");
  assert.equal(say("6k1/5p1p/8/8/8/8/8/R3Q1K1 w - - 0 1", "e1g3", ["e1g3", "g8f8"], cp(900)),
    "Qg3+ doesn't mate: the king steps away with Kf8, and Stockfish finds no forced mate after it.");
  assert.equal(say("3r2k1/5ppp/8/8/8/8/8/R3Q1K1 w - - 0 1", "e1e8", ["e1e8", "d8e8"], cp(-300)),
    "Qe8+ doesn't mate: Rxe8 takes the queen that gave check, and Stockfish finds no forced mate after it.");
  assert.equal(say("2b3k1/5p1p/8/8/8/8/8/R3Q1K1 w - - 0 1", "e1g3", ["e1g3", "c8g4"], cp(900)),
    "Qg3+ doesn't mate: Bg4 blocks the check, and Stockfish finds no forced mate after it.");
  assert.equal(say("6k1/5p1p/8/8/8/8/8/R3Q1K1 w - - 0 1", "e1g3", ["e1g3", "g8f8"], mate(3)),
    "Qg3+ is too slow: it mates in 3, and there is a mate in 1 here.");
});

test("a try that ends in a draw has no reply to show", () => {
  const wrong = describeWrongTry({
    fenBefore: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", uci: "f1f7", color: "w", phase: "endgame", target: 1, best: { uci: "f1f8", san: "Qf8#" },
    comparison: compare(["f1f8"], mate(1), ["f1f7"], cp(0)),
  });
  assert.deepEqual(wrong, { text: "Qf7 is stalemate, so the game is a draw.", detail: "Evaluation 0.0 instead of M1", reply: null });
});

test("nothing is said without a line for the try", () => {
  assert.equal(describeWrongTry({ ...GREEK, comparison: null }), null);
  assert.equal(describeWrongTry({ ...GREEK, uci: "h2h3" }), null);
  assert.equal(describeWrongTry({ ...GREEK, fenBefore: "broken" }), null);
  assert.equal(describeWrongTry({
    fenBefore: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", uci: "a1a8", color: "w", comparison: compare(["a1a8"], mate(1), ["a1a8"], mate(1)),
  }), null, "a mating move is never wrong");
  // Older puzzles have no evaluations: the reason stands, and the small print holds only the line.
  const old = describeWrongTry({ ...GREEK, comparison: { root: { pv: ["h2h4"], winWhite: 70 }, played: { pv: GREEK.comparison.played.pv, winWhite: 40 } } });
  assert.match(old.text, /^Bxh7\+ doesn't work: Kxh7 takes the bishop/);
  assert.equal(old.detail, "7. Bxh7+ Kxh7 8. Qd3+ Kg8");
});

test("a solve is explained from the board or the line", () => {
  const say = (input) => solveReason({ color: "w", phase: "middlegame", ...input });
  assert.equal(say({ fenBefore: "2q3k1/8/8/3N4/8/8/8/6K1 w - - 0 1", uci: "d5e7", pv: ["d5e7", "g8f8", "e7c8"], evaluation: cp(300) }),
    "Ne7+ attacks the king on g8 and the queen on c8.");
  assert.equal(say({ fenBefore: "6k1/5ppp/8/8/8/8/8/R3Q1K1 w - - 0 1", uci: "a1a8", pv: ["a1a8"], evaluation: mate(1) }), "", "the mate speaks for itself");
  assert.equal(say({ fenBefore: "6k1/5p1p/8/8/8/8/8/R3Q1K1 w - - 0 1", uci: "e1g3", pv: ["e1g3", "g8f8", "a1a8"], evaluation: mate(2) }),
    "It forces checkmate in 2.");
  assert.equal(say({
    fenBefore: "6k1/8/8/3n4/4P3/8/7P/K7 w - - 0 2", fenEarlier: "6k1/8/1n6/3P4/4P3/8/7P/K7 b - - 0 1",
    uci: "e4d5", pv: ["e4d5", "g8f7"], evaluation: cp(200), previousUci: "b6d5", previousCaptured: "p",
  }), "It takes back on d5.");
  assert.equal(say({
    fenBefore: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", uci: "e1g1", pv: ["e1g1", "e8g8"], evaluation: cp(0),
  }), "It castles your king.");
  assert.equal(say({
    fenBefore: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", uci: "e1g1", pv: ["e1g1", "e8g8"], evaluation: cp(0), you: false,
  }), "It castles the king.");
  assert.equal(say({ fenBefore: "6k1/8/8/8/8/8/8/K7 w - - 0 1", uci: "a1b2", pv: ["a1b2", "g8f7"], evaluation: cp(0) }), "");
});

test("a solve says what it keeps, and what the game move allowed", () => {
  const scholar = "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3";
  assert.equal(solveReason({
    fenBefore: scholar, uci: "g7g6", pv: ["g7g6", "h5f3", "g8f6"], evaluation: cp(-20), color: "b", phase: "opening",
    game: { san: "Nf6", line: ["g8f6", "h5f7"], evaluation: mate(1) },
  }), "It stops the checkmate that Nf6 allowed.");
  assert.equal(solveReason({
    fenBefore: "6k1/8/8/3p4/4N3/8/7P/6K1 w - - 0 1", uci: "e4c3", pv: ["e4c3", "d5d4"], evaluation: cp(300), color: "w", phase: "endgame",
    game: { san: "h3", line: ["h2h3", "d5e4", "g1f2"], evaluation: cp(-100) },
  }), "It keeps your knight, which h3 lost.");
});

/** A clock the test moves by hand. */
function fakeClock() {
  let id = 0;
  const pending = new Map();
  return {
    pending,
    timer: new StepTimer({
      schedule: (run, wait) => { pending.set(++id, { run, wait }); return id; },
      unschedule: (key) => pending.delete(key),
    }),
    tick() {
      const [key, { run }] = [...pending][0];
      pending.delete(key);
      run();
    },
  };
}

test("steps run in order, each after its own pause", () => {
  const { timer, pending, tick } = fakeClock();
  const seen = [];
  timer.start([{ wait: 600, run: () => seen.push("reply") }, { wait: 700, run: () => seen.push("end") }]);
  assert.equal([...pending.values()][0].wait, 600);
  assert.deepEqual(seen, []);
  tick();
  assert.deepEqual(seen, ["reply"]);
  assert.equal([...pending.values()][0].wait, 700);
  tick();
  assert.deepEqual(seen, ["reply", "end"]);
  assert.equal(timer.running, false);
  assert.equal(pending.size, 0);
});

test("moving on, cancelling and starting again drop the steps that were left", () => {
  const { timer, pending, tick } = fakeClock();
  const seen = [];
  let current = true;
  timer.start([{ wait: 1, run: () => seen.push("a") }, { wait: 1, run: () => seen.push("b") }], { isCurrent: () => current });
  current = false;
  tick();
  assert.deepEqual(seen, []);
  assert.equal(timer.running, false);

  timer.start([{ wait: 1, run: () => seen.push("c") }]);
  timer.cancel();
  assert.equal(pending.size, 0);

  timer.start([{ wait: 1, run: () => seen.push("old") }]);
  timer.start([{ wait: 1, run: () => seen.push("new") }]);
  assert.equal(pending.size, 1);
  tick();
  assert.deepEqual(seen, ["new"]);
});

test("a step that starts another run ends its own", () => {
  const { timer, tick, pending } = fakeClock();
  const seen = [];
  timer.start([
    { wait: 1, run: () => { seen.push("first"); timer.start([{ wait: 1, run: () => seen.push("other") }]); } },
    { wait: 1, run: () => seen.push("never") },
  ]);
  tick();
  assert.equal(pending.size, 1);
  tick();
  assert.deepEqual(seen, ["first", "other"]);
  assert.equal(pending.size, 0);
});

test("reduced motion runs every step at once, unless one moves the page on", () => {
  const { timer, pending } = fakeClock();
  const seen = [];
  timer.start([{ wait: 600, run: () => seen.push(1) }, { wait: 600, run: () => seen.push(2) }], { instant: true });
  assert.deepEqual(seen, [1, 2]);
  assert.equal(pending.size, 0);
  timer.start([{ wait: 600, run: () => { seen.push(3); timer.cancel(); } }, { wait: 600, run: () => seen.push(4) }], { instant: true });
  assert.deepEqual(seen, [1, 2, 3]);
});

test("a solution that gives the same piece up in an even trade doesn't claim to keep it", () => {
  // Nxf3+ gxf3 trades the knight that h5 would have lost for nothing.
  assert.equal(solveReason({
    fenBefore: "4k3/7p/8/8/3n4/4BB2/6P1/6K1 b - - 0 1", uci: "d4f3", pv: ["d4f3", "g2f3", "e8d7"], evaluation: cp(-20), color: "b",
    phase: "endgame", game: { san: "h5", line: ["h7h5", "e3d4", "e8d7"], evaluation: cp(520) },
  }), "It avoids the loss of material that h5 allowed.");
});

test("a try that walks into mate says so, and counts the moves from the reply", () => {
  const walked = describeWrongTry({
    fenBefore: "7k/1p1P2p1/p2bQ3/8/8/6qP/PP6/7K w - - 0 37", uci: "e6e4", color: "w", phase: "endgame", target: 3,
    best: { uci: "e6e8", san: "Qe8+" }, comparison: compare(["e6e8"], mate(3), ["e6e4", "g3h2"], mate(-1)),
  });
  assert.equal(walked.text, "Qe4 doesn't mate: Qh2# is checkmate.");
  const later = describeWrongTry({
    fenBefore: "6k1/5ppp/8/8/8/8/r4PPP/4R1K1 w - - 0 1", uci: "e1e7", color: "w", phase: "endgame", target: 1,
    best: { uci: "e1e8", san: "Re8#" }, comparison: compare(["e1e8"], mate(1), ["e1e7", "a2a1", "e7e1", "a1e1"], mate(-2)),
  });
  assert.equal(later.text, "Re7 doesn't mate: Black forces checkmate in 2, starting with Ra1+.");
});

test("a try that reaches the 50-move limit doesn't blame the material", () => {
  const result = describeWrongTry({
    fenBefore: "8/8/8/4k3/8/3QP3/8/4K3 w - - 99 150", uci: "d3d7", color: "w", phase: "endgame", best: { uci: "e3e4", san: "e4" },
    comparison: compare(["e3e4"], cp(1570), ["d3d7"], cp(0)),
  });
  assert.equal(result.text, "Qd7 lets Black claim a draw: 50 moves without a capture or a pawn move.");
});
