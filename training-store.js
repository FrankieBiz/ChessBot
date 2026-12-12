import { PROGRESS_KEY, addSolve, canWriteProgress, earnsCredit, readProgress } from "./progress.js";

// Saved practice data. Each game and each puzzle has its own storage key, so the review page and a
// Practice page can save at the same time without overwriting each other's records.
// Storage is bounded: at most MAX_GAMES games, plus at most MAX_ORPHAN_PUZZLES unmastered puzzles whose
// game was pruned (mastered orphans are removed), and at most about MAX_TRAINING_BYTES of practice data in
// total, which stays well inside Chrome's 10 MB quota (shared with the rest of the extension).
export const TRAINING_VERSION = 1;
export const MAX_GAMES = 300;
export const MAX_ORPHAN_PUZZLES = 500;
export const MAX_TRAINING_BYTES = 6_000_000;
/** The Web Lock every practice read-modify-write holds, shared by all of the extension's pages. */
export const PRACTICE_LOCK = "chessbot-practice-data";

const VERSION_KEY = "training:version";
const GAME_PREFIX = "training:game:";
const PUZZLE_PREFIX = "training:card:";
const SETTINGS_KEY = "practice:settings";

export const gameStorageKey = (gameKey) => `${GAME_PREFIX}${gameKey}`;
export const puzzleStorageKey = (id) => `${PUZZLE_PREFIX}${id}`;

export class TrainingVersionError extends Error {
  constructor() {
    super("Saved practice data is from a newer version of ChessBot.");
    this.name = "TrainingVersionError";
  }
}

// True when the stored version is absent or a number this build understands.
const isWritableVersion = (stored) => stored === undefined || stored === null
  || (typeof stored === "number" && Number.isFinite(stored) && stored <= TRAINING_VERSION);

/** All saved practice data. `writable` is false when a newer version of ChessBot wrote it. */
export async function loadTraining(area) {
  const all = await area.get(null);
  const version = all[VERSION_KEY] ?? TRAINING_VERSION;
  const games = new Map();
  const puzzles = new Map();
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith(GAME_PREFIX)) {
      if (value && typeof value === "object" && typeof value.gameKey === "string") games.set(value.gameKey, value);
    } else if (key.startsWith(PUZZLE_PREFIX)) {
      if (value && typeof value === "object" && typeof value.id === "string"
        && value.schedule && typeof value.schedule === "object") puzzles.set(value.id, value);
    }
  }
  return {
    version, writable: isWritableVersion(all[VERSION_KEY]), games, puzzles, settings: { ...(all[SETTINGS_KEY] ?? {}) },
    progress: readProgress(all[PROGRESS_KEY]),
  };
}

// Without Web Locks (tests, or a page opened outside the extension), writes from this page still run one at a time.
let localQueue = Promise.resolve();

/** Run `task` while holding the practice lock, so another tab's read-modify-write can't interleave with it. */
export function withPracticeLock(task) {
  const locks = globalThis.navigator?.locks;
  if (typeof locks?.request === "function") return locks.request(PRACTICE_LOCK, task);
  const run = localQueue.then(task, task);
  localQueue = run.catch(() => {});
  return run;
}

async function assertWritable(area) {
  const stored = (await area.get(VERSION_KEY))[VERSION_KEY];
  if (!isWritableVersion(stored)) throw new TrainingVersionError();
}

const isQuotaError = (error) => error?.name === "QuotaExceededError" || /quota/i.test(String(error?.message ?? error));

/** Save one reviewed game and its puzzles, delete puzzles that no longer qualify, then prune old games. */
export function saveReview(area, review) {
  return withPracticeLock(() => saveReviewLocked(area, review));
}

async function saveReviewLocked(area, { game, puzzles, removedIds = [] }) {
  await assertWritable(area);
  const entries = { [VERSION_KEY]: TRAINING_VERSION, [gameStorageKey(game.gameKey)]: game };
  // A Practice tab may have recorded a result since this page loaded: keep the stored schedule.
  const keys = puzzles.map((puzzle) => puzzleStorageKey(puzzle.id));
  const stored = keys.length ? await area.get(keys) : {};
  for (const [index, puzzle] of puzzles.entries()) {
    const schedule = stored[keys[index]]?.schedule;
    entries[keys[index]] = schedule && typeof schedule === "object" ? { ...puzzle, schedule } : puzzle;
  }
  try {
    await area.set(entries);
  } catch (error) {
    if (!isQuotaError(error)) throw error;
    // The quota is full: make room, then retry once (a second failure propagates).
    const { games } = await loadTraining(area);
    await pruneGamesLocked(area, Math.max(1, Math.floor(games.size * 0.8)), Math.floor(MAX_ORPHAN_PUZZLES / 2));
    await area.set(entries);
  }
  if (removedIds.length) await area.remove(removedIds.map(puzzleStorageKey));
  try {
    await pruneGamesLocked(area);
  } catch {
    // Pruning is best-effort; the review itself is saved.
  }
}

