import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { parseReviewGame } from '../analysis.js';
import {
  createLichessClient, lichessGameId, lichessPayload, lichessRow, normalizeLichessName, parseNdjson, whyNotReviewable,
} from '../lichess-games.js';

// Real API answers with the players renamed.
const games = JSON.parse(await readFile(new URL('./fixtures/lichess-games.json', import.meta.url), 'utf8'));
const answer = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

test('a game link gives its 8-character ID, and a player link drops the secret suffix', () => {
  for (const link of ['https://lichess.org/q7ZvsdUF', 'https://lichess.org/q7ZvsdUF/black', 'https://lichess.org/q7ZvsdUF#34',
    'https://lichess.org/q7ZvsdUFabcd', 'https://lichess.org/game/q7ZvsdUF', ' https://lichess.org/q7ZvsdUF/white#5 ']) {
    assert.equal(lichessGameId(link), 'q7ZvsdUF', link);
  }
  for (const link of ['https://lichess.org/analysis', 'https://lichess.org/training', 'https://lichess.org/@/someone', 'https://lichess.org/',
    'https://evil.example/q7ZvsdUF', 'http://lichess.org/q7ZvsdUF', 'https://lichess.org.evil.example/q7ZvsdUF', 'q7ZvsdUF', '', null]) {
    assert.equal(lichessGameId(link), null, String(link));
  }
});

test('usernames follow Lichess rules', () => {
  assert.equal(normalizeLichessName(' DrNykterstein '), 'drnykterstein');
  assert.equal(normalizeLichessName('ab'), 'ab');
  for (const bad of ['a', '-abc', 'has space', '../x', 'x'.repeat(31), 7, null]) assert.equal(normalizeLichessName(bad), null);
});

test('a finished game becomes a payload the review can parse, clocks included', () => {
  const payload = lichessPayload(games.draw);
  assert.match(payload.gameId, /^lichess:[A-Za-z0-9]{8}$/);
  assert.equal(payload.timeClass, 'blitz');
  assert.equal(payload.timeControl, '300+3');
  assert.deepEqual([payload.white.result, payload.black.result], ['draw', 'draw']);
  assert.ok(payload.endTime < 1e10, 'seconds, as Chess.com gives them');
  const { positions, headers } = parseReviewGame(payload.pgn, payload.timeControl);
  assert.equal(positions.length - 1, games.draw.moves.split(' ').length);
  assert.equal(headers.Result, '1/2-1/2');
  assert.equal(positions[2].practicalContext.whiteSeconds, 150);
});

test('a row reads from the asked player\'s side', () => {
  const { correspondence } = games;
  const white = lichessRow(correspondence, correspondence.players.white.user.name.toUpperCase());
  const black = lichessRow(correspondence, correspondence.players.black.user.id);
  assert.deepEqual([white.color, white.outcome, white.resultText], ['w', 'win', 'Won by resignation']);
  assert.deepEqual([black.color, black.outcome, black.resultText], ['b', 'loss', 'Lost by resignation']);
  assert.equal(white.timeClass, 'daily');
  assert.equal(white.timeText, 'Correspondence');
  assert.equal(lichessRow(correspondence, 'someoneelse'), null);
  assert.equal(lichessRow(games.draw, games.draw.players.white.user.id).timeText, '5+3 Blitz');
});

test('live games, variants and aborted games are never offered for review', () => {
  assert.equal(whyNotReviewable(games.liveComputer), 'unfinished');
  assert.equal(whyNotReviewable({ ...games.liveThreeCheck, status: 'variantEnd' }), 'variant');
  assert.equal(whyNotReviewable({ ...games.draw, status: 'aborted' }), 'aborted');
  assert.equal(whyNotReviewable({ ...games.draw, moves: '' }), 'empty');
  assert.equal(whyNotReviewable(games.draw), null);
});

test('the computer and players without an account get plain names', () => {
  const finished = { ...games.liveComputer, status: 'resign', winner: 'white' };
  assert.equal(lichessPayload(finished).white.username, 'Stockfish level 5');
  const anonymous = { ...finished, players: { ...finished.players, white: {} } };
  assert.equal(lichessPayload(anonymous).white.username, 'Anonymous');
});

test('an unreadable line does not hide the other games', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.deepEqual(parseNdjson('{"id":1}\n{oops\n\n{"id":2}\n').map(({ id }) => id), [1, 2]);
});

test('recent games ask only for finished standard games and are cached', async () => {
  const asked = [];
  const client = createLichessClient({ fetch: async (url, options) => {
    asked.push([new URL(url), options.headers]);
    return answer([games.draw, games.liveComputer].map((game) => JSON.stringify(game)).join('\n'));
  } });
  const user = games.draw.players.white.user.name;
  const first = await client.recentGames(user, { limit: 5 });
  assert.equal(first.status, 'ok');
  assert.equal(first.games.length, 1);
  await client.recentGames(user, { limit: 5 });
  assert.equal(asked.length, 1);
  const [url, headers] = asked[0];
  assert.equal(url.pathname, `/api/games/user/${user.toLowerCase()}`);
  assert.equal(url.searchParams.get('max'), '5');
  assert.equal(url.searchParams.get('ongoing'), null);
  assert.deepEqual(Object.keys(headers), ['Accept']);
});

test('an unknown player is unavailable, not an error', async () => {
  const client = createLichessClient({ fetch: async () => answer('', 404) });
  assert.deepEqual(await client.recentGames('nobodyhere'), { status: 'unavailable', games: [] });
  assert.deepEqual(await client.recentGames('../etc'), { status: 'unavailable', games: [] });
});

test('after HTTP 429 nothing is sent for a full minute', async () => {
  let time = 1_000_000;
  let sent = 0;
  const client = createLichessClient({ now: () => time, fetch: async () => (++sent === 1 ? answer('', 429) : answer(games.draw)) });
  await assert.rejects(client.game(games.draw.id), { kind: 'rate-limited' });
  time += 59_000;
  await assert.rejects(client.game(games.draw.id), { kind: 'rate-limited' });
  assert.equal(sent, 1);
  time += 2_000;
  assert.equal((await client.game(games.draw.id)).gameId, `lichess:${games.draw.id}`);
});

test('a game still being played is refused, and asking again asks Lichess again', async () => {
  let sent = 0;
  const client = createLichessClient({ fetch: async () => { sent++; return answer(sent === 1 ? { ...games.draw, status: 'started' } : games.draw); } });
  await assert.rejects(client.game(games.draw.id), { kind: 'unfinished' });
  await client.game(games.draw.id);
  assert.equal(sent, 2);
});

test('requests run one at a time', async () => {
  let active = 0;
  let most = 0;
  const client = createLichessClient({ fetch: async () => {
    most = Math.max(most, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return answer('');
  } });
  await Promise.all(['one', 'two', 'three'].map((name) => client.recentGames(name)));
  assert.equal(most, 1);
});

test('network trouble and unreadable answers say so', async (t) => {
  t.mock.method(console, 'warn', () => {});
  await assert.rejects(createLichessClient({ fetch: async () => { throw new TypeError('x'); } }).game('abcdefgh'), { kind: 'network' });
  await assert.rejects(createLichessClient({ fetch: async () => answer('<html>') }).game('abcdefgh'), { kind: 'http' });
  await assert.rejects(createLichessClient({ fetch: async () => answer('', 503) }).game('abcdefgh'), { kind: 'http' });
  await assert.rejects(createLichessClient().game('../x'), { kind: 'not-found' });
});
