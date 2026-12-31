import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BATCH_KEY, BATCH_MAX_AGE_MS, BATCH_VERSION, createBatchLock, createBatchReview, isOwnList, readStoredBatch, selectRows, timeClassesIn,
} from "../batch-review.js";
import { parseReviewGame } from "../analysis.js";
import { EngineCrash } from "../engine.js";
import { EnginePool } from "../engine-pool.js";
import { snapshotReview } from "../review-cache.js";
import { REVIEW_INDEX_KEY } from "../review-record.js";
import { loadTraining } from "../training-store.js";
import { LOSES_QUEEN, fakeResults, fakeReview, memoryArea, row } from "./fixtures/batch.js";

const ME = { site: "chesscom", name: "me", label: "Me" };

/** Holds a lock for one tab at a time, like Web Locks across tabs. */
function sharedLock() {
  let held = false;
  return {
    get held() { return held; },
    async acquire() {
      if (held) return null;
      held = true;
      return () => { held = false; };
    },
  };
}

function setup({ area = memoryArea(), lock = sharedLock(), cache = new Map(), createPool, ...deps } = {}) {
  const pools = [];
  const snapshots = [];
  const started = [];
  const waiters = [];
  const batch = createBatchReview({
    area, lock, engineId: "sf",
    createPool: createPool ?? (() => {
      const pool = { closed: false, failure: null, abort() { this.closed = true; } };
      pools.push(pool);
      return pool;
    }),
    reviewCache: {
      async get(key, { depth }) { const found = cache.get(key); return found?.depth >= depth ? found : null; },
      async put(key, snapshot) { cache.set(key, snapshot); return true; },
    },
    review: deps.review ?? fakeReview({ onStart: (positions) => started.push(positions), errors: deps.errors }),
    today: () => "2026-12-30",
    now: deps.now ?? (() => 1_800_000_000_000),
    onIndex: deps.onIndex,
    onChange: (snapshot) => {
      snapshots.push(snapshot);
      for (const waiter of waiters.splice(0)) if (!waiter(snapshot)) waiters.push(waiter);
    },
  });
  /** Resolves with the first snapshot, from now on, that `matches`. */
  const until = (matches) => new Promise((resolve) => {
    if (matches(batch.snapshot())) resolve(batch.snapshot());
    else waiters.push((snapshot) => matches(snapshot) && (resolve(snapshot), true));
  });
  return { batch, area, lock, cache, pools, snapshots, started, until };
}
const isDone = ({ phase }) => phase === "done";
const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

test("a batch reviews each game, saves it like a single review, and clears its queue", async () => {
  const indexes = [];
  const { batch, area, lock, cache, pools, until } = setup({ errors: () => [3], onIndex: (index) => indexes.push(Object.keys(index)) });
  const rows = [row(3), row(2, { color: "b" }), row(1)];
  assert.deepEqual(await batch.start({ player: ME, own: true, rows, depth: 12 }), { ok: true });
  assert.equal(lock.held, true);
  const done = await until(isDone);
  await settled();
  assert.deepEqual([done.total, done.finished, done.skipped, done.failed.length], [3, 3, 0, 0]);
  const { games, puzzles } = await loadTraining(area);
  assert.deepEqual([...games.keys()].sort(), ["chesscom:1", "chesscom:2", "chesscom:3"]);
  assert.equal(games.get("chesscom:2").color, "b", "the side is the list's player's");
  assert.equal(games.get("chesscom:3").depth, 12);
  assert.deepEqual([...puzzles.keys()].sort(), ["chesscom:1:3", "chesscom:3:3"], "Black's game has no error of Black's");
  assert.deepEqual([...cache.keys()].sort(), ["chesscom:1", "chesscom:2", "chesscom:3"]);
  assert.deepEqual(indexes.at(-1), ["1", "2", "3"]);
  assert.equal(area.data.has(BATCH_KEY), false);
  assert.equal(lock.held, false);
  assert.equal(pools.length, 1, "one pool serves the whole batch");
  assert.equal(pools[0].closed, true);
});

