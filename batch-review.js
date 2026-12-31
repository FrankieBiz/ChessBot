// Review many games, one after another, in the background of the review page.
//
// A batch is a queue of games from one player's list. Each game is skipped when it is already reviewed, opened from
// the review cache when it is there, or searched on a pool of its own; then it is saved exactly as a single review is.
// The queue is stored, so a reload can offer to continue it, and it never starts without being asked.
// No DOM access: the page passes in storage, engines and callbacks, and draws the snapshots it gets back.
import { parseReviewGame } from "./analysis.js";
import { recurringMistakes, mistakeText } from "./batch-summary.js";
import { localDate, puzzleId } from "./deck.js";
import { ACCURACY_MODEL_VERSION } from "./engine.js";
import { siteOfGame } from "./game-sites.js";
import { TIME_CLASSES, pickFlaggedMove } from "./player-games.js";
import { snapshotReview } from "./review-cache.js";
import { describeGame, practiceRecord, savePracticeReview, saveReviewIndex } from "./review-record.js";
import { runReview } from "./review-run.js";
import { scoreGame } from "./review-scoring.js";
import { practiceSaveNotice, rememberReviewSummary } from "./review-start.js";
import { gameKeyFor, gameStorageKey, hasMoves, loadTraining, puzzleStorageKey } from "./training-store.js";

export const BATCH_KEY = "batchReview";
export const BATCH_VERSION = 1;
export const BATCH_SIZES = [10, 20];
/** The fast pass. Opening a game still reviews it at the page's own depth. */
export const FAST_DEPTH = 12;
/** An unfinished queue older than this isn't worth asking about. */
export const BATCH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const BATCH_LOCK = "chessbot-batch-review";
const LEASE_KEY = "batchReviewLease";
// A background tab's timers can run as rarely as once a minute, so a lease outlives two missed renewals.
const LEASE_MS = 150_000;
const LEASE_RENEW_MS = 30_000;
const LEASE_SETTLE_MS = 150;

const NEWER_DATA = "Your saved practice data comes from a newer version of ChessBot, so this wasn't added to it.";

/* Choosing games */

const CLASS_LABEL = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", classical: "Classical", daily: "Daily" };
const CLASS_ORDER = [...new Set([...TIME_CLASSES, ...Object.keys(CLASS_LABEL)])];
const classRank = (id) => (CLASS_ORDER.includes(id) ? CLASS_ORDER.indexOf(id) : CLASS_ORDER.length);

/** The time controls in a list, with how many games each has. Bullet starts unticked: players ask to leave it out. */
export function timeClassesIn(rows) {
  const counts = new Map();
  for (const row of rows) counts.set(row.timeClass ?? "", (counts.get(row.timeClass ?? "") ?? 0) + 1);
  return [...counts].map(([id, count]) => ({
    id, count, label: CLASS_LABEL[id] ?? (id ? id[0].toUpperCase() + id.slice(1) : "Other"), selected: id !== "bullet",
  })).sort((a, b) => classRank(a.id) - classRank(b.id));
}

/** The newest `count` games of the chosen time controls. The list is already newest first. */
export function selectRows(rows, { count, timeClasses }) {
  const wanted = new Set(timeClasses);
  return rows.filter((row) => wanted.has(row.timeClass ?? "")).slice(0, count);
}

/**
 * Whether a list belongs to the reader. Only then may its games add practice puzzles. Names count only on their own
 * site: the same name elsewhere can be someone else.
 */
export function isOwnList({ site, name }, accounts) {
  const wanted = String(name ?? "").trim().toLowerCase();
  return Boolean(wanted) && accounts.some((account) => account.site === site
    && String(account.name ?? "").trim().toLowerCase() === wanted);
}

/* One batch at a time */

/**
 * The right to run a batch, held by one tab at a time. acquire() resolves to a function that gives it back, or to
 * null when another tab holds it. Web Locks free it by themselves when a tab closes. Without them, a lease in storage
 * stands in: `onLost` runs if another tab took it over while this one was frozen.
 */
