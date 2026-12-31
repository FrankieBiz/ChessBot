import assert from 'node:assert/strict';
import test from 'node:test';

import { WAIT_LIMIT_MS, findChessComGame, findGame } from '../game-finder.js';
import { ChessComError, createChessComClient } from '../player-games.js';

const NOW = Date.UTC(2026, 11, 14, 12);
const row = (id, extra = {}) => ({
  url: `https://www.chess.com/game/live/${id}`, pgn: '1. e4 e5 *', rules: 'chess', time_class: 'blitz', time_control: '180', end_time: 1,
  white: { username: 'Alice', rating: 1200, result: 'win' }, black: { username: 'Bob', rating: 1210, result: 'resigned' }, ...extra,
});

/** `answers(url, n)` returns a status and body for the nth request; the clock only moves when the finder sleeps. */
function setup(answers, options = {}) {
  let time = NOW;
  const calls = [];
  const statuses = [];
  const client = createChessComClient({
    now: () => time,
    sleep: async (ms) => { time += ms; },
    fetch: async (url, init) => {
      calls.push({ url: url.replace('https://api.chess.com/pub/player/', ''), at: time - NOW, headers: init.headers });
      const [status, body, headers = {}] = answers(url, calls.length, time - NOW);
      return new Response(JSON.stringify(body ?? null), { status, headers });
    },
  });
  const run = (request = {}) => findChessComGame({
    gameId: '500', players: ['Alice'], client, now: () => time, sleep: async (ms) => { time += ms; }, onStatus: (status) => statuses.push(status), ...request, ...options,
  });
  return { run, calls, statuses, waited: () => time - NOW };
}
const quiet = (t) => t.mock.method(console, 'warn', () => {});

test('a game in this month is found with one request and no wait', async () => {
  const { run, calls, waited } = setup(() => [200, { games: [row(499), row(500)] }]);
  const payload = await run({ account: 'bob', players: ['Alice', 'Bob'] });
  assert.equal(payload.gameId, '500');
  assert.equal(payload.playedColor, 'b', "the account's side wins over the first player");
  assert.equal(payload.accountUsername, 'bob');
  assert.equal(calls.length, 1);
  assert.equal(waited(), 0);
  assert.deepEqual(Object.keys(calls[0].headers), ['Accept'], 'no header that forces a preflight');
});

test('the last month is read too', async () => {
  const { run } = setup((url) => [200, { games: url.endsWith('/2026/11') ? [row(500)] : [] }]);
  assert.equal((await run()).gameId, '500');
});

test('a game newer than everything published is waited for, and opens when it appears', async () => {
  const { run, statuses, calls } = setup((_url, _n, elapsed) => [200, { games: elapsed > 60_000 ? [row(499), row(500)] : [row(498), row(499)] }]);
  assert.equal((await run()).gameId, '500');
  assert.ok(statuses.some(({ step }) => step === 'waiting'));
  assert.ok(!statuses.some(({ step }) => step === 'older'), 'old months are not searched for a new game');
  assert.ok(calls.length < 12, `asked ${calls.length} times`);
});

test('a game Chess.com never publishes ends with advice, inside the limit', async () => {
  const { run, waited, calls } = setup(() => [200, { games: [row(1)] }]);
  await assert.rejects(run(), { kind: 'not-published' });
  assert.ok(waited() >= WAIT_LIMIT_MS && waited() < WAIT_LIMIT_MS + 30_000);
  assert.ok(calls.length < 50, `asked ${calls.length} times`);
});

const archives = (months) => ({ archives: months.map((month) => `https://api.chess.com/pub/player/alice/games/${month}`) });
test('an old game is looked for month by month, past a month that fails', async (t) => {
  quiet(t);
  const { run, statuses } = setup((url) => {
    if (url.endsWith('/archives')) return [200, archives(['2026/08', '2026/09', '2026/10', '2026/11', '2026/12'])];
    if (url.endsWith('/2026/10')) return [500];
    if (url.endsWith('/2026/09')) return [200, { games: [row(500)] }];
    return [200, { games: [row(900)] }];
  });
  assert.equal((await run()).gameId, '500');
  assert.deepEqual(statuses.filter(({ step }) => step === 'older').map(({ month }) => month), [10, 9]);
});

