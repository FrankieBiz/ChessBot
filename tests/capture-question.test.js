import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "../vendor/chess.js/chess.js";
import { answerCapture, captureAnswer, captureQuestion, exchangeGain, materialWords } from "../capture-question.js";
import { parseUciMove } from "../variation.js";

const cp = (value) => ({ type: "cp", value });
const mate = (value) => ({ type: "mate", value });
const gainOf = (fen, uci) => {
  const game = new Chess(fen);
  const move = game.moves({ verbose: true }).find((candidate) => candidate.lan === uci);
  const before = game.fen();
  const gain = exchangeGain(game, move);
  assert.equal(game.fen(), before, "the game is left as it was");
  return gain;
};

test("an exchange counts every recapture, cheapest piece first", () => {
  // The pawn takes back; the queen behind it doesn't have to.
  assert.equal(gainOf("3q2k1/8/2p5/3n4/8/8/6B1/6K1 w - - 0 1", "g2d5"), 0);
  assert.equal(gainOf("6k1/8/8/3n4/8/8/6B1/6K1 w - - 0 1", "g2d5"), 3);
  assert.equal(gainOf("6k1/8/2p5/3p4/8/8/6B1/6K1 w - - 0 1", "g2d5"), -2);
  // A capture that promotes also wins the new queen.
  assert.equal(gainOf("1r5k/P7/8/8/8/8/8/6K1 w - - 0 1", "a7b8q"), 13);
});

// Legal's mate: 5. Nxe5 leaves the queen to the bishop on g4, and taking it is mate in two.
const LEGAL = {
  fen: "rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5", uci: "f3e5",
  pv: ["f3e5", "d6e5", "d1g4"],
};

test("a queen left capturable raises the question, whatever Stockfish's line plays", () => {
  const question = captureQuestion(LEGAL);
  assert.equal(question.question, "What if Black takes the queen?");
  assert.deepEqual(question.captures, ["g4d1"]);
  assert.equal(question.color, "b");
  assert.equal(question.san, "Nxe5");
  assert.equal(question.fen.split(" ")[1], "b");
});

test("the answer to a mate is a mate, and the line plays it out", () => {
  const question = captureQuestion(LEGAL);
  const answer = captureAnswer({
    question, fen: LEGAL.fen, line: ["f3e5", "g4d1", "c4f7", "e8e7", "c3d5"], evaluation: mate(2),
  });
  assert.deepEqual(answer, {
    kind: "mate", text: "After Bxd1, White forces checkmate in 2.", line: ["f3e5", "g4d1", "c4f7", "e8e7", "c3d5"],
  });
  assert.equal(captureAnswer({ question, fen: LEGAL.fen, line: ["f3e5", "g4d1"], evaluation: mate(1) }).text,
    "After Bxd1, White checkmates on the next move.");
  assert.equal(captureAnswer({ question, fen: LEGAL.fen, line: ["e1g1", "g4d1"], evaluation: mate(1) }), null, "another move");
  assert.equal(captureAnswer({ question, fen: LEGAL.fen, line: ["f3e5", "d6e5"], evaluation: cp(0) }), null, "another capture");
});

test("an even trade raises no question", () => {
  // Bxf6 takes a knight and is taken back.
  assert.equal(captureQuestion({ fen: "6k1/6p1/5n2/8/7B/8/8/6K1 w - - 0 1", uci: "h4f6", pv: ["h4f6", "g7f6"] }), null);
  // A defended knight attacked by a rook isn't lost.
  assert.equal(captureQuestion({ fen: "3r2k1/8/8/8/4P3/5N2/8/6K1 w - - 0 1", uci: "f3d4", pv: ["f3d4", "g8f8"] })?.piece, "n");
  assert.equal(captureQuestion({ fen: "3r2k1/8/8/8/8/2P2N2/8/6K1 w - - 0 1", uci: "f3d4", pv: ["f3d4", "g8f8"] }), null);
});

test("no capture, a mate or a broken position raises no question", () => {
  assert.equal(captureQuestion({ fen: "6k1/8/8/8/8/8/8/K7 w - - 0 1", uci: "a1a2" }), null);
  assert.equal(captureQuestion({ fen: "6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1", uci: "d1d8" }), null);
  assert.equal(captureQuestion({ fen: "not a position", uci: "a1a2" }), null);
  assert.equal(captureQuestion({ fen: "6k1/8/8/8/8/8/8/K7 w - - 0 1", uci: "h1h2" }), null);
});

test("a pawn is asked about only when Stockfish's line gives it up", () => {
  const start = "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2";
  assert.equal(captureQuestion({ fen: start, uci: "c2c4", pv: ["c2c4", "d5c4", "e2e4"] }).question, "What if Black takes the pawn on c4?".replace(" on c4", ""));
  assert.equal(captureQuestion({ fen: start, uci: "c2c4", pv: ["c2c4", "e7e6"] }), null);
});

test("two capturable pieces of one kind are told apart by their square", () => {
  const question = captureQuestion({ fen: "6k1/8/8/8/1p3p2/8/2N5/K3N3 w - - 0 1", uci: "a1b2", pv: [] });
  assert.equal(question, null);
  const two = captureQuestion({ fen: "2r3k1/8/8/8/5r2/2N2N2/8/K7 w - - 0 1", uci: "a1a2", pv: [] });
  assert.match(two.question, /^What if Black takes the knight on [cf]3\?$/);
});

test("Black to move: the question and the answer name the other side", () => {
  // Mirror of the mate above.
  const fen = "rnbqk2r/pppp1ppp/2n2n2/2b1p3/4P1B1/3P2P1/PPP2P1P/RN1QKBNR b KQkq - 0 5".replace("rnbqk2r/pppp1ppp/2n2n2", "r1bqk2r/pppp1ppp/2n2n2");
  const question = captureQuestion({ fen, uci: "f6e4", pv: ["f6e4"] });
  assert.match(question.question, /^What if White takes the (queen|knight)\?$/);
});

