import assert from "node:assert/strict";
import { test } from "node:test";
import { EngineCrash } from "../engine.js";
import { EnginePool, enginePoolSize } from "../engine-pool.js";
import { runReview } from "../review-run.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeEngine(name, { failsToStart = false } = {}) {
  return {
    name, ready: false, terminated: false, aborted: false,
    async init() {
      if (failsToStart) throw new Error("out of memory");
      this.ready = true;
    },
    terminate() { this.terminated = true; this.ready = false; },
    abort() { this.aborted = true; this.ready = false; },
  };
}

test("the pool uses half the cores, at most four, and fewer engines on low-memory devices", () => {
  assert.equal(enginePoolSize({ cores: 8 }), 4);
  assert.equal(enginePoolSize({ cores: 16 }), 4);
  assert.equal(enginePoolSize({ cores: 6 }), 3);
  assert.equal(enginePoolSize({ cores: 2 }), 1);
  assert.equal(enginePoolSize({}), 1);
  assert.equal(enginePoolSize({ cores: 8, memoryGB: 8 }), 4);
  assert.equal(enginePoolSize({ cores: 8, memoryGB: 4 }), 2);
  assert.equal(enginePoolSize({ cores: 8, memoryGB: 2 }), 1);
});

test("tasks start in queue order and never share an engine", async () => {
  let made = 0;
  const pool = new EnginePool(() => fakeEngine(`extra-${++made}`), 3, fakeEngine("primary"));
  const started = [];
  const busy = new Set();
  let most = 0;
  const results = await Promise.all(Array.from({ length: 7 }, (_, index) => pool.run(async (engine) => {
    assert.ok(!busy.has(engine), "an engine ran two tasks at once");
    busy.add(engine);
    most = Math.max(most, busy.size);
    started.push(index);
    await tick();
    busy.delete(engine);
    return index * 2;
  })));
  assert.deepEqual(results, [0, 2, 4, 6, 8, 10, 12]);
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(most, 3);
});

test("close frees the extra engines and keeps the primary one", () => {
  const primary = fakeEngine("primary");
  const pool = new EnginePool(() => fakeEngine("extra"), 3, primary);
  const [, ...extras] = pool.engines;
  pool.close();
  assert.ok(extras.every(({ terminated }) => terminated));
  assert.equal(primary.terminated, false);
  assert.equal(primary.aborted, false);
});

test("abort stops every engine and rejects tasks still waiting", async () => {
  const primary = fakeEngine("primary");
  const pool = new EnginePool(() => fakeEngine("extra"), 1, primary);
  let release;
  const running = pool.run(() => new Promise((resolve) => { release = resolve; }));
  const waiting = pool.run(async () => "never");
  await tick();
  pool.abort();
  release("done");
  assert.equal(await running, "done");
  await assert.rejects(waiting, /cancelled/);
  assert.equal(primary.aborted, true);
  await assert.rejects(pool.run(async () => 1), /cancelled/);
});

test("an extra engine that cannot start leaves the pool and its task runs elsewhere", async () => {
  const broken = fakeEngine("broken", { failsToStart: true });
  const pool = new EnginePool(() => broken, 2, fakeEngine("primary"));
  const ran = [];
  const results = await Promise.all([1, 2].map((value) => pool.run(async (engine) => {
    ran.push(engine.name);
    await tick();
    return value;
  })));
  assert.deepEqual(results, [1, 2]);
  assert.deepEqual(ran, ["primary", "primary"]);
  assert.equal(pool.size, 1);
  assert.equal(broken.terminated, true);
});

test("a task error from a working engine reaches the caller", async () => {
  const pool = new EnginePool(() => fakeEngine("extra"), 2, fakeEngine("primary"));
  await assert.rejects(pool.run(async () => { throw new Error("search failed"); }), /search failed/);
  assert.equal(await pool.run(async () => "still works"), "still works");
});

test("a task that fails with an ordinary error is not run again", async () => {
  const pool = new EnginePool(() => fakeEngine("extra"), 2, fakeEngine("primary"));
  let attempts = 0;
  const crash = pool.run(async (engine) => {
    attempts++;
    engine.terminate();
    throw new Error("worker crashed");
  });
  await assert.rejects(crash, /worker crashed/);
  assert.equal(attempts, 1);
});

test("a primary engine that cannot start rejects its task", async () => {
  const pool = new EnginePool(() => fakeEngine("extra"), 1, fakeEngine("primary", { failsToStart: true }));
  await assert.rejects(pool.run(async () => "never"), /out of memory/);
});