test("another player's games are listed and cached but never become practice", async () => {
  const { batch, area, cache, until } = setup({ errors: () => [3] });
  await batch.start({ player: { ...ME, name: "hikaru" }, own: false, rows: [row(1), row(2)] });
  const done = await until(isDone);
  assert.equal(done.own, false);
  assert.equal(done.summary.mistakes, 2);
  assert.equal((await loadTraining(area)).games.size, 0);
  assert.equal((await loadTraining(area)).puzzles.size, 0);
  assert.deepEqual(Object.keys((await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY]), ["1", "2"]);
  assert.equal(cache.size, 2);
});

test("a game already reviewed at this depth is skipped and still counted in the summary", async () => {
  const first = setup({ errors: () => [3] });
  await first.batch.start({ player: ME, own: true, rows: [row(1), row(2), row(3)], depth: 14 });
  await first.until(isDone);
  const again = setup({ area: first.area, errors: () => [3] });
  await again.batch.start({ player: ME, own: true, rows: [row(1), row(2), row(3)], depth: 12 });
  const done = await again.until(isDone);
  assert.equal(done.skipped, 3);
  assert.equal(again.started.length, 0);
  assert.equal(done.summary.mistakes, 3);
  // Deeper than what is saved, for the other side, or on an older accuracy scale: reviewed.
  for (const change of [(game) => ({ ...game, depth: 10 }), (game) => ({ ...game, color: "b" }), (game) => ({ ...game, accuracyVersion: 0 })]) {
    const area = memoryArea(Object.fromEntries(first.area.data));
    const key = "training:game:chesscom:1";
    area.data.set(key, change(area.data.get(key)));
    const run = setup({ area });
    await run.batch.start({ player: ME, own: true, rows: [row(1)], depth: 12 });
    assert.equal((await run.until(isDone)).skipped, 0);
    assert.equal(run.started.length, 1);
  }
});

test("the summary finds what keeps happening, with examples, whether a game was searched or skipped", async () => {
  const rows = [1, 2, 3].map((id) => row(id, { moves: LOSES_QUEEN, opponent: `Rival${id}` }));
  const first = setup({ errors: () => [5] });
  await first.batch.start({ player: ME, own: true, rows });
  const searched = (await first.until(isDone)).summary;
  const again = setup({ area: first.area });
  await again.batch.start({ player: ME, own: true, rows });
  const skipped = (await again.until(isDone)).summary;
  assert.equal(again.started.length, 0);
  for (const { recurring } of [searched, skipped]) {
    assert.equal(recurring.length, 1);
    assert.deepEqual([recurring[0].count, recurring[0].games, recurring[0].open], [3, 3, 3]);
    assert.deepEqual(recurring[0].examples.map(({ ply, text }) => [ply, text]), Array(3).fill([5, "3.Qxh7 · Blunder"]));
  }
  assert.equal(again.batch.itemAt(skipped.recurring[0].examples[1].game).opponent, "Rival2");
});

test("a cached review is used without starting Stockfish, and saved at its own depth", async () => {
  const { positions } = parseReviewGame(row(1).payload.pgn);
  const { comparisons, roots } = fakeResults(positions, { errors: [3], depth: 16 });
  const cache = new Map([["chesscom:1", snapshotReview({ positions, comparisons, initialRoots: roots, evals: roots, depth: 16, engine: "sf" })]]);
  const { batch, area, pools, until } = setup({ cache });
  await batch.start({ player: ME, own: true, rows: [row(1)], depth: 12 });
  await until(isDone);
  assert.equal(pools.length, 0);
  assert.equal((await loadTraining(area)).games.get("chesscom:1").depth, 16);
});

