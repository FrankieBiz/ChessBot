// What a finished review leaves behind: the game's summary and puzzles for Practice, and its line in the games list.
// The review page and the batch queue both save here. No DOM access; the storage area is passed in.
import { displayTagText, effectiveGameResult } from "./analysis.js";
import { localDate, puzzlesFromDecisions } from "./deck.js";
import { ACCURACY_MODEL_VERSION, computeGameAccuracy } from "./engine.js";
import { siteOfGame } from "./game-sites.js";
import { findBookMoves } from "./opening-book.js";
import { pruneReviewIndex, reviewSummary } from "./player-games.js";
import { gameKeyFor, loadTraining, saveReview, withPracticeLock } from "./training-store.js";
import { gameAccuracy, gameDate, summarizeGame, userDecisions, userResult } from "./weakness.js";

/** Review summaries by site game ID, for the games list. */
export const REVIEW_INDEX_KEY = "gamesReviewIndex";

function openingFromHeaders(headers) {
  if (!headers) return "";
  if (headers.Opening) return headers.Opening;
  if (headers.ECOUrl) {
    const slug = headers.ECOUrl.split("/openings/")[1];
    if (slug) {
      try {
        return decodeURIComponent(slug)
          .replace(/-/g, " ")
          .replace(/\b\d+\.\.\.?\S*/g, "")
          .replace(/\s+/g, " ")
          .trim();
      } catch {
        // A malformed opening URL can appear in an imported PGN.
      }
    }
  }
  return headers.ECO ? `ECO ${headers.ECO}` : "";
}

/** The names, result and opening a game goes by, from its payload, PGN headers and moves. */
export function describeGame({ payload = {}, headers = {}, positions }) {
  const bookMoves = findBookMoves(positions);
  return {
    whiteName: displayTagText(payload.white?.username || headers.White, "White"),
    blackName: displayTagText(payload.black?.username || headers.Black, "Black"),
    result: effectiveGameResult(headers, positions),
    bookMoves,
    opening: displayTagText(openingFromHeaders(headers)) || bookMoves.findLast((match) => match?.name)?.name || "",
  };
}

/**
 * The player's decisions in a finished review and the game's summary, without its key. `review` holds
 * { positions, evals, initialRoots, moveReviews }; `meta` is the payload with the game's result, opening and names.
 */
export function practiceRecord({ review, meta, headers = {}, playedColor, depth, today = localDate() }) {
  const { positions, evals, initialRoots, moveReviews } = review;
  const source = { positions, evals, initialRoots, moveReviews, playedColor };
  const decisions = userDecisions(source);
  const summary = summarizeGame({
    gameKey: "",
    reviewedAt: 0,
    date: gameDate({ endTime: meta.endTime, headers }, today),
    color: playedColor,
    result: userResult(meta.result, playedColor, positions.at(-1)?.terminal),
    timeClass: meta.timeClass,
    opponent: (playedColor === "w" ? meta.black : meta.white)?.username ?? "",
    opening: meta.opening ?? "",
    depth,
    decisions,
    ...gameAccuracy(source),
    chesscomAccuracy: meta.accuracies ?? meta.chesscomAccuracy ?? null,
  });
  const { gameId = null, pgn, timeControl = null, endTime = null } = meta;
  return { decisions, game: { ...summary, gameId, pgn, timeControl, endTime } };
}

/**
 * True when the saved summary beats a new review at `depth`: same side, current accuracy scale, searched deeper.
 * An older accuracy scale is always replaced, even by a shallower review.
 */
export const deeperReviewSaved = (saved, { color, depth }) => Boolean(saved) && saved.color === color
  && saved.depth > depth && saved.accuracyVersion === ACCURACY_MODEL_VERSION;

/**
 * Save a finished review for Practice: the game's summary, and the player's Mistakes, Misses and Blunders as puzzles.
 * `review` is read before the first await, because the page reuses its arrays for the next run. `onSummary` gets the
 * new summary and the saved ones before anything is written. Resolves to the outcome: "saved", "kept" (a deeper
 * review is already there), "newer-data" (a newer ChessBot wrote the practice data) or "stale". Rejects when the
 * write fails.
 */
export async function savePracticeReview({
  area, review, meta, headers = {}, playedColor, depth,
  now = () => Date.now(), today = localDate(), isStale = () => false, onSummary = () => {},
}) {
  const { initialFen, history } = review.positions.at(-1).searchOptions;
  const record = practiceRecord({ review, meta, headers, playedColor, depth, today });

  const data = await loadTraining(area);
  if (isStale()) return "stale";
  if (!data.writable) return "newer-data";
  const gameKey = await gameKeyFor({ gameId: record.game.gameId, initialFen, history });
  if (isStale()) return "stale";
  const previous = data.games.get(gameKey);
  const game = {
    ...record.game,
    gameKey,
    reviewedAt: previous?.accuracyVersion === ACCURACY_MODEL_VERSION ? previous.reviewedAt : now(),
  };
  onSummary({ current: game, history: [...data.games.values()] });
  if (deeperReviewSaved(previous, { color: playedColor, depth })) return "kept";
  const { puzzles, removedIds } = puzzlesFromDecisions({
    gameKey, color: playedColor, opponent: (playedColor === "w" ? meta.black : meta.white)?.username ?? "",
    gameDate: game.date, decisions: record.decisions, today,
    existing: [...data.puzzles.values()].filter((puzzle) => puzzle.gameKey === gameKey),
  });
  await saveReview(area, { game, puzzles, removedIds });
  return "saved";
}

/** One side's game accuracy, from the same moves the scoreboard counts. */
function sideAccuracy({ positions, moveReviews }, color) {
  const moves = [];
  for (let ply = 1; ply < positions.length; ply++) {
    const review = moveReviews[ply];
    if (review && positions[ply].move?.color === color) moves.push({ winLoss: review.winLoss, book: review.book, forced: review.forced });
  }
  return computeGameAccuracy(moves);
}

/**
 * Remember a site game's accuracies and flagged moves, so the games list can show them. A pasted PGN has no row in
 * any list and is skipped. Resolves to the whole index, or null when nothing was written.
 */
export async function saveReviewIndex({ area, gameId, positions, moveReviews, depth, now = () => Date.now(), isStale = () => false }) {
  if (!siteOfGame(gameId)) return null;
  const review = { positions, moveReviews };
  const summary = reviewSummary({
    ...review, accuracy: { w: sideAccuracy(review, "w"), b: sideAccuracy(review, "b") }, depth, reviewedAt: now(),
  });
  // One shared record: a queued review and the open game's can finish together, and neither may drop the other's entry.
  return withPracticeLock(async () => {
    const stored = (await area.get(REVIEW_INDEX_KEY))?.[REVIEW_INDEX_KEY] ?? {};
    if (isStale()) return null;
    const index = pruneReviewIndex({ ...stored, [String(gameId)]: summary });
    await area.set({ [REVIEW_INDEX_KEY]: index });
    return index;
  });
}
