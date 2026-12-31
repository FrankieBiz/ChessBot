// Pure rules for retrying a reviewed decision.
import { evalMoveWinLoss } from "./engine.js";
import { moverMateDistance } from "./tactics.js";

/** An alternative solves an ordinary drill when it loses at most this many expected-score points. */
export const DRILL_ACCEPT_LOSS = 3;

/**
 * Judge one drill attempt.
 *
 * Verdicts: "best" (the engine move or any checkmate that matches it), "alternative" (another move
 * that meets the drill's standard), "game-move" (the move from the game), "rejected", or "unknown"
 * (no engine comparison is available for a move that needs one).
 *
 * A missed-mate drill accepts only a move that keeps a forced mate at least as short as the one
 * that was available. Every other drill accepts a move within DRILL_ACCEPT_LOSS expected-score points.
 */
export function judgeDrillAttempt({ attemptUci, gameUci, review, color, deliversMate = false, comparison = null }) {
  if (attemptUci === gameUci) return { verdict: "game-move" };
  if (attemptUci === review.bestMoveUci) return { verdict: "best" };
  if (deliversMate) return { verdict: "alternative", mate: 1, loss: 0 };
  if (!comparison?.root || !comparison?.played) return { verdict: "unknown" };

  const sign = color === "w" ? 1 : -1;
  // Judge on the graded Lichess curve when the comparison has evals; older stored puzzles keep winWhite.
  const loss = comparison.root.eval && comparison.played.eval
    ? evalMoveWinLoss(comparison.root.eval, comparison.played.eval, color)
    : Math.max(0, (comparison.root.winWhite - comparison.played.winWhite) * sign);
  const mate = moverMateDistance(comparison.played.eval, color);
  const target = review.missedMate?.drill ? review.missedMate.available : null;
  if (target) {
    return mate !== null && mate > 0 && mate <= target
      ? { verdict: "alternative", mate, loss }
      : { verdict: "rejected", reason: "needs-mate", mate, loss, target };
  }
  return loss <= DRILL_ACCEPT_LOSS
    ? { verdict: "alternative", mate, loss }
    : { verdict: "rejected", reason: "loses", mate, loss };
}

/** Prompt shown when a drill opens. `side` names who played the move when it isn't known to be the reader. */
export function drillPrompt({ playedSan, review, side = "" }) {
  const missed = review.missedMate?.drill ? review.missedMate : null;
  const played = side ? `In the game ${side} played` : "In the game you played";
  if (missed) {
    const goal = missed.available === 1 ? "a checkmate in 1" : `a forced mate in ${missed.available}`;
    return `${played} ${playedSan}, but there was ${goal}. Find it!`;
  }
  return `${played} ${playedSan} (${review.classification.label}). Drag a piece on the board to find a stronger move!`;
}

/**
 * Feedback for an unverified attempt, or for a wrong one when Stockfish's reply to it isn't known. With the reply,
 * describeWrongTry (retry-feedback.js) says what goes wrong instead.
 */
export function drillRejection({ attemptSan, judgement, review, side = "" }) {
  if (judgement.verdict === "unknown") {
    return `Couldn't check ${attemptSan} with Stockfish. Try another move.`;
  }
  if (judgement.reason === "needs-mate") {
    const goal = judgement.target === 1 ? "a mate in 1" : `a forced mate in ${judgement.target}`;
    const result = judgement.mate > 0 ? `${attemptSan} mates in ${judgement.mate}` : `${attemptSan} doesn't force mate`;
    return `${result}, but there is ${goal} here. Look at every check first!`;
  }
  if (judgement.reason === "loses") {
    return `${attemptSan} isn't the move: the position gets worse. Try again.`;
  }
  if (judgement.verdict === "game-move") {
    const game = `That's the ${attemptSan} ${side || "you"} played in the game.`;
    return review.missedMate?.drill ? `${game} It doesn't mate. Look at every check.` : `${game} There is a stronger move.`;
  }
  return `${attemptSan} isn't the best move here. Try again, or press Hint.`;
}

/** Feedback for a solved drill. */
export function drillSuccess({ attemptSan, judgement, review, deliversMate = false }) {
  if (deliversMate) return `Checkmate! ${attemptSan} ends the game.`;
  if (judgement.verdict === "best") return `Great find! ${attemptSan} is Stockfish's top move.`;
  return review.missedMate?.drill
    ? `Nice! ${attemptSan} also forces mate in ${judgement.mate} (Stockfish's line starts ${review.bestSan}).`
    : `Nice! ${attemptSan} is also strong (top engine move was ${review.bestSan}).`;
}

/** Hint text for the current drill, given the best move's origin square. */
export function drillHint({ review, fromSquare }) {
  const missed = review.missedMate?.drill ? review.missedMate : null;
  if (missed) {
    const goal = missed.available === 1 ? "There's a checkmate in 1." : `There's a forced mate in ${missed.available}.`;
    return `Hint: ${goal} It starts with the piece on ${fromSquare}.`;
  }
  return `Hint: Look closely at moving the piece on ${fromSquare}.`;
}
