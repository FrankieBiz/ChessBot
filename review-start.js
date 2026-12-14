// The review page's start-up and recovery decisions, kept out of review.js so they can be tested without a DOM.
// Each takes the storage area and the page's own callbacks.
import { withRecentGame } from "./player-games.js";
import { TrainingTooLargeError } from "./training-store.js";

/** Add a game that loaded to the Load PGN dialog's recent list. A storage failure only skips the update. */
export async function rememberRecentGame(area, payload) {
  try {
    const stored = await area.get("recentGames");
    await area.set({ recentGames: withRecentGame(stored.recentGames, payload) });
  } catch (error) {
    console.warn("ChessBot: could not update recent games", error);
  }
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
