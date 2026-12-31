// What Practice shows before there is a history: new mistakes to try while nothing is due, and an early look at the
// weakness report. Pure functions: no storage, clock or DOM access.
import { OUTCOMES, interleave, isDue } from "./deck.js";
import { REPORT_MIN_GAMES, THEMES } from "./weakness.js";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * Saved mistakes nobody has tried and that aren't due yet, the latest first and each day's costliest before the rest.
 * Trying them is unscheduled practice: the page records nothing, so tomorrow's review comes as planned.
 */
export function newMistakes(puzzles, today) {
  const fresh = puzzles.filter((puzzle) => !puzzle.schedule.mastered && !puzzle.schedule.attempts &&
    typeof puzzle.schedule.due === "string" && !isDue(puzzle, today));
  return interleave(fresh.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")) ||
    (b.winLoss ?? 0) - (a.winLoss ?? 0) || a.id.localeCompare(b.id)));
}

/** The heading over new mistakes, and the small line under it. `nextDue` is a date as the page writes it. */
export function newMistakesLead({ shown, total, nextDue }) {
  const what = shown < total ? `${shown} of your ${total} new mistakes` : total === 1 ? "your new mistake" : `your ${total} new mistakes`;
  return { title: `Practise ${what} now`, note: `Extra practice: your schedule stays the same. Next review due ${nextDue}.` };
}

/** One sentence or two after the set. `outcomes` holds each puzzle's first result by ID. */
export function newMistakesRecap(outcomes, { nextDue }) {
  const checked = [...outcomes.values()].filter((outcome) => outcome !== OUTCOMES.unverified);
  const found = checked.filter((outcome) => outcome === OUTCOMES.pass).length;
  return (checked.length ? `You found ${found} of ${checked.length} on the first try. ` : "") +
    `Your schedule hasn't changed: next review due ${nextDue}.`;
}

/** Whether an earned solve exists: XP, levels and momentum mean nothing before it. */
export const hasSolved = (progress) => (progress?.solves ?? 0) > 0;

/** Whether this player has practised at all, even when the puzzles they practised are gone. */
export const hasPractised = (puzzles, progress) => hasSolved(progress) || puzzles.some((puzzle) => puzzle.schedule.attempts > 0);

/** The mistake groups so far, most common first, while there are too few games for the report; otherwise null. */
export function earlyReport(summaries) {
  if (summaries.length >= REPORT_MIN_GAMES) return null;
  const mistakes = summaries.flatMap((game) => (game.mistakes ?? []).map(({ theme }) => ({ theme, gameKey: game.gameKey })));
  if (!mistakes.length) return null;
  const rows = THEMES.map(({ id, label }) => {
    const cases = mistakes.filter(({ theme }) => theme === id);
    return { id, label, count: cases.length, games: new Set(cases.map(({ gameKey }) => gameKey)).size };
  }).filter(({ count }) => count).sort((a, b) => b.count - a.count);
  return {
    note: `An early look at ${plural(summaries.length, "game")}. The full report needs ${REPORT_MIN_GAMES}, and these groups can change.`,
    rows,
  };
}
