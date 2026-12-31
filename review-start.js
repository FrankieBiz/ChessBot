// The review page's start-up and recovery decisions, kept out of review.js so they can be tested without a DOM.
// Each takes the storage area and the page's own callbacks.
import { pruneReviewIndex, withRecentGame } from "./player-games.js";
import { TrainingTooLargeError, movedGame, withPracticeLock } from "./training-store.js";

export const REVIEW_INDEX_KEY = "gamesReviewIndex";
/** The list keeps whole PGNs, in storage that practice data shares. No single game comes near this. */
export const MAX_REMEMBERED_PGN = 100_000;

/**
 * Add a game that loaded to the start panel's list. A storage failure only skips the update.
 * The lock keeps another tab from writing the list between this tab's read and its write.
 */
export async function rememberRecentGame(area, payload) {
  if (payload.pgn?.length > MAX_REMEMBERED_PGN) return;
  try {
    await withPracticeLock(async () => {
      const stored = await area.get("recentGames");
      await area.set({ recentGames: withRecentGame(stored.recentGames, payload) });
    });
  } catch (error) {
    console.warn("ChessBot: could not update recent games", error);
  }
}

/**
 * A pasted game as the recent list keeps it. `key` is its identity (gameKeyFor), so pasting it again doesn't list it
 * twice; the prefix keeps it from being taken for a game opened from its site.
 */
export function pastedGame(payload, { key, white, black }) {
  return { ...payload, gameId: `pasted:${key}`, white: { username: white }, black: { username: black } };
}

/**
 * Add one finished review to the index the games lists read. With `onlyNew`, a game already listed keeps its entry.
 * Resolves to the index as stored; rejects when it can't.
 */
export function rememberReviewSummary(area, gameId, summary, { isStale = () => false, onlyNew = false } = {}) {
  return withPracticeLock(async () => {
    const stored = (await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY];
    if (isStale()) return null;
    const listed = stored && typeof stored === "object" ? stored : {};
    if (onlyNew && listed[String(gameId)]) return listed;
    const index = pruneReviewIndex({ ...listed, [String(gameId)]: summary });
    await area.set({ [REVIEW_INDEX_KEY]: index });
    return index;
  });
}

export const REVIEW_DEPTH_KEY = "reviewDepth";
export const DEFAULT_REVIEW_DEPTH = 16;
const REVIEW_DEPTHS = [12, 14, 16, 18, 20];

/** The saved depth choice, or the default when nothing usable is saved. */
export function reviewDepthFrom(stored) {
  const depth = typeof stored === "number" || typeof stored === "string" ? Number(stored) : NaN;
  return REVIEW_DEPTHS.includes(depth) ? depth : DEFAULT_REVIEW_DEPTH;
}

/** Pick the first valid positive integer rating from primitive inputs (ignoring malformed objects). */
export function recordedRating(gameRating, pgnRating, siteLabel = "Chess.com") {
  for (const [value, source] of [[gameRating, `${siteLabel} game record`], [pgnRating, "PGN Elo tag"]]) {
    if (typeof value !== "number" && typeof value !== "string") continue;
    const rating = Number(value);
    if (Number.isSafeInteger(rating) && rating > 0) return { rating, ratingSource: source };
  }
  return { rating: null, ratingSource: "" };
}

function safeLoad(load, payload) {
  try {
    return load(payload);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const OPEN_PREFIX = "open:";
const OPEN_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * Read the request a button left for this page ("open:<id>"), and drop any that were never picked up. The request stays
 * until its search ends (see endOpenRequest), so reloading a page that is still waiting for a game goes on waiting.
 * `activeGame` is where versions before 4.0 kept the last game; nothing reads it any more.
 */
export async function readOpenRequest(area, id, now = Date.now()) {
  try {
    const all = await area.get(null);
    const stale = Object.keys(all).filter((key) => key.startsWith(OPEN_PREFIX) && !(now - all[key]?.at < OPEN_MAX_AGE_MS));
    const key = `${OPEN_PREFIX}${id}`;
    await area.remove([...stale, "activeGame"]);
    const request = id && !stale.includes(key) ? all[key] : null;
    return request && typeof request === "object" && request.gameId ? request : null;
  } catch {
    // No storage: there is nothing to open.
    return null;
  }
}

/** Forget a request once its game is open, or its search has failed or been cancelled. */
export async function endOpenRequest(area, id) {
  try {
    await area.remove(`${OPEN_PREFIX}${id}`);
  } catch {
    // It expires by itself.
  }
}

/**
 * Decide what the review page opens with, from its address:
 * `?game=<key>` a saved Practice game, `?open=<id>` a game a button asked for, `?recent=<gameId>` the game this tab
 * had before a reload. Returns { status: "loaded", source }, { status: "find", request }, { status: "failed", error }
 * or { status: "none" }, with `missingGame` when a Practice link's game is gone. `load(payload)` returns { ok, error }.
 */
export async function openStartupGame({ params, area, loadTraining, load }) {
  const practice = params.get("game");
  if (practice) {
    let record;
    try {
      const { games } = await loadTraining(area);
      // A pasted game moves to its site's key at its next review, and older links still have the first one.
      record = games.get(practice) ?? movedGame(games.values(), practice);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { status: "failed", source: "practice", error: `Couldn't read saved practice games. ${message}` };
    }
    // A saved game that can't be read says so. Opening another game instead would look like the wrong one.
    if (!record) return { status: "none", source: "practice", missingGame: true };
    const result = safeLoad(load, {
      gameId: record.gameId,
      pgn: record.pgn,
      playedColor: record.color,
      colorConfirmed: true,
      timeClass: record.timeClass,
      timeControl: record.timeControl,
      endTime: record.endTime,
      accuracies: record.chesscomAccuracy ?? null,
    });
    return result.ok ? { status: "loaded", source: "practice" }
      : { status: "failed", source: "practice", error: `Couldn't open that saved practice game. ${result.error}` };
  }

  const open = params.get("open");
  const request = await readOpenRequest(area, open);
  if (request) return { status: "find", source: "button", request, id: open };

  const recent = params.get("recent");
  if (recent) {
    let game;
    try {
      const { recentGames } = await area.get("recentGames");
      game = (Array.isArray(recentGames) ? recentGames : []).find((entry) => String(entry?.gameId) === recent);
    } catch {
      game = null;
    }
    if (game) {
      const result = safeLoad(load, game);
      if (result.ok) return { status: "loaded", source: "recent" };
    }
  }
  return { status: "none", source: open ? "button" : null };
}

/** The notice after a practice save fails. */
export function practiceSaveNotice(error) {
  return error instanceof TrainingTooLargeError ? error.message : "Couldn't save practice puzzles from this game.";
}

/** The move card after Stockfish stopped a review, with Try again beside the reason; null when it doesn't apply. */
export function stoppedReviewCard({ engineError, isAnalyzing, start }) {
  if (!engineError || isAnalyzing) return null;
  return {
    headline: "The review stopped",
    subline: `Stockfish couldn't finish this game: ${engineError}`,
    actions: [{ kind: "reanalyze", label: "Try again", primary: true }, start],
  };
}