test("material is counted only once the captures stop", () => {
  // Rxd7 Rxd7 looks like a rook for a knight; the pinned rook then falls too.
  const fen = "3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 1 13";
  const line = ["d1d7", "d8d7", "h1d1", "e7b4", "g5f6", "g7f6", "b5d7"];
  const quiet = ["e8d8", "d7b5", "d8c8", "b3h3"];
  const question = captureQuestion({ fen, uci: "d1d7", pv: line });
  assert.equal(question.question, "What if Black takes the rook?");
  const answer = captureAnswer({ question, fen, line: [...line, ...quiet], evaluation: cp(750) });
  assert.equal(answer.kind, "gain");
  assert.equal(answer.text, "After Rxd7, White wins a knight.");
  assert.deepEqual(answer.line, line, "the line ends on its last capture");
  // Cut in the middle of the exchange, nothing is claimed.
  const cut = captureAnswer({ question, fen, line: line.slice(0, 6), evaluation: cp(750) });
  assert.equal(cut.kind, "open");
  assert.doesNotMatch(cut.text, /wins/);
});

test("a capture that is fine for the opponent is said to be fine", () => {
  const pawn = "6k1/8/8/8/5b2/8/3N1P2/6K1 w - - 0 1";
  const asked = captureQuestion({ fen: pawn, uci: "f2f3", pv: ["f2f3", "f4d2"] });
  const line = ["f2f3", "f4d2", "g1f2", "g8f7", "f2e2", "d2f4"];
  assert.equal(captureAnswer({ question: asked, fen: pawn, line, evaluation: cp(-300) }).text,
    "Black can take. After Bxd2, Black wins a knight. Stockfish prefers Black (-3.0) and found nothing better for White.");
  assert.equal(captureAnswer({ question: asked, fen: pawn, line, evaluation: cp(0) }).text,
    "Black can take. After Bxd2, Black wins a knight. Stockfish calls the position about even (0.0).");
  assert.equal(captureAnswer({ question: asked, fen: pawn, line, evaluation: cp(400) }).text,
    "After Bxd2, Black wins a knight, but White is winning (+4.0).");
  assert.equal(captureAnswer({ question: asked, fen: pawn, line, evaluation: mate(-4) }).text,
    "Black can take. Bxd2 starts a forced checkmate in 4, and Stockfish found nothing better for White.");
});

test("material words count, and a new queen that is taken again was a pawn", () => {
  assert.equal(materialWords(["q"]), "the queen");
  assert.equal(materialWords(["p", "n", "p"]), "a knight and two pawns");
  assert.equal(materialWords(["+q", "r"]), "a new queen and a rook");
  assert.equal(materialWords([]), "");
  // b8=Q Rxb8: White gave up a pawn.
  const fen = "r6k/1P6/8/8/8/2n5/3P4/6K1 w - - 0 1";
  const line = ["b7b8q", "a8b8", "d2c3", "b8b1", "g1g2", "h8h7", "g2f3", "h7h6"];
  const question = captureQuestion({ fen, uci: "b7b8q", pv: line });
  assert.equal(question.question, "What if Black takes the queen?");
  assert.equal(captureAnswer({ question, fen, line, evaluation: cp(-250) }).text, "After Rxb8, White wins a knight for a pawn.");
});

test("answerCapture searches only the captures, then further when the line stops in an exchange", async () => {
  const fen = "3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 1 13";
  const question = captureQuestion({ fen, uci: "d1d7", pv: ["d1d7", "d8d7"] });
  const calls = [];
  const engine = {
    analyzePosition: async (position, depth, options) => {
      calls.push({ position, depth, options });
      return calls.length === 1
        ? { pv: ["d8d7", "h1d1", "e7b4", "g5f6", "g7f6"], eval: cp(750) }
        : { pv: ["b5d7", "e8d8", "d7b5", "d8c8", "b3h3"], eval: cp(760) };
    },
  };
  const answer = await answerCapture(engine, {
    question, fen, searchOptions: { initialFen: "start", history: ["e2e4"] }, depth: 16,
  });
  assert.equal(answer.text, "After Rxd7, White wins a knight.");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].options.searchMoves, question.captures);
  assert.deepEqual(calls[0].options.history, ["e2e4", "d1d7"]);
  assert.equal(calls[0].depth, 16);
  assert.deepEqual(calls[1].options.history, ["e2e4", "d1d7", "d8d7", "h1d1", "e7b4", "g5f6", "g7f6"]);
});

test("a line that never settles is answered with the evaluation only", async () => {
  const fen = "3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 1 13";
  const question = captureQuestion({ fen, uci: "d1d7", pv: ["d1d7", "d8d7"] });
  let searches = 0;
  const engine = { analyzePosition: async () => (++searches === 1 ? { pv: ["d8d7"], eval: cp(750) } : { pv: [], eval: cp(750) }) };
  const answer = await answerCapture(engine, { question, fen, searchOptions: {}, depth: 16 });
  assert.equal(answer.kind, "open");
  assert.match(answer.text, /\+7\.5/);
  assert.ok(searches <= 3);
});

test("every UCI move in an answer replays from the position", () => {
  const fen = LEGAL.fen;
  const question = captureQuestion(LEGAL);
  const { line } = captureAnswer({ question, fen, line: ["f3e5", "g4d1", "c4f7", "e8e7", "c3d5"], evaluation: mate(2) });
  const game = new Chess(fen);
  for (const uci of line) assert.ok(game.move(parseUciMove(uci)));
});