test("a game that isn't these players' ends by naming them, once everything has been read", async () => {
  const { run, statuses } = setup((url) => [200, url.endsWith('/archives') ? archives(['2026/10']) : { games: [row(900)] }]);
  await assert.rejects(run(), (error) => error.kind === 'not-published' && /isn't in the public games of alice/.test(error.message));
  assert.ok(statuses.some(({ step, searched }) => step === 'waiting' && searched));
});

// Real archives: Chess.com gave a game of 13 December a higher number than one of 30 December.
test('a new game with a lower number than an earlier one is still waited for', async () => {
  const { run, statuses } = setup((url, _n, elapsed) => [200, url.endsWith('/archives') ? archives(['2026/10', '2026/09'])
    : { games: url.endsWith('/2026/12') ? [row(400), row(900), ...(elapsed > 30_000 ? [row(500)] : [])] : [row(300)] }]);
  assert.equal((await run()).gameId, '500');
  assert.ok(!statuses.some(({ step }) => step === 'older'), 'it looks new, so the older months are left alone at first');
});

test('a game that looked new but is old is found after a minute', async () => {
  const { run, waited } = setup((url) => [200, url.endsWith('/archives') ? archives(['2026/10', '2026/09'])
    : { games: url.endsWith('/2026/09') ? [row(500)] : [row(100)] }]);
  assert.equal((await run()).gameId, '500');
  assert.ok(waited() >= 60_000 && waited() < 120_000);
});

test('daily and live numbers are not compared with each other', async () => {
  const daily = { ...row(900), url: 'https://www.chess.com/game/daily/900' };
  const { run, statuses } = setup((url, _n, elapsed) => [200, url.endsWith('/archives') ? archives(['2026/10'])
    : { games: [daily, row(100), ...(elapsed > 5000 ? [{ ...daily, url: 'https://www.chess.com/game/daily/950' }] : [])] }]);
  assert.equal((await run({ gameId: '950', daily: true })).gameId, '950');
  assert.ok(!statuses.some(({ step }) => step === 'older'));
});

test('last month is asked for again when its first answer failed', async (t) => {
  quiet(t);
  let failed = false;
  const { run } = setup((url) => {
    if (url.endsWith('/archives')) return [200, archives([])];
    if (!url.endsWith('/2026/11')) return [200, { games: [row(900)] }];
    if (!failed) { failed = true; return [500]; }
    return [200, { games: [row(500)] }];
  });
  assert.equal((await run()).gameId, '500');
});

test('an older month that fails once is read again at the end', async (t) => {
  quiet(t);
  let failed = false;
  const { run } = setup((url) => {
    if (url.endsWith('/archives')) return [200, archives(['2026/08', '2026/09'])];
    if (!url.endsWith('/2026/09')) return [200, { games: [row(900)] }];
    if (!failed) { failed = true; return [500]; }
    return [200, { games: [row(500)] }];
  });
  assert.equal((await run()).gameId, '500');
});

test('a name nobody has ends at once and says so', async () => {
  const { run, waited } = setup(() => [404]);
  await assert.rejects(run({ players: ['Mistyped'] }), (error) => error.kind === 'no-player' && /mistyped/.test(error.message));
  assert.equal(waited(), 0);
});

test('one unknown name among several does not end the search', async () => {
  const { run } = setup((url) => (url.includes('/ghost/') ? [404] : [200, url.endsWith('/archives') ? archives([]) : { games: [row(500)] }]));
  assert.equal((await run({ players: ['ghost', 'Alice'] })).gameId, '500');
});

test('one dropped request does not end the search', async (t) => {
  quiet(t);
  const { run } = setup((_url, n) => { if (n === 1) throw new TypeError('network'); return [200, { games: [row(500)] }]; });
  assert.equal((await run()).gameId, '500');
});

test('steady server errors are reported as errors, not as "not published"', async (t) => {
  quiet(t);
  await assert.rejects(setup(() => [500]).run(), { kind: 'http' });
  await assert.rejects(setup(() => { throw new TypeError('x'); }).run(), { kind: 'network' });
  await assert.rejects(setup(() => [200, { nothing: true }]).run(), { kind: 'http' });
});

test('a rate limit gets one full pause, then an answer or an error', async (t) => {
  quiet(t);
  const { run, statuses, waited } = setup((_url, _n, elapsed) => (elapsed < 60_000 ? [429] : [200, { games: [row(500)] }]));
  assert.equal((await run()).gameId, '500');
  assert.ok(statuses.some(({ step }) => step === 'paused'));
  assert.ok(waited() >= 60_000);
  await assert.rejects(setup(() => [429]).run(), (error) => error instanceof ChessComError && error.kind === 'rate-limited');
});

test('malformed rows are skipped and a variant is refused', async () => {
  const good = setup(() => [200, { games: [null, {}, { url: 5 }, row(500, { pgn: '' }), row(500)] }]);
  assert.equal((await good.run()).gameId, '500');
  await assert.rejects(setup(() => [200, { games: [row(500, { rules: 'chess960' })] }]).run(), { kind: 'unsupported' });
});

test('a month with unreadable rows still says whether the game is newer', async () => {
  const { run } = setup((_url, _n, elapsed) => [200, { games: elapsed > 5000 ? [null, row(500)] : [null, { url: 7 }, row(1)] }]);
  assert.equal((await run()).gameId, '500');
});

test('without a player the page is told to ask for one', async () => {
  const { run, calls } = setup(() => [200, { games: [] }]);
  await assert.rejects(run({ players: ['', '../x'] }), { kind: 'need-player' });
  assert.equal(calls.length, 0);
});

test('cancelling stops the search before the next request', async () => {
  let cancelled = false;
  const { run, calls } = setup(() => { cancelled = true; return [200, { games: [row(1)] }]; });
  await assert.rejects(run({ isCancelled: () => cancelled }), { kind: 'cancelled' });
  assert.equal(calls.length, 1);
});

test('a Lichess request goes to Lichess and keeps the account', async () => {
  const clients = { lichess: { game: async (id) => ({ gameId: `lichess:${id}` }) } };
  assert.deepEqual(await findGame({ site: 'lichess', gameId: 'q7ZvsdUF', account: 'me' }, { clients }), { gameId: 'lichess:q7ZvsdUF', accountUsername: 'me' });
});

test('a Lichess game that ended a moment ago is asked for again, and one still being played is refused', async () => {
  const unfinished = () => { throw Object.assign(new Error('not finished'), { kind: 'unfinished' }); };
  const run = async (finishedAfter) => {
    let asked = 0;
    const waits = [];
    const clients = { lichess: { game: async (id) => (++asked > finishedAfter ? { gameId: `lichess:${id}` } : unfinished()) } };
    const result = await findGame({ site: 'lichess', gameId: 'q7ZvsdUF' }, { clients, sleep: async (ms) => waits.push(ms) }).catch((error) => error.kind);
    return { result: result.gameId ?? result, waits: waits.length };
  };
  assert.deepEqual(await run(1), { result: 'lichess:q7ZvsdUF', waits: 1 });
  assert.deepEqual(await run(99), { result: 'unfinished', waits: 2 });
});

test('a list of archives that could not be read is asked for again, and the old game is found', async (t) => {
  quiet(t);
  let asked = 0;
  const { run, waited } = setup((url) => {
    if (url.endsWith('/archives')) return ++asked === 1 ? [500] : [200, archives(['2026/09'])];
    return [200, { games: url.endsWith('/2026/09') ? [row(500)] : [row(900)] }];
  });
  assert.equal((await run()).gameId, '500');
  assert.ok(waited() < 60_000, `took ${waited()} ms`);
});

test('archives that keep failing end the search of an old game with the reason', async (t) => {
  quiet(t);
  const { run, waited } = setup((url) => (url.endsWith('/archives') ? [500] : [200, { games: [row(900)] }]));
  await assert.rejects(run(), (error) => error instanceof ChessComError);
  assert.ok(waited() < 120_000, `took ${waited()} ms`);
});

test("a mistyped player is reported at once, even when the reader's own games could be searched", async (t) => {
  quiet(t);
  for (const id of [900, 100]) {
    const { run, waited } = setup((url) => (url.includes('alicce') ? [404]
      : [200, url.endsWith('/archives') ? archives(['2026/09']) : { games: [row(id)] }]));
    await assert.rejects(run({ players: ['alicce'], account: 'reader' }), /no player called alicce\./);
    // The names the game's page gave are right, and don't hide the mistake in the typed one.
    await assert.rejects(run({ players: ['alicce', 'Bob'], typed: 'alicce', account: 'Bob' }), /no player called alicce\./);
    assert.ok(waited() < 10_000, `took ${waited()} ms`);
  }
});

test('a month that never loaded is not called a month without the game', async (t) => {
  quiet(t);
  const { run } = setup((url) => {
    if (url.endsWith('/archives')) return [200, archives([])];
    return url.includes('/alice/') && url.endsWith('/2026/12') ? [500] : [200, { games: [row(900)] }];
  });
  await assert.rejects(run({ account: 'reader' }), /couldn't be read/);
});

test('the saved name finds the game but is not kept with it', async () => {
  const found = setup(() => [200, { games: [row(500)] }]);
  const payload = await found.run({ players: [], account: 'bob', savedAccount: true });
  assert.deepEqual([payload.playedColor, payload.accountUsername], ['b', null]);
});