test("a game that can't be read or searched is reported, and the rest go on", async (t) => {
  t.mock.method(console, "warn", () => {});
  const search = fakeReview();
  const { batch, area, until, pools } = setup({
    review: async (job) => {
      if (job.positions.length === 2) throw new Error("Stockfish search timed out");
      return search(job);
    },
  });
  const rows = [row(1, { moves: "1. e4 e5 2. Ke3 *", opponent: "Broken" }), row(2, { moves: "1. e4 *", opponent: "Slow" }), row(3)];
  await batch.start({ player: ME, own: true, rows });
  const done = await until(isDone);
  assert.deepEqual(done.failed.map(({ opponent }) => opponent), ["Broken", "Slow"]);
  assert.match(done.failed[1].error, /timed out/);
  assert.deepEqual([...(await loadTraining(area)).games.keys()], ["chesscom:3"]);
  assert.equal(pools.length, 2, "a failed search gets fresh engines");
});

test("results that can't be scored fail that game only", async (t) => {
  t.mock.method(console, "warn", () => {});
  const search = fakeReview();
  let first = true;
  const { batch, until, area } = setup({
    review: async (job) => {
      const broken = first;
      first = false;
      await search({ ...job, onFinal: (ply, comparison) => job.onFinal(ply, broken ? { ...comparison, played: undefined } : comparison) });
    },
  });
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  const done = await until(isDone);
  assert.deepEqual([done.finished, done.failed.length], [2, 1]);
  assert.deepEqual([...(await loadTraining(area)).games.keys()], ["chesscom:2"]);
});

