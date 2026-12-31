import assert from 'node:assert/strict';
import test from 'node:test';

import { chessComGameId, normalizeSite, readGameInput, siteOfGame } from '../game-sites.js';
import { gameKeyFor } from '../training-store.js';

test('a stored game knows its site', async () => {
  assert.equal(siteOfGame('123456789'), 'chesscom');
  assert.equal(siteOfGame('lichess:q7ZvsdUF'), 'lichess');
  assert.equal(siteOfGame('manual-1700000000000'), null);
  assert.equal(siteOfGame(null), null);
  assert.equal(normalizeSite('constructor'), 'chesscom');
  assert.equal(normalizeSite('lichess'), 'lichess');
  assert.equal(await gameKeyFor({ gameId: 'lichess:q7ZvsdUF', initialFen: '', history: [] }), 'lichess:q7ZvsdUF');
  assert.equal(await gameKeyFor({ gameId: '123456789', initialFen: '', history: [] }), 'chesscom:123456789');
});

test('Chess.com game links in every form give the ID', () => {
  for (const link of ['https://www.chess.com/game/live/123456789', 'https://www.chess.com/game/daily/123456789?move=4', 'https://chess.com/game/123456789',
    'https://www.chess.com/live/game/123456789', 'https://www.chess.com/analysis/game/live/123456789/review', 'https://www.chess.com/analysis/game/live/123456789?tab=review']) {
    assert.equal(chessComGameId(link), '123456789', link);
  }
  for (const link of ['https://www.chess.com/member/someone', 'https://evilchess.com/game/live/123456789', 'https://www.chess.com/puzzles/problem/123456', 'x']) {
    assert.equal(chessComGameId(link), null, link);
  }
});

test('one box takes a link, a player or a PGN', () => {
  assert.deepEqual(readGameInput('  '), { kind: 'empty' });
  assert.deepEqual(readGameInput('lichess.org/q7ZvsdUF/black'), { kind: 'game', site: 'lichess', id: 'q7ZvsdUF' });
  assert.deepEqual(readGameInput('http://www.chess.com/game/live/123456789'), { kind: 'game', site: 'chesscom', id: '123456789', daily: false });
  assert.equal(readGameInput('https://www.chess.com/game/daily/123456789').daily, true);
  assert.deepEqual(readGameInput('https://lichess.org/@/Some_One'), { kind: 'player', name: 'Some_One', site: 'lichess' });
  assert.deepEqual(readGameInput('https://www.chess.com/member/some-one'), { kind: 'player', name: 'some-one', site: 'chesscom' });
  assert.deepEqual(readGameInput('Some_One'), { kind: 'player', name: 'Some_One' });
  assert.equal(readGameInput('1. e4 e5 2. Nf3').kind, 'pgn');
  assert.equal(readGameInput('1.e4').kind, 'pgn');
  assert.equal(readGameInput('[Event "x"]\n\n1. e4 *').kind, 'pgn');
  assert.equal(readGameInput('https://lichess.org/training').kind, 'unknown');
  assert.equal(readGameInput('https://example.com/q7ZvsdUF').kind, 'unknown');
  assert.equal(readGameInput('hello there').kind, 'unknown');
});
