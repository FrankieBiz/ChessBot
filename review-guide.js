// Decisions the review page makes about what to show first and what to offer. Pure functions; review.js renders them.
import { evalToWinWhite, formatEval } from "./engine.js";

/** Errors worth retrying on the board: the grades that become practice puzzles. */
export const TRAINABLE_GRADES = new Set(["mistake", "miss", "blunder"]);
const ERROR_GRADES = new Set(["inaccuracy", "mistake", "miss", "blunder"]);
const STANDOUT_ORDER = ["brilliant", "great"];

/**
 * Where the review invites the player to start.
 * `entries` has one item per reviewed move: { ply, color, key, provisional, priority }.
 * `playedColor` is the identified player's side, or null for a PGN nobody owns (then both sides count and
 * the result names the side). While `analyzing`, the answer is "pending": a later quick pass can still change
 * the ranking, so nothing is offered that could move under a reader.
 * Returns { kind: "error" | "strong" | "start" | "pending", ply?, color? }.
 */
export function openingInvitation(entries, { playedColor = null, analyzing = false } = {}) {
  if (analyzing) return { kind: "pending" };
  const candidates = entries.filter((entry) => entry && !entry.provisional && (!playedColor || entry.color === playedColor));
  const errors = candidates.filter((entry) => TRAINABLE_GRADES.has(entry.key))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.ply - b.ply);
  if (errors.length) return { kind: "error", ply: errors[0].ply, color: errors[0].color };
  const strong = candidates.filter((entry) => STANDOUT_ORDER.includes(entry.key))
    .sort((a, b) => STANDOUT_ORDER.indexOf(a.key) - STANDOUT_ORDER.indexOf(b.key) || a.ply - b.ply);
  if (strong.length) return { kind: "strong", ply: strong[0].ply, color: strong[0].color };
  return { kind: "start" };
}

/**
 * The actions a selected move offers: at most one primary, the rest secondary.
 * A trainable error by the player leads with Retry and offers the reply beside it. Any other error leads with
 * the reply, or with the better move when there is no verified reply. Sound moves offer nothing: the next
 * move is the action.
 */
export function moveActions({ key, moverIsPlayer = false, hasReply = false, hasBetter = false }) {
  if (!ERROR_GRADES.has(key)) return { primary: null, secondary: [] };
  const views = [hasReply && "reply", hasBetter && "better"].filter(Boolean);
  if (moverIsPlayer && TRAINABLE_GRADES.has(key)) return { primary: "retry", secondary: views };
  return { primary: views[0] ?? null, secondary: views.slice(1) };
}

/**
 * How loudly a grade is inked when it is a bare glyph beside a move. Routine grades stay in neutral ink so the
 * moves that matter stand out; the rest keep their grade colour.
 */
export function gradeTone(key) {
  if (key === "brilliant" || key === "great") return "standout";
  if (key === "inaccuracy" || key === "mistake") return "caution";
  if (key === "miss" || key === "blunder") return "serious";
  return "routine";
}

const MINUS = "−";

/**
 * The evaluation scale beside the board. `whitePct` is White's share of the rail on the review's win-probability
 * curve; `label` is the signed score from White's side, with a true minus sign, or a dash before any evaluation.
 */
export function evalScale(evalData) {
  const value = evalData?.eval;
  if (!value || !Number.isFinite(value.value)) {
    return { known: false, whitePct: 50, label: "—", description: "Not evaluated yet" };
  }
  const whitePct = evalData.checkmate ? (value.value > 0 ? 100 : 0) : evalToWinWhite(value);
  const label = evalData.checkmate ? "#" : formatEval(value).replace(/^-/, MINUS);
  const description = evalData.checkmate
    ? `Checkmate, ${value.value > 0 ? "White" : "Black"} wins`
    : value.type === "mate"
      ? `${value.value > 0 ? "White" : "Black"} mates in ${Math.abs(value.value)}`
      : `${label} for White`;
  return { known: true, whitePct, label, description };
}

/** The first sentence of a coach explanation. Move numbers ("10. Ng5") and SAN never end a sentence. */
export function firstSentence(text) {
  const trimmed = String(text ?? "").trim();
  const end = /[.!?](?=\s+\S|$)/g;
  for (let match = end.exec(trimmed); match; match = end.exec(trimmed)) {
    const sentence = trimmed.slice(0, match.index + 1);
    if (!/(^|\s)\d+\.$/.test(sentence)) return sentence;
  }
  return trimmed;
}
