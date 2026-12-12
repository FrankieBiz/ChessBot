import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSquare, stepSquare } from "../board-keyboard.js";
import { replayGame } from "../variation.js";

test("arrow keys move the cursor as the board is displayed", () => {
  assert.equal(stepSquare("e4", "ArrowUp", "w"), "e5");
  assert.equal(stepSquare("e4", "ArrowRight", "w"), "f4");
  // From Black's side, up is toward rank 1 and right is toward the a-file.
  assert.equal(stepSquare("e4", "ArrowUp", "b"), "e3");
  assert.equal(stepSquare("e4", "ArrowRight", "b"), "d4");
});

test("the cursor stops at the edge of the board", () => {
  assert.equal(stepSquare("a8", "ArrowUp", "w"), "a8");
  assert.equal(stepSquare("a8", "ArrowLeft", "w"), "a8");
  assert.equal(stepSquare("h8", "ArrowDown", "b"), "h8");
  assert.equal(stepSquare("h1", "ArrowDown", "b"), "h2");
  assert.equal(stepSquare("e4", "Enter", "w"), "e4");
});

test("each square is spoken with its piece", () => {
  const game = replayGame("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", ["g1f3"]);
  assert.equal(describeSquare(game, "f3"), "f3, white knight");
  assert.equal(describeSquare(game, "e8"), "e8, black king");
  assert.equal(describeSquare(game, "e4"), "e4, empty");
});