/**
 * Save one puzzle's schedule (a newer re-review's analysis is kept). Throws TrainingVersionError if newer data is stored. Returns false without writing when
 * the puzzle's key no longer exists (a re-review removed it), otherwise writes the schedule and returns true.
 */
export function savePuzzle(area, puzzle) {
  return withPracticeLock(async () => {
    const key = puzzleStorageKey(puzzle.id);
    const stored = await area.get([VERSION_KEY, key]);
    if (!isWritableVersion(stored[VERSION_KEY])) throw new TrainingVersionError();
    if (!(key in stored)) return false;
    await area.set({ [key]: { ...stored[key], schedule: puzzle.schedule } });
    return true;
  });
}

const sameSchedule = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Save one Practice result and any credit it earns, in one write, under the practice lock.
 *
 * `before` is the card's schedule when the result was judged and `after` the schedule applyResult gave it.
 * Everything is re-read first: the card must still exist ("removed" otherwise) and still hold `before`
 * ("stale" when another tab or an earlier attempt changed it; "already" when it already holds `after`, as
 * after a write that landed but reported an error). Nothing is written in those cases, so a retry never
 * double-applies. `credit` ({ kind }) is passed only for a result that qualifies on the page; it earns when the
 * card was due and fewer than `cap` cards were reviewed today, and when the stored progress can be written.
 * Malformed or newer progress is left untouched and the schedule still saves.
 *
 * Resolves to { status, schedule, progress, award }: `progress` is the readProgress result after the write and
 * `award` the confirmed credit, or null. Rejects when the write fails, with nothing applied by this call.
 */
export function saveResult(area, { id, before, after, today, cap, credit = null }) {
  return withPracticeLock(async () => {
    const key = puzzleStorageKey(id);
    const all = await area.get(null);
    if (!isWritableVersion(all[VERSION_KEY])) throw new TrainingVersionError();
    const progress = readProgress(all[PROGRESS_KEY]);
    const stored = all[key];
    if (!stored || typeof stored !== "object" || !stored.schedule) return { status: "removed", schedule: null, progress, award: null };
    if (!sameSchedule(stored.schedule, before)) {
      const status = sameSchedule(stored.schedule, after) ? "already" : "stale";
      return { status, schedule: stored.schedule, progress, award: null };
    }
    const reviewedToday = Object.entries(all).filter(([name, value]) => name.startsWith(PUZZLE_PREFIX)
      && value?.schedule?.lastReviewed === today).length;
    const entries = { [key]: { ...stored, schedule: after } };
    let award = null;
    let next = progress;
    if (credit && canWriteProgress(progress) && earnsCredit({ before, today, reviewedToday, cap })) {
      const added = addSolve(progress.progress, { today, kind: credit.kind ?? null });
      entries[PROGRESS_KEY] = added.progress;
      award = added.award;
      next = { status: "ok", progress: added.progress };
    }
    await area.set(entries);
    return { status: "saved", schedule: after, progress: next, award };
  });
}

export function saveSettings(area, settings) {
  return withPracticeLock(async () => {
    await assertWritable(area);
    await area.set({ [SETTINGS_KEY]: settings });
  });
}

/**
 * Keep at most `limit` games (the oldest are dropped; a game without `reviewedAt` counts as oldest). Puzzles
 * whose game is not kept are orphans: mastered orphans are removed, and at most `orphanLimit` unmastered
 * orphans stay (oldest by `createdAt`, then `id`, go first). Then, while the remaining records exceed
 * `byteLimit` (key length plus JSON length), the oldest unmastered orphan goes first, and when none are left
 * the oldest game goes with all its puzzles. Returns every dropped game key.
 */