test("a priority task goes ahead of waiting review tasks, behind earlier priority tasks", async () => {
  const pool = new EnginePool(() => fakeEngine("extra"), 1, fakeEngine("primary"));
  const order = [];
  let release;
  const first = pool.run(() => new Promise((resolve) => { release = resolve; }));
  const queued = [
    pool.run(async () => order.push("review 1")),
    pool.run(async () => order.push("review 2")),
    pool.run(async () => order.push("player 1"), { priority: true }),
    pool.run(async () => order.push("player 2"), { priority: true }),
  ];
  await tick();
  release();
  await Promise.all([first, ...queued]);
  assert.deepEqual(order, ["player 1", "player 2", "review 1", "review 2"]);
});

test("a primary engine that cannot start hands its task to the extra engines, and every task finishes", async () => {
  let made = 0;
  const primary = fakeEngine("primary", { failsToStart: true });
  const pool = new EnginePool(() => fakeEngine(`extra-${++made}`), 4, primary);
  const ran = [];
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, index) => pool.run(async (engine) => {
    ran.push(engine.name);
    await tick();
    return index;
  })));
  assert.deepEqual(results.map((result) => result.status), Array(8).fill("fulfilled"));
  assert.ok(!ran.includes("primary"));
  pool.abort();
  assert.equal(primary.aborted, true);
});

test("when every engine fails to start, each engine is started once and every task is rejected", async () => {
  let inits = 0;
  const failing = (name) => ({ ...fakeEngine(name), async init() { inits++; throw new Error("wasm missing"); } });
  const pool = new EnginePool(() => failing("extra"), 2, failing("primary"));
  const results = await Promise.allSettled(Array.from({ length: 4 }, () => pool.run(async () => "never")));
  assert.deepEqual(results.map((r) => r.status), Array(4).fill("rejected"));
  assert.equal(inits, 2);
  assert.match(results[3].reason.message, /wasm missing/);
});

test("a task moved off an engine that failed to start stays behind waiting priority tasks", async () => {
  const order = [];
  let releaseFirst;
  const primary = fakeEngine("primary");
  const extra = { ...fakeEngine("extra"), async init() { await new Promise((r) => setTimeout(r, 5)); throw new Error("oom"); } };
  const pool = new EnginePool(() => extra, 2, primary);
  // The primary is busy; the extra takes "review 1" and fails to start while two priority tasks wait.
  const first = pool.run(() => new Promise((resolve) => { releaseFirst = resolve; }));
  const queued = [pool.run(async () => order.push("review 1"))];
  queued.push(pool.run(async () => order.push("player 1"), { priority: true }));
  queued.push(pool.run(async () => order.push("player 2"), { priority: true }));
  await new Promise((r) => setTimeout(r, 20));
  releaseFirst();
  await first;
  await Promise.all(queued);
  assert.deepEqual(order, ["player 1", "player 2", "review 1"]);
});

test("two failed engine starts keep the original enqueue order among waiting peers", async () => {
  // Final review N3: each failed job went to the front of its class, reversing jobs 1 and 2.
  const order = [];
  let releaseFirst;
  const primary = fakeEngine("primary");
  await primary.init();
  let made = 0;
  const pool = new EnginePool(() => {
    const delay = ++made === 1 ? 5 : 15;
    return { ...fakeEngine(`extra-${made}`), async init() { await new Promise((r) => setTimeout(r, delay)); throw new Error("oom"); } };
  }, 3, primary);
  const holding = pool.run(() => new Promise((resolve) => { releaseFirst = resolve; }));
  const job1 = pool.run(async () => order.push(1));
  const job2 = pool.run(async () => order.push(2));
  const job3 = pool.run(async () => order.push(3));
  const job4 = pool.run(async () => order.push(4), { priority: true });
  await new Promise((r) => setTimeout(r, 30));
  releaseFirst();
  await Promise.all([holding, job1, job2, job3, job4]);
  assert.deepEqual(order, [4, 1, 2, 3]);
});

/** Engines that work, except the ones `crashes` names: each crashes the first time it runs the given task number. */
function crashingPool(size, crashes) {
  const engines = Array.from({ length: size }, (_, index) => fakeEngine(index ? `extra-${index}` : "primary"));
  const [primary, ...extras] = engines;
  const pool = new EnginePool(() => extras.shift(), size, primary);
  const ran = [];
  const task = (number) => pool.run(async (engine) => {
    ran.push(`${number} on ${engine.name}`);
    await tick();
    if (crashes.get(number)?.has(engine.name)) {
      // What StockfishEngine does when its worker dies: it stops itself, then rejects the search.
      engine.terminate();
      throw new EngineCrash("memory access out of bounds");
    }
    return number;
  });
  return { pool, engines, ran, task };
}

