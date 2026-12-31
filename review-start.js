// The review page's start-up and recovery decisions, kept out of review.js so they can be tested without a DOM.
// Each takes the storage area and the page's own callbacks.
import { pruneReviewIndex, withRecentGame } from "./player-games.js";
import { TrainingTooLargeError, withPracticeLock } from "./training-store.js";

export const REVIEW_INDEX_KEY = "gamesReviewIndex";
/** The list keeps whole PGNs, in storage that practice data shares. No single game comes near this. */
export const MAX_REMEMBERED_PGN = 100_000;

/**
 * Add a game that loaded to the Load PGN dialog's recent list. A storage failure only skips the update.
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

/** Add one finished review to the index the games lists read. Resolves to the index as stored; rejects when it can't. */
export function rememberReviewSummary(area, gameId, summary) {
  return withPracticeLock(async () => {
    const stored = (await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY];
    const index = pruneReviewIndex({ ...(stored && typeof stored === "object" ? stored : {}), [String(gameId)]: summary });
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
export function recordedRating(gameRating, pgnRating) {
  for (const [value, source] of [[gameRating, "Chess.com game record"], [pgnRating, "PGN Elo tag"]]) {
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

/**
 * Open the game the Chess.com button stored. `load(payload)` returns { ok, error }.
 * Returns { status: "none" }, { status: "loaded" }, or { status: "failed", error } with text for the Load PGN dialog.
 * A game that loads joins the recent list only now, so an unreadable one never pushes a good one out; an unreadable
 * one is cleared so the next visit starts clean instead of repeating the error.
 */
export async function openActiveGame({ area, load }) {
  let stored;
  try {
    stored = await area.get("activeGame");
  } catch {
    // Outside the extension there is no stored game.
    return { status: "none" };
  }
  const payload = stored?.activeGame;
  if (!payload?.pgn) return { status: "none" };
  const res = safeLoad(load, payload);
  if (res.ok) {
    void rememberRecentGame(area, payload);
    return { status: "loaded" };
  }
  await Promise.resolve(area.remove("activeGame")).catch(() => {});
  return { status: "failed", error: `Couldn't open the game from Chess.com. ${res.error}` };
}

/**
 * Decide which game opens when the review page boots: a `?game=<key>` Practice link first, then the active
 * Chess.com game. When a saved Practice record exists but fails to parse, return that failure directly instead of
 * silently opening and analysing an unrelated active game.
 */
export async function openStartupGame({ requestedGame, trainingArea, loadTraining, activeArea, load }) {
  let missingGame = false;
  if (requestedGame) {
    let record;
    try {
      record = (await loadTraining(trainingArea)).games.get(requestedGame);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        status: "failed",
        source: "practice",
        missingGame: false,
        error: `Couldn't read saved practice games. ${message}`,
      };
    }
    if (!record) {
      missingGame = true;
    } else {
      const res = safeLoad(load, {
        gameId: record.gameId,
        pgn: record.pgn,
        playedColor: record.color,
        colorConfirmed: true,
        timeClass: record.timeClass,
        timeControl: record.timeControl,
        endTime: record.endTime,
        accuracies: record.chesscomAccuracy ?? null,
      });
      if (res.ok) return { status: "loaded", source: "practice", missingGame: false };
      return {
        status: "failed",
        source: "practice",
        missingGame: false,
        error: `Couldn't open that saved practice game. ${res.error}`,
      };
    }
  }
  const opened = await openActiveGame({ area: activeArea, load });
  return { ...opened, source: "active", missingGame };
}

/** Load a game picked from the recent list: start its review, or show why it can't be read. */
export function loadRecentGame(game, { load, onLoaded, showError }) {
  const res = load(game);
  if (res.ok) onLoaded();
  else showError(res.error);
  return res;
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
