import test from "node:test";
import assert from "node:assert/strict";
import { evalScale, firstSentence, gradeTone, moveActions, openingInvitation } from "../review-guide.js";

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

test("only confirmed grades are offered", () => {
  const entries = [move(13, "blunder", { priority: 50, provisional: true }), move(15, "mistake", { priority: 10 })];
  assert.equal(openingInvitation(entries, { playedColor: "w" }).ply, 15);
});

test("while the review runs the invitation is pending, so a quick pass that reorders errors can't move it under a reader", () => {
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
