// Practice progress: XP, levels, the five-day scoresheet, today's ring and the tactic collection.
// Pure functions: no storage, DOM or clock access. The spaced-review schedule in deck.js is never changed
// here; progress only adds rewards on top of a result that deck.js already decided.
import { OUTCOMES, addDays, buildSession, dueCount, isDue } from "./deck.js";
import { TACTIC_LABEL, findTactic } from "./motifs.js";
import { replayGame } from "./variation.js";

export const PROGRESS_KEY = "practice:progress";
export const PROGRESS_VERSION = 1;
export const XP_PER_SOLVE = 10;
export const XP_PER_LEVEL = 100;
export const ROW_DAYS = 5;
/** The collection's tactics, in a stable order. */
export const TACTIC_KINDS = Object.freeze(Object.keys(TACTIC_LABEL));
// deck.js stores this many plies of each engine line.
const EVIDENCE_PLIES = 8;
// motifs.js counts the payoff over the tactic's move and this many plies after it, then any exchange still running.
const PAYOFF_PLIES = 5;

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** A real calendar date as YYYY-MM-DD. */
export const isIsoDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && addDays(value, 0) === value;

export function emptyProgress() {
  return { v: PROGRESS_VERSION, solves: 0, days: 0, lastDay: null, finds: {} };
}

/**
 * Read the stored progress record. Status is "absent" (never earned: start from zero), "ok", "newer" (a later
 * ChessBot wrote it) or "malformed". Only "absent" and "ok" may be written; the other two stay untouched.
 */
export function readProgress(stored) {
  if (stored === undefined || stored === null) return { status: "absent", progress: emptyProgress() };
  if (!isPlainObject(stored)) return { status: "malformed", progress: null };
  if (typeof stored.v === "number" && Number.isFinite(stored.v) && stored.v > PROGRESS_VERSION) {
    return { status: "newer", progress: null };
  }
  const { v, solves, days, lastDay, finds } = stored;
  const valid = v === PROGRESS_VERSION && isCount(solves) && isCount(days) && days <= solves
    && (days === 0 ? lastDay === null : isIsoDate(lastDay)) && isPlainObject(finds)
    && Object.entries(finds).every(([kind, count]) => Object.hasOwn(TACTIC_LABEL, kind) && isCount(count) && count > 0)
    && Object.values(finds).reduce((sum, count) => sum + count, 0) <= solves;
  return valid
    ? { status: "ok", progress: { v, solves, days, lastDay, finds: { ...finds } } }
    : { status: "malformed", progress: null };
}

export const canWriteProgress = (read) => read.status === "ok" || read.status === "absent";

/** XP and level from the number of solves: 10 XP each, a level every 100 XP, starting at level 1. */
export function levelInfo(solves) {
  const xp = solves * XP_PER_SOLVE;
  const level = 1 + Math.floor(xp / XP_PER_LEVEL);
  return { xp, level, next: level + 1, toNext: XP_PER_LEVEL - (xp % XP_PER_LEVEL) };
}

/** The five-day scoresheet: squares filled in the current row. A full row stays full until the next earning day. */
export function dayMarks(days) {
  return { days, filled: days > 0 ? 1 + ((days - 1) % ROW_DAYS) : 0 };
}

/** A puzzle attempt before any input. */
export const newAttempt = () => ({ outcome: null, unverified: false });

/**
 * One step of an attempt, following Practice's existing rules: the first verified result is the one recorded.
 * A best or accepted move records a pass, a rejected move, Hint or Show Answer a fail, and an unknown check
 * nothing (Show Answer after only unknown checks records "unverified", which changes no schedule).
 * Event: { type: "move", verdict } | { type: "hint" } | { type: "reveal" }. `record` is the outcome to apply now,
 * or null when an earlier one already counts.
 */
export function attemptStep(attempt, event) {
  let outcome = null;
  let { unverified } = attempt;
  if (event.type === "move") {
    if (event.verdict === "best" || event.verdict === "alternative") outcome = OUTCOMES.pass;
    else if (event.verdict === "unknown") unverified = true;
    else outcome = OUTCOMES.fail;
  } else if (event.type === "hint") {
    outcome = OUTCOMES.fail;
  } else if (event.type === "reveal") {
    outcome = unverified ? OUTCOMES.unverified : OUTCOMES.fail;
  }
  const record = attempt.outcome === null ? outcome : null;
  return { attempt: { outcome: attempt.outcome ?? outcome, unverified }, record };
}

/** Whether a page-level result can earn credit at all: a fresh, current, first verified pass on a first-pass card. */
export function qualifies({ outcome, verdict, priorOutcome = null, repeat = false, epoch, currentEpoch }) {
  return outcome === OUTCOMES.pass && (verdict === "best" || verdict === "alternative")
    && priorOutcome === null && !repeat && epoch === currentEpoch;
}

/**
 * Whether a result earns credit against the stored data: it qualifies, the card was due before the result,
 * and fewer than `cap` cards were reviewed today before it. Early and over-the-limit practice earns nothing.
 */
export function earnsCredit({ before, today, reviewedToday, cap }) {
  return Boolean(before) && isDue({ schedule: before }, today) && reviewedToday < cap;
}