export function pruneGames(area, limit = MAX_GAMES, orphanLimit = MAX_ORPHAN_PUZZLES, byteLimit = MAX_TRAINING_BYTES) {
  return withPracticeLock(() => pruneGamesLocked(area, limit, orphanLimit, byteLimit));
}

// Progress (`practice:progress`) is never pruned: earned totals outlive the games they came from.
async function pruneGamesLocked(area, limit = MAX_GAMES, orphanLimit = MAX_ORPHAN_PUZZLES, byteLimit = MAX_TRAINING_BYTES) {
  const { games, puzzles } = await loadTraining(area);
  const sorted = [...games.values()].sort((a, b) => (a.reviewedAt ?? 0) - (b.reviewedAt ?? 0));
  const dropped = sorted.slice(0, Math.max(0, games.size - limit)).map((game) => game.gameKey);
  const keptKeys = new Set(sorted.map((game) => game.gameKey).filter((key) => !dropped.includes(key)));
  const keys = dropped.map(gameStorageKey);
  const unmastered = [];
  for (const puzzle of puzzles.values()) {
    if (keptKeys.has(puzzle.gameKey)) continue;
    if (puzzle.schedule.mastered) keys.push(puzzleStorageKey(puzzle.id));
    else unmastered.push(puzzle);
  }
  const byAge = (a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  unmastered.sort(byAge);
  const excess = Math.max(0, unmastered.length - orphanLimit);
  for (const puzzle of unmastered.slice(0, excess)) keys.push(puzzleStorageKey(puzzle.id));
  // Byte budget over what remains.
  const size = (key, value) => key.length + JSON.stringify(value).length;
  const orphans = unmastered.slice(excess);
  const keptGames = sorted.filter((game) => keptKeys.has(game.gameKey));
  const keptPuzzles = [...puzzles.values()].filter((puzzle) => keptKeys.has(puzzle.gameKey));
  let total = 0;
  for (const game of keptGames) total += size(gameStorageKey(game.gameKey), game);
  for (const puzzle of [...keptPuzzles, ...orphans]) total += size(puzzleStorageKey(puzzle.id), puzzle);
  while (total > byteLimit && (orphans.length || keptGames.length)) {
    if (orphans.length) {
      const puzzle = orphans.shift();
      total -= size(puzzleStorageKey(puzzle.id), puzzle);
      keys.push(puzzleStorageKey(puzzle.id));
    } else {
      const game = keptGames.shift();
      total -= size(gameStorageKey(game.gameKey), game);
      keys.push(gameStorageKey(game.gameKey));
      dropped.push(game.gameKey);
      for (let index = keptPuzzles.length - 1; index >= 0; index -= 1) {
        if (keptPuzzles[index].gameKey !== game.gameKey) continue;
        const [puzzle] = keptPuzzles.splice(index, 1);
        total -= size(puzzleStorageKey(puzzle.id), puzzle);
        keys.push(puzzleStorageKey(puzzle.id));
      }
    }
  }
  if (keys.length) await area.remove(keys);
  return dropped;
}

/**
 * A stable game identity: `chesscom:<id>` for Chess.com games, otherwise `pgn:` and the first 16 hex
 * characters of SHA-256 over the starting FEN and the UCI moves, so headers and comments don't matter.
 */
export async function gameKeyFor({ gameId, initialFen, history }) {
  if (/^\d+$/.test(String(gameId ?? ""))) return `chesscom:${gameId}`;
  const bytes = new TextEncoder().encode(`${initialFen} ${history.join(" ")}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `pgn:${hex.slice(0, 16)}`;
}

/** A `storage.local` stand-in over Web Storage, for pages opened outside the extension. */
export function webStorageArea(storage) {
  const read = (key) => {
    const raw = storage.getItem(key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  };
  return {
    async get(keys) {
      const list = keys === null || keys === undefined
        ? Array.from({ length: storage.length }, (_, index) => storage.key(index))
        : [].concat(keys);
      const result = {};
      for (const key of list) {
        const value = read(key);
        if (value !== undefined) result[key] = value;
      }
      return result;
    },
    async set(entries) {
      // A quota error partway through can leave some keys written (only used outside the extension).
      for (const [key, value] of Object.entries(entries)) storage.setItem(key, JSON.stringify(value));
    },
    async remove(keys) {
      for (const key of [].concat(keys)) storage.removeItem(key);
    },
  };
}