test("a failed practice save is reported, and the review still counts", async (t) => {
  t.mock.method(console, "warn", () => {});
  const area = memoryArea();
  const set = area.set.bind(area);
  area.set = async (entries) => {
    if (Object.keys(entries).some((key) => key.startsWith("training:game:"))) throw new Error("disk error");
    return set(entries);
  };
  const { batch, until } = setup({ area, errors: () => [3] });
  await batch.start({ player: ME, own: true, rows: [row(1)] });
  const done = await until(isDone);
  assert.equal(done.failed.length, 0);
  assert.match(done.unsaved[0].error, /Couldn't save practice puzzles/);
  assert.equal(done.summary.mistakes, 1);

  const newer = setup({ area: memoryArea({ "training:version": 99 }) });
  await newer.batch.start({ player: ME, own: true, rows: [row(1)] });
  assert.match((await newer.until(isDone)).unsaved[0].error, /newer version/);
});

test("storage that can't hold the queue doesn't stop the batch", async (t) => {
  t.mock.method(console, "warn", () => {});
  const area = memoryArea();
  const set = area.set.bind(area);
  area.set = async (entries) => {
    if (BATCH_KEY in entries) throw new Error("QuotaExceededError");
    return set(entries);
  };
  const { batch, until } = setup({ area });
  assert.equal((await batch.start({ player: ME, own: true, rows: [row(1), row(2)] })).ok, true);
  assert.equal((await until(isDone)).finished, 2);
});

test("when Stockfish can't start, the batch waits with the reason instead of failing every game", async () => {
  let broken = true;
  const search = fakeReview();
  const { batch, until } = setup({
    // The real pool, so a change to how it reports a failure shows up here.
    createPool: () => new EnginePool(() => ({
      init: async () => { if (broken) throw new Error("Stockfish could not be loaded."); }, terminate() {},
    }), 2),
    review: async (job) => {
      await job.pool.run(async () => {});
      return search(job);
    },
  });
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  const stopped = await until(({ phase }) => phase === "paused");
  assert.equal(stopped.error, "Stockfish could not be loaded.");
  assert.equal(stopped.finished, 0);
  broken = false;
  batch.resume();
  const done = await until(isDone);
  assert.deepEqual([done.finished, done.failed.length, done.error], [2, 0, ""]);
});

test("a game that keeps stopping Stockfish is passed over after one more try", async () => {
  const search = fakeReview();
  const { batch, until } = setup({
    createPool: () => new EnginePool(() => ({ init: async () => {}, terminate() {} }), 1),
    review: async (job) => {
      await job.pool.run(async () => { if (job.positions.length === 2) throw new EngineCrash("Stockfish stopped working."); });
      return search(job);
    },
  });
  await batch.start({ player: ME, own: true, rows: [row(1, { moves: "1. e4 *", opponent: "Crasher" }), row(2), row(3)] });
  assert.equal((await until(({ phase }) => phase === "paused")).error, "Stockfish stopped working.");
  batch.resume();
  const done = await until(isDone);
  assert.deepEqual([done.finished, done.failed.map(({ opponent }) => opponent)], [3, ["Crasher"]]);
});

test("a PGN copied before the game ended doesn't count as its review", async () => {
  const early = setup();
  await early.batch.start({ player: ME, own: true, rows: [row(1, { moves: "1. e4 *" })], depth: 16 });
  await early.until(isDone);
  const run = setup({ area: early.area });
  await run.batch.start({ player: ME, own: true, rows: [row(1)], depth: 12 });
  assert.equal((await run.until(isDone)).skipped, 0);
  assert.equal((await loadTraining(run.area)).games.get("chesscom:1").pgn, row(1).payload.pgn, "the finished game replaces it, even at a lower depth");
});

test("a skipped game missing from the games list gets its line there, and a listed one keeps its own", async () => {
  const first = setup({ errors: () => [3] });
  await first.batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  await first.until(isDone);
  const listed = first.area.data.get(REVIEW_INDEX_KEY);
  first.area.data.set(REVIEW_INDEX_KEY, { 2: listed["2"] });
  const again = setup({ area: first.area });
  await again.batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  assert.equal((await again.until(isDone)).skipped, 2);
  const now = first.area.data.get(REVIEW_INDEX_KEY);
  assert.deepEqual(now["2"], listed["2"]);
  assert.deepEqual(now["1"].flagged, { w: listed["1"].flagged.w, b: null });
  assert.ok(Math.abs(now["1"].accuracy.w - listed["1"].accuracy.w) < 0.1);
});

test("pause stops the engines at once and resume starts that game again", async () => {
  const { batch, pools, started, until } = setup();
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  await until(({ moves }) => moves?.done === 2);
  batch.pause();
  assert.equal(pools[0].closed, true);
  assert.equal(batch.snapshot().phase, "paused");
  await settled();
  assert.equal(batch.snapshot().finished, 0);
  batch.resume();
  assert.equal((await until(isDone)).finished, 2);
  assert.equal(started.length, 3);
});

test("pausing and resuming in the same moment doesn't run two games at once", async () => {
  let running = 0;
  let most = 0;
  const search = fakeReview();
  const { batch, until } = setup({
    review: async (job) => {
      most = Math.max(most, ++running);
      try { await search(job); } finally { running--; }
    },
  });
  await batch.start({ player: ME, own: true, rows: [row(1), row(2), row(3)] });
  await until(({ moves }) => moves?.done === 1);
  for (let i = 0; i < 3; i++) {
    batch.pause();
    batch.resume();
  }
  assert.equal((await until(isDone)).finished, 3);
  assert.equal(most, 1);
});

test("the open game's review comes first: the batch gives way at once and goes on after the last one", async () => {
  const { batch, pools, until } = setup();
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  await until(({ moves }) => moves?.done === 1);
  const first = batch.hold();
  const second = batch.hold();
  assert.equal(pools[0].closed, true);
  assert.equal(batch.snapshot().phase, "waiting");
  first();
  first();
  await settled();
  assert.equal(batch.snapshot().phase, "waiting", "a second review is still running");
  second();
  assert.equal((await until(isDone)).finished, 2);
});

test("a hold taken before the start, or during a pause, keeps the engines off too", async () => {
  const { batch, pools, until } = setup();
  const free = batch.hold();
  await batch.start({ player: ME, own: true, rows: [row(1)] });
  await settled();
  assert.deepEqual([pools.length, batch.snapshot().phase], [0, "waiting"]);
  batch.pause();
  free();
  await settled();
  assert.deepEqual([pools.length, batch.snapshot().phase], [0, "paused"]);
  batch.resume();
  await until(isDone);
});

test("a game reviewed deeper while the batch waited is skipped", async () => {
  const deep = setup();
  await deep.batch.start({ player: ME, own: true, rows: [row(1)], depth: 16 });
  await deep.until(isDone);
  const { batch, area, until } = setup();
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)], depth: 12 });
  await until(({ moves }) => moves?.done === 1);
  const free = batch.hold();
  area.data.set("training:game:chesscom:1", deep.area.data.get("training:game:chesscom:1"));
  free();
  const done = await until(isDone);
  assert.equal(done.skipped, 1);
  assert.equal((await loadTraining(area)).games.get("chesscom:1").depth, 16);
});

