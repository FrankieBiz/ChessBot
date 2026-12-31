import assert from "node:assert/strict";
import { test } from "node:test";
import { findRequest, pgnReaderSide } from "../start-panel.js";

const pgn = (site, white, black) => `[Site "${site}"]\n[White "${white}"]\n[Black "${black}"]\n\n1. e4 e5 *`;

test("a PGN from one site is matched only against the reader's name there", () => {
  const accounts = { chesscom: "alex", lichess: "alex_li" };
  // The Lichess player called alex is someone else.
  assert.equal(pgnReaderSide(pgn("https://lichess.org/abcdefgh", "alex", "alex_li"), accounts), "b");
  assert.equal(pgnReaderSide(pgn("https://lichess.org/abcdefgh", "alex", "stranger"), accounts), null);
  assert.equal(pgnReaderSide(pgn("Chess.com", "alex", "alex_li"), accounts), "w");
  assert.equal(pgnReaderSide(pgn("London", "Rival", "Alex_Li"), accounts), "b");
  assert.equal(pgnReaderSide(pgn("https://lichess.org/abcdefgh", "alex", "bob"), { chesscom: "alex" }), null);
});

test("trying a failed search again keeps the players and the signed-in name its page gave", () => {
  const read = { kind: "game", site: "chesscom", id: "123456", daily: false };
  const last = { site: "chesscom", gameId: "123456", daily: false, players: ["Alice", "Bob"], account: "Bob" };
  assert.deepEqual(findRequest(read, { last }), {
    site: "chesscom", gameId: "123456", daily: false, players: ["Alice", "Bob"], pagePlayers: ["Alice", "Bob"], account: "Bob", savedAccount: false,
  });
  // A saved name may have changed in the meantime, and another game keeps nothing.
  assert.equal(findRequest(read, { saved: "new", last: { ...last, account: "old", savedAccount: true } }).account, "new");
  assert.deepEqual(findRequest(read, { typed: " Carol ", saved: "me", last: { ...last, gameId: "999999" } }), {
    site: "chesscom", gameId: "123456", daily: false, players: ["Carol"], pagePlayers: [], account: "me", savedAccount: true, typed: "Carol",
  });
});

test("a mistyped name is gone once it is cleared, and a name the page gave stays", () => {
  const read = { kind: "game", site: "chesscom", id: "123456", daily: false };
  const typo = findRequest(read, { typed: "rivall", saved: "me" });
  assert.deepEqual(findRequest(read, { saved: "me", last: typo }).players, []);
  const page = { site: "chesscom", gameId: "123456", players: ["Alice", "Bob"], account: "Bob" };
  const again = findRequest(read, { typed: "Bob", last: page });
  assert.deepEqual(findRequest(read, { last: findRequest(read, { typed: "rivall", last: again }) }).players, ["Alice", "Bob"]);
});
