import test from "node:test";
import assert from "node:assert/strict";
import {
  accuracyState, checkPriority, comfortScroll, evalScale, firstSentence, gradeTone, invitationHeadline, invitationLine,
  invitationStep, isDecisive,
  moveActions, openingInvitation,
} from "../review-guide.js";

const move = (ply, key, extra = {}) => ({ ply, color: ply % 2 ? "w" : "b", key, provisional: false, priority: 0, ...extra });

test("the invitation favors the player's biggest training opportunity over the first one", () => {
  const entries = [move(5, "mistake", { priority: 12 }), move(19, "blunder", { priority: 41 }), move(21, "mistake", { priority: 20 })];
  assert.deepEqual(openingInvitation(entries, { playedColor: "w" }), { kind: "error", ply: 19, color: "w" });
});

test("a Black-side loss invites Black's own error, not White's", () => {
  const entries = [move(7, "blunder", { priority: 60 }), move(18, "mistake", { priority: 15 }), move(20, "miss", { priority: 30 })];
  assert.deepEqual(openingInvitation(entries, { playedColor: "b" }), { kind: "error", ply: 20, color: "b" });
});

test("an inaccuracy alone is not a training invitation, and a clean game falls back to a standout move or move 1", () => {
  assert.deepEqual(openingInvitation([move(3, "inaccuracy", { priority: 9 }), move(9, "great"), move(11, "brilliant")], { playedColor: "w" }),
    { kind: "strong", ply: 11, color: "w" });
  // A clean draw with nothing standout starts at move one.
  assert.deepEqual(openingInvitation([move(1, "book"), move(3, "best"), move(5, "excellent")], { playedColor: "w" }), { kind: "start" });
  assert.deepEqual(openingInvitation([], { playedColor: "w" }), { kind: "start" });
});

test("a grade still being checked can lead, and says so", () => {
  const entries = [move(13, "blunder", { priority: 50, provisional: true }), move(15, "mistake", { priority: 10 })];
  assert.deepEqual(openingInvitation(entries, { playedColor: "w" }), { kind: "error", ply: 13, color: "w", provisional: true });
});

test("while moves are still being graded the invitation is pending, so a quick pass that reorders errors can't move it under a reader", () => {
  const early = [move(5, "mistake", { priority: 12 })];
  const later = [move(5, "mistake", { priority: 12 }), move(25, "blunder", { priority: 55 })];
  assert.deepEqual(openingInvitation(early, { playedColor: "w", analyzing: true }), { kind: "pending" });
  assert.deepEqual(openingInvitation(later, { playedColor: "w", analyzing: true }), { kind: "pending" });
  assert.equal(openingInvitation(later, { playedColor: "w" }).ply, 25);
});

test("a PGN nobody owns ranks both sides and names the side", () => {
  const entries = [move(8, "blunder", { priority: 45 }), move(11, "mistake", { priority: 20 })];
  assert.deepEqual(openingInvitation(entries, { playedColor: null }), { kind: "error", ply: 8, color: "b" });
});

test("equal priorities go to the earlier move", () => {
  const entries = [move(21, "mistake", { priority: 20 }), move(9, "mistake", { priority: 20 })];
  assert.equal(openingInvitation(entries, { playedColor: "w" }).ply, 9);
});

test("each move offers at most one primary action", () => {
  const keys = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder"];
  for (const key of keys) {
    for (const moverIsPlayer of [true, false]) {
      for (const hasReply of [true, false]) {
        for (const hasBetter of [true, false]) {
          const { primary, secondary } = moveActions({ key, moverIsPlayer, hasReply, hasBetter });
          assert.ok(primary === null || typeof primary === "string");
          assert.ok(!secondary.includes(primary), `${key}: the primary action repeats as a secondary`);
          if (primary === null) assert.equal(secondary.length, 0, `${key}: secondary actions without a primary`);
        }
      }
    }
  }
});

test("a trainable error by the player leads with Retry and offers the reply beside it", () => {
  assert.deepEqual(moveActions({ key: "blunder", moverIsPlayer: true, hasReply: true, hasBetter: true }),
    { primary: "retry", secondary: ["reply", "better"] });
  assert.deepEqual(moveActions({ key: "mistake", moverIsPlayer: true, hasReply: false, hasBetter: true }),
    { primary: "retry", secondary: ["better"] });
});

test("an opponent's error or the player's inaccuracy leads with the reply, else the better move", () => {
  assert.deepEqual(moveActions({ key: "blunder", moverIsPlayer: false, hasReply: true, hasBetter: true }),
    { primary: "reply", secondary: ["better"] });
  assert.deepEqual(moveActions({ key: "inaccuracy", moverIsPlayer: true, hasReply: false, hasBetter: true }),
    { primary: "better", secondary: [] });
});

