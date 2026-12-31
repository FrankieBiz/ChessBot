// The review page's start-up and recovery decisions, kept out of review.js so they can be tested without a DOM.
// Each takes the storage area and the page's own callbacks.
import { withRecentGame } from "./player-games.js";
import { TrainingTooLargeError } from "./training-store.js";

/** Add a game that loaded to the start panel's list. A storage failure only skips the update. */
export async function rememberRecentGame(area, payload) {
  try {
    const stored = await area.get("recentGames");
    await area.set({ recentGames: withRecentGame(stored.recentGames, payload) });
  } catch (error) {
    console.warn("ChessBot: could not update recent games", error);
  }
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
 * Take the request a button left for this page ("open:<id>") out of storage, and drop any that were never picked up.
 * `activeGame` is where versions before 4.0 kept the last game; nothing reads it any more.
 */
export async function takeOpenRequest(area, id, now = Date.now()) {
  try {
    const all = await area.get(null);
    const stale = Object.keys(all).filter((key) => key.startsWith(OPEN_PREFIX) && !(now - all[key]?.at < OPEN_MAX_AGE_MS));
    const key = `${OPEN_PREFIX}${id}`;
    await area.remove([...new Set([...stale, key, "activeGame"])]);
    const request = id && !stale.includes(key) ? all[key] : null;
    return request && typeof request === "object" && request.gameId ? request : null;
  } catch {
    // No storage: there is nothing to open.
    return null;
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
      record = (await loadTraining(area)).games.get(practice);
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
  const request = await takeOpenRequest(area, open);
  if (request) return { status: "find", source: "button", request };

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
