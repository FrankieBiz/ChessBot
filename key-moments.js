// The guided walk through a review: which moves are key moments, where the reader is among them, and the recap at the
// end. Pure functions; review.js renders them.
import { TRAINABLE_GRADES, isDecisive } from "./review-guide.js";

/** More than this is a move list, not a walk. */
export const MAX_KEY_MOMENTS = 8;

const STANDOUT_WEIGHT = { brilliant: 40, great: 25 };

function weightOf(entry, playedColor) {
  const own = !playedColor || entry.color === playedColor;
  // Every error by the player belongs here, but the opponent's only when it changed who was winning.
  if (TRAINABLE_GRADES.has(entry.key)) {
    if (own) return entry.priority ?? 0;
    return isDecisive(entry) ? entry.before - entry.after : null;
  }
  const standout = STANDOUT_WEIGHT[entry.key];
  return standout ? standout * (own ? 1 : 0.5) : null;
}

/**
 * The moves worth stopping at, in game order: { ply, color, key }. `entries` are openingInvitation's. `lead`, the move
 * the review opens on, is always one of them.
 */
export function keyMoments(entries, { playedColor = null, lead = null, limit = MAX_KEY_MOMENTS } = {}) {
  return entries.filter(Boolean)
    .map((entry) => ({ entry, weight: entry.ply === lead ? Infinity : weightOf(entry, playedColor) }))
    .filter(({ weight }) => weight !== null)
    .sort((a, b) => (a.weight === b.weight ? a.entry.ply - b.entry.ply : b.weight - a.weight))
    .slice(0, limit)
    .map(({ entry: { ply, color, key } }) => ({ ply, color, key }))
    .sort((a, b) => a.ply - b.ply);
}

export const nextMoment = (moments, ply) => moments.find((moment) => moment.ply > ply) ?? null;
export const previousMoment = (moments, ply) => moments.findLast((moment) => moment.ply < ply) ?? null;

/** "2 of 6": how many key moments the reader has reached. Empty without any. */
export function walkProgress(moments, ply) {
  return moments.length ? `${moments.filter((moment) => moment.ply <= ply).length} of ${moments.length}` : "";
}

/**
 * The footer's main button. `graded` says every move has a grade, so no later key moment can still appear.
 * Returns { kind: "moment" | "wait" | "recap" | "start", label, ply?, disabled? }.
 */
export function walkButton({ moments, ply, graded, recap = false }) {
  if (recap) return { kind: "start", label: "Start from move 1" };
  const next = nextMoment(moments, ply);
  if (next) return { kind: "moment", label: "Next key moment", ply: next.ply };
  if (!graded) return { kind: "wait", label: "Next key moment", disabled: true };
  return { kind: "recap", label: "See the recap" };
}

/** Who won, in words, from the player's side when it is known. */
export function resultHeadline(result, playedColor = null) {
  if (result === "1/2-1/2") return playedColor ? "You drew" : "The game was drawn";
  const winner = result === "1-0" ? "w" : result === "0-1" ? "b" : null;
  if (!winner) return "End of the review";
  if (!playedColor) return `${winner === "w" ? "White" : "Black"} won`;
  return winner === playedColor ? "You won" : "You lost";
}

/** This game's practice puzzles: how many, and the first day one comes back. `due` is null once all are mastered. */
export function savedPuzzles(puzzles, gameKey) {
  const mine = [...puzzles].filter((puzzle) => puzzle.gameKey === gameKey);
  const dates = mine.filter((puzzle) => !puzzle.schedule.mastered).map((puzzle) => puzzle.schedule.due).sort();
  return { count: mine.length, due: dates[0] ?? null, together: dates.length === mine.length && new Set(dates).size <= 1 };
}

/** The recap's line about practice. `day` turns a YYYY-MM-DD date into words. Empty when nothing was saved. */
export function puzzleLine({ count = 0, due = null, together = true } = {}, { today, tomorrow, day = (date) => date } = {}) {
  if (!count) return "";
  const saved = `${count} ${count === 1 ? "mistake" : "mistakes"} saved as ${count === 1 ? "a puzzle" : "puzzles"}.`;
  if (!due) return `${saved} You have mastered ${count === 1 ? "it" : "them all"}.`;
  const who = count === 1 ? "It" : together ? "They" : "The first";
  const verb = who === "They" ? "come" : "comes";
  if (due <= today) return `${saved} ${who} ${who === "They" ? "are" : "is"} ready to practice now.`;
  return `${saved} ${who} ${verb} back ${due === tomorrow ? "tomorrow" : `on ${day(due)}`}.`;
}