test("sound moves offer no action of their own", () => {
  for (const key of ["brilliant", "great", "best", "excellent", "good", "book"]) {
    assert.deepEqual(moveActions({ key, moverIsPlayer: true, hasReply: true, hasBetter: true }), { primary: null, secondary: [] });
  }
});

test("grade tones keep routine grades in neutral ink", () => {
  assert.deepEqual(
    ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder"].map(gradeTone),
    ["standout", "standout", "routine", "routine", "routine", "routine", "caution", "caution", "serious", "serious"],
  );
  assert.equal(gradeTone("unknown"), "routine");
});

test("the eval scale shows a dash, not 0.0, before a position is evaluated", () => {
  for (const missing of [null, undefined, {}, { eval: null }, { eval: { type: "cp", value: Number.NaN } }]) {
    assert.deepEqual(evalScale(missing), { known: false, whitePct: 50, label: "—", description: "Not evaluated yet" });
  }
});

test("the eval scale maps equal, White and Black advantages from White's side with a true minus sign", () => {
  const equal = evalScale({ eval: { type: "cp", value: 0 } });
  assert.equal(equal.label, "0.0");
  assert.equal(equal.whitePct, 50);
  const white = evalScale({ eval: { type: "cp", value: 150 } });
  assert.equal(white.label, "+1.5");
  assert.ok(white.whitePct > 50 && white.whitePct < 100);
  const black = evalScale({ eval: { type: "cp", value: -150 } });
  assert.equal(black.label, "−1.5");
  assert.equal(black.description, "−1.5 for White");
  assert.ok(Math.abs(black.whitePct + white.whitePct - 100) < 1e-9, "the scale is symmetric");
});

test("a score passing through zero never shows a signed zero", () => {
  const labels = [30, 4, 0, -4, -30].map((value) => evalScale({ eval: { type: "cp", value } }).label);
  assert.deepEqual(labels, ["+0.3", "0.0", "0.0", "0.0", "−0.3"]);
});

test("mates fill the rail and name the side", () => {
  assert.deepEqual(evalScale({ eval: { type: "mate", value: 3 } }), { known: true, whitePct: 100, label: "M3", description: "White mates in 3" });
  assert.deepEqual(evalScale({ eval: { type: "mate", value: -2 } }), { known: true, whitePct: 0, label: "−M2", description: "Black mates in 2" });
  assert.deepEqual(evalScale({ checkmate: true, eval: { type: "mate", value: -1 } }),
    { known: true, whitePct: 0, label: "#", description: "Checkmate, Black wins" });
});

test("the first sentence ignores move numbers and keeps squares", () => {
  assert.equal(firstSentence("Black wins the queen: Bxd1 takes the queen on d1. Stockfish prefers Nf1."),
    "Black wins the queen: Bxd1 takes the queen on d1.");
  assert.equal(firstSentence("After 10. Ng5 the queen hangs. More text."), "After 10. Ng5 the queen hangs.");
  assert.equal(firstSentence("One sentence only"), "One sentence only");
  assert.equal(firstSentence(""), "");
});

const scored = (ply, key, before, after, extra = {}) => move(ply, key, { before, after, priority: before - after, ...extra });

test("an error is decisive when it changes who is winning, not when it only changes by how much", () => {
  assert.ok(isDecisive(scored(8, "blunder", 55, 20)), "level to lost");
  assert.ok(isDecisive(scored(8, "mistake", 82, 60)), "a win thrown away");
  assert.ok(!isDecisive(scored(8, "blunder", 28, 2)), "already lost");
  assert.ok(!isDecisive(scored(8, "mistake", 98, 80)), "still winning");
  assert.ok(!isDecisive(scored(8, "inaccuracy", 71, 65)), "not an error worth stopping at");
  assert.ok(!isDecisive(move(8, "blunder")), "no evaluations");
});

test("a player without errors opens on the opponent's error that decided the game", () => {
  const entries = [
    move(3, "great"), scored(6, "mistake", 52, 28), scored(9, "inaccuracy", 74, 66), scored(14, "blunder", 40, 5), scored(20, "blunder", 12, 0),
  ];
  // The first gift was given back, the second decided the game, and the third came when it was already over.
  assert.deepEqual(openingInvitation(entries, { playedColor: "w", won: true }), { kind: "decisive", ply: 14, color: "b", won: true });
  // Without the win it is the largest swing, not "the move that decided the game".
  assert.deepEqual(openingInvitation(entries, { playedColor: "w" }), { kind: "decisive", ply: 14, color: "b", won: false });
});

test("the player's own error still comes before the opponent's larger one", () => {
  const entries = [scored(5, "mistake", 60, 45), scored(14, "blunder", 50, 5)];
  assert.equal(openingInvitation(entries, { playedColor: "w", won: true }).ply, 5);
});

