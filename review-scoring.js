// From Stockfish's raw results to a reviewed move: grade, reasons, tactics and the lines in readable notation.
// The review page and the batch queue both score here, so a game reads the same however it was reviewed.
// Pure functions: no DOM, storage or clock.
import { Chess } from "./vendor/chess.js/chess.js";
import { scoreDecision } from "./analysis.js";
import { coachEvidence } from "./coach-evidence.js";
import { explainError } from "./coach-reasons.js";
import { formatEval } from "./engine.js";
import { reviewTactics } from "./motifs.js";
import { bookForReview } from "./opening-book.js";
import { peerDecisionPrediction } from "./performance.js";

const EXPLAINED_GRADES = new Set(["inaccuracy", "mistake", "miss", "blunder"]);

export function parseUci(uci) {
  if (!uci || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length >= 5 ? uci[4].toLowerCase() : undefined,
  };
}

export function pvToSan(fen, pvUci, maxMoves = 6) {
  if (!fen || !Array.isArray(pvUci) || pvUci.length === 0) return "";
  const sim = new Chess(fen);
  const out = [];
  for (let i = 0; i < Math.min(pvUci.length, maxMoves); i++) {
    const parsed = parseUci(pvUci[i]);
    if (!parsed) break;
    try {
      const m = sim.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion || "q",
      });
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out.join(" ");
}

/**
 * One move's grade, reasons and lines from Stockfish's results, or null while the move has no comparison.
 * `review` holds { positions, bookMoves, comparisons, initialRoots, moveReviews }, each indexed by ply. Miss depends
 * on the opponent's previous loss, so a move is scored again when the review of the move before it changes.
 */
export function scoreMove({ positions, bookMoves, comparisons, initialRoots, moveReviews }, ply, { provisional = false } = {}) {
  const comparison = comparisons[ply];
  if (!comparison) return null;
  const before = positions[ply - 1];
  const pos = positions[ply];
  const prevOpponentWinLoss = moveReviews[ply - 1]?.winLoss ?? 0;
  const { root } = comparison;
  const review = scoreDecision(before, pos, comparison, prevOpponentWinLoss);
  const book = bookForReview(pos.terminal ? null : bookMoves[ply], review);
  return {
    ...review,
    provisional,
    book,
    peerDifficulty: peerDecisionPrediction(before, initialRoots[ply - 1], pos.move.color),
    coachReply: coachEvidence(pos, review),
    tactics: reviewTactics({
      fenEarlier: positions[ply - 2]?.fen, fenBefore: before.fen, fenAfter: pos.fen, playedUci: pos.move.uci, grade: review.classification.key,
      playedPv: review.playedPv, bestPv: root.pv,
    }),
    reasons: EXPLAINED_GRADES.has(review.classification.key) ? explainError({
      fenEarlier: positions[ply - 2]?.fen, fenBefore: before.fen, fenAfter: pos.fen,
      previousUci: before.move?.uci, previousCaptured: before.move?.captured, playedUci: pos.move.uci,
      playedPv: review.playedPv, bestPv: root.pv, color: pos.move.color, phase: before.phase, winLoss: review.winLoss,
    }) : null,
    bestSan: pvToSan(before.fen, root.pv, 1),
    pvSan: pvToSan(before.fen, root.pv),
    pvEvalStr: formatEval(root.eval),
    secondPvSan: pvToSan(before.fen, root.secondPv, 5),
    secondEvalStr: root.secondEval ? formatEval(root.secondEval) : "",
    playedPvSan: pvToSan(before.fen, review.playedPv),
  };
}

/** Every move of a finished review, scored in order. Index 0 is null, like the page's own list. */
export function scoreGame({ positions, bookMoves, comparisons, initialRoots }) {
  const moveReviews = new Array(positions.length).fill(null);
  for (let ply = 1; ply < positions.length; ply++) {
    moveReviews[ply] = scoreMove({ positions, bookMoves, comparisons, initialRoots, moveReviews }, ply);
  }
  return moveReviews;
}