test("a task whose engine crashes runs once more on another engine, and the dead engine leaves the pool", async () => {
  const { pool, engines, ran, task } = crashingPool(3, new Map([[1, new Set(["extra-1"])]]));
  const results = await Promise.all(Array.from({ length: 8 }, (_, number) => task(number)));
  assert.deepEqual(results, [0, 1, 2, 3, 4, 5, 6, 7]);
  const attempts = ran.filter((entry) => entry.startsWith("1 on "));
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0], attempts[1]);
  assert.equal(ran.filter((entry) => entry.endsWith("extra-1")).length, 1);
  assert.equal(pool.size, 2);
  assert.equal(engines[1].terminated, true);
});

test("a task that crashes a second engine fails, and other work still finishes", async () => {
  const everywhere = new Set(["primary", "extra-1", "extra-2"]);
  const { pool, ran, task } = crashingPool(3, new Map([[1, everywhere]]));
  const results = await Promise.allSettled([0, 1, 2, 3].map(task));
  assert.deepEqual(results.map(({ status }) => status), ["fulfilled", "rejected", "fulfilled", "fulfilled"]);
  assert.ok(results[1].reason instanceof EngineCrash);
  assert.equal(ran.filter((entry) => entry.startsWith("1 on ")).length, 2);
  assert.equal(pool.size, 1);
});

test("when the last engine crashes, every waiting and later task fails instead of waiting for ever", async () => {
  const { pool, engines, task } = crashingPool(1, new Map([[0, new Set(["primary"])]]));
  const results = await Promise.allSettled([0, 1, 2].map(task));
  assert.deepEqual(results.map(({ status }) => status), ["rejected", "rejected", "rejected"]);
  assert.ok(results.every(({ reason }) => reason instanceof EngineCrash));
  await assert.rejects(task(3), /memory access out of bounds/);
  pool.abort();
  assert.equal(engines[0].aborted, true);
});

test("a cancelled task is never run again, whichever way it was cancelled", async () => {
  // Stopping a review ends its searches with an ordinary "Analysis cancelled" error.
  const { pool, ran } = crashingPool(2, new Map());
  await assert.rejects(pool.run(async () => { ran.push("cancelled"); throw new Error("Analysis cancelled"); }), /cancelled/);
  assert.deepEqual(ran, ["cancelled"]);

  // A crash that lands after the pool stopped is reported, not queued behind nothing.
  let crash;
  const late = pool.run(() => new Promise((_, reject) => { crash = () => reject(new EngineCrash("late")); }));
  await tick();
  pool.abort();
  crash();
  await assert.rejects(late, /late/);
});

test("a review survives a crash with the same results as one without it", async () => {
  const positions = Array.from({ length: 12 }, (_, index) => ({ index }));
  const review = async (crashAt) => {
    let made = 0;
    const engines = () => ({ ...fakeEngine(`engine-${++made}`), async startNewGame() {} });
    let crashed = false;
    const analysis = {
      async analyzeGamePosition(engine, position) {
        await tick();
        return { root: position.index };
      },
      async quickDecision(engine, before, after, depth, root) {
        await tick();
        if (after.index === crashAt && !crashed) {
          crashed = true;
          engine.terminate();
          throw new EngineCrash("memory access out of bounds");
        }
        return { comparison: { ply: after.index, root: root.root, deep: false }, needsRefinement: after.index % 3 === 0 };
      },
      async finishDecision(engine, before, after, depth, quick) {
        await tick();
        return { ...quick.comparison, deep: true };
      },
    };
    const roots = new Array(positions.length).fill(null);
    const quick = [];
    const finals = [];
    const pool = new EnginePool(engines, 4, engines());
    await runReview({
      positions, depth: 16, pool, analysis,
      onRoot: (index, root) => { roots[index] = root; },
      onQuick: (ply, result) => { assert.equal(quick[ply], undefined, `move ${ply} was graded twice`); quick[ply] = result; },
      onFinal: (ply, comparison) => { assert.equal(finals[ply], undefined, `move ${ply} finished twice`); finals[ply] = comparison; },
    });
    return { roots, quick, finals, size: pool.size };
  };
  const clean = await review(null);
  const survived = await review(7);
  assert.equal(clean.size, 4);
  assert.equal(survived.size, 3);
  assert.deepEqual({ ...survived, size: 0 }, { ...clean, size: 0 });
});
