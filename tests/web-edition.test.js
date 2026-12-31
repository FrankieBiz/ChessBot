import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as edition from '../edition.js';
import { storeLinks } from '../edition-note.js';
import { engineLoadingLabel } from '../engine-progress.js';
import { avatarUrl } from '../player-games.js';
import { packageProblems } from '../scripts/check-dist.mjs';
import { missingExports, reachableFiles, referencesIn } from '../scripts/lib/page-files.mjs';
import {
  CONTENT_SECURITY_POLICY, SOCIAL_IMAGE, notFoundPage, webEditionModule, webManifest, webPage, webSourceNote,
} from '../scripts/lib/web-edition.mjs';
import { pageStorage, webStorageArea } from '../training-store.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (name) => readFile(join(root, name), 'utf8');
const vendored = (name) => name.startsWith('vendor/');

test('the build ships every file the pages use', async () => {
  const files = JSON.parse(/const files = (\[[^\]]+\]);/.exec(await source('scripts/build.mjs'))[1]);
  const { files: used, missing } = await reachableFiles(root, ['review.html', 'practice.html', 'engine-worker.js'], { skip: vendored });
  assert.deepEqual(missing, []);
  assert.ok(used.has('share-link.js') && used.has('edition.css') && used.has('icons/brand-mark.svg'));
  const covered = (name) => files.includes(name) || files.includes(name.split('/')[0]);
  assert.deepEqual([...used].filter((name) => !covered(name)), []);
  assert.deepEqual(await missingExports(root, used), []);
});

test('no page reaches the extension-only scripts, so the web version never carries them', async () => {
  const { files } = await reachableFiles(root, ['review.html', 'practice.html'], { skip: vendored });
  for (const name of ['background.js', 'content.js', 'content.css']) assert.ok(!files.has(name), name);
});

test('references are read from pages, stylesheets, scripts and manifests', () => {
  assert.deepEqual(referencesIn('review.html', '<a href="./practice.html?game=1#x">a</a> <img src="./a.png"> <a href="https://x.test/b.html">b</a> <a href="#c">c</a>'), ['a.png', 'practice.html']);
  assert.deepEqual(referencesIn('css/a.css', '/* url(no.png) */ @import "b.css"; a { background: url("../i.svg#x"); } b { background: url(data:image/png;base64,AA) }'), ['css/b.css', 'i.svg']);
  assert.deepEqual(referencesIn('a.js', [
    'import {\n  one,\n} from "./lib/one.js";', ' * import two from "./no.js";', 'export * from "./three.js";', 'const x = await import("./four.js");',
    'link.href = `./practice.html?game=${id}`;', 'const set = { a: "pieces/standard.svg" };', 'const word = "./not a file";',
  ].join('\n')), ['four.js', 'lib/one.js', 'practice.html', 'three.js', 'vendor/cm-chessboard/assets/pieces/standard.svg']);
  assert.deepEqual(referencesIn('404.html', '<a href="/ChessBot/">x</a><link href="/ChessBot/review.css"><meta content="https://frankiebiz.github.io/ChessBot/i/s.png">', { base: edition.WEB_APP_URL }),
    ['i/s.png', 'index.html', 'review.css']);
  assert.deepEqual(referencesIn('manifest.json', JSON.stringify({ background: { service_worker: 'b.js' }, content_scripts: [{ js: ['c.js'], css: ['c.css'] }], icons: { 16: 'i.png' } })), ['b.js', 'c.css', 'c.js', 'i.png']);
});

