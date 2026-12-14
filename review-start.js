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
  const res = load(payload);
  if (res.ok) {
    await rememberRecentGame(area, payload);
    return { status: "loaded" };
  }
  await Promise.resolve(area.remove("activeGame")).catch(() => {});
  return { status: "failed", error: `Couldn't open the game from Chess.com. ${res.error}` };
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
