// "What keeps happening" across a set of reviewed games, and the words the page shows while they are reviewed.
// Pure functions: no DOM, storage or clock.
import { flaggedMoveText } from "./player-games.js";
import { ROW_MIN_CASES, THEMES } from "./weakness.js";

/** A mistake keeps happening when it comes up at least ROW_MIN_CASES times, in at least this many games. */
export const RECURRING_MIN_GAMES = 2;
export const MAX_RECURRING = 3;
export const MAX_EXAMPLES = 3;
// Mistakes without a tactic, material or king-safety reason: a count, not something to practise on its own.
const UNNAMED = "positional";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Up to three cases, the costliest first, from different games while there are any. */
function pickExamples(cases) {
  const byCost = cases.toSorted((a, b) => (b.winLoss ?? -1) - (a.winLoss ?? -1));
  const seen = new Set();
  const fresh = byCost.filter(({ game }) => !seen.has(game) && seen.add(game));
  const rest = byCost.filter((entry) => !fresh.includes(entry));
  return [...fresh, ...rest].slice(0, MAX_EXAMPLES);
}

/**
 * Count the player's Mistakes, Misses and Blunders by type. Each entry of `games` is { game, decisions, mistakes },
 * where `game` identifies it to the caller and each mistake is { ply, theme, winLoss, text }.
 */
export function recurringMistakes(games) {
  const moves = games.reduce((sum, { decisions }) => sum + decisions, 0);
  const mistakes = games.flatMap(({ game, mistakes: list }) => list.map((mistake) => ({ ...mistake, game })));
  const recurring = THEMES.filter(({ id }) => id !== UNNAMED).map(({ id, label }, order) => {
    const cases = mistakes.filter(({ theme }) => theme === id);
    return {
      id, label, order, count: cases.length, games: new Set(cases.map(({ game }) => game)).size,
      per100: moves ? (cases.length / moves) * 100 : null, examples: pickExamples(cases),
    };
  })
    .filter((row) => row.count >= ROW_MIN_CASES && row.games >= RECURRING_MIN_GAMES)
    .sort((a, b) => b.count - a.count || b.games - a.games || a.order - b.order)
    .slice(0, MAX_RECURRING);
  return {
    games: games.length, moves, mistakes: mistakes.length, recurring,
    unnamed: mistakes.filter(({ theme }) => theme === UNNAMED).length,
  };
}

/** "7 times in 5 of 10 games · 2.1 per 100 moves". */
export function recurringMeta(row, games) {
  const rate = Number.isFinite(row.per100) ? ` · ${row.per100.toFixed(1)} per 100 moves` : "";
  return `${plural(row.count, "time")} in ${row.games} of ${plural(games, "game")}${rate}`;
}

const costly = (count) => (count === 1 ? "1 Mistake, Miss or Blunder" : `${count} Mistakes, Misses and Blunders`);

/** The sentence under "What keeps happening". It says plainly when nothing does. */
export function summarySentence({ games, moves, mistakes, recurring, unnamed }) {
  if (!games) return "None of these games could be reviewed.";
  const from = `in ${plural(moves, "move")} from ${plural(games, "game")}`;
  if (!mistakes) return `No Mistakes, Misses or Blunders ${from}.`;
  const parts = recurring.length ? [] : [`Nothing keeps coming back: no type of mistake came up ${ROW_MIN_CASES} times across ${RECURRING_MIN_GAMES} games.`];
  parts.push(`${costly(mistakes)} ${from}.`);
  if (unnamed) parts.push(`${unnamed} of these had no single tactic behind ${unnamed === 1 ? "it" : "them"}.`);
  return parts.join(" ");
}

/** "18…Qb6 · Blunder", from a position's move and its grade; just the move when the grade isn't known. */
export function mistakeText({ number, color, san }, gradeLabel) {
  const text = flaggedMoveText({ number, color, san, label: gradeLabel ?? "" });
  return gradeLabel ? text : text.replace(/ · $/, "");
}

/** "about 3 min left", rounded so it doesn't pretend to be exact. Empty until there is something to go on. */
export function timeLeftText(ms) {
  if (!Number.isFinite(ms)) return "";
  if (ms < 60_000) return "under a minute left";
  return `about ${Math.round(ms / 60_000)} min left`;
}

/** The status bar's line for a batch snapshot (batch-review.js). */
export function progressText(snapshot) {
  const { phase, total, finished, failed, position, opponent, moves, engineReady, timeLeft, error, player } = snapshot;
  const done = `${finished} of ${total} done`;
  switch (phase) {
    case "offer": return `${total - finished} of ${plural(total, "game")} by ${player.label} still to review.`;
    case "waiting": return `Waiting while the open game is reviewed · ${done}`;
    case "stopping": return "Stopping…";
    case "paused": return `${error || "Paused"} · ${done}`;
    case "done": {
      const reviewed = finished - failed.length;
      const left = total - finished;
      return `${plural(reviewed, "game")} reviewed${failed.length ? `, ${failed.length} couldn't be` : ""}${left ? `, ${left} left out` : ""}.`;
    }
    case "running": return [
      `Game ${position} of ${total}`,
      opponent ? `vs ${opponent}` : "",
      !moves ? "" : engineReady ? `move ${moves.done} of ${moves.total}` : "starting Stockfish",
      timeLeftText(timeLeft),
    ].filter(Boolean).join(" · ");
    default: return "";
  }
}

/** What the chosen depth means for speed, from the search's own node budget: it doubles every two plies. */
export function depthNote(depth, fast) {
  if (depth <= fast) return "Fast pass. Open any game for the full depth.";
  return `Searches up to ${2 ** ((depth - fast) / 2)} times as many positions as the fast pass, so it takes longer.`;
}
