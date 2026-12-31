// The review page's start-up and recovery paths, moved out of review.js so they can be tested without a DOM.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_REVIEW_DEPTH, MAX_REMEMBERED_PGN, loadRecentGame, openActiveGame, openStartupGame, pastedGame, practiceSaveNotice, recordedRating, rememberRecentGame,
  rememberReviewSummary, reviewDepthFrom, stoppedReviewCard,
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

test("a Chess.com game that loads is reviewed and put first in the recent list", async () => {
  const area = new MemoryArea({ activeGame: game("99"), recentGames: recent(15) });
  const loaded = [];
  const result = await openActiveGame({ area, load: (payload) => { loaded.push(payload.gameId); return { ok: true }; } });
  assert.deepEqual(result, { status: "loaded" });
  assert.deepEqual(loaded, ["99"]);
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), ["99", ...recent(14).map((g) => g.gameId)]);
  assert.equal(area.data.activeGame.gameId, "99");
});

test("a Chess.com game that can't be read is reported once, cleared, and kept out of the recent list", async () => {
  const area = new MemoryArea({ activeGame: game("99", "1. e5 *"), recentGames: recent(15) });
  const result = await openActiveGame({ area, load: () => ({ ok: false, error: "Could not parse PGN: Invalid move in PGN: e5" }) });
  assert.deepEqual(result, {
    status: "failed", error: "Couldn't open the game from Chess.com. Could not parse PGN: Invalid move in PGN: e5",
  });
  assert.equal("activeGame" in area.data, false);
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), recent(15).map((g) => g.gameId));
});

test("with no stored game, or outside the extension, the page starts empty", async () => {
  assert.deepEqual(await openActiveGame({ area: new MemoryArea(), load: () => assert.fail("nothing to load") }), { status: "none" });
  const broken = { get: async () => { throw new Error("no storage"); } };
  assert.deepEqual(await openActiveGame({ area: broken, load: () => assert.fail("nothing to load") }), { status: "none" });
});

test("rememberRecentGame keeps going when storage fails", async () => {
  const area = new MemoryArea({ recentGames: "junk" });
  await rememberRecentGame(area, game("7"));
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), ["7"]);
  const failing = { get: async () => ({}), set: async () => { throw new Error("quota"); } };
  await rememberRecentGame(failing, game("8"));
});

