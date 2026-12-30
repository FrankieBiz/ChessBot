import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

import { EnginePool } from '../engine-pool.js';
import { STOCKFISH_LOAD_FAILED, StockfishSource } from '../engine-source.js';
import { StockfishEngine } from '../engine.js';

const CONFIG = { script: './stockfish.js', wasm: './stockfish.wasm', bytes: 6, bootstrap: './engine-worker.js' };

class FakeWorker {
  static made = [];
  constructor(path) {
    this.path = path;
    this.posted = [];
    this.terminated = false;
    FakeWorker.made.push(this);
  }
  postMessage(message) {
    this.posted.push(message);
    if (message === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }));
    if (message === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }));
  }
  terminate() { this.terminated = true; }
}

function makeSource(overrides = {}) {
  FakeWorker.made = [];
  const calls = { fetch: 0, compile: 0 };
  const source = new StockfishSource(CONFIG, {
    fetchImpl: async () => { calls.fetch++; return new Response(new Uint8Array([1, 2, 3, 4, 5, 6])); },
    compile: async (response) => { calls.compile++; await response.arrayBuffer(); return { compiled: true }; },
    createWorker: (path) => new FakeWorker(path),
    ...overrides,
  });
  return { source, calls };
}

test('four engines share one download and one compile', async () => {
  const { source, calls } = makeSource();
  const pool = new EnginePool(() => new StockfishEngine(source), 4);
  await Promise.all([1, 2, 3, 4].map(() => pool.run(async (engine) => assert.equal(engine.ready, true))));
  assert.deepEqual(calls, { fetch: 1, compile: 1 });
  assert.equal(FakeWorker.made.length, 4);
  for (const worker of FakeWorker.made) {
    assert.equal(worker.path, CONFIG.bootstrap);
    assert.deepEqual(worker.posted[0], { stockfishModule: { compiled: true }, script: CONFIG.script });
    assert.equal(worker.posted[1], 'uci');
  }
});

test('the download reports its progress against the known size', async () => {
  const { source } = makeSource();
  const seen = [];
  const stop = source.onProgress((progress) => seen.push(progress));
  await source.module();
  stop();
  assert.deepEqual(seen.at(-1), { loaded: 6, total: 6 });
});

test('a failed load says so at once, and trying again downloads again', async () => {
  let attempts = 0;
  const { source } = makeSource({
    fetchImpl: async () => {
      if (++attempts === 1) throw new TypeError('network');
      return new Response(new Uint8Array([1]));
    },
  });
  const engine = new StockfishEngine(source);
  await assert.rejects(engine.init(), { message: STOCKFISH_LOAD_FAILED });
  assert.equal(FakeWorker.made.length, 0);
  await engine.init();
  assert.equal(engine.ready, true);
  assert.equal(attempts, 2);
});

test('an HTTP error is a failed load', async () => {
  const { source, calls } = makeSource({ fetchImpl: async () => new Response('', { status: 404 }) });
  await assert.rejects(new StockfishEngine(source).init(), { message: STOCKFISH_LOAD_FAILED });
  assert.equal(calls.compile, 0);
});

test('cancelling during the download ends the wait and starts no worker afterwards', async () => {
  let finish;
  const { source } = makeSource({ fetchImpl: () => new Promise((resolve) => { finish = resolve; }) });
  const engine = new StockfishEngine(source);
  const started = engine.init();
  engine.terminate();
  await assert.rejects(started, { message: 'Analysis cancelled' });
  finish(new Response(new Uint8Array([1])));
  await source.module();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(engine.worker, null);
  assert.ok(FakeWorker.made.every((worker) => worker.terminated));
});

test('the bootstrap worker hands the shared module to the stock script', async () => {
  const code = await readFile(new URL('../engine-worker.js', import.meta.url), 'utf8');
  const imported = [];
  const instantiated = [];
  const self = { fetch: () => { throw new Error('the worker must not download'); } };
  const context = vm.createContext({
    self, Response,
    WebAssembly: { instantiate: async (module, imports) => { instantiated.push([module, imports]); return 'instance'; } },
    importScripts: (path) => imported.push(path),
  });
  vm.runInContext(code, context);
  self.onmessage({ data: 'uci' });
  assert.equal(imported.length, 0);
  self.onmessage({ data: { stockfishModule: 'module', script: './stockfish.js' } });
  assert.deepEqual(imported, ['./stockfish.js']);
  assert.equal(self.onmessage, null);
  assert.equal((await self.fetch('x')).ok, true);
  const result = await context.WebAssembly.instantiateStreaming(null, 'imports');
  assert.deepEqual({ ...result }, { module: 'module', instance: 'instance' });
  assert.deepEqual(instantiated, [['module', 'imports']]);
});
