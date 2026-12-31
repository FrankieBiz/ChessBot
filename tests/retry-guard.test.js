import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_TAGS, describeConsequence, describeFact, explainError } from "../coach-reasons.js";
import { TACTIC_LABEL } from "../motifs.js";
import {
  BETTER_HERE, CHECKMATE_HERE, FORCED_MATE_HERE, MATERIAL_HERE, givesAway, guardedInsight, hidesAnswer,
} from "../retry-guard.js";

const move = { san: "a3", uci: "a2a3", color: "w" };
const cp = (value) => ({ type: "cp", value });
const mate = (value) => ({ type: "mate", value });
const review = (extra) => ({
  classification: { key: "blunder", label: "Blunder" }, bestMoveUci: "g1f3", bestSan: "Nf3", playedEval: cp(-300),
  tactics: {}, reasons: null, missedMate: null, ...extra,
});
const say = (extra, options = {}) => guardedInsight({ move, review: review(extra), bestEval: cp(50), replySan: "Qh4+", ...options });

const loss = { phrase: "your knight for a pawn", noun: "a piece for a pawn", left: ["n"] };
const material = (extra = {}) => ({
  kind: "material", loss, key: { san: "dxe4", square: "e4", piece: "n", lead: [] }, underDefended: true, why: ", which was undefended", later: false, ...extra,
});
/** Every reason kind coach-reasons.js can return, with the moves and squares its full wording names. */
const REASONS = {
  "material at once": { consequence: material() },
  "material after a lead": { consequence: material({ key: { san: "dxe4", square: "e4", piece: "n", lead: ["Nf6", "Qd2"] } }) },
  "material further along": { consequence: material({ later: true, key: { san: "dxe4", square: "e4", piece: "n", lead: ["Nf6", "Qd2", "Kf8"] } }) },
  "checks against the king": { consequence: { kind: "king", checks: ["Qh4+", "Qf2+"] } },
  "a running pawn": { consequence: { kind: "passer", square: "c3", promotes: false } },
  "a promoting pawn": { consequence: { kind: "passer", square: "c1", promotes: true } },
  "a skipped recapture": { better: { kind: "recapture", square: "d5" } },
  "material the best line wins": { better: { kind: "gain", gain: loss } },
  "castling given up": { fact: { kind: "castling" } },
  "the king's cover": { fact: { kind: "shield", king: "g1" } },
  "an early queen": { fact: { kind: "queen", home: 4 } },
  "a passive piece": { fact: { kind: "passive", piece: "n", square: "b1", was: 6, now: 2 } },
  "nothing verified": {},
};
/** Every tactic motifs.js can name, on squares of its own. */
const TACTICS = Object.keys(TACTIC_LABEL).map((kind) => ({
  kind, ply: 0, san: "Nc2+", from: "b4", to: "c2", piece: "n", attacker: "c2", attackerPiece: "n",
  targets: kind.endsWith("mate") ? [] : [{ square: "e1", piece: "k" }, { square: "a1", piece: "r" }],
  lead: [], checkers: [], gain: 5, promotes: false, mates: kind.endsWith("mate"),
}));