test("a recent game that loads starts the review; one that can't shows its error in the dialog", () => {
  const calls = [];
  const hooks = { onLoaded: () => calls.push("review"), showError: (text) => calls.push(`error: ${text}`) };
  loadRecentGame(game("1"), { load: () => ({ ok: true }), ...hooks });
  loadRecentGame(game("2", "1. e5 *"), { load: () => ({ ok: false, error: "Could not parse PGN: Invalid move in PGN: e5" }), ...hooks });
  assert.deepEqual(calls, ["review", "error: Could not parse PGN: Invalid move in PGN: e5"]);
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
test("a Practice deep link that fails to parse shows its error and does not open the active game", async () => {
  const legacyRecord = {
    gameId: "legacy",
    pgn: "1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. Nf3 Nf6 6. Ng1 Ng8 7. Nf3 Nf6 8. Ng1 Ng8 9. e4 *",
    color: "w",
    timeClass: "blitz",
  };
  const trainingArea = new MemoryArea();
  const activeArea = new MemoryArea({ activeGame: game("active", "1. d4 d5 *") });
  const loaded = [];
  const load = (payload) => {
    loaded.push(payload.pgn);
    return payload.pgn.includes("Nf3")
      ? { ok: false, error: "Could not parse PGN: This PGN continues after the game was drawn by fivefold repetition after 8... Ng8." }
      : { ok: true };
  };
  const result = await openStartupGame({
    requestedGame: "legacy",
    trainingArea,
    loadTraining: async () => ({ games: new Map([["legacy", legacyRecord]]) }),
    activeArea,
    load,
  });
  assert.equal(result.status, "failed");
  assert.equal(result.source, "practice");
  assert.match(result.error, /fivefold repetition/);
  assert.deepEqual(loaded, [legacyRecord.pgn]);
  assert.equal(activeArea.data.activeGame.gameId, "active");
});

test("a missing Practice deep link still falls back to the active game with a missing notice", async () => {
  const activeArea = new MemoryArea({ activeGame: game("active", "1. d4 d5 *") });
  const loaded = [];
  const result = await openStartupGame({
    requestedGame: "gone",
    trainingArea: new MemoryArea(),
    loadTraining: async () => ({ games: new Map() }),
    activeArea,
    load: (payload) => { loaded.push(payload.gameId); return { ok: true }; },
  });
  assert.deepEqual(result, { status: "loaded", source: "active", missingGame: true });
  assert.deepEqual(loaded, ["active"]);
});

test("a Practice deep link whose storage read fails surfaces the error instead of opening the active game", async () => {
  const activeArea = new MemoryArea({ activeGame: game("active", "1. d4 d5 *") });
  const loaded = [];
  const result = await openStartupGame({
    requestedGame: "saved",
    trainingArea: new MemoryArea(),
    loadTraining: async () => { throw new Error("storage offline"); },
    activeArea,
    load: (payload) => { loaded.push(payload.gameId); return { ok: true }; },
  });
  assert.equal(result.status, "failed");
  assert.equal(result.source, "practice");
  assert.equal(result.missingGame, false);
  assert.match(result.error, /storage offline/);
  assert.deepEqual(loaded, []);
});

// Final review N5: an unexpected loader exception escaped startup recovery and a non-primitive rating threw.
test("an unexpected exception from the loader is caught and turned into a visible startup failure", async () => {
  const activeArea = new MemoryArea({ activeGame: game("99") });
  const result = await openActiveGame({
    area: activeArea,
    load: () => { throw new TypeError("Cannot convert object to primitive value"); },
  });
  assert.equal(result.status, "failed");
  assert.match(result.error, /Cannot convert object to primitive value/);
  assert.equal("activeGame" in activeArea.data, false);
});

test("recordedRating ignores non-primitive rating values such as { toString: 0 }", () => {
  assert.deepEqual(recordedRating({ toString: 0 }, "1520"), { rating: 1520, ratingSource: "PGN Elo tag" });
  assert.deepEqual(recordedRating({ toString: 0 }, { toString: 0 }), { rating: null, ratingSource: "" });
  assert.deepEqual(recordedRating(1600, "1520"), { rating: 1600, ratingSource: "Chess.com game record" });
});

// Final review N7: awaiting rememberRecentGame delayed starting analysis when storage was slow.
test("a slow recentGames write does not delay returning loaded from openActiveGame", async () => {
  let releaseWrite;
  const base = new MemoryArea({ activeGame: game("99") });
  const area = {
    get: (keys) => base.get(keys),
    remove: (keys) => base.remove(keys),
    set: (entries) => new Promise((resolve) => { releaseWrite = () => base.set(entries).then(resolve); }),
  };
  const result = await Promise.race([
    openActiveGame({ area, load: () => ({ ok: true }) }),
    new Promise((_, reject) => setTimeout(() => reject(new Error("openActiveGame waited for recentGames write")), 50)),
  ]);
  assert.deepEqual(result, { status: "loaded" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(releaseWrite);
  await releaseWrite();
});

/** Storage that answers after a moment, so two tabs' read-modify-writes overlap unless something holds them apart. */
class SlowArea extends MemoryArea {
  async get(keys) {
    const value = await super.get(keys);
    await new Promise((resolve) => setTimeout(resolve, 2));
    return value;
  }

  async set(entries) {
    await new Promise((resolve) => setTimeout(resolve, 2));
    await super.set(entries);
  }
}

test("two tabs that finish at once both keep their recent game", async () => {
  const area = new SlowArea();
  await Promise.all([rememberRecentGame(area, game("111")), rememberRecentGame(area, game("222"))]);
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId).sort(), ["111", "222"]);
});

test("two tabs that finish at once both keep their entry in the reviewed-games index", async () => {
  const area = new SlowArea({ gamesReviewIndex: { 100: { reviewedAt: 1 } } });
  const indexes = await Promise.all([
    rememberReviewSummary(area, "111", { reviewedAt: 2 }), rememberReviewSummary(area, "222", { reviewedAt: 3 }),
  ]);
  assert.deepEqual(Object.keys(area.data.gamesReviewIndex).sort(), ["100", "111", "222"]);
  assert.deepEqual(indexes.at(-1), area.data.gamesReviewIndex);
  // A stored value that isn't an index is replaced, not spread.
  const junk = new MemoryArea({ gamesReviewIndex: "junk" });
  assert.deepEqual(await rememberReviewSummary(junk, "5", { reviewedAt: 1 }), { 5: { reviewedAt: 1 } });
});

test("a pasted game joins the recent list once, with the names it had on the page", async () => {
  const area = new MemoryArea({ recentGames: recent(2) });
  const paste = (time) => pastedGame({ gameId: `manual-${time}`, pgn: "1. e4 e5 *", playedColor: "b", colorConfirmed: true, timeClass: "Custom PGN" },
    { key: "pgn:abc", white: "Alice", black: "Bob" });
  await rememberRecentGame(area, paste(1));
  await rememberRecentGame(area, paste(2));
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), ["pasted:pgn:abc", "1", "2"]);
  const [first] = area.data.recentGames;
  assert.deepEqual([first.white.username, first.black.username, first.playedColor, first.colorConfirmed], ["Alice", "Bob", "b", true]);
});

test("a pasted text too big for the list's share of storage isn't remembered", async () => {
  const area = new MemoryArea({ recentGames: recent(1) });
  await rememberRecentGame(area, pastedGame({ pgn: `1. e4 {${"a".repeat(MAX_REMEMBERED_PGN)}} *` }, { key: "pgn:big", white: "A", black: "B" }));
  assert.deepEqual(area.data.recentGames.map((g) => g.gameId), ["1"]);
});

test("the saved depth is used only when the picker offers it", () => {
  assert.equal(reviewDepthFrom(12), 12);
  assert.equal(reviewDepthFrom("20"), 20);
  for (const other of [undefined, null, 13, 99, "deep", {}]) assert.equal(reviewDepthFrom(other), DEFAULT_REVIEW_DEPTH);
});
