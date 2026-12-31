import assert from "node:assert/strict";
import { test } from "node:test";
import { explainError, missedGain, moveFact } from "../coach-reasons.js";
import { finishExchange, lineMaterial } from "../line-material.js";
import { parseUciMove } from "../variation.js";
import { Chess } from "../vendor/chess.js/chess.js";

const play = (fen, line) => {
  const game = new Chess(fen);
  return { game, moves: line.map((uci) => game.move(parseUciMove(uci))) };
};
const reason = (fen, line, color, extra = {}) => {
  const after = new Chess(fen);
  after.move(parseUciMove(line[0]));
  return explainError({ fenBefore: fen, fenAfter: after.fen(), playedUci: line[0], playedPv: line, bestPv: [], color, phase: "middlegame", winLoss: 20, ...extra });
};

test("a promoted pawn that is taken again was a pawn all along", () => {
  // A real game: Rxb4 e3+ Kh2 exf2 Rb1 f1=N+ Rxf1. Black never had a knight.
  const fen = "5r2/1R3pkp/p1q3p1/8/1p2p3/6PP/5PK1/8 w - - 2 35";
  const line = ["b7b4", "e4e3", "g2h2", "e3f2", "b4b1", "f2f1n", "b1f1"];
  assert.deepEqual(lineMaterial(play(fen, line).moves), { taken: ["p", null, null, "p", null, null, "p"], promoted: { w: 0, b: 0 } });
  assert.equal(missedGain({ fenBefore: fen, bestPv: line, color: "w" })?.gain.phrase, "a pawn");
});

test("the other side's new queen outweighs a pawn the line wins, and one's own makes up for a loss", () => {
  const fen = "3r3n/2BP1bpk/5p1p/2NB4/1P6/P5PP/5R1K/3R4 b - - 6 41";
  assert.equal(missedGain({ fenBefore: fen, bestPv: ["f7d5", "c7d8", "h8g6", "d8f6"], color: "b" })?.gain ?? null, null);
  assert.equal(missedGain({ fenBefore: fen, bestPv: ["f7d5", "g3g4", "h7g8", "h2g3"], color: "b" })?.gain.phrase, "your bishop");
  // White gives up a rook and gets a new queen.
  const rook = "r6k/1P6/8/8/8/6P1/8/R5K1 w - - 0 1";
  assert.equal(reason(rook, ["g3g4", "a8a1", "g1g2", "h8g7", "b7b8q"], "w").consequence, null);
  assert.equal(reason(rook, ["g3g4", "a8a1", "g1g2", "h8g7", "g2g3"], "w").consequence.loss.phrase, "your rook");
});

test("a line that breaks off in the middle of a trade is played to its end", () => {
  // Nf8 a5 Ng6 Nf5 Bxf5 ends the line, and exf5 takes back.
  const trade = reason("r1b1r1k1/2qn1ppp/pp1b1n2/2pPp3/P1P1P2N/2N3B1/1PB3PP/R2Q1RK1 w - - 2 17",
    ["d1f3", "d7f8", "a4a5", "f8g6", "h4f5", "c8f5"], "w");
  assert.equal(trade.consequence, null);
  // Practice's saved line stops after Bxf6, before gxf6.
  assert.equal(missedGain({ fenBefore: "r1bk1b1r/ppp2ppp/5n2/4n3/4PB2/2N5/PPP2PPP/R3KB1R b KQ - 3 8",
    bestPv: ["f8d6", "f4g3", "f6h5", "e1c1", "h5g3"], color: "b" }), null);
  // 1. e3 Nf6 2. Nf3 d5 3. Be2 e6 4. c4 dxc4 5. O-O: the bishop can still take back, so no pawn is won.
  assert.equal(missedGain({ fenBefore: "rnbqkbnr/pppppppp/8/8/8/4P3/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    bestPv: ["g8f6", "g1f3", "d7d5", "f1e2", "e7e6", "c2c4", "d5c4", "e1g1"], color: "b" }), null);
  // A capture nothing takes back stays a loss.
  assert.equal(reason("6k1/8/8/3p4/4N3/8/7P/6K1 w - - 0 1", ["h2h3", "d5e4"], "w").consequence.loss.phrase, "your knight");
});

test("only recaptures that pay are added", () => {
  const { game, moves } = play("6k1/5p2/4p3/3n4/8/8/8/3R2K1 w - - 0 1", ["d1d5"]);
  assert.deepEqual(finishExchange(game, moves.at(-1)).map(({ san }) => san), ["exd5"]);
  const free = play("6k1/8/8/3n4/8/8/8/3R2K1 w - - 0 1", ["d1d5"]);
  assert.deepEqual(finishExchange(free.game, free.moves.at(-1)), []);
});

test("a rook that moves along its own file opens nothing", () => {
  const fact = (fen, uci, color) => moveFact({ fenBefore: fen, uci, color, phase: "middlegame" })?.does ?? null;
  assert.doesNotMatch(fact("r1r3k1/5qp1/1p2p2p/p2p1p2/8/P2Q3P/1P3PP1/1R4K1 b - - 5 28", "c8c4", "b") ?? "", /open/);
  assert.equal(fact("5rk1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", "a1d1", "w"), "puts your rook on the open d-file");
});