const squaresIn = (text) => [...new Set(text.match(/[a-h][1-8]/g) ?? [])];
/** Better moves that start or end on every square the unguarded wording could name, with SAN it could contain. */
function collidingMoves(texts) {
  const names = texts.flatMap((text) => text.match(/\b(?:[KQRBN][a-h1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])[+#]?/g) ?? []);
  const squares = [...new Set(texts.flatMap(squaresIn)), "f3"];
  return squares.flatMap((square) => [
    { uci: `${square}h8`, san: "Rh8" }, { uci: `h8${square}`, san: `R${square}` },
    ...names.map((san) => ({ uci: `h8${square}`, san })), ...names.map((san) => ({ uci: "h8h7", san })),
  ]);
}

function assertSafe(name, extra, texts, options) {
  for (const best of collidingMoves(texts)) {
    const text = say({ ...extra, bestMoveUci: best.uci, bestSan: best.san }, options);
    assert.ok(text.endsWith("."), `${name}: ${text}`);
    assert.equal(givesAway(text, best, [move.uci]), false, `${name} gives away ${best.san} (${best.uci}): ${text}`);
    assert.doesNotMatch(text, /Stockfish prefers|was the stronger move|top choice/, name);
  }
}

test("the answer is hidden only for the known player's own unsolved error", () => {
  const own = { key: "mistake", moverIsPlayer: true, sideKnown: true };
  for (const key of ["mistake", "miss", "blunder"]) assert.equal(hidesAnswer({ ...own, key }), true, key);
  for (const key of ["inaccuracy", "good", "best", "book"]) assert.equal(hidesAnswer({ ...own, key }), false, key);
  assert.equal(hidesAnswer({ ...own, shown: true }), false);
  assert.equal(hidesAnswer({ ...own, moverIsPlayer: false }), false);
  assert.equal(hidesAnswer({ ...own, sideKnown: false }), false);
});

test("a text gives a move away by its SAN or by a square the reader doesn't already see", () => {
  const best = { uci: "f3e5", san: "Nxe5+" };
  assert.equal(givesAway("Nxe5 wins a pawn.", best), true);
  assert.equal(givesAway("Black takes the pawn on e5.", best), true);
  assert.equal(givesAway("The knight on f3 is loose.", best), true);
  assert.equal(givesAway("Black takes the pawn on e5.", best, ["d4e5", "f3g1"]), false);
  assert.equal(givesAway("Black wins a pawn.", best), false);
  assert.equal(givesAway("Kf1 gives up castling (O-O).", { uci: "e1g1", san: "O-O" }), true);
  assert.equal(givesAway("Kf1 gives up O-O-O.", { uci: "e1g1", san: "O-O" }), false);
  assert.equal(givesAway("Anything.", {}), false);
});

test("no reason kind gives the better move away", () => {
  const tags = new Set();
  for (const [name, reasons] of Object.entries(REASONS)) {
    const full = [describeConsequence(reasons.consequence, move), describeFact(reasons.fact, move)].filter(Boolean);
    for (const { tag } of full) tags.add(tag);
    for (const blunder of [true, false]) assertSafe(name, { reasons: { blunder, ...reasons } }, full.map(({ text }) => text));
  }
  tags.add("Lost Material");
  // The table above covers every tag describeError can return; the last two name the better move itself.
  assert.deepEqual([...tags].sort(), REASON_TAGS.filter((tag) => !["Missed Recapture", "Missed Tactic"].includes(tag)).sort());
});

test("no tactic gives the better move away, allowed or missed", () => {
  for (const tactic of TACTICS) {
    const texts = ["Nc2+ attacks your king on e1 and your rook on a1."];
    assertSafe(`allowed ${tactic.kind}`, { tactics: { allowed: tactic } }, texts);
    assertSafe(`missed ${tactic.kind}`, { tactics: { missed: tactic } }, texts);
    assert.equal(say({ tactics: { missed: tactic } }), tactic.mates ? FORCED_MATE_HERE : MATERIAL_HERE);
  }
});

test("no mate gives the better move away", () => {
  for (const [name, options] of Object.entries({
    "mate allowed": { playedEval: mate(-3) }, "mate allowed at once": { playedEval: mate(-1) },
  })) {
    assertSafe(name, {}, ["Qh4+"], options);
    assertSafe(`${name} after a missed mate`, { missedMate: { available: 1, drill: true } }, ["Qh4+"], options);
  }
});

test("the text says what the played move allowed when that gives nothing away", () => {
  assert.equal(say({ reasons: { consequence: material() } }),
    "Black wins your knight for a pawn: dxe4 takes the knight on e4, which was undefended.");
  // The better move saves that knight, so its square is left out.
  assert.equal(say({ reasons: { consequence: material() }, bestMoveUci: "e4f6", bestSan: "Nxf6+" }), "Black can win your knight for a pawn.");
  assert.equal(say({ tactics: { allowed: TACTICS.find(({ kind }) => kind === "fork") } }),
    "Black has a knight fork: Nc2+ attacks your king on e1 and your rook on a1.");
  assert.equal(say({ tactics: { allowed: TACTICS.find(({ kind }) => kind === "fork") }, bestMoveUci: "a1c1", bestSan: "Rc1" }), "a3 allows a knight fork.");
  assert.equal(say({}, { playedEval: mate(-3) }), "a3 lets Black force checkmate in 3, starting with Qh4+.");
  assert.equal(say({}, { playedEval: mate(-1) }), "a3 lets Black checkmate on the next move.");
});

test("a missed chance is stated without its move", () => {
  assert.equal(say({ missedMate: { available: 1, played: null, kind: "immediate", drill: true } }), CHECKMATE_HERE);
  assert.equal(say({ missedMate: { available: 3, played: null, kind: "lost", drill: true } }), FORCED_MATE_HERE);
  assert.equal(say({}, { bestEval: mate(6) }), FORCED_MATE_HERE);
  assert.equal(say({ reasons: { better: { kind: "gain" } } }), MATERIAL_HERE);
  assert.equal(say({ reasons: { better: { kind: "recapture", square: "d5" } } }), BETTER_HERE);
  assert.equal(say({ classification: { key: "miss" }, reasons: {} }), "There was a chance to punish Black's last move here.");
  assert.equal(say({}), BETTER_HERE);
});

test("a side detail is not offered as the cause of a blunder", () => {
  const fact = { kind: "queen", home: 4 };
  assert.equal(say({ reasons: { blunder: true, fact } }), BETTER_HERE);
  assert.match(say({ reasons: { blunder: false, fact } }), /^a3 brings the queen out while 4 minor pieces/);
});

test("Black's error reads the same way", () => {
  const text = guardedInsight({
    move: { san: "Qc8", uci: "d8c8", color: "b" },
    review: review({ bestMoveUci: "d8d5", bestSan: "Qxd5", playedEval: mate(2), tactics: {} }), bestEval: cp(-900), replySan: "Ne7+",
  });
  assert.equal(text, "Qc8 lets White force checkmate in 2, starting with Ne7+.");
  assert.equal(guardedInsight({
    move: { san: "Qc8", uci: "d8c8", color: "b" }, review: review({ playedEval: cp(-100) }), bestEval: mate(-4),
  }), FORCED_MATE_HERE);
});

test("a real error keeps its reason and drops Stockfish's preference", () => {
  const position = "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
  const reasons = explainError({
    fenBefore: position, fenAfter: "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/P4N2/1PPP1PPP/RNBQK2R b KQkq - 0 4",
    playedUci: "a2a3", playedPv: ["a2a3", "f6e4", "d1e2", "d7d5"], bestPv: ["e1g1"], color: "w", phase: "opening",
  });
  assert.equal(say({ reasons, bestMoveUci: "e1g1", bestSan: "O-O" }),
    "Black wins a pawn: Nxe4 takes the pawn on e4, which was undefended.");
});