/** Add one earned solve. A day counts only when it is later than the last earning day. */
export function addSolve(progress, { today, kind = null }) {
  const newDay = progress.lastDay === null || today > progress.lastDay;
  const known = kind !== null && Object.hasOwn(TACTIC_LABEL, kind) ? kind : null;
  const finds = { ...progress.finds };
  if (known) finds[known] = (finds[known] ?? 0) + 1;
  const next = {
    v: PROGRESS_VERSION,
    solves: progress.solves + 1,
    days: progress.days + (newDay ? 1 : 0),
    lastDay: newDay ? today : progress.lastDay,
    finds,
  };
  const level = levelInfo(next.solves).level;
  return {
    progress: next,
    award: {
      xp: XP_PER_SOLVE, newDay, kind: known, firstFind: Boolean(known) && !progress.finds[known],
      level, levelUp: level > levelInfo(progress.solves).level,
    },
  };
}

/**
 * Today's ring. `reviewed` counts cards with a result today (mastered ones too), `total` adds the cards the
 * deck still offers today, so repeats never change either. `overLimit` means more reviews than the limit.
 */
export function todayRing(puzzles, { today, cap }) {
  const reviewed = puzzles.filter((puzzle) => puzzle.schedule.lastReviewed === today).length;
  const remaining = buildSession(puzzles, { today, cap }).length;
  const due = dueCount(puzzles, today);
  return { reviewed, remaining, total: reviewed + remaining, due, waiting: due - remaining, overLimit: reviewed > cap };
}

/** The collection: every tactic in stable order with its count, and how many have been found. */
export function collection(finds = {}) {
  const rows = TACTIC_KINDS.map((kind) => ({ kind, label: TACTIC_LABEL[kind], count: finds[kind] ?? 0 }));
  return { rows, found: rows.filter((row) => row.count > 0).length, total: rows.length };
}

export const findsLabel = (count) => (count > 0 ? `${count} ${count === 1 ? "find" : "finds"}` : "Yet to find");

/**
 * The engine line that proves the accepted move: its first move must be exactly the move played, promotion
 * included. Never the top line of a different move. Returns null when there is no such line.
 */
export function evidenceLine({ puzzle, uci, verdict, comparison = null }) {
  if (verdict !== "best" && verdict !== "alternative") return null;
  const candidates = [
    verdict === "best" && puzzle.best?.uci === uci ? puzzle.best.pv : null,
    ...(puzzle.root?.lines ?? []).map((line) => line?.pv),
    comparison?.played?.pv,
  ];
  const line = candidates.find((pv) => Array.isArray(pv) && pv[0] === uci);
  return line ? line.slice() : null;
}

/** The position before the opponent's last move, so winning back material just lost isn't a tactic. */
export function baselineFor(puzzle) {
  if (!puzzle.history?.length) return puzzle.fen;
  return replayGame(puzzle.initialFen, puzzle.history.slice(0, -1)).fen();
}

/**
 * The tactic the player's own move carries out, or null. Requires a game that replays to the puzzle, a line
 * that replays legally, a known tactic at ply 0 (a later tactic belongs to the line), and an exchange that
 * resolves inside the stored line.
 */
export function verifiedFind(puzzle, line) {
  if (!Array.isArray(line) || !line.length) return null;
  let baselineFen;
  let moves;
  try {
    const game = replayGame(puzzle.initialFen, puzzle.history ?? []);
    if (game.fen() !== puzzle.fen) return null;
    baselineFen = baselineFor(puzzle);
    moves = replayGame(puzzle.fen, line.slice(0, EVIDENCE_PLIES)).history({ verbose: true });
  } catch {
    return null;
  }
  const tactic = findTactic(puzzle.fen, line.slice(0, EVIDENCE_PLIES), { baselineFen });
  if (!tactic || tactic.ply !== 0 || !Object.hasOwn(TACTIC_LABEL, tactic.kind)) return null;
  if (!tactic.mates && exchangeCutOff(moves)) return null;
  return tactic;
}

/** A stored line cut off while the payoff's exchange is still running can't prove the material is kept. */
function exchangeCutOff(moves) {
  if (moves.length < EVIDENCE_PLIES) return false;
  let end = PAYOFF_PLIES + 1;
  while (end < moves.length && moves[end - 1].captured && moves[end].captured) end++;
  return end >= moves.length && Boolean(moves.at(-1).captured);
}

/** The tactic kind to award for an accepted move, or null. */
export function findFor({ puzzle, uci, verdict, comparison = null }) {
  return verifiedFind(puzzle, evidenceLine({ puzzle, uci, verdict, comparison }))?.kind ?? null;
}

/**
 * The session recap from confirmed results only. `results` holds one entry per first-pass card:
 * { id, outcome, saved, award, recovered, dropped }. A failed card solved later in the session counts once as recovered.
 */
export function recap(results) {
  // A result another tab saved first, or on a card a re-review removed, belongs to neither count.
  results = results.filter((result) => !result.dropped);
  const saved = results.filter((result) => result.saved && result.outcome !== OUTCOMES.unverified);
  const reviewed = saved.length;
  const firstTry = saved.filter((result) => result.outcome === OUTCOMES.pass).length;
  const awards = saved.map((result) => result.award).filter(Boolean);
  const recovered = new Set(saved.filter((result) => result.outcome === OUTCOMES.fail && result.recovered)
    .map((result) => result.id)).size;
  return {
    reviewed, firstTry, recovered,
    xp: awards.reduce((sum, award) => sum + award.xp, 0),
    newFinds: awards.filter((award) => award.firstFind).map((award) => award.kind),
    levelReached: awards.filter((award) => award.levelUp).map((award) => award.level).at(-1) ?? null,
    unsaved: results.filter((result) => !result.saved && result.outcome !== OUTCOMES.unverified).length,
    unverified: results.filter((result) => result.outcome === OUTCOMES.unverified).length,
  };
}
