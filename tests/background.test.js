// The real background script in a vm with fake extension APIs, once as Chrome and once as Firefox.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));

function load(variant, { allowed = false, answer = async () => { throw new Error('no script'); }, tabsFail = false } = {}) {
  const on = {};
  const event = (name) => ({ addListener: (fn) => { on[name] = fn; } });
  const stored = {};
  const tabs = [];
  const scripts = new Map();
  const state = { allowed };
  let ids = 0;
  const api = {
    runtime: { onMessage: event('message'), onInstalled: event('installed'), onStartup: event('startup'), getURL: (path) => `ext://${path}` },
    action: { onClicked: event('clicked') },
    storage: { local: { set: async (entries) => { Object.assign(stored, structuredClone(entries)); } } },
    tabs: {
      create: async ({ url }) => { if (tabsFail) throw new Error('no window'); tabs.push(url); },
      sendMessage: async (id, message) => answer(id, message),
    },
    permissions: { onAdded: event('added'), onRemoved: event('removed'), contains: async () => state.allowed },
    scripting: {
      getRegisteredContentScripts: async ({ ids: wanted }) => wanted.filter((id) => scripts.has(id)).map((id) => scripts.get(id)),
      registerContentScripts: async (list) => { for (const script of list) { if (scripts.has(script.id)) throw new Error('duplicate'); scripts.set(script.id, script); } },
      unregisterContentScripts: async ({ ids: gone }) => { for (const id of gone) scripts.delete(id); },
    },
  };
  vm.runInContext(SOURCE, vm.createContext({
    URL, console: { ...console, warn() {} }, crypto: { randomUUID: () => `id-${++ids}` }, Date,
    chrome: variant === 'chrome' ? api : undefined, browser: variant === 'firefox' ? api : undefined,
  }));
  const send = (message) => new Promise((resolve) => { on.message(message, {}, (answer) => resolve({ ...answer })); });
  return { on, stored, tabs, scripts, state, send };
}

const click = { type: 'OPEN_GAME_REVIEW', gameId: '123456789', username: 'Alice', candidateUsernames: ['Alice', 'Bob'], accountUsername: 'Alice', gameType: 'live' };

for (const variant of ['chrome', 'firefox']) {
  test(`${variant}: two quick clicks on different games open two different games`, async () => {
    const bg = load(variant);
    const answers = await Promise.all([bg.send(click), bg.send({ ...click, gameId: '222222222' })]);
    assert.deepEqual(answers, [{ ok: true }, { ok: true }]);
    assert.deepEqual(bg.tabs, ['ext://review.html?open=id-1', 'ext://review.html?open=id-2']);
    assert.equal(bg.stored['open:id-1'].gameId, '123456789');
    assert.equal(bg.stored['open:id-2'].gameId, '222222222');
    const { at, ...request } = bg.stored['open:id-1'];
    assert.deepEqual(request, { site: 'chesscom', gameId: '123456789', daily: false, players: ['Alice', 'Bob'], account: 'Alice' });
    assert.ok(at > 0);
  });

  test(`${variant}: a message that names no game is refused`, async () => {
    const bg = load(variant);
    for (const gameId of [undefined, '', 'abc', '1; drop', { a: 1 }]) assert.equal((await bg.send({ ...click, gameId })).ok, false);
    assert.equal(bg.tabs.length, 0);
    assert.equal(bg.on.message({ type: 'OTHER' }, {}, () => {}), false);
  });

  test(`${variant}: a page that can't be opened is reported in ChessBot's words`, async () => {
    const answer = await load(variant, { tabsFail: true }).send(click);
    assert.equal(answer.ok, false);
    assert.match(answer.error, /couldn't open/);
  });
}

test('a Lichess button sends only the public game ID', async () => {
  const bg = load('chrome');
  await bg.send({ type: 'OPEN_GAME_REVIEW', site: 'lichess', gameId: 'q7ZvsdUF', account: 'someone' });
  assert.equal(bg.stored['open:id-1'].gameId, 'q7ZvsdUF');
  assert.equal((await bg.send({ type: 'OPEN_GAME_REVIEW', site: 'lichess', gameId: 'q7ZvsdUFabcd' })).ok, false);
});

test('the toolbar button opens the game on the page, or the start screen anywhere else', async () => {
  const bg = load('chrome', { answer: async () => ({ username: 'Alice', candidateUsernames: ['Alice', 'Bob'], accountUsername: null }) });
  await bg.on.clicked({ id: 7, url: 'https://www.chess.com/game/live/123456789' });
  assert.deepEqual(bg.stored['open:id-1'].players, ['Alice', 'Bob']);
  await bg.on.clicked({ id: 7, url: 'https://lichess.org/game/q7ZvsdUFabcd/black' });
  assert.equal(bg.stored['open:id-2'].gameId, 'q7ZvsdUF');
  for (const url of ['https://lichess.org/training', 'https://lichess.org/@/someone']) {
    await bg.on.clicked({ id: 7, url });
    assert.equal(bg.tabs.at(-1), 'ext://review.html?site=lichess', url);
  }
  for (const url of ['https://example.com/game/live/123456789', 'chrome://newtab', undefined]) {
    await bg.on.clicked({ id: 7, url });
    assert.equal(bg.tabs.at(-1), 'ext://review.html', String(url));
  }
});

test('the toolbar button works on a game page opened before ChessBot was installed', async () => {
  const bg = load('firefox');
  await bg.on.clicked({ id: 7, url: 'https://www.chess.com/game/daily/123456789' });
  assert.deepEqual(bg.stored['open:id-1'].players, []);
  assert.equal(bg.stored['open:id-1'].daily, true);
  assert.equal(bg.tabs.at(-1), 'ext://review.html?open=id-1');
});

test('the Lichess button follows the permission, however the events overlap', async () => {
  const bg = load('chrome');
  await bg.on.startup();
  assert.equal(bg.scripts.size, 0);
  bg.state.allowed = true;
  await Promise.all([bg.on.added(), bg.on.startup(), bg.on.added()]);
  assert.deepEqual([...bg.scripts.values()].map(({ matches, js, persistAcrossSessions }) => ({ matches: [...matches], js: [...js], persistAcrossSessions })),
    [{ matches: ['https://lichess.org/*'], js: ['content-lichess.js'], persistAcrossSessions: true }]);
  bg.state.allowed = false;
  await bg.on.removed();
  assert.equal(bg.scripts.size, 0);
});

test('only a first install opens a page', async () => {
  const bg = load('chrome');
  await bg.on.installed({ reason: 'update' });
  await settle();
  assert.equal(bg.tabs.length, 0);
  await bg.on.installed({ reason: 'install' });
  assert.deepEqual(bg.tabs, ['ext://review.html']);
});