export function createBatchLock({
  area, locks = globalThis.navigator?.locks, now = () => Date.now(), id = `${Date.now()}-${Math.random()}`,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  every = (task, ms) => { const timer = setInterval(task, ms); return () => clearInterval(timer); },
} = {}) {
  const readLease = async () => (await area.get(LEASE_KEY))?.[LEASE_KEY];
  const writeLease = () => area.set({ [LEASE_KEY]: { id, until: now() + LEASE_MS } });

  async function lease(onLost) {
    try {
      const held = await readLease();
      if (held?.id && held.id !== id && held.until > now()) return null;
      await writeLease();
      // Two tabs can find it free at once. The last to write keeps it, so look again before starting.
      await wait(LEASE_SETTLE_MS);
      if ((await readLease())?.id !== id) return null;
    } catch {
      // Storage doesn't work here, so there is nothing two tabs could overwrite either.
      return () => {};
    }
    const stop = every(async () => {
      try {
        if ((await readLease())?.id === id) return await writeLease();
        stop();
        onLost();
      } catch {
        // Try again at the next renewal.
      }
      return undefined;
    }, LEASE_RENEW_MS);
    return () => {
      stop();
      readLease().then((held) => (held?.id === id ? area.remove(LEASE_KEY) : undefined)).catch(() => {});
    };
  }

  function acquire(onLost = () => {}) {
    if (typeof locks?.request !== "function") return lease(onLost);
    return new Promise((resolve) => {
      locks.request(BATCH_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        return new Promise((release) => resolve(release));
      }).catch(() => resolve(lease(onLost)));
    });
  }

  return { acquire };
}

/* The stored queue */

const isItem = (item) => Boolean(item) && typeof item.payload?.pgn === "string" && (item.color === "w" || item.color === "b");

/** A stored queue that still has games to review, or null for anything else: damaged, finished, old or newer. */
export function readStoredBatch(value, now) {
  if (value?.version !== BATCH_VERSION || !Array.isArray(value.items) || !value.items.every(isItem)) return null;
  if (typeof value.player?.name !== "string" || !Number.isInteger(value.depth)) return null;
  if (!(now - value.updatedAt <= BATCH_MAX_AGE_MS)) return null;
  return value.items.some((item) => item.status === "waiting") ? value : null;
}

const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/* The queue */

/**
 * @param {object} deps
 * @param {object} deps.area the page's storage area
 * @param {() => EnginePool} deps.createPool engines for the batch alone
 * @param {object} deps.reviewCache the page's review cache
 * @param {string} deps.engineId names the engine in the cache
 * @param {(snapshot) => void} deps.onChange called whenever the snapshot may have changed (often: draw it lazily)
 * @param {(index) => void} deps.onIndex the review index after a game was added to it
 */
