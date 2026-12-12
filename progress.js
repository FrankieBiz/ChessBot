// Practice progress: XP, levels, the five-day scoresheet, today's ring and the tactic collection.
// Pure functions: no storage, DOM or clock access. The spaced-review schedule in deck.js is never changed
// here; progress only adds rewards on top of a result that deck.js already decided.
import { DEFAULT_DAILY_CAP, OUTCOMES, addDays, buildSession, dueCount, isDue } from "./deck.js";
import { TACTIC_LABEL, findTactic } from "./motifs.js";
import { replayGame } from "./variation.js";

export const PROGRESS_KEY = "practice:progress";
export const PROGRESS_VERSION = 1;
export const XP_PER_SOLVE = 10;
export const XP_PER_LEVEL = 100;
export const ROW_DAYS = 5;
/** The daily limit's bounds, shared by the page and the locked save. */
export const MAX_DAILY_CAP = 200;
/** Momentum: each earning day adds one step, each missed day takes one away; a step is +1 XP a solve. */
export const MAX_MOMENTUM = 5;
/** The practice rating: an Elo-style number for this extension only, not a chess rating. */
export const START_RATING = 1200;
const RATING_FLOOR = 400;
/** How many recent result tokens the progress record keeps as receipts. */
export const MAX_RECEIPTS = 50;
const RATING_CEILING = 3000;
/** The collection's tactics, in a stable order. */
export const TACTIC_KINDS = Object.freeze(Object.keys(TACTIC_LABEL));
// deck.js stores this many plies of each engine line.
const EVIDENCE_PLIES = 8;
// motifs.js counts the payoff over the tactic's move and this many plies after it, then any exchange still running.
const PAYOFF_PLIES = 5;
// motifs.js names a tactic only when it wins at least this much material, unless it mates.
const MIN_GAIN = 2;
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** A real calendar date as YYYY-MM-DD. */
export const isIsoDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && addDays(value, 0) === value;

/** The daily limit from saved settings, or the default when it is missing or out of bounds. */
export function dailyCapFrom(settings) {
  const stored = isPlainObject(settings) ? settings.dailyCap : undefined;
  return Number.isInteger(stored) && stored >= 1 && stored <= MAX_DAILY_CAP ? stored : DEFAULT_DAILY_CAP;
}

export function emptyProgress() {
  return {
    v: PROGRESS_VERSION, solves: 0, days: 0, lastDay: null, finds: {},
    bonus: 0, momentum: 0, rating: START_RATING, rated: 0, rev: 0, receipts: [],
  };
}

const optional = (value, check) => value === undefined || check(value);

/**
 * Read the stored progress record. Status is "absent" (no key: start from zero), "ok", "newer" (a later
 * ChessBot wrote it) or "malformed" (including a stored null). Only "absent" and "ok" may be written; the
 * other two stay untouched. Pass `undefined` only when the key is missing.
 */
export function readProgress(stored) {
  if (stored === undefined) return { status: "absent", progress: emptyProgress() };
  if (!isPlainObject(stored)) return { status: "malformed", progress: null };
  if (typeof stored.v === "number" && Number.isFinite(stored.v) && stored.v > PROGRESS_VERSION) {
    return { status: "newer", progress: null };
  }
  const { v, solves, days, lastDay, finds, bonus, momentum, rating, rated, last, rev, receipts } = stored;
  const valid = v === PROGRESS_VERSION && isCount(solves) && isCount(days) && days <= solves
    && (days === 0 ? lastDay === null : isIsoDate(lastDay)) && isPlainObject(finds)
    && Object.entries(finds).every(([kind, count]) => Object.hasOwn(TACTIC_LABEL, kind) && isCount(count) && count > 0)
    && Object.values(finds).reduce((sum, count) => sum + count, 0) <= solves
    && optional(bonus, (value) => isCount(value) && value <= solves * MAX_MOMENTUM)
    && optional(momentum, (value) => isCount(value) && value <= MAX_MOMENTUM)
    && optional(rating, (value) => Number.isSafeInteger(value) && value >= RATING_FLOOR && value <= RATING_CEILING)
    && optional(rated, isCount)
    && optional(last, (value) => typeof value === "string" && value.length <= 64)
    && optional(rev, isCount)
    && optional(receipts, (value) => Array.isArray(value) && value.length <= MAX_RECEIPTS
      && value.every((token) => typeof token === "string" && token.length <= 64));
  if (!valid) return { status: "malformed", progress: null };
  const progress = {
    v, solves, days, lastDay, finds: { ...finds },
    bonus: bonus ?? 0, momentum: momentum ?? 0, rating: rating ?? START_RATING, rated: rated ?? 0,
    rev: rev ?? 0, receipts: [...(receipts ?? [])],
  };
  return { status: "ok", progress };
}

