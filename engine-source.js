// Where Stockfish comes from: one download and one compile, shared by every worker on the page.
// The full engine is about 95 MB, so letting each of four workers fetch and compile its own copy is slow, and a
// failed read inside a worker is silent. Loading it here makes a failure visible at once and gives real progress.

export const STOCKFISH_LOAD_FAILED = "Stockfish could not be loaded. Reload the page and try again.";

/** Count a response's bytes as they arrive, keeping it streamable. */
function countBytes(response, total, onProgress) {
  if (!response.body || typeof TransformStream !== "function") return response;
  let loaded = 0;
  const counted = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      loaded += chunk.byteLength;
      onProgress({ loaded, total });
      controller.enqueue(chunk);
    },
  }));
  return new Response(counted, { headers: { "Content-Type": "application/wasm" } });
}

export class StockfishSource {
  /**
   * @param {object} config
   * @param {string} config.script the stock engine script, imported by the bootstrap worker
   * @param {string} config.wasm its WebAssembly file
   * @param {number} [config.bytes] the WebAssembly file's size, for progress
   * @param {string} config.bootstrap the classic worker that receives the compiled module (engine-worker.js)
   */
  constructor({ script, wasm, bytes = 0, bootstrap }, {
    fetchImpl = (...args) => globalThis.fetch(...args),
    compile = (response) => WebAssembly.compileStreaming(response),
    createWorker = (path) => new Worker(path),
  } = {}) {
    this.config = { script, wasm, bytes, bootstrap };
    this.fetchImpl = fetchImpl;
    this.compile = compile;
    this.createWorker = createWorker;
    this.compiled = null;
    this.listeners = new Set();
  }

  /** Follow the download. Returns a function that stops following it. */
  onProgress(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The compiled engine. A failure is not kept, so trying again downloads it again. */
  module() {
    this.compiled ??= this.load().catch((error) => {
      this.compiled = null;
      console.warn("ChessBot: could not load Stockfish", error);
      throw new Error(STOCKFISH_LOAD_FAILED, { cause: error });
    });
    return this.compiled;
  }

  async load() {
    const { wasm, bytes } = this.config;
    const response = await this.fetchImpl(wasm);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return this.compile(countBytes(response, bytes, (progress) => {
      for (const listener of this.listeners) listener(progress);
    }));
  }

  /** A new worker running this engine, ready for UCI commands. */
  async start() {
    const stockfishModule = await this.module();
    const worker = this.createWorker(this.config.bootstrap);
    // The worker sits in the extension's root like the pages, so the script's relative path means the same there.
    worker.postMessage({ stockfishModule, script: this.config.script });
    return worker;
  }
}