export function createBatchReview({
  area, createPool, reviewCache, engineId,
  lock = createBatchLock({ area }), review = runReview,
  now = () => Date.now(), today = () => localDate(),
  onChange = () => {}, onIndex = () => {},
}) {
  // "idle", "offer" (a stored queue waits for an answer), "running", "paused", "stopping" or "done".
  let phase = "idle";
  let batch = null;
  let summary = null;
  let error = "";
  let starting = false;
  let giveBack = null;
  // Reviews the player is waiting for. While there are any, the batch keeps its engines off.
  const holds = new Set();
  // Raised whenever the running search must stop. A search compares it with the value it started with.
  let turn = 0;
  let pool = null;
  let engineReady = false;
  let current = null;
  let loop = null;
  // Milliseconds per move and moves per game, from the games searched so far.
  let timings = [];
  let writes = Promise.resolve();

  const waiting = () => batch?.items.filter((item) => item.status === "waiting") ?? [];
  const shouldRun = () => phase === "running" && holds.size === 0;

  /** Write in order, and never let a storage failure stop the batch: it only means a reload can't continue it. */
  const store = (task) => {
    writes = writes.then(task).catch((failure) => console.warn("ChessBot: could not store the review queue", failure));
    return writes;
  };
  const persist = () => store(() => area.set({ [BATCH_KEY]: { version: BATCH_VERSION, ...batch, updatedAt: now() } }));
  const forget = () => store(() => area.remove(BATCH_KEY));

  function timeLeft() {
    if (!timings.length) return null;
    const rate = median(timings.map(({ perMove }) => perMove));
    const typical = median(timings.map(({ moves }) => moves));
    const here = current?.total ? current.total - current.done : 0;
    const later = waiting().filter((item) => !current?.total || item !== current.item).length;
    return rate * (here + later * typical);
  }

  function snapshot() {
    const items = batch?.items ?? [];
    const failed = items.filter((item) => item.status === "failed");
    // Between two games, the one about to start.
    const item = current?.item ?? waiting()[0];
    return {
      phase: phase === "running" && holds.size ? "waiting" : phase,
      player: batch?.player ?? null, own: Boolean(batch?.own), depth: batch?.depth ?? null,
      total: items.length,
      finished: items.filter((item) => item.status !== "waiting").length,
      skipped: items.filter((item) => item.status === "skipped").length,
      failed: failed.map((item) => ({ opponent: item.opponent, error: item.error })),
      // Reviewed, but not added to Practice.
      unsaved: items.filter((item) => item.unsaved).map((item) => ({ opponent: item.opponent, error: item.unsaved })),
      position: item ? items.indexOf(item) + 1 : items.length,
      opponent: item?.opponent ?? "",
      moves: current?.total ? { done: current.done, total: current.total } : null,
      engineReady,
      timeLeft: timeLeft(),
      error, summary,
    };
  }
  const changed = () => onChange(snapshot());

  function closePool() {
    pool?.abort();
    pool = null;
    engineReady = false;
  }

  /** Stop searching now. The game being searched starts again when the batch goes on. */
  function interrupt() {
    turn++;
    current = null;
    closePool();
  }

  function wake() {
    if (loop || !shouldRun()) return;
    loop = work().catch((failure) => {
      // Nothing in the loop should throw. If something does, stop where the player can see it and try again.
      console.warn("ChessBot: the review queue stopped", failure);
      phase = "paused";
      error = "Something went wrong";
      interrupt();
    }).finally(() => {
      loop = null;
      changed();
      // A pause that ended while the last step was still finishing.
      wake();
    });
  }

  async function work() {
    while (shouldRun()) {
      const [item] = waiting();
      if (!item) {
        await finish();
        return;
      }
      const own = batch;
      try {
        await reviewItem(item);
      } catch (failure) {
        // A result that can't be scored would fail the same way again: report this game and go on.
        console.warn("ChessBot: could not review a queued game", failure);
        if (own === batch) await settle(item, "failed", { error: "ChessBot couldn't read Stockfish's results for this game." });
      }
    }
  }

  function settle(item, status, extra = {}) {
    Object.assign(item, { status, ...extra });
    if (current?.item === item) current = null;
    changed();
    return persist();
  }

  async function reviewItem(item) {
    const own = batch;
    const mine = turn;
    const stopped = () => mine !== turn;
    current = { item, done: 0, total: 0 };
    changed();

    let game;
    try {
      const { headers, positions } = parseReviewGame(item.payload.pgn, item.payload.timeControl);
      game = { headers, positions, ...describeGame({ payload: item.payload, headers, positions }) };
    } catch (failure) {
      await settle(item, "failed", { error: failure.message });
      return;
    }
    const { headers, positions, bookMoves } = game;
    const { initialFen, history } = positions.at(-1).searchOptions;
    const gameKey = await gameKeyFor({ gameId: item.payload.gameId, initialFen, history });

    if (own.own) {
      const saved = await savedReview(gameKey, item, positions, own.depth);
      if (stopped()) return;
      if (saved) {
        await listSaved(item, saved);
        if (own !== batch) return;
        await settle(item, "skipped", { findings: saved.findings });
        return;
      }
    }

    const wanted = { positions, depth: own.depth, engine: engineId };
    let results = await reviewCache.get(gameKey, wanted);
    if (stopped()) return;
    const cached = Boolean(results);
    if (!cached) {
      try {
        results = await search(positions, own.depth, stopped);
      } catch (failure) {
        if (stopped()) return;
        const noEngine = Boolean(pool?.failure);
        closePool();
        // Every later game would fail the same way, so wait for the player instead of failing them all. A game that
        // has stopped the engines before may be the cause: the second time it is passed over.
        if (noEngine && !item.stoppedEngines) {
          item.stoppedEngines = true;
          phase = "paused";
          error = failure.message;
          current = null;
          changed();
          return;
        }
        await settle(item, "failed", { error: failure.message });
        return;
      }
      if (stopped()) return;
    }

    // From here the review is finished, so it is saved even if the batch is paused meanwhile.
    const depth = results.depth ?? own.depth;
    const { comparisons, initialRoots, evals } = results;
    const moveReviews = scoreGame({ positions, bookMoves, comparisons, initialRoots });
    if (!cached) {
      await reviewCache.put(gameKey, snapshotReview({ positions, comparisons, initialRoots, evals, depth, engine: engineId }));
    }
    const finished = { positions, evals, initialRoots, moveReviews };
    const { whiteName, blackName, result, opening } = game;
    const record = {
      review: finished,
      meta: { ...item.payload, result, opening, white: { username: whiteName }, black: { username: blackName } },
      headers, playedColor: item.color, depth, today: today(),
    };
    const findings = findingsFrom(practiceRecord(record), positions);
    let unsaved = "";
    let deeperSaved = false;
    if (own.own) {
      try {
        const outcome = await savePracticeReview({ area, ...record, now });
        deeperSaved = outcome === "kept";
        if (outcome === "newer-data") unsaved = NEWER_DATA;
      } catch (failure) {
        console.warn("ChessBot: practice save failed", failure);
        unsaved = practiceSaveNotice(failure);
      }
    }
    try {
      // A deeper review was saved while this one ran: its own line in the list stays.
      const index = await saveReviewIndex({ area, gameId: item.payload.gameId, positions, moveReviews, depth, now, onlyNew: deeperSaved });
      if (index) onIndex(index);
    } catch {
      // The list simply shows the game as unreviewed.
    }
    // Cancelled meanwhile: the review is kept, but there is no queue left to update.
    if (own !== batch) return;
    await settle(item, "done", { findings, ...(unsaved ? { unsaved } : {}) });
  }

  /** Search every move of a game, as the page's own review does. Resolves once every deeper check is done. */
  async function search(positions, depth, stopped) {
    const comparisons = new Array(positions.length).fill(null);
    const initialRoots = new Array(positions.length).fill(null);
    const evals = new Array(positions.length).fill(null);
    const compared = (ply, comparison) => {
      comparisons[ply] = comparison;
      evals[ply - 1] = comparison.root;
    };
    const progress = current;
    progress.total = positions.length - 1;
    pool ??= createPool();
    changed();
    let startedAt = null;
    await review({
      positions, depth, pool, isCancelled: stopped,
      onRoot: (index, root) => {
        // Time from the first result, so loading Stockfish doesn't make every later game look slow.
        startedAt ??= now();
        engineReady = true;
        initialRoots[index] = root;
        // A move's comparison replaces the position's evaluation; the final position keeps its own search.
        if (!comparisons[index + 1]) evals[index] = root;
      },
      onQuick: (ply, quick) => compared(ply, quick.comparison),
      onFinal: (ply, comparison) => {
        compared(ply, comparison);
        progress.done++;
        changed();
      },
    });
    if (!stopped() && startedAt !== null) timings.push({ perMove: (now() - startedAt) / progress.total, moves: progress.total });
    return { comparisons, initialRoots, evals, depth };
  }

  const findingsFrom = ({ decisions }, positions) => ({
    decisions: decisions.length,
    mistakes: decisions.filter(({ theme }) => theme).map(({ ply, theme, review: { winLoss, classification } }) => ({
      ply, theme, winLoss, text: mistakeText(positions[ply].move, classification.label),
    })),
  });

  /** What Practice already knows about this game, when its review is at least as deep and on the current scale. */
  async function savedReview(gameKey, item, positions, depth) {
    try {
      const key = gameStorageKey(gameKey);
      const game = (await area.get(key))?.[key];
      if (!game || game.color !== item.color || !(game.depth >= depth) || game.accuracyVersion !== ACCURACY_MODEL_VERSION) return null;
      // A PGN copied before the game ended is not a review of the finished game.
      const { initialFen, history } = positions.at(-1).searchOptions;
      if (!hasMoves(game, { initialFen, history })) return null;
      const mistakes = (game.mistakes ?? []).filter(({ ply }) => positions[ply]?.move);
      const keyOf = ({ ply }) => puzzleStorageKey(puzzleId(gameKey, ply));
      const puzzles = mistakes.length ? await area.get(mistakes.map(keyOf)) : {};
      const findings = {
        decisions: game.decisions ?? 0,
        mistakes: mistakes.map((mistake) => {
          const puzzle = puzzles[keyOf(mistake)];
          return {
            ply: mistake.ply, theme: mistake.theme, winLoss: puzzle?.winLoss ?? null,
            text: mistakeText(positions[mistake.ply].move, puzzle?.gradeLabel),
          };
        }),
      };
      const flagged = pickFlaggedMove(mistakes.map((mistake) => {
        const { number, color, san } = positions[mistake.ply].move;
        const { grade, gradeLabel: label, winLoss } = puzzles[keyOf(mistake)] ?? {};
        return { ply: mistake.ply, number, color, san, grade, label, winLoss };
      }), item.color);
      if (flagged) delete flagged.winLoss;
      return { game, flagged, findings };
    } catch {
      // Unreadable practice data: review the game instead of guessing.
      return null;
    }
  }

  /** A game first reviewed from a pasted PGN has no line in the games list yet. Give it one from what was saved. */
  async function listSaved({ color, payload: { gameId } }, { game, flagged }) {
    if (!siteOfGame(gameId)) return;
    const oneSide = (value) => ({ w: null, b: null, [color]: value ?? null });
    try {
      onIndex(await rememberReviewSummary(area, gameId, {
        accuracy: oneSide(game.accuracy), flagged: oneSide(flagged), depth: game.depth, reviewedAt: game.reviewedAt ?? null,
      }, { onlyNew: true }));
    } catch {
      // The list simply shows the game as unreviewed.
    }
  }

  async function finish() {
    const own = batch;
    const games = own.items.filter((item) => item.findings)
      .map((item) => ({ game: own.items.indexOf(item), ...item.findings }));
    const found = recurringMistakes(games);
    if (own.own && found.recurring.length) {
      try {
        const puzzles = [...(await loadTraining(area)).puzzles.values()];
        for (const row of found.recurring) row.open = puzzles.filter((puzzle) => puzzle.theme === row.id && !puzzle.schedule.mastered).length;
      } catch {
        // The summary still stands; it just can't offer practice.
      }
      // Cancelled and dismissed while the puzzles were counted.
      if (own !== batch) return;
    }
    summary = found;
    phase = "done";
    current = null;
    release();
    closePool();
    changed();
    await forget();
  }

  function release() {
    giveBack?.();
    giveBack = null;
  }

  async function acquire() {
    giveBack = await lock.acquire(() => {
      // Another tab took the queue over while this one was frozen. It owns the stored copy now.
      giveBack = null;
      reset();
      changed();
    });
    return Boolean(giveBack);
  }

  function reset() {
    interrupt();
    phase = "idle";
    batch = null;
    summary = null;
    error = "";
    timings = [];
  }

  function run(next) {
    reset();
    batch = next;
    phase = "running";
    changed();
    wake();
  }

  /** Only one start at a time: a double click must not take the lock twice. */
  async function exclusively(task) {
    if (starting || ["running", "paused", "stopping"].includes(phase)) return { ok: false, reason: "running" };
    starting = true;
    try {
      if (!await acquire()) return { ok: false, reason: "other-tab" };
      return await task();
    } finally {
      starting = false;
    }
  }

  return {
    snapshot,

    /** Start reviewing `rows` for `player` ({ site, name, label }). `own` is what isOwnList says about the list. */
    start({ player, own, rows, depth = FAST_DEPTH }) {
      if (!rows.length) return Promise.resolve({ ok: false, reason: "empty" });
      return exclusively(async () => {
        run({
          player, own, depth,
          items: rows.map((row) => ({
            id: row.id, color: row.color, opponent: row.opponent?.username ?? "", payload: row.payload, status: "waiting",
          })),
        });
        await persist();
        return { ok: true };
      });
    },

    /** Look for a queue a closed or reloaded tab left behind, and offer it. Another tab's running queue is left alone. */
    async offerStored() {
      if (phase !== "idle" || starting) return;
      try {
        const stored = (await area.get(BATCH_KEY))?.[BATCH_KEY];
        if (stored === undefined) return;
        const found = readStoredBatch(stored, now());
        const free = await lock.acquire();
        free?.();
        if (!free || phase !== "idle" || starting) return;
        if (found) {
          batch = found;
          phase = "offer";
          changed();
        } else if (!(stored?.version > BATCH_VERSION)) {
          await forget();
        }
      } catch {
        // Nothing to offer without storage.
      }
    },

    /** Go on with the stored queue. It is read again first: another tab may have worked on it since it was offered. */
    continueStored() {
      return exclusively(async () => {
        let found = null;
        try {
          found = readStoredBatch((await area.get(BATCH_KEY))?.[BATCH_KEY], now());
        } catch {
          // Treated as gone.
        }
        if (!found) {
          release();
          reset();
          changed();
          return { ok: false, reason: "gone" };
        }
        const { version, updatedAt, ...queue } = found;
        run(queue);
        return { ok: true };
      });
    },

    pause() {
      if (phase !== "running") return;
      phase = "paused";
      interrupt();
      changed();
    },

    resume() {
      if (phase !== "paused") return;
      phase = "running";
      error = "";
      changed();
      wake();
    },

    /** Stop for good, or turn down the stored queue. Finished reviews stay saved, and are summed up when there are any. */
    async cancel() {
      if (["idle", "done", "stopping"].includes(phase)) return;
      const offered = phase === "offer";
      // The offer can be out of date: another tab may have continued this queue, and it is that tab's now.
      if (offered && !await acquire()) {
        reset();
        changed();
        return;
      }
      phase = "stopping";
      interrupt();
      changed();
      // A game whose search is over is still being saved, and belongs in the summary.
      await loop;
      if (phase !== "stopping") return;
      if (!offered && batch.items.some((item) => item.findings)) {
        await finish();
        return;
      }
      release();
      reset();
      changed();
      await forget();
    },

    /** Close the summary. */
    dismiss() {
      if (phase !== "done") return;
      reset();
      changed();
    },

    /**
     * Give way to a review the player is waiting for: the batch's engines stop at once. Returns a function that lets
     * the batch go on; calling it twice does nothing.
     */
    hold() {
      const token = Symbol("hold");
      holds.add(token);
      if (phase === "running") {
        interrupt();
        changed();
      }
      return () => {
        if (!holds.delete(token) || phase !== "running") return;
        changed();
        wake();
      };
    },

    /** The queued game behind an example in the summary. */
    itemAt: (index) => batch?.items[index] ?? null,
  };
}
