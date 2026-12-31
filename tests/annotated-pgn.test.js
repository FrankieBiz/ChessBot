import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "../vendor/chess.js/chess.js";
import { readFileSync } from "node:fs";
import {
  annotatedPgn, annotatorTag, clockTag, commentReason, evalTag, GRADE_NAG, mistakeComment, pgnFileName, swingText,
} from "../annotated-pgn.js";
import { describeTactic } from "../motifs.js";

test("tags follow Lichess's computer-analysis format", () => {
  assert.equal(evalTag({ type: "cp", value: 52 }), "[%eval 0.52]");
  assert.equal(evalTag({ type: "cp", value: -320 }), "[%eval -3.20]");
  assert.equal(evalTag({ type: "mate", value: -3 }), "[%eval #-3]");
  assert.equal(evalTag({ type: "mate", value: 0 }), "");
  assert.equal(evalTag(null), "");
  assert.equal(clockTag(178), "[%clk 0:02:58]");
  assert.equal(clockTag(3725.3), "[%clk 1:02:05.3]");
  assert.equal(clockTag(null), "");
  assert.equal(swingText({ type: "cp", value: 52 }, { type: "mate", value: -2 }), "(0.52 → #-2)");
  assert.equal(mistakeComment("blunder", "g4"), "Blunder. g4 was best.");
  assert.equal(mistakeComment("miss", ""), "Miss.");
  assert.equal(mistakeComment("good", "g4"), "");
  assert.equal(GRADE_NAG.inaccuracy, 6);
});

test("the movetext numbers Black's move again after a comment or variation", () => {
  const pgn = annotatedPgn({
    headers: { White: "vmpc", Black: "adam \"the\" rook", Result: "0-1", TimeControl: "180+2" },
    annotator: "ChessBot 3.8.0",
    moves: [
      { san: "e4", color: "w", number: 1 },
      { san: "f6", color: "b", number: 1, nag: 6, eval: { type: "cp", value: 80 }, comment: "Inaccuracy. e5 was best.",
        variation: [{ number: "1...", san: "e5" }, { number: "2.", san: "Nf3" }] },
      { san: "d4", color: "w", number: 2, clock: 178 },
      { san: "g5", color: "b", number: 2, nag: 4, eval: { type: "mate", value: 1 } },
      { san: "Qh5#", color: "w", number: 3 },
    ],
  });
  const [header, movetext] = pgn.split("\n\n");
  assert.deepEqual(header.split("\n"), [
    '[Event "?"]', '[Site "?"]', '[Date "?"]', '[Round "?"]', '[White "vmpc"]', '[Black "adam \\"the\\" rook"]',
    '[Result "0-1"]', '[TimeControl "180+2"]', '[Annotator "ChessBot 3.8.0"]',
  ]);
  assert.equal(movetext.trim(),
    "1. e4 f6 $6 { [%eval 0.80] Inaccuracy. e5 was best. } ( 1... e5 2. Nf3 ) " +
    "2. d4 { [%clk 0:02:58] } 2... g5 $4 { [%eval #1] } 3. Qh5# 0-1");
});

test("the export loads back into chess.js with the same moves", () => {
  const pgn = annotatedPgn({
    headers: { Result: "1-0" },
    moves: [
      { san: "e4", color: "w", number: 1, eval: { type: "cp", value: 30 }, clock: 60 },
      { san: "e5", color: "b", number: 1, nag: 2, comment: "(0.30 → 1.10) Mistake {sic}. c5 was best.",
        variation: [{ number: "1...", san: "c5" }] },
      { san: "Qh5", color: "w", number: 2 },
    ],
  });
  const game = new Chess();
  game.loadPgn(pgn);
  assert.deepEqual(game.history(), ["e4", "e5", "Qh5"]);
  assert.ok(!pgn.includes("{sic}"), "braces inside a comment would end it early");
});

test("a game from a set-up position gets SetUp before its FEN", () => {
  const fen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
  const pgn = annotatedPgn({ headers: { Result: "*", FEN: fen, Termination: "Normal" }, moves: [{ san: "e4", color: "w", number: 1 }] });
  const tags = pgn.split("\n\n")[0].split("\n");
  assert.deepEqual(tags.slice(7), ['[SetUp "1"]', `[FEN "${fen}"]`, '[Termination "Normal"]']);
  const game = new Chess();
  game.loadPgn(pgn);
  assert.deepEqual(game.history(), ["e4"]);
});

test("file names are safe and name the players", () => {
  assert.equal(pgnFileName({ White: "vmpc", Black: "adam soyadam", Date: "2026.10.01" }), "ChessBot_vmpc_vs_adam_soyadam_2026.10.01.pgn");
  assert.equal(pgnFileName({ Date: "????.??.??" }), "ChessBot_White_vs_Black.pgn");
});

const reexport = (pgn, parseReviewGame) => {
  const { headers, positions } = parseReviewGame(pgn);
  return { headers, pgn: annotatedPgn({ headers, moves: positions.slice(1).map(({ move }) => ({ san: move.san, color: move.color, number: move.number })) }) };
};