test('a package with a missing file, a stray extension file or an inline script is refused', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'chessbot-web-'));
  const write = async (name, text) => {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    await writeFile(join(folder, name), text);
  };
  const page = (body) => `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />${body}`;
  try {
    for (const name of ['LICENSE', 'SOURCE.txt', 'vendor/stockfish/SOURCE.txt', 'vendor/stockfish/COPYING.txt', 'i.svg']) await write(name, 'x');
    for (const name of ['review.html', 'practice.html', '404.html']) await write(name, page('<a href="./">Home</a>'));
    await write('manifest.webmanifest', '{"start_url":"./","icons":[{"src":"./i.svg"}]}');
    await write('index.html', page('<script type="module" src="./a.js"></script>'));
    await write('a.js', 'import { one, two as other } from "./b.js";');
    await write('b.js', 'export const one = 1;\nfunction two() {}\nexport { two };');
    assert.deepEqual(await packageProblems(folder, 'web'), []);
    await write('b.js', 'export const one = 1;');
    assert.deepEqual(await packageProblems(folder, 'web'), ['a.js imports two, which b.js does not export']);
    await write('a.js', 'import "./gone.js";');
    await write('content.js', '');
    await write('index.html', '<script>alert(1)</script><script type="module" src="./a.js"></script>');
    assert.deepEqual(await packageProblems(folder, 'web'), [
      'a.js refers to gone.js, which is not in the package',
      'b.js is not used by any page',
      'content.js belongs to the extension',
      'index.html has no content security policy',
      'index.html has a script the policy blocks: <script>',
    ]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('the web pages carry a strict policy before anything loads, and their own title and preview', async () => {
  for (const [name, path] of [['review.html', ''], ['practice.html', 'practice.html']]) {
    const html = webPage(await source(name), { path });
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<link'), name);
    assert.ok(html.startsWith('<!DOCTYPE html>\n<html lang="en" data-edition="web">'));
    assert.ok(html.includes(`<link rel="canonical" href="${edition.WEB_APP_URL}${path}" />`));
    for (const part of ['name="description"', 'property="og:image"', 'name="twitter:card"', 'rel="manifest"', '<noscript>']) assert.ok(html.includes(part), part);
    assert.equal(html.match(/<title>/g).length, 1);
    // The policy would block these.
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|<style|\son\w+="/i);
  }
  assert.throws(() => webPage('<html lang="en"><head></head></html>'), /expects exactly one/);
  await source(SOCIAL_IMAGE.source);
});

test('the policy allows the documented addresses and nothing else', () => {
  const rules = Object.fromEntries(CONTENT_SECURITY_POLICY.split('; ').map((rule) => [rule.split(' ')[0], rule.split(' ').slice(1)]));
  assert.deepEqual(rules['script-src'], ["'self'", "'wasm-unsafe-eval'"]);
  assert.deepEqual(rules['connect-src'], ["'self'", 'https://api.chess.com', 'https://lichess.org']);
  assert.deepEqual(rules['default-src'], ["'none'"]);
  // Every photo address the page accepts is one the policy lets through.
  for (const host of ['images.chesscomfiles.com', 'chesscomfiles.com', 'www.chess.com', 'chess.com']) {
    assert.ok(avatarUrl(`https://${host}/a.png`));
    assert.ok(rules['img-src'].some((allowed) => allowed === `https://${host}` || (allowed.startsWith('https://*.') && host.endsWith(allowed.slice(9)))), host);
  }
});

test('the web edition module changes only its two values', async () => {
  assert.equal(edition.EDITION, 'extension');
  const web = await import(`data:text/javascript,${encodeURIComponent(webEditionModule(await source('edition.js'), '4.0.0'))}`);
  assert.deepEqual({ ...web }, { ...edition, EDITION: 'web', WEB_VERSION: '4.0.0' });
});

test('what the web version must not offer is marked in the page', async () => {
  const html = await source('review.html');
  for (const id of ['aiPresetSelect', 'aiEndpointInput', 'aiModelInput', 'aiApiKeyInput']) {
    const label = html.slice(html.lastIndexOf('<label', html.indexOf(`id="${id}"`)), html.indexOf(`id="${id}"`));
    assert.match(label, /^<label class="field extension-only">/, id);
  }
  assert.match(html, /id="explainMistakeBtn" class="[^"]*\bextension-only\b/);
  assert.match(await source('edition.css'), /:root\[data-edition="web"\] \.extension-only \{ display: none; \}/);
});

test('the not-found page works at any depth, and the app manifest stays in its folder', () => {
  const references = [...notFoundPage().matchAll(/(?:href|src)="([^"]+)"/g)].map(([, value]) => value);
  assert.ok(references.length >= 4 && references.every((value) => value.startsWith('/ChessBot/')));
  const manifest = JSON.parse(webManifest());
  assert.deepEqual([manifest.start_url, manifest.scope], ['./', './']);
  assert.match(webSourceNote({ version: '4.0.0', commit: 'abc123' }), /ChessBot\/tree\/abc123/);
  assert.match(webSourceNote({ version: '4.0.0' }), /ChessBot\/tree\/v4\.0\.0/);
});

test('the reader\'s own store comes first', () => {
  assert.deepEqual(storeLinks('Mozilla/5.0 Firefox/140.0').map(({ browser }) => browser), ['Firefox', 'Chrome']);
  assert.deepEqual(storeLinks('Mozilla/5.0 Chrome/143.0').map(({ browser }) => browser), ['Chrome', 'Firefox']);
});

test('the engine\'s download shows once it takes a moment', () => {
  const label = (download, waitedMs = 1000) => engineLoadingLabel({ name: 'Stockfish 19', engines: 4, download, waitedMs });
  assert.equal(label(null), 'Loading Stockfish 19 · 4 engines…');
  assert.equal(label({ loaded: 42, total: 100 }, 100), 'Loading Stockfish 19 · 4 engines…');
  assert.equal(label({ loaded: 42.9, total: 100 }), 'Loading Stockfish 19 · 42%');
  assert.equal(label({ loaded: 100, total: 100 }), 'Starting Stockfish 19 · 4 engines…');
  assert.equal(label({ loaded: 5, total: 0 }), 'Loading Stockfish 19 · 4 engines…');
  assert.equal(engineLoadingLabel({ name: 'Stockfish 19 lite', engines: 1 }), 'Loading Stockfish 19 lite · 1 engine…');
});

test('a browser that blocks site data still gets a working store', async () => {
  const blocked = pageStorage({ get localStorage() { throw new Error('SecurityError'); } });
  const area = webStorageArea(blocked);
  await area.set({ boardTheme: 'slate', other: 1 });
  assert.deepEqual(await area.get(null), { boardTheme: 'slate', other: 1 });
  await area.remove('other');
  assert.deepEqual(await area.get(['boardTheme', 'other']), { boardTheme: 'slate' });
  const real = { getItem: () => null };
  assert.equal(pageStorage({ localStorage: real }), real);
});