test("cancelling before any game is done leaves nothing behind", async () => {
  const { batch, area, lock, until } = setup();
  await batch.start({ player: ME, own: true, rows: [row(1), row(2)] });
  await until(({ moves }) => moves?.done === 1);
  await batch.cancel();
  await settled();
  assert.equal(batch.snapshot().phase, "idle");
  assert.equal(area.data.has(BATCH_KEY), false);
  assert.equal(lock.held, false);
  assert.equal((await loadTraining(area)).games.size, 0);
});

test("cancelling later keeps the finished reviews and sums them up", async () => {
  const { batch, area, lock, until } = setup({ errors: () => [3] });
  await batch.start({ player: ME, own: true, rows: [row(1), row(2), row(3)] });
  await until(({ finished }) => finished === 1);
  await batch.cancel();
  await settled();
  const stopped = batch.snapshot();
  assert.equal(stopped.phase, "done");
  assert.ok(stopped.finished < 3);
  assert.equal(stopped.summary.games, stopped.finished);
  assert.equal(area.data.has(BATCH_KEY), false);
  assert.equal(lock.held, false);
  batch.dismiss();
  assert.equal(batch.snapshot().phase, "idle");
});

test("only one batch runs at a time, in this tab and across tabs", async () => {
  const lock = sharedLock();
  const one = setup({ lock });
  const two = setup({ lock });
  const [a, b] = await Promise.all([
    one.batch.start({ player: ME, own: true, rows: [row(1)] }), one.batch.start({ player: ME, own: true, rows: [row(1)] }),
  ]);
  assert.deepEqual([a.ok, b.reason], [true, "running"]);
  assert.equal((await two.batch.start({ player: ME, own: true, rows: [row(2)] })).reason, "other-tab");
  await one.until(isDone);
  assert.equal((await two.batch.start({ player: ME, own: true, rows: [row(2)] })).ok, true);
  await two.until(isDone);
  assert.equal((await one.batch.start({ player: ME, own: true, rows: [] })).reason, "empty");
});

/** An area as a reload leaves it: one game done, two to go. */
async function interrupted() {
  const tab = setup({ errors: () => [3] });
  await tab.batch.start({ player: ME, own: true, rows: [row(1), row(2), row(3)] });
  await tab.until(({ finished }) => finished === 1);
  tab.batch.pause();
  await settled();
  return memoryArea(Object.fromEntries(tab.area.data));
}

test("after a reload the queue is offered, never started, and continues where it stopped", async () => {
  const area = await interrupted();
  const { batch, started, until, lock } = setup({ area, errors: () => [3] });
  await batch.offerStored();
  await settled();
  const offer = batch.snapshot();
  assert.deepEqual([offer.phase, offer.finished, offer.total, offer.player.label], ["offer", 1, 3, "Me"]);
  assert.equal(started.length, 0);
  assert.equal(lock.held, false);
  assert.deepEqual(await batch.continueStored(), { ok: true });
  const done = await until(isDone);
  assert.equal(done.finished, 3);
  assert.equal(started.length, 2);
  assert.equal(done.summary.mistakes, 3, "the game done before the reload counts too");
});

test("turning the offer down forgets the queue without a summary", async () => {
  const area = await interrupted();
  const { batch } = setup({ area });
  await batch.offerStored();
  await batch.cancel();
  await settled();
  assert.equal(batch.snapshot().phase, "idle");
  assert.equal(area.data.has(BATCH_KEY), false);
});

