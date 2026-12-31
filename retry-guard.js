// What a move the player can still retry may say. Until it is solved, or the player asks for the answer, the text says
// what the played move allowed, or that there was something better, and never names the better move.
import { describeConsequence, describeFact, missedMatters } from "./coach-reasons.js";
import { PIECE_NAME, tacticName, tacticSentence } from "./motifs.js";
import { TRAINABLE_GRADES } from "./review-guide.js";
import { moverMateDistance } from "./tactics.js";

const SIDE = { w: "White", b: "Black" };

export const CHECKMATE_HERE = "There was a checkmate here.";
export const FORCED_MATE_HERE = "There was a forced checkmate here.";
export const MATERIAL_HERE = "There was a way to win material here.";
export const BETTER_HERE = "There was a stronger move here.";

/**
 * Whether the better move stays hidden: the player's own error, still unsolved. Nothing is hidden for the opponent's
 * errors, or in a game where nobody knows which side the reader played.
 */
export function hidesAnswer({ key, moverIsPlayer = false, sideKnown = false, shown = false }) {
  return sideKnown && moverIsPlayer && !shown && TRAINABLE_GRADES.has(key);
}

const squaresOf = (uci) => [uci?.slice(0, 2), uci?.slice(2, 4)].filter((square) => /^[a-h][1-8]$/.test(square ?? ""));

/**
 * Whether `text` gives a move away: it holds the move's SAN, or one of its squares. `known` lists the UCI moves the
 * reader already sees, whose squares say nothing new.
 */
export function givesAway(text, { uci = "", san = "" } = {}, known = []) {
  const seen = new Set(known.flatMap(squaresOf));
  if (squaresOf(uci).some((square) => !seen.has(square) && text.includes(square))) return true;
  const name = (san ?? "").replace(/[+#]+$/, "");
  return Boolean(name) && text.split(/[\s,;:()]+/).some((word) => word.replace(/[.+#!?]+$/, "") === name);
}

/** The first wording that doesn't give the move away; `last` is always safe. */
function firstSafe(wordings, last, best, known) {
  return wordings.find((text) => text && !givesAway(text, best, known)) ?? last;
}

/** "a knight fork", "checkmate": the tactic's name with its article. */
function named(tactic) {
  if (tactic.kind === "checkmate") return "checkmate";
  const name = tacticName(tactic);
  return `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
}

/**
 * The explanation of a retryable error without its answer. It reads the same verified evidence as the coach card:
 * `review` is the reviewed move, `move` the game move, `bestEval` the evaluation before it, and `replySan` the
 * opponent's best reply, if known.
 */
export function guardedInsight({ move, review, playedEval = review.playedEval, bestEval = null, replySan = "" }) {
  const { san, color } = move;
  const opponent = SIDE[color === "w" ? "b" : "w"];
  const best = { uci: review.bestMoveUci, san: review.bestSan };
  const known = [move.uci];
  const { allowed, missed } = review.tactics ?? {};
  const { consequence, better, fact } = review.reasons ?? {};
  const mateNow = moverMateDistance(playedEval, color);
  const mateBefore = moverMateDistance(bestEval, color);
  let missedMate = "";
  if (review.missedMate?.drill) missedMate = review.missedMate.available === 1 ? CHECKMATE_HERE : FORCED_MATE_HERE;
  else if (mateBefore > 0 && !(mateNow > 0)) missedMate = FORCED_MATE_HERE;

  if (mateNow < 0 && !(mateBefore < 0)) {
    const short = mateNow === -1 ? `${san} lets ${opponent} checkmate on the next move.`
      : `${san} lets ${opponent} force checkmate in ${-mateNow}.`;
    const full = replySan && mateNow !== -1 ? `${short.slice(0, -1)}, starting with ${replySan}.` : short;
    const text = firstSafe([full], short, best, known);
    return missedMate ? `${missedMate} ${text}` : text;
  }
  if (missedMate) return missedMate;
  if (allowed) {
    const free = allowed.kind === "free capture";
    const sentence = tacticSentence(allowed, { your: true });
    const lead = allowed.lead?.length ? `after ${allowed.lead.join(" ")}, ` : "";
    return firstSafe([free ? sentence : `${opponent} has ${named(allowed)}: ${lead}${sentence}`],
      free ? `${opponent} can take your undefended ${PIECE_NAME[allowed.targets[0].piece]}.` : `${san} allows ${named(allowed)}.`,
      best, known);
  }
  if (missedMatters(review.reasons ?? {})) return MATERIAL_HERE;
  if (consequence) {
    const wording = (detail) => describeConsequence(consequence, { san, color, detail })?.text;
    return firstSafe([wording(true), wording(false)], BETTER_HERE, best, known);
  }
  if (missed) return missed.mates ? FORCED_MATE_HERE : MATERIAL_HERE;
  if (better?.kind === "gain") return MATERIAL_HERE;
  // A side detail is never the cause of a blunder, so it isn't offered as one.
  if (fact && !review.reasons.blunder) {
    const wording = (detail) => describeFact(fact, { san, color, detail })?.text;
    return firstSafe([wording(true), wording(false)], BETTER_HERE, best, known);
  }
  if (review.classification?.key === "miss") return `There was a chance to punish ${opponent}'s last move here.`;
  return BETTER_HERE;
}
