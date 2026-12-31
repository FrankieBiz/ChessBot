// Decisions the review page makes about what to show first and what to offer. Pure functions; review.js renders them.
import { evalToWinWhite, formatEval } from "./engine.js";

/** Errors worth retrying on the board: the grades that become practice puzzles. */
export const TRAINABLE_GRADES = new Set(["mistake", "miss", "blunder"]);
const ERROR_GRADES = new Set(["inaccuracy", "mistake", "miss", "blunder"]);
const STANDOUT_ORDER = ["brilliant", "great"];

// Expected-score bands, from the side that moved: at or above WON the game is winning, at or below LOST it is lost.
const WON = 70;
const LOST = 30;
const band = (score) => (score >= WON ? 2 : score <= LOST ? 0 : 1);
const swingOf = ({ before, after }) => (Number.isFinite(before) && Number.isFinite(after) ? before - after : 0);

/** An error that changed who was winning, not just by how much: a win thrown away, or a level game lost. */
export function isDecisive(entry) {
  return TRAINABLE_GRADES.has(entry?.key) && swingOf(entry) > 0 && band(entry.after) < band(entry.before);
}

/**
 * Where the review opens.
 * `entries` has one item per reviewed move: { ply, color, key, provisional, priority, before, after }, where
 * `before` and `after` are the mover's expected score (0 to 100) before and after the move.
 * `playedColor` is the identified player's side, or null for a PGN nobody owns (then both sides count and
 * the result names the side). `won` says that side won. While `analyzing`, some moves have no grade yet and the
 * answer is "pending". A grade that a deeper check may still change counts, and the answer is then `provisional`.
 *
 * The player's most important error comes first. Without one, the opponent's error that decided the game, then the
 * player's standout move, then the opponent's largest error.
 * Returns { kind: "error" | "decisive" | "strong" | "start" | "pending", ply?, color?, provisional?, won? }.
 */
export function openingInvitation(entries, { playedColor = null, analyzing = false, won = false } = {}) {
  if (analyzing) return { kind: "pending" };
  const all = entries.filter(Boolean);
  const own = all.filter((entry) => !playedColor || entry.color === playedColor);
  const pick = (kind, { ply, color, provisional }, extra = {}) => ({ kind, ply, color, ...(provisional ? { provisional: true } : {}), ...extra });

  const errors = own.filter((entry) => TRAINABLE_GRADES.has(entry.key))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.ply - b.ply);
  if (errors.length) return pick("error", errors[0]);

  const gifts = playedColor ? all.filter((entry) => entry.color !== playedColor && TRAINABLE_GRADES.has(entry.key)) : [];
  const largest = (list) => list.toSorted((a, b) => swingOf(b) - swingOf(a) || a.ply - b.ply)[0];
  // In a won game the last error that left the opponent lost is the one the player never gave back.
  const handedOver = won ? gifts.filter((entry) => isDecisive(entry) && band(entry.after) === 0).at(-1) : null;
  if (handedOver) return pick("decisive", handedOver, { won: true });
  const turned = largest(gifts.filter(isDecisive));
  if (turned) return pick("decisive", turned, { won: false });

  const strong = own.filter((entry) => STANDOUT_ORDER.includes(entry.key))
    .sort((a, b) => STANDOUT_ORDER.indexOf(a.key) - STANDOUT_ORDER.indexOf(b.key) || a.ply - b.ply);
  if (strong.length) return pick("strong", strong[0]);
  return gifts.length ? pick("decisive", largest(gifts), { won: false }) : { kind: "start" };
}

/** What the card calls the move the review opened on. `playedColor` is null when nobody's side is known. */
export function invitationHeadline({ kind, color, won }, playedColor = null) {
  const owner = playedColor && color === playedColor ? "Your" : `${color === "b" ? "Black" : "White"}'s`;
  if (kind === "error") return `${owner} turning point`;
  if (kind === "strong") return `${owner} best move`;
  if (kind === "decisive") return won ? "The move that decided the game" : `${owner} biggest mistake`;
  return "";
}

/** The invitation as one short line, for the footer and screen readers. `changed` says a deeper check replaced an earlier answer. */
export function invitationLine(invitation, move, playedColor = null, changed = false) {
  if (!invitation.ply) return "";
  if (invitation.kind === "decisive" && invitation.won) return `${move} decided the game`;
  return `${invitationHeadline(invitation, playedColor)}${changed ? " is now" : ":"} ${move}`;
}

/** How soon a move's deeper check should run: the moves that could be the turning point first. */
export function checkPriority(entry, playedColor = null) {
  if (!entry) return 0;
  const priority = Math.max(0, Math.min(100, entry.priority ?? 0));
  if (!playedColor || entry.color === playedColor) return priority + (TRAINABLE_GRADES.has(entry.key) ? 300 : 100);
  return priority + (isDecisive(entry) ? 200 : 0);
}

/**
 * What a new answer to "where does the review open?" does to the page.
 * `shown` is the move the page last opened or offered, `at` the move on the board. Once the reader has acted, or the
 * leading candidates have settled (`fixed`), nothing moves by itself: the answer becomes a quiet offer.
 * Returns "open", "offer" or "keep".
 */
export function invitationStep({ next, shown = null, at = 0, readerActed = false, fixed = false }) {
  if (!next?.ply || next.ply === shown) return "keep";
  if (!readerActed && !fixed) return "open";
  return next.ply === at ? "keep" : "offer";
}

/**
 * How far one side's game accuracy can be trusted: "none" (no moves), "reviewing" (some moves have no grade, so there
 * is no number to print), "stopped" (the review ended before it could grade them), "settling" (a deeper check may
 * still change it) or "final".
 */
export function accuracyState({ total = 0, graded = 0, pending = 0, analyzing = false } = {}) {
  if (!total) return "none";
  if (graded < total) return analyzing ? "reviewing" : "stopped";
  return pending > 0 && analyzing ? "settling" : "final";
}

/**
 * How far to scroll a list so its current row sits comfortably inside the visible box, not against its edge.
 * All values are viewport pixels. Zero when the row is already inside the middle part of the box.
 */
export function comfortScroll({ boxTop, boxBottom, itemTop, itemBottom, margin = 0.25 }) {
  const height = boxBottom - boxTop;
  const item = itemBottom - itemTop;
  if (!(height > 0) || !(item > 0)) return 0;
  const inset = Math.max(0, Math.min(height * margin, (height - item) / 2));
  if (itemTop < boxTop + inset) return itemTop - (boxTop + inset);
  if (itemBottom > boxBottom - inset) return itemBottom - (boxBottom - inset);
  return 0;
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