test("turning down an offer another tab has since continued leaves that tab's queue alone", async () => {
  const area = await interrupted();
  const lock = sharedLock();
  const { batch } = setup({ area, lock });
  await batch.offerStored();
  await lock.acquire();
  await batch.cancel();
  assert.equal(batch.snapshot().phase, "idle");
  assert.equal(area.data.has(BATCH_KEY), true);
  assert.equal(lock.held, true);
});

test("an offer another tab has already finished is gone, and a queue running elsewhere isn't offered", async () => {
  const area = await interrupted();
  const lock = sharedLock();
  const { batch } = setup({ area, lock });
  await batch.offerStored();
  area.data.delete(BATCH_KEY);
  assert.equal((await batch.continueStored()).reason, "gone");
  assert.equal(batch.snapshot().phase, "idle");
  assert.equal(lock.held, false);

  const busy = sharedLock();
  await busy.acquire();
  const other = setup({ area: await interrupted(), lock: busy });
  await other.batch.offerStored();
  assert.equal(other.batch.snapshot().phase, "idle");
  assert.equal(other.area.data.has(BATCH_KEY), true);
});

test("only a queue this version can continue is read", async () => {
  const now = 1_800_000_000_000;
  const stored = { version: BATCH_VERSION, player: ME, own: true, depth: 12, updatedAt: now, items: [{ color: "w", payload: { pgn: "1. e4 *" }, status: "waiting" }] };
  assert.equal(readStoredBatch(stored, now), stored);
  for (const bad of [
    undefined, null, "x", { ...stored, version: 2 }, { ...stored, items: null }, { ...stored, player: null }, { ...stored, depth: "12" },
    { ...stored, items: [{ color: "w", payload: {}, status: "waiting" }] }, { ...stored, items: [{ ...stored.items[0], status: "done" }] },
    { ...stored, updatedAt: now - BATCH_MAX_AGE_MS - 1 }, { ...stored, updatedAt: undefined },
  ]) assert.equal(readStoredBatch(bad, now), null);

  const damaged = memoryArea({ [BATCH_KEY]: { version: BATCH_VERSION, items: "x" } });
  await setup({ area: damaged }).batch.offerStored();
  await settled();
  assert.equal(damaged.data.has(BATCH_KEY), false, "a damaged queue is cleared");
  const newer = memoryArea({ [BATCH_KEY]: { version: BATCH_VERSION + 1 } });
  await setup({ area: newer }).batch.offerStored();
  await settled();
  assert.equal(newer.data.has(BATCH_KEY), true, "a newer version's queue is left for it");
});

test("time left comes from the games already searched", async () => {
  let clock = 0;
  const { batch, snapshots, until } = setup({ now: () => clock, review: fakeReview({ tick: async () => { clock += 1000; await null; } }) });
  await batch.start({ player: ME, own: false, rows: [row(1), row(2), row(3)] });
  await until(isDone);
  assert.ok(snapshots.filter(({ position }) => position === 1).every(({ timeLeft }) => timeLeft === null));
  const second = snapshots.find(({ position, moves }) => position === 2 && moves?.done === 0);
  // Six moves of a second each are left here, and six in the last game.
  assert.ok(Math.abs(second.timeLeft - 12_000) < 1, `${second.timeLeft}`);
  assert.equal(snapshots.find(({ position, moves }) => position === 3 && moves?.done === 6).timeLeft, 0);
  assert.ok(snapshots.every(({ phase, position }) => phase === "idle" || (position >= 1 && position <= 3)), "a game is named between two games too");
});

test("Lichess games, set-up positions and pasted ones go through the same queue", async () => {
  const { batch, area, until } = setup();
  const lichess = row(1);
  lichess.id = lichess.payload.gameId = "lichess:abcdEFGH";
  const mate = row(2, { color: "b", moves: "40... c1=Q# 0-1", tags: { SetUp: "1", FEN: "8/8/8/8/8/k7/2p5/K7 b - - 0 40", Result: "0-1" } });
  const uuid = row(3);
  uuid.id = uuid.payload.gameId = "0c1d-uuid";
  await batch.start({ player: ME, own: true, rows: [lichess, mate, uuid] });
  const done = await until(isDone);
  assert.deepEqual(done.failed, []);
  const { games } = await loadTraining(area);
  assert.equal(games.size, 3);
  assert.equal(games.get("chesscom:2").result, 1);
  assert.ok(games.has("lichess:abcdEFGH"));
  assert.deepEqual(Object.keys((await area.get(REVIEW_INDEX_KEY))[REVIEW_INDEX_KEY]).sort(), ["2", "lichess:abcdEFGH"]);
});