test("without a decisive error the best move leads, then the opponent's largest error", () => {
  const minor = scored(10, "mistake", 28, 14);
  assert.deepEqual(openingInvitation([minor, move(13, "great")], { playedColor: "w", won: true }), { kind: "strong", ply: 13, color: "w" });
  assert.deepEqual(openingInvitation([minor, move(13, "best")], { playedColor: "w", won: true }), { kind: "decisive", ply: 10, color: "b", won: false });
});

test("the opening move is named plainly, and says your only for the player's side", () => {
  assert.equal(invitationHeadline({ kind: "error", color: "w" }, "w"), "Your turning point");
  assert.equal(invitationHeadline({ kind: "error", color: "b" }, null), "Black's turning point");
  assert.equal(invitationHeadline({ kind: "strong", color: "b" }, "b"), "Your best move");
  assert.equal(invitationHeadline({ kind: "decisive", color: "b", won: true }, "w"), "The move that decided the game");
  assert.equal(invitationHeadline({ kind: "decisive", color: "b", won: false }, "w"), "Black's biggest mistake");
  assert.equal(invitationHeadline({ kind: "start" }, "w"), "");
});

test("the quiet offer names the move in one short line, and says when the answer changed", () => {
  assert.equal(invitationLine({ kind: "error", ply: 43, color: "w" }, "22. Qg4", "w"), "Your turning point: 22. Qg4");
  assert.equal(invitationLine({ kind: "error", ply: 63, color: "w" }, "32. Rxc6", "w", true), "Your turning point is now 32. Rxc6");
  assert.equal(invitationLine({ kind: "decisive", ply: 6, color: "b", won: true }, "3... Nf6", "w"), "3... Nf6 decided the game");
  assert.equal(invitationLine({ kind: "start" }, "", "w"), "");
});

test("deeper checks take the player's errors first, largest first, then the opponent's decisive ones", () => {
  const rank = (entry) => checkPriority(entry, "w");
  const order = [
    scored(8, "good", 50, 47), scored(9, "best", 50, 49), scored(4, "blunder", 60, 20), scored(5, "mistake", 60, 48), scored(7, "blunder", 80, 20),
  ].toSorted((a, b) => rank(b) - rank(a)).map(({ ply }) => ply);
  assert.deepEqual(order, [7, 5, 4, 9, 8]);
  assert.equal(checkPriority(null, "w"), 0);
  // With no known side, both players' errors could be the turning point.
  assert.ok(checkPriority(scored(4, "blunder", 60, 20)) > checkPriority(scored(5, "mistake", 60, 48)));
});

test("the page opens a new answer by itself only before the reader acts and the leaders settle", () => {
  const next = { kind: "error", ply: 43 };
  assert.equal(invitationStep({ next }), "open");
  assert.equal(invitationStep({ next, shown: 21, at: 21 }), "open");
  assert.equal(invitationStep({ next, shown: 21, at: 21, readerActed: true }), "offer");
  assert.equal(invitationStep({ next, shown: 21, at: 21, fixed: true }), "offer");
  assert.equal(invitationStep({ next, shown: null, at: 5, readerActed: true }), "offer");
  // Already open, already offered, or already where the reader is: nothing to say.
  assert.equal(invitationStep({ next, shown: 43, at: 7, readerActed: true }), "keep");
  assert.equal(invitationStep({ next, shown: 21, at: 43, readerActed: true }), "keep");
  // A game from the list can already sit on the right move: opening it there still adds the card's heading.
  assert.equal(invitationStep({ next, at: 43 }), "open");
  assert.equal(invitationStep({ next: { kind: "start" } }), "keep");
  assert.equal(invitationStep({ next: { kind: "pending" } }), "keep");
});

test("game accuracy has no number until every move of that side is graded", () => {
  assert.equal(accuracyState({ total: 39, graded: 2, analyzing: true }), "reviewing");
  assert.equal(accuracyState({ total: 39, graded: 39, pending: 4, analyzing: true }), "settling");
  assert.equal(accuracyState({ total: 39, graded: 39, pending: 0, analyzing: true }), "final");
  assert.equal(accuracyState({ total: 39, graded: 39 }), "final");
  assert.equal(accuracyState({ total: 39, graded: 20 }), "stopped");
  assert.equal(accuracyState(), "none");
});

test("the current row is kept off the list's edges and otherwise left alone", () => {
  const box = { boxTop: 100, boxBottom: 500 };
  assert.equal(comfortScroll({ ...box, itemTop: 280, itemBottom: 312 }), 0);
  assert.equal(comfortScroll({ ...box, itemTop: 480, itemBottom: 512 }), 112);
  assert.equal(comfortScroll({ ...box, itemTop: 60, itemBottom: 92 }), -140);
  // A box barely taller than the row centres it instead of fighting itself.
  assert.equal(comfortScroll({ boxTop: 0, boxBottom: 40, itemTop: 10, itemBottom: 42 }), 6);
  assert.equal(comfortScroll({ boxTop: 0, boxBottom: 0, itemTop: 10, itemBottom: 42 }), 0);
});
