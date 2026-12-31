import { parseReviewGame } from "./analysis.js";
import { puzzleId } from "./deck.js";
import { siteKeyFromHeaders } from "./game-identity.js";
import { siteOfGame } from "./game-sites.js";
import {
  PROGRESS_KEY, analysisFingerprint, applyCredit, canWriteProgress, dailyCapFrom, earnsCredit, readProgress,
} from "./progress.js";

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
export const PUZZLE_PREFIX = "training:card:";
const SETTINGS_KEY = "practice:settings";

export const gameStorageKey = (gameKey) => `${GAME_PREFIX}${gameKey}`;
export const puzzleStorageKey = (id) => `${PUZZLE_PREFIX}${id}`;

export class TrainingVersionError extends Error {
  constructor() {
    super("Saved practice data is from a newer version of ChessBot.");
    this.name = "TrainingVersionError";
  }
}

export class TrainingTooLargeError extends Error {
  constructor() {
    super("This game is too large to save for practice. Your saved practice is unchanged.");
    this.name = "TrainingTooLargeError";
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
    // A stored null or unreadable value is malformed, not missing.
    progress: readProgress(PROGRESS_KEY in all ? all[PROGRESS_KEY] : undefined),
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

const utf8 = new TextEncoder();
// Bytes as storage.local counts them: UTF-8 key plus UTF-8 JSON value.
const storedBytes = (entries) => Object.entries(entries)
  .reduce((sum, [key, value]) => sum + utf8.encode(key).length + utf8.encode(JSON.stringify(value)).length, 0);

const isQuotaError = (error) => error?.name === "QuotaExceededError" || /quota/i.test(String(error?.message ?? error));

/** Save one reviewed game and its puzzles, delete puzzles that no longer qualify, then prune old games. */
export function saveReview(area, review) {
  return withPracticeLock(() => saveReviewLocked(area, review));
}

const savedGames = (all) => Object.entries(all).filter(([name]) => name.startsWith(GAME_PREFIX)).map(([, game]) => game);

/** The saved game that was stored under `gameKey` before it moved to its site's key (claimGameKey), or null. */
export function movedGame(games, gameKey) {
  if (!String(gameKey).startsWith("pgn:")) return null;
  for (const game of games) if (game?.movedFrom === gameKey) return game;
  return null;
}

/** A pasted PGN says less about a game than its site did, so a re-review from one keeps what the site recorded. */
function withSiteDetails(game, saved) {
  if (!siteOfGame(saved?.gameId) || siteOfGame(game.gameId)) return game;
  const { gameId, timeClass, timeControl, endTime, chesscomAccuracy, date } = saved;
  return { ...game, gameId, timeClass, timeControl, endTime, chesscomAccuracy, date };
}

async function saveReviewLocked(area, { game: reviewed, puzzles, removedIds = [] }) {
  await assertWritable(area);
  const gameStorage = gameStorageKey(reviewed.gameKey);
  const saved = (await area.get(gameStorage))[gameStorage];
  const game = { ...withSiteDetails(reviewed, saved), ...(saved?.movedFrom ? { movedFrom: saved.movedFrom } : {}) };
  const entries = { [VERSION_KEY]: TRAINING_VERSION, [gameStorageKey(game.gameKey)]: game };
  // A Practice tab may have recorded a result since this page loaded: keep the stored schedule.
  const keys = puzzles.map((puzzle) => puzzleStorageKey(puzzle.id));
  const stored = keys.length ? await area.get(keys) : {};
  for (const [index, puzzle] of puzzles.entries()) {
    const kept = stored[keys[index]];
    const schedule = kept?.schedule;
    entries[keys[index]] = schedule && typeof schedule === "object"
      ? { ...puzzle, schedule, ...(kept.practiceWrite ? { practiceWrite: kept.practiceWrite } : {}) }
      : puzzle;
  }
  // A game that can't fit the budget by itself would make pruning evict every saved game and then itself.
  if (storedBytes(entries) > MAX_TRAINING_BYTES) throw new TrainingTooLargeError();
  // What these keys held before any change, so a failed save can put them back: Web Storage writes key by key, so
  // a quota error can land after the game record was already replaced.
  const previous = await area.get(Object.keys(entries));
  // The records the quota prune removes, with their values as they were stored.
  const pruned = {};
  try {
    await area.set(entries);
  } catch (error) {
    try {
      if (!isQuotaError(error)) throw error;
      // The quota is full: make room, then retry once.
      const { games } = await loadTraining(area);
      await pruneGamesLocked(area, Math.max(1, Math.floor(games.size * 0.8)), Math.floor(MAX_ORPHAN_PUZZLES / 2), MAX_TRAINING_BYTES, pruned);
      await area.set(entries);
    } catch (failure) {
      // Undo in this order: first free the room the attempted entries hold, then put the pruned records back.
      // Restoring first would fail for want of that room, and the pruned game would be lost for good.
      await undoFailedSave(area, entries, previous, pruned);
      throw failure;
    }
  }
  if (removedIds.length) await area.remove(removedIds.map(puzzleStorageKey));
  try {
    await pruneGamesLocked(area);
  } catch {
    // Pruning is best-effort; the review itself is saved.
  }
}

const jsonLength = (value) => JSON.stringify(value)?.length ?? 0;

async function undoFailedSave(area, entries, previous, pruned) {
  try {
    const created = Object.keys(entries).filter((key) => !(key in previous));
    if (created.length) await area.remove(created);
    // Restore shrinking replacements before growing ones so key-by-key Web Storage frees room before reusing it.
    const shrinking = {};
    const growing = {};
    for (const [key, value] of Object.entries(previous)) {
      if (jsonLength(value) <= jsonLength(entries[key])) shrinking[key] = value;
      else growing[key] = value;
    }
    if (Object.keys(shrinking).length) await area.set(shrinking);
    if (Object.keys(growing).length) await area.set(growing);
  } catch (undoError) {
    console.warn("ChessBot: could not undo a failed practice save", undoError);
  }
  // Only the keys this prune removed, and never one of the save's own keys (put back above).
  const restore = Object.fromEntries(Object.entries(pruned).filter(([key]) => !(key in entries)));
  if (!Object.keys(restore).length) return;
  try {
    await area.set(restore);
  } catch (restoreError) {
    console.warn("ChessBot: could not restore pruned practice data", restoreError);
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
 * Settle results whose card was written but whose progress part was not (a write that stopped between the two
 * keys). Such a card holds its credit plan with the progress revision it was planned against; while the record
 * still has that revision and lacks the receipt, the plan is applied now, before any later result can move the
 * record on. Returns the settled progress, or null when nothing was pending.
 */
function settlePending(all, progress) {
  if (!canWriteProgress(progress)) return null;
  let current = progress.progress;
  let settled = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const [name, value] of Object.entries(all)) {
      const plan = name.startsWith(PUZZLE_PREFIX) ? value?.practiceWrite : null;
      if (!plan?.writesProgress || plan.priorRev !== current.rev || current.receipts.includes(plan.token)) continue;
      current = applyCredit(current, { ...plan, today: plan.day }).progress;
      settled = true;
    }
  }
  return settled ? current : null;
}

/** Where a puzzle is stored: under its ID, or under its game's new key when the game has moved since the page loaded it. */
function storedPuzzleKey(all, id) {
  const key = puzzleStorageKey(id);
  if (key in all) return key;
  const split = String(id).lastIndexOf(":");
  const game = movedGame(savedGames(all), String(id).slice(0, split));
  return game ? puzzleStorageKey(puzzleId(game.gameKey, String(id).slice(split + 1))) : key;
}

/**
 * Save one Practice result and any credit it earns under the practice lock.
 *
 * Arguments: `id`; `before`, the card's schedule when the result was judged, and `after`, the schedule
 * applyResult gave it; `today`; `outcome`; `credit` ({ kind }), passed only for a result that qualifies on the
 * page; `puzzleRating` for the practice rating; `fingerprint`, analysisFingerprint of the card that was judged;
 * and `token`, a unique ID for this result.
 *
 * Everything is re-read first, including the daily limit from the saved settings, and any earlier split write is
 * settled (see settlePending). Nothing is written for this result when the card is gone ("removed"), its analysis
 * changed since judging ("revised"), or its schedule no longer holds `before` ("stale", or "duplicate" when
 * another tab saved the same result). A result earns credit when the card was due and fewer than the saved limit
 * were reviewed today, and when stored progress can be written; such a pass also raises the practice rating,
 * which nothing lowers. Malformed or newer progress stays untouched.
 *
 * The card is written first with this result's credit plan (token, prior progress revision, day and the exact
 * award), then the progress, in one `set`. A retry that finds its own plan on the card never adds credit again:
 * when the progress holds its receipt it replays the planned award for display ("saved", `replayed`); when the
 * record moved on without the receipt it adds nothing and says so (`ambiguous`).
 *
 * Resolves to { status, schedule, card, progress, award, rating, cap, replayed, ambiguous }. Rejects when the
 * write fails.
 */
export function saveResult(area, { id, before, after, today, outcome, credit = null, puzzleRating = null, fingerprint = null, token }) {
  return withPracticeLock(async () => {
    const all = await area.get(null);
    if (!isWritableVersion(all[VERSION_KEY])) throw new TrainingVersionError();
    const key = storedPuzzleKey(all, id);
    const cap = dailyCapFrom(all[SETTINGS_KEY]);
    let progress = readProgress(PROGRESS_KEY in all ? all[PROGRESS_KEY] : undefined);
    const settled = settlePending(all, progress);
    if (settled) {
      await area.set({ [PROGRESS_KEY]: settled });
      progress = { status: "ok", progress: settled };
    }
    const stored = all[key];
    const reply = (status, extra = {}) => ({
      status, schedule: stored?.schedule ?? null, card: stored ?? null, progress, award: null, rating: null, cap,
      replayed: false, ambiguous: false, ...extra,
    });
    if (!stored || typeof stored !== "object" || !stored.schedule) return reply("removed");
    // A re-review preserves the saved schedule and write mark. Confirm that write before
    // checking whether the current analysis would allow a new result.
    const prior = stored.practiceWrite;
    if (token && prior?.token === token && sameSchedule(stored.schedule, after)) {
      if (!prior.writesProgress) return reply("saved", { replayed: true });
      if (canWriteProgress(progress) && progress.progress.receipts.includes(token)) {
        return reply("saved", { replayed: true, award: prior.award ?? null, rating: prior.rating ?? null });
      }
      return reply("saved", { ambiguous: true });
    }
    if (fingerprint !== null && analysisFingerprint(stored) !== fingerprint) return reply("revised");
    if (!sameSchedule(stored.schedule, before)) {
      return reply(sameSchedule(stored.schedule, after) ? "duplicate" : "stale");
    }
    const reviewedToday = Object.entries(all).filter(([name, value]) => name.startsWith(PUZZLE_PREFIX)
      && value?.schedule?.lastReviewed === today).length;
    const eligible = earnsCredit({ before, today, reviewedToday, cap });
    // The practice rating only rises: only an eligible first-try pass (one that earns credit) moves it.
    const earns = eligible && Boolean(credit) && outcome === "pass";
    const plan = {
      token, day: today, earns, kind: credit?.kind ?? null,
      rate: earns && Number.isFinite(puzzleRating) ? { puzzleRating, score: 1 } : null,
    };
    plan.writesProgress = (plan.earns || Boolean(plan.rate)) && canWriteProgress(progress);
    let credited = null;
    if (plan.writesProgress) {
      plan.priorRev = progress.progress.rev;
      credited = applyCredit(progress.progress, { ...plan, today });
      plan.award = credited.award;
      plan.rating = credited.rating;
    }
    // The card goes first, so a write that stops partway leaves a card whose plan the next writer settles.
    const entries = { [key]: { ...stored, schedule: after, practiceWrite: plan } };
    if (credited) entries[PROGRESS_KEY] = credited.progress;
    await area.set(entries);
    return reply("saved", {
      schedule: after,
      progress: credited ? { status: "ok", progress: credited.progress } : progress,
      award: credited?.award ?? null,
      rating: credited?.rating ?? null,
    });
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
// `removed`, when given, receives each key about to be removed with its stored value, so a caller can put them back.
async function pruneGamesLocked(area, limit = MAX_GAMES, orphanLimit = MAX_ORPHAN_PUZZLES, byteLimit = MAX_TRAINING_BYTES, removed = null) {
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
  // UTF-8 bytes, as storage counts them, so a multibyte game can't slip past the byte limit.
  const size = (key, value) => storedBytes({ [key]: value });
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
  if (removed) {
    for (const key of keys) {
      const record = key.startsWith(GAME_PREFIX) ? games.get(key.slice(GAME_PREFIX.length)) : puzzles.get(key.slice(PUZZLE_PREFIX.length));
      if (record !== undefined) removed[key] = record;
    }
  }
  if (keys.length) await area.remove(keys);
  return dropped;
}

/**
 * A stable game identity: `chesscom:<id>` or `lichess:<id>` for a game opened from its site, or pasted with the site's
 * link in its tags (`headers`). Any other game is `pgn:` and the first 16 hex characters of SHA-256 over the starting
 * FEN and the UCI moves, so names and comments don't matter.
 */
export async function gameKeyFor({ gameId, headers, initialFen, history }) {
  const site = siteOfGame(gameId);
  if (site === "chesscom") return `chesscom:${gameId}`;
  // A Lichess game's ID already carries its site.
  if (site === "lichess") return gameId;
  const tagged = siteKeyFromHeaders(headers);
  if (tagged) return tagged;
  const bytes = new TextEncoder().encode(`${initialFen} ${history.join(" ")}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `pgn:${hex.slice(0, 16)}`;
}

/** True when a stored game has exactly these moves. An unreadable record has nothing worth keeping apart. */
export function hasMoves(game, { initialFen, history }) {
  try {
    const { searchOptions } = parseReviewGame(game.pgn).positions.at(-1);
    return searchOptions.initialFen === initialFen && searchOptions.history.join(" ") === history.join(" ");
  } catch {
    return true;
  }
}

/**
 * The key to save this review under, once anything an earlier review of the same moves left under its `pgn:` key has
 * moved to the site's key. Call it before reading saved practice data. When both keys hold the game, the deeper
 * review stays and each puzzle keeps the schedule that was practised most.
 *
 * A pasted PGN that names a site's game but has other moves was edited, so it keeps its `pgn:` key. A move that fails
 * is undone and the earlier key returned: the game is still stored once.
 */
export async function claimGameKey(area, { gameId, headers, initialFen, history }) {
  const key = await gameKeyFor({ gameId, headers, initialFen, history });
  const movesKey = await gameKeyFor({ initialFen, history });
  return withPracticeLock(() => (key === movesKey ? claimMoved(area, { movesKey, initialFen, history })
    : claimLocked(area, { key, movesKey, fromSite: Boolean(siteOfGame(gameId)), initialFen, history })));
}

/** A plain PGN of a game that has moved to its site's key belongs there too, or the game would be stored twice. */
async function claimMoved(area, { movesKey, initialFen, history }) {
  const all = await area.get(null);
  if (gameStorageKey(movesKey) in all) return movesKey;
  const moved = movedGame(savedGames(all), movesKey);
  return moved && hasMoves(moved, { initialFen, history }) ? moved.gameKey : movesKey;
}

async function claimLocked(area, { key, movesKey, fromSite, initialFen, history }) {
  const all = await area.get(null);
  if (!isWritableVersion(all[VERSION_KEY])) return key;
  const kept = all[gameStorageKey(key)];
  if (kept && !fromSite && !hasMoves(kept, { initialFen, history })) return movesKey;
  // By ply, which is what an ID adds to its game's key.
  const cardsOf = (gameKey) => new Map(Object.entries(all)
    .filter(([name, card]) => name.startsWith(puzzleStorageKey(puzzleId(gameKey, ""))) && card?.gameKey === gameKey && card.schedule)
    .map(([, card]) => [card.id.slice(gameKey.length + 1), card]));
  const earlier = all[gameStorageKey(movesKey)];
  const earlierCards = cardsOf(movesKey);
  if (!earlier && !earlierCards.size) return key;

  const keptCards = cardsOf(key);
  const useEarlier = !kept || (earlier?.color === kept.color && earlier.accuracyVersion === kept.accuracyVersion && earlier.depth > kept.depth);
  const [cards, others] = useEarlier ? [earlierCards, keptCards] : [keptCards, earlierCards];
  const entries = {};
  // Credit that a card still waits for would be lost with the card.
  const settled = settlePending(all, readProgress(PROGRESS_KEY in all ? all[PROGRESS_KEY] : undefined));
  if (settled) entries[PROGRESS_KEY] = settled;
  // A Practice page or link made before this move still has the old key, and finds the game by it.
  if (useEarlier && earlier) entries[gameStorageKey(key)] = { ...withSiteDetails(earlier, kept), gameKey: key, movedFrom: movesKey };
  else if (kept) entries[gameStorageKey(key)] = { ...kept, movedFrom: movesKey };
  for (const ply of new Set([...cards.keys(), ...others.keys()])) {
    const card = cards.get(ply) ?? others.get(ply);
    const other = others.get(ply);
    const practised = (other?.schedule.attempts ?? 0) > (card.schedule.attempts ?? 0) ? other : card;
    const { practiceWrite: _write, ...rest } = card;
    const id = puzzleId(key, ply);
    entries[puzzleStorageKey(id)] = {
      ...rest, id, gameKey: key, schedule: practised.schedule,
      ...(practised.practiceWrite ? { practiceWrite: practised.practiceWrite } : {}),
    };
  }
  const outdated = [
    ...(earlier ? [gameStorageKey(movesKey)] : []), ...[...earlierCards.values()].map((card) => puzzleStorageKey(card.id)),
  ];
  const pick = (names) => Object.fromEntries(names.filter((name) => name in all).map((name) => [name, all[name]]));
  try {
    await area.set(entries);
    await area.remove(outdated);
    return key;
  } catch (error) {
    console.warn("ChessBot: could not move a saved game to its site's key", error);
    await undoFailedSave(area, entries, pick(Object.keys(entries)), pick(outdated));
    return kept ? key : movesKey;
  }
}

/** What webStorageArea returns for a stored value that isn't valid JSON: present, but not readable. */
export const UNREADABLE = Object.freeze({ unreadable: true });

/** This page's Web Storage, or a stand-in that lasts until it closes: a browser set to block site data throws on access. */
export function pageStorage(scope = globalThis) {
  try {
    if (scope.localStorage) return scope.localStorage;
  } catch {
    // Blocked. The page still works; nothing is kept.
  }
  const kept = new Map();
  return {
    get length() { return kept.size; },
    key: (index) => [...kept.keys()][index] ?? null,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => { kept.set(key, String(value)); },
    removeItem: (key) => { kept.delete(key); },
  };
}

/** A `storage.local` stand-in over Web Storage, for pages opened outside the extension. */
export function webStorageArea(storage) {
  const read = (key) => {
    const raw = storage.getItem(key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return UNREADABLE;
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
