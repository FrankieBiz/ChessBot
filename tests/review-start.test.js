// The review page's start-up and recovery paths, moved out of review.js so they can be tested without a DOM.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  openStartupGame, practiceSaveNotice, recordedRating, rememberRecentGame, stoppedReviewCard, takeOpenRequest,
} from "../review-start.js";
import { TrainingTooLargeError } from "../training-store.js";

class MemoryArea {
  constructor(initial = {}) {
    this.data = structuredClone(initial);
  }

  async get(keys) {
    if (keys === null) return structuredClone(this.data);
    const list = [].concat(keys).filter((key) => key in this.data);
    return structuredClone(Object.fromEntries(list.map((key) => [key, this.data[key]])));
  }

  async set(entries) {
    Object.assign(this.data, structuredClone(entries));
  }

  async remove(keys) {
    for (const key of [].concat(keys)) delete this.data[key];
  }
}

const game = (gameId, pgn = "1. e4 e5 *") => ({ gameId, pgn, white: { username: "Alice" }, black: { username: "Bob" } });
const recent = (count) => Array.from({ length: count }, (_, i) => game(String(i + 1)));

test("rememberRecentGame keeps going when storage fails", async () => {
  const area = new MemoryArea({ recentGames: "junk" });
  await rememberRecentGame(area, game("7"));
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), ["7"]);
  const failing = { get: async () => ({}), set: async () => { throw new Error("quota"); } };
  await rememberRecentGame(failing, game("8"));
});

test("a practice save refused for size says so; any other failure gets the general notice", () => {
  assert.equal(practiceSaveNotice(new TrainingTooLargeError()), "This game is too large to save for practice. Your saved practice is unchanged.");
  assert.equal(practiceSaveNotice(new Error("QUOTA_BYTES quota exceeded")), "Couldn't save practice puzzles from this game.");
});

test("after Stockfish stops, the card explains it and offers Try again until a new review starts", () => {
  const start = { kind: "start", label: "Start from move 1" };
  assert.deepEqual(stoppedReviewCard({ engineError: "Stockfish could not be loaded. Reload the page and try again.", isAnalyzing: false, start }), {
    headline: "The review stopped",
    subline: "Stockfish couldn't finish this game: Stockfish could not be loaded. Reload the page and try again.",
    actions: [{ kind: "reanalyze", label: "Try again", primary: true }, start],
  });
  assert.equal(stoppedReviewCard({ engineError: "x", isAnalyzing: true, start }), null);
  assert.equal(stoppedReviewCard({ engineError: "", isAnalyzing: false, start }), null);
});

// Final review M6: a failed Practice deep link silently fell through to the active Chess.com game.
const saved = { gameKey: "chesscom:5", gameId: "5", pgn: "1. e4 e5 *", color: "b", timeClass: "blitz" };
const startup = (query, area, overrides = {}) => openStartupGame({
  params: new URLSearchParams(query), area, load: () => ({ ok: true }), loadTraining: async () => ({ games: new Map([[saved.gameKey, saved]]) }), ...overrides,
});

test("a button's request is taken once, and only by its own page", async () => {
  const now = Date.now();
  const area = new MemoryArea({
    "open:a": { site: "chesscom", gameId: "1", at: now }, "open:b": { site: "lichess", gameId: "q7ZvsdUF", at: now },
    "open:old": { site: "chesscom", gameId: "3", at: now - 7_200_000 }, activeGame: game("99"), recentGames: recent(1),
  });
  assert.equal((await startup("open=a", area)).request.gameId, "1");
  assert.deepEqual(Object.keys(area.data).sort(), ["open:b", "recentGames"], "another tab's request stays; stale ones and the pre-4.0 key go");
  assert.equal((await startup("open=b", area)).request.gameId, "q7ZvsdUF");
  assert.deepEqual(await startup("open=a", area), { status: "none", source: "button" });
});

test("a damaged or missing request opens the start panel", async () => {
  const area = new MemoryArea({ "open:a": { at: Date.now() }, "open:b": "junk" });
  assert.equal(await takeOpenRequest(area, "a"), null);
  assert.equal(await takeOpenRequest(area, "b"), null);
  assert.equal(await takeOpenRequest({ get: async () => { throw new Error("no storage"); } }, "a"), null);
});

test("a plain visit never starts a review by itself", async () => {
  const area = new MemoryArea({ activeGame: game("99"), recentGames: recent(3) });
  assert.deepEqual(await startup("", area, { load: () => assert.fail("nothing to load") }), { status: "none", source: null });
});

test("a reload brings back the game this tab had", async () => {
  const area = new MemoryArea({ recentGames: recent(3) });
  const loaded = [];
  const load = ({ gameId }) => { loaded.push(gameId); return { ok: true }; };
  assert.deepEqual(await startup("recent=2", area, { load }), { status: "loaded", source: "recent" });
  assert.deepEqual(loaded, ["2"]);
  assert.equal((await startup("recent=77", area)).status, "none");
  assert.equal((await startup("recent=2", new MemoryArea({ recentGames: "junk" }))).status, "none");
});

test("a Practice link opens its own game or says why not, never another game", async () => {
  const area = new MemoryArea({ recentGames: recent(3) });
  const loaded = [];
  assert.deepEqual(await startup("game=chesscom:5", area, { load: (payload) => { loaded.push(payload); return { ok: true }; } }), { status: "loaded", source: "practice" });
  assert.equal(loaded[0].playedColor, "b");
  assert.equal(loaded[0].colorConfirmed, true);
  assert.deepEqual(await startup("game=gone", area), { status: "none", source: "practice", missingGame: true });
  assert.match((await startup("game=chesscom:5", area, { load: () => ({ ok: false, error: "bad" }) })).error, /^Couldn't open that saved practice game\. bad/);
  assert.match((await startup("game=chesscom:5", area, { load: () => { throw new Error("boom"); } })).error, /boom/);
  assert.match((await startup("game=chesscom:5", area, { loadTraining: async () => { throw new Error("locked"); } })).error, /^Couldn't read saved practice games\. locked/);
});

test("recordedRating ignores non-primitive rating values such as { toString: 0 }", () => {
  assert.deepEqual(recordedRating({ toString: 0 }, "1520"), { rating: 1520, ratingSource: "PGN Elo tag" });
  assert.deepEqual(recordedRating({ toString: 0 }, { toString: 0 }), { rating: null, ratingSource: "" });
  assert.deepEqual(recordedRating(1600, "1520"), { rating: 1600, ratingSource: "Chess.com game record" });
});

// Final review N7: awaiting rememberRecentGame delayed starting analysis when storage was slow.