test("a tag with a backslash survives two export and re-import rounds without doubling", async () => {
  const { parseReviewGame } = await import("../analysis.js");
  let pgn = '[White "Alice"]\n[Black "C:\\\\path"]\n\n1. e4 e5 *';
  for (let round = 1; round <= 2; round++) {
    const out = reexport(pgn, parseReviewGame);
    assert.equal(out.headers.Black, "C:\\path", `round ${round}`);
    assert.match(out.pgn, /\[Black "C:\\\\path"\]/);
    pgn = out.pgn;
  }
});

test("a tag with an escaped quote can be read, exported and read again", async () => {
  const { parseReviewGame } = await import("../analysis.js");
  let pgn = '[White "Al\\"ice"]\n[Black "Bob"]\n\n1. e4 e5 *';
  for (let round = 1; round <= 2; round++) {
    const out = reexport(pgn, parseReviewGame);
    assert.equal(out.headers.White, 'Al"ice', `round ${round}`);
    assert.match(out.pgn, /\[White "Al\\"ice"\]/);
    pgn = out.pgn;
  }
});

test("a tag with a literal U+E000 survives export and re-import unchanged", async () => {
  // Final review N2.
  const { parseReviewGame } = await import("../analysis.js");
  const pgn = '[White "A\uE000B \\"C\\""]\n[Black "Bob"]\n\n1. e4 e5 *';
  const out = reexport(pgn, parseReviewGame);
  assert.equal(out.headers.White, 'A\uE000B "C"');
  const second = reexport(out.pgn, parseReviewGame);
  assert.equal(second.headers.White, 'A\uE000B "C"');
});

test("a flagged move's comment gives the plain-word reason, then the better move", () => {
  assert.equal(mistakeComment("blunder", "Kd2", "Black wins White's rook: Nxc6 takes the rook on c6."),
    "Blunder. Black wins White's rook: Nxc6 takes the rook on c6. Kd2 was best.");
  assert.equal(mistakeComment("miss", "", "White missed a fork."), "Miss. White missed a fork.");
  assert.equal(mistakeComment("good", "g4", "Never shown."), "");
});

test("a reason in a file names the sides, because the reader may be neither player", () => {
  const taken = { kind: "free capture", san: "Nxc6", targets: [{ piece: "r", square: "c6" }], lead: [], gain: 5 };
  const allowed = commentReason(describeTactic(taken, { owner: "opponent", color: "b" }), "w");
  assert.match(allowed, /Nxc6 takes White's undefended rook on c6\./);
  const missed = commentReason(describeTactic(taken, { owner: "player", color: "b", missed: true }), "b");
  assert.match(missed, /^Black missed a free capture\./);
  assert.match(missed, /Black would win/);
  for (const text of [allowed, missed]) assert.doesNotMatch(text, /\byou/i);
  assert.equal(commentReason("Your king comes under fire. You were winning, and you have less now.", "w"),
    "White's king comes under fire. White was winning, and White has less now.");
});

test("a reason leaves out what the comment already says", () => {
  assert.equal(commentReason("Nxc6 takes your undefended rook on c6. Kd2 was the stronger move.", "w"),
    "Nxc6 takes White's undefended rook on c6.");
  assert.equal(commentReason("h3 moves a pawn in front of your castled king on g1. Stockfish's evaluation goes from +0.3 to -1.2 after 10. h3. " +
    "Its best line was 10. Nf3 Nc6 11. d4.", "w"), "h3 moves a pawn in front of White's castled king on g1.");
  assert.equal(commentReason("This gives away a major advantage (-32 expected-score points). Compare the continuation after Nf3 with what happened in the game.", "w"), "");
  // The points are jargon, but what the move missed is the reason.
  assert.equal(commentReason("Black just made a major error, and Qxe5 would have punished it immediately (-24 expected-score points).", "w"),
    "Black just made a major error, and Qxe5 would have punished it immediately.");
  assert.equal(commentReason("The forcing check Qh5+ seized the initiative and disrupted Black's coordination (costing 12 expected-score points).", "w"),
    "The forcing check Qh5+ seized the initiative and disrupted Black's coordination.");
  assert.equal(commentReason("", "w"), "");
  assert.equal(commentReason(undefined, "w"), "");
});

test("the annotator states the depth the review used, never the depth picker's value", () => {
  assert.equal(annotatorTag({ version: "4.0.0", depth: 12 }), "ChessBot 4.0.0 (Stockfish 19, depth 12)");
  assert.equal(annotatorTag({ depth: 16 }), "ChessBot (Stockfish 19, depth 16)");
  assert.equal(annotatorTag({ version: "4.0.0", depth: null }), "ChessBot 4.0.0 (Stockfish 19)");
  // The page used to print the picker, which can change after the review.
  assert.doesNotMatch(readFileSync(new URL("../review.js", import.meta.url), "utf8"), /depth \$\{dom\.depthSelect\.value\}/);
});