export const canWriteProgress = (read) => read.status === "ok" || read.status === "absent";

/** Total XP: 10 for each earned solve plus any momentum bonus. */
export const xpOf = (progress) => progress.solves * XP_PER_SOLVE + (progress.bonus ?? 0);

/** The level from total XP: a level every 100 XP, starting at level 1. */
export function levelInfo(xp) {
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

/** Whole calendar days from one YYYY-MM-DD date to a later one. */
export function daysBetween(from, to) {
  const utc = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/**
 * Momentum as of `today`: one step lost for each day missed since the last earning day, never below zero.
 * It only lowers the bonus on future solves; XP already earned never changes.
 */
export function momentumOn(progress, today) {
  const momentum = progress.momentum ?? 0;
  if (!progress.lastDay || today <= progress.lastDay) return momentum;
  return Math.max(0, momentum - Math.max(0, daysBetween(progress.lastDay, today) - 1));
}

/** The momentum multiplier shown to the player: x1.0 to x1.5. */
export const multiplierFor = (momentum) => 1 + momentum / XP_PER_SOLVE;

/**
 * Add one earned solve. A day counts only when it is later than the last earning day. The first solve of a new
 * day raises momentum by one step after any decay; each solve earns 10 XP plus one XP per momentum step.
 */
export function addSolve(progress, { today, kind = null }) {
  const newDay = progress.lastDay === null || today > progress.lastDay;
  const known = kind !== null && Object.hasOwn(TACTIC_LABEL, kind) ? kind : null;
  const finds = { ...progress.finds };
  if (known) finds[known] = (finds[known] ?? 0) + 1;
  // The very first earning day starts at x1.0; each later earning day adds a step after any decay.
  let momentum = progress.momentum ?? 0;
  if (newDay && progress.lastDay !== null) momentum = Math.min(MAX_MOMENTUM, momentumOn(progress, today) + 1);
  const next = {
    ...emptyProgress(),
    ...progress,
    solves: progress.solves + 1,
    days: progress.days + (newDay ? 1 : 0),
    lastDay: newDay ? today : progress.lastDay,
    finds,
    bonus: (progress.bonus ?? 0) + momentum,
    momentum,
  };
  const level = levelInfo(xpOf(next)).level;
  return {
    progress: next,
    award: {
      xp: XP_PER_SOLVE + momentum, bonus: momentum, newDay, kind: known, firstFind: Boolean(known) && !progress.finds[known],
      level, levelUp: level > levelInfo(xpOf(progress)).level,
    },
  };
}

/**
 * A puzzle's practice rating from how often players find a sound move there (`findChance`, 0 to 100): harder
 * puzzles rate higher. Without an estimate a puzzle rates at the starting rating.
 */
export function puzzleRatingFor(puzzle) {
  const chance = puzzle?.findChance;
  if (!Number.isFinite(chance)) return START_RATING;
  return Math.round(Math.min(2000, Math.max(600, START_RATING + 10 * (50 - chance))));
}

/**
 * One Elo-style practice-rating gain for a first-try pass, weighted by the puzzle's difficulty. By the owner's
 * decision the practice rating only rises: a miss, a hint or any other help never lowers it, so a result that
 * would lower it leaves it where it is.
 */
export function applyRating(progress, { puzzleRating, score = 1 }) {
  const rating = progress.rating ?? START_RATING;
  const rated = progress.rated ?? 0;
  const k = rated < 10 ? 32 : 16;
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  const next = Math.min(RATING_CEILING, Math.max(rating, Math.round(rating + k * (score - expected))));
  return { progress: { ...progress, rating: next, rated: rated + 1 }, rating: { before: rating, after: next } };
}

/**
 * Apply one saved result's credit to progress: an earned solve, a practice-rating update, or both. Each write
 * bumps the record's revision and adds the result's token to a bounded list of receipts, so a later retry can tell
 * whether this record already holds that result.
 */
export function applyCredit(progress, { today, earns, kind = null, rate = null, token }) {
  let next = { ...emptyProgress(), ...progress };
  let award = null;
  let rating = null;
  if (earns) ({ progress: next, award } = addSolve(next, { today, kind }));
  if (rate) ({ progress: next, rating } = applyRating(next, rate));
  const { last: _last, ...clean } = next;
  return {
    progress: { ...clean, rev: (next.rev ?? 0) + 1, receipts: [...(next.receipts ?? []), token].slice(-MAX_RECEIPTS) },
    award, rating,
  };
}

/**
 * The practice rating for a session recap: the latest confirmed rating, and the sum of this session's own
 * confirmed changes, whatever order they were saved in and whatever another tab changed in between.
 */
export function sessionRating(results, current) {
  const own = results.filter((result) => result.saved && !result.dropped && result.rating);
  if (!own.length) return null;
  return { current, change: own.reduce((sum, result) => sum + result.rating.after - result.rating.before, 0) };
}

/**
 * The analysis a result was judged against: the position, the game move, the best move and line, the stored
 * lines and their evaluations, and the grade. A re-review that changes any of these makes an earlier judgement
 * stale; changes to names, dates, theme or schedule do not.
 */
export function analysisFingerprint(puzzle) {
  return JSON.stringify([
    puzzle?.fen ?? null, puzzle?.initialFen ?? null, puzzle?.history ?? null, puzzle?.gameMove?.uci ?? null,
    puzzle?.best?.uci ?? null, puzzle?.best?.pv ?? null,
    (puzzle?.root?.lines ?? []).map((line) => [line?.pv ?? null, line?.eval ?? null, line?.winWhite ?? null]),
    puzzle?.root?.eval ?? null, puzzle?.root?.winWhite ?? null, puzzle?.grade ?? null, puzzle?.missedMate ?? null,
  ]);
}

/** Mastery marks for one tactic: finds needed for each of four marks. */
export const MASTERY_MARKS = Object.freeze([1, 3, 6, 10]);

/** Marks reached for a tactic with `count` finds, and how far the finds are toward the next mark. */
export function masteryFor(count) {
  const reached = MASTERY_MARKS.filter((mark) => count >= mark).length;
  const next = MASTERY_MARKS[reached] ?? null;
  return { reached, total: MASTERY_MARKS.length, next, fraction: next === null ? 1 : count / next };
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
  if (!tactic.mates && recaptureErasesGain(puzzle.fen, moves, baselineFen)) return null;
  return tactic;
}

function materialFor(game, color) {
  let total = 0;
  for (const piece of game.board().flat()) {
    if (piece) total += (piece.color === color ? 1 : -1) * PIECE_VALUE[piece.type];
  }
  return total;
}

/**
 * Whether the line stops with an exchange still open. When the payoff window reaches the end of the available
 * line on a capture, try every legal recapture on that square: if one leaves less than the tactic's minimum
 * gain, the line doesn't prove the material is kept. Short lines are checked the same way as long ones.
 */
function recaptureErasesGain(fen, moves, baselineFen) {
  let end = PAYOFF_PLIES + 1;
  while (end < moves.length && moves[end - 1].captured && moves[end].captured) end++;
  if (end < moves.length) return false;
  const last = moves.at(-1);
  if (!last?.captured) return false;
  const game = replayGame(fen, moves.map((move) => move.lan));
  const mover = moves[0].color;
  const start = materialFor(replayGame(baselineFen, []), mover);
  return game.moves({ verbose: true }).filter((move) => move.to === last.to && move.captured).some((move) => {
    game.move(move);
    const gain = materialFor(game, mover) - start;
    game.undo();
    return gain < MIN_GAIN;
  });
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
  // A result another tab saved first, a re-review replaced, or on a card a re-review removed, belongs to
  // neither count.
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
    bonus: awards.reduce((sum, award) => sum + (award.bonus ?? 0), 0),
    newFinds: awards.filter((award) => award.firstFind).map((award) => award.kind),
    levelReached: awards.filter((award) => award.levelUp).map((award) => award.level).at(-1) ?? null,
    unsaved: results.filter((result) => !result.saved && result.outcome !== OUTCOMES.unverified).length,
    unverified: results.filter((result) => result.outcome === OUTCOMES.unverified).length,
  };
}