test("the form's choices: bullet off, only time controls in the list, the newest games first", () => {
  const rows = [row(6, { timeClass: "rapid" }), row(5, { timeClass: "bullet" }), row(4), row(3), row(2, { timeClass: "classical" }), row(1, { timeClass: "" })];
  assert.deepEqual(timeClassesIn(rows).map(({ id, label, count, selected }) => [id, label, count, selected]), [
    ["bullet", "Bullet", 1, false], ["blitz", "Blitz", 2, true], ["rapid", "Rapid", 1, true], ["classical", "Classical", 1, true], ["", "Other", 1, true],
  ]);
  assert.deepEqual(selectRows(rows, { count: 2, timeClasses: ["blitz", "rapid"] }).map(({ id }) => id), ["6", "4"]);
  assert.deepEqual(selectRows(rows, { count: 10, timeClasses: [""] }).map(({ id }) => id), ["1"]);
  assert.deepEqual(selectRows(rows, { count: 10, timeClasses: [] }), []);
});

test("a list is the reader's own only by a name on the same site", () => {
  const accounts = [{ site: "chesscom", name: " Frank " }, { site: "chesscom", name: undefined }, { site: "lichess", name: "frank_l" }];
  assert.equal(isOwnList({ site: "chesscom", name: "frank" }, accounts), true);
  assert.equal(isOwnList({ site: "lichess", name: "frank" }, accounts), false);
  assert.equal(isOwnList({ site: "lichess", name: "Frank_L" }, accounts), true);
  assert.equal(isOwnList({ site: "chesscom", name: "" }, accounts), false);
  assert.equal(isOwnList({ site: "chesscom", name: undefined }, [{ site: "chesscom", name: undefined }]), false);
});

test("Web Locks give the batch to one tab, and to the next when it is given back", async () => {
  let held = null;
  const locks = {
    async request(name, { ifAvailable }, task) {
      assert.equal(ifAvailable, true);
      if (held) return task(null);
      held = name;
      try { return await task({ name }); } finally { held = null; }
    },
  };
  const release = await createBatchLock({ locks }).acquire();
  assert.equal(typeof release, "function");
  assert.equal(await createBatchLock({ locks }).acquire(), null);
  release();
  await settled();
  assert.equal(typeof await createBatchLock({ locks }).acquire(), "function");
});

test("without Web Locks a lease in storage does the same, and runs out when its tab is gone", async () => {
  const area = memoryArea();
  let clock = 0;
  const timers = [];
  const tab = (id, locks = null) => createBatchLock({
    area, locks, id, now: () => clock, wait: async () => {}, every: (task) => { timers.push(task); return () => { timers.splice(timers.indexOf(task), 1); }; },
  });
  const release = await tab("a").acquire();
  assert.equal(await tab("b").acquire(), null);
  release();
  await settled();
  let lost = 0;
  assert.equal(typeof await tab("b").acquire(() => { lost++; }), "function");
  clock += 100_000;
  await timers[0]();
  clock += 100_000;
  assert.equal(await tab("c").acquire(), null, "a renewed lease holds");
  clock += 100_000;
  assert.equal(typeof await tab("c").acquire(), "function", "one that wasn't renewed doesn't");
  await timers[0]();
  assert.equal(lost, 1, "the tab that lost it is told");
  // A page where locks are refused falls back to the lease.
  clock += 1_000_000;
  assert.equal(typeof await tab("d", { request: () => Promise.reject(new Error("SecurityError")) }).acquire(), "function");
});
