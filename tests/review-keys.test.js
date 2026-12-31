import assert from "node:assert/strict";
import { test } from "node:test";
import { boardTakesKeys, escapeTarget, reviewKeyCommand, tabKeyTarget, trapTarget } from "../review-keys.js";

test("after a click on a tab the arrows are not the tabs'", () => {
  for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
    assert.equal(tabKeyTarget({ key, fromKeyboard: false, index: 0, count: 3 }), null, key);
  }
  // The same press then steps the game, although a button has focus.
  assert.equal(reviewKeyCommand({ key: "ArrowRight", onControl: true }, { ply: 3, lastPly: 77 }), "forward");
  assert.equal(reviewKeyCommand({ key: "ArrowLeft", onControl: true }, { ply: 3, lastPly: 77 }), "back");
});

test("reached from the keyboard, the tabs take the arrows, Home and End", () => {
  const target = (key, index) => tabKeyTarget({ key, fromKeyboard: true, index, count: 3 });
  assert.equal(target("ArrowRight", 0), 1);
  assert.equal(target("ArrowRight", 2), 0);
  assert.equal(target("ArrowLeft", 0), 2);
  assert.equal(target("Home", 2), 0);
  assert.equal(target("End", 0), 2);
  assert.equal(target("ArrowDown", 0), null);
  assert.equal(target("ArrowRight", -1), null);
});

test("one more Right, J or Enter at the last move stays there", () => {
  for (const key of ["ArrowRight", "j", "J", "Enter"]) {
    assert.equal(reviewKeyCommand({ key }, { ply: 77, lastPly: 77 }), "stay", key);
    assert.equal(reviewKeyCommand({ key }, { ply: 76, lastPly: 77 }), "forward", key);
    assert.equal(reviewKeyCommand({ key }, { ply: 77, lastPly: 77, recap: true }), "stay", `${key} on the recap`);
  }
  assert.equal(reviewKeyCommand({ key: "ArrowLeft" }, { ply: 77, lastPly: 77 }), "back");
});

test("at the start Enter takes the card's offer and the arrows step in order", () => {
  assert.equal(reviewKeyCommand({ key: "Enter" }, { ply: 0, lastPly: 77 }), "accept");
  assert.equal(reviewKeyCommand({ key: "ArrowRight" }, { ply: 0, lastPly: 77 }), "forward");
});

test("buttons keep Enter and Space", () => {
  assert.equal(reviewKeyCommand({ key: "Enter", onControl: true }, { ply: 4, lastPly: 77 }), null);
  assert.equal(reviewKeyCommand({ key: " ", onControl: true }, { ply: 4, lastPly: 77 }), null);
  assert.equal(reviewKeyCommand({ key: " " }, { ply: 4, lastPly: 77 }), "play");
});

test("in a puzzle only the view commands work, and Escape is the way out", () => {
  const drilling = { drilling: true, ply: 42, lastPly: 77 };
  for (const key of ["ArrowLeft", "ArrowRight", "Home", "End", " ", "Enter", "n"]) assert.equal(reviewKeyCommand({ key }, drilling), null, key);
  assert.equal(reviewKeyCommand({ key: "r" }, drilling), "retry", "R tries the puzzle again after a wrong move");
  assert.equal(reviewKeyCommand({ key: "f" }, drilling), "flip");
  assert.equal(reviewKeyCommand({ key: "X" }, drilling), "threat");
  assert.equal(escapeTarget({ drills: true }), "drills");
  // Out of the puzzle, the navigation keys work again.
  assert.equal(reviewKeyCommand({ key: "ArrowLeft" }, { ply: 43, lastPly: 77 }), "back");
});

test("Escape closes one thing at a time, from the top layer down", () => {
  const open = { shortcuts: true, settings: true, start: false, games: false, variation: true, drills: true, recap: false, gamesReturn: true };
  const closed = [];
  for (let target = escapeTarget(open); target; target = escapeTarget(open)) {
    closed.push(target);
    open[target] = false;
  }
  assert.deepEqual(closed, ["shortcuts", "settings", "variation", "drills", "gamesReturn"]);
});

test("the board takes the arrows only when it was reached with the keyboard, or in a puzzle", () => {
  assert.equal(boardTakesKeys({ fromKeyboard: false, drilling: false }), false);
  assert.equal(boardTakesKeys({ fromKeyboard: true, drilling: false }), true);
  assert.equal(boardTakesKeys({ fromKeyboard: false, drilling: true }), true);
});

test("Tab wraps inside a dialog and is left to the browser in between", () => {
  assert.equal(trapTarget({ index: 4, count: 5, shift: false }), 0);
  assert.equal(trapTarget({ index: 0, count: 5, shift: true }), 4);
  assert.equal(trapTarget({ index: 2, count: 5, shift: false }), null);
  assert.equal(trapTarget({ index: 2, count: 5, shift: true }), null);
  // Focus that slipped out comes back in.
  assert.equal(trapTarget({ index: -1, count: 5, shift: false }), 0);
  assert.equal(trapTarget({ index: -1, count: 5, shift: true }), 4);
  assert.equal(trapTarget({ index: -1, count: 0, shift: false }), null);
});

test("other keys are nobody's", () => {
  for (const key of ["a", "Tab", "Shift", "PageDown"]) assert.equal(reviewKeyCommand({ key }, { ply: 3, lastPly: 9 }), null, key);
});
