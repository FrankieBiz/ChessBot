// Runs review searches on several Stockfish workers at once.
import { EngineCrash } from "./engine.js";

const MAX_POOL_SIZE = 4;
// A task that brings down two engines would bring down the rest as well.
const MAX_CRASHES_PER_TASK = 2;

/** Use half the logical cores (at most four) and fewer engines where the browser reports little memory. */
export function enginePoolSize({ cores, memoryGB } = {}) {
  const byCores = Math.floor((Number.isFinite(cores) && cores > 0 ? cores : 2) / 2);
  let size = Math.max(1, Math.min(MAX_POOL_SIZE, byCores));
  // Each full-network worker holds its own copy of the network and hash table.
  if (Number.isFinite(memoryGB)) size = Math.min(size, memoryGB >= 8 ? MAX_POOL_SIZE : memoryGB >= 4 ? 2 : 1);
  return size;
}

export class EnginePool {
  /**
   * @param {() => object} createEngine makes an extra engine with the StockfishEngine interface.
   * @param {number} size total engines, including `primary`.
   * @param {object} primary an engine the caller owns. close() leaves it running.
   */
  constructor(createEngine, size, primary = createEngine()) {
    this.primary = primary;
    this.engines = [primary];
    for (let index = 1; index < size; index++) this.engines.push(createEngine());
    this.idle = [...this.engines];
    this.queue = [];
    this.nextSeq = 0;
    this.closed = false;
    // Set when no engine is left to run anything; every later task fails with it at once.
    this.failure = null;
  }

  get size() {
    return this.engines.length;
  }

  /**
   * Run `task(engine)` on the next free engine. Tasks start in the order they were queued, except that a
   * `priority` task (a search the player is waiting for) goes ahead of queued ones that are not.
   *
   * A task whose engine crashes starts again from the beginning on another engine, once. It must therefore give
   * the same result on any engine, as review tasks do by clearing the hash table first. No other error, a
   * cancellation included, runs a task twice.
   */
  run(task, { priority = false } = {}) {
    if (this.closed) return Promise.reject(new Error("Analysis cancelled"));
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.enqueue({ task, resolve, reject, priority, seq: this.nextSeq++ });
      this.pump();
    });
  }

  pump() {
    while (!this.closed && this.idle.length && this.queue.length) {
      const engine = this.idle.shift();
      const job = this.queue.shift();
      // Start the engine before the task, so a failed start never counts as an attempt at the task.
      Promise.resolve().then(() => (engine.ready ? undefined : engine.init?.())).then(
        () => Promise.resolve().then(() => job.task(engine)).then((value) => {
          this.release(engine);
          job.resolve(value);
        }, (error) => {
          if (error instanceof EngineCrash) {
            this.recover(engine, job, error);
            return;
          }
          this.release(engine);
          job.reject(error);
        }),
        (error) => {
          // An engine that cannot start (out of memory, or a failed WASM read) leaves the pool and its task moves
          // on, while another engine remains.
          if (!this.closed && this.engines.length > 1) {
            this.drop(engine);
            this.requeue(job);
            this.pump();
            return;
          }
          // The last engine can't start, so nothing queued can run: fail it all now instead of starting it again
          // for every waiting task.
          if (!this.closed) this.fail(error);
          job.reject(error);
        },
      );
    }
  }

  /** Insert a job by priority first, then original enqueue sequence. */
  enqueue(job) {
    const index = this.queue.findIndex((queued) =>
      (job.priority && !queued.priority) || (job.priority === queued.priority && job.seq < queued.seq)
    );
    this.queue.splice(index < 0 ? this.queue.length : index, 0, job);
  }

  /** Take a dead engine out of the pool. The primary one is the caller's, so it is left out but not terminated. */
  drop(engine) {
    this.engines = this.engines.filter((other) => other !== engine);
    if (engine !== this.primary) engine.terminate?.();
  }

  /** Nothing can run any more: fail every waiting task now, and later ones as they arrive. */
  fail(error) {
    this.failure = error;
    for (const waiting of this.queue.splice(0)) waiting.reject(error);
  }

  /** An engine died in the middle of a task: go on without it, and give the task one more try elsewhere. */
  recover(engine, job, error) {
    if (this.closed) {
      job.reject(error);
      return;
    }
    this.drop(engine);
    job.crashes = (job.crashes ?? 0) + 1;
    if (!this.engines.length) {
      this.fail(error);
      job.reject(error);
      return;
    }
    if (job.crashes < MAX_CRASHES_PER_TASK) this.requeue(job);
    else job.reject(error);
    this.pump();
  }

  /** Put back a task whose engine failed in its original priority and sequence order. */
  requeue(job) {
    this.enqueue(job);
  }

  release(engine) {
    if (this.closed || !this.engines.includes(engine)) return;
    this.idle.push(engine);
    this.pump();
  }

  /** Stop every engine, including the primary one, and reject queued tasks. */
  abort() {
    this.shutdown(true);
  }

  /** Free the extra engines after the review. The primary engine keeps running. */
  close() {
    this.shutdown(false);
  }

  shutdown(includePrimary) {
    if (this.closed) return;
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(new Error("Analysis cancelled"));
    for (const engine of this.engines) if (engine !== this.primary) engine.terminate?.();
    if (includePrimary) this.primary.abort?.();
    this.idle = [];
  }
}
