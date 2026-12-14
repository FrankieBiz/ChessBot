// Runs review searches on several Stockfish workers at once.

const MAX_POOL_SIZE = 4;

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
    this.closed = false;
    // Set when the last engine could not start; every later task fails with it at once.
    this.startError = null;
  }

  get size() {
    return this.engines.length;
  }

  /**
   * Run `task(engine)` on the next free engine. Tasks start in the order they were queued, except that a
   * `priority` task (a search the player is waiting for) goes ahead of queued ones that are not.
   */
  run(task, { priority = false } = {}) {
    if (this.closed) return Promise.reject(new Error("Analysis cancelled"));
    if (this.startError) return Promise.reject(this.startError);
    return new Promise((resolve, reject) => {
      const job = { task, resolve, reject, priority };
      if (priority) {
        const firstOrdinary = this.queue.findIndex((queued) => !queued.priority);
        this.queue.splice(firstOrdinary < 0 ? this.queue.length : firstOrdinary, 0, job);
      } else {
        this.queue.push(job);
      }
      this.pump();
    });
  }

  pump() {
    while (!this.closed && this.idle.length && this.queue.length) {
      const engine = this.idle.shift();
      const job = this.queue.shift();
      // Start the engine before the task, so a task never runs twice: only a failed start is retried.
      Promise.resolve().then(() => (engine.ready ? undefined : engine.init?.())).then(
        () => Promise.resolve().then(() => job.task(engine)).then((value) => {
          this.release(engine);
          job.resolve(value);
        }, (error) => {
          this.release(engine);
          job.reject(error);
        }),
        (error) => {
          // An engine that cannot start (out of memory, or a failed WASM read) leaves the pool and its task moves
          // on, while another engine remains. The primary one is the caller's, so it is left out but not terminated.
          if (!this.closed && this.engines.length > 1) {
            this.engines = this.engines.filter((other) => other !== engine);
            if (engine !== this.primary) engine.terminate?.();
            this.requeue(job);
            this.pump();
            return;
          }
          // The last engine can't start, so nothing queued can run: fail it all now instead of starting it again
          // for every waiting task.
          if (!this.closed) {
            this.startError = error;
            for (const waiting of this.queue.splice(0)) waiting.reject(error);
          }
          job.reject(error);
        },
      );
    }
  }

  /** Put back a task whose engine failed to start: ahead of its own kind, still behind waiting priority tasks. */
  requeue(job) {
    const index = job.priority ? 0 : this.queue.findIndex((queued) => !queued.priority);
    this.queue.splice(index < 0 ? this.queue.length : index, 0, job);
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
