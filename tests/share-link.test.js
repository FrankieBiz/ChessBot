import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { MAX_REVIEW_PLIES, effectiveGameResult, parseReviewGame } from '../analysis.js';
import {
  LINK_MESSAGES, MAX_DECODED_BYTES, MAX_LINK_LENGTH, SharedLinkError, WEB_APP_URL, decodeGame, encodeGame, gameToShare,
  shareLink, sharedGameCode, sharedGamePayload, sharedGamePgn,
} from '../share-link.js';
import { confirmedSide } from '../weakness.js';

const lichess = JSON.parse(await readFile(new URL('./fixtures/lichess-games.json', import.meta.url), 'utf8'));
const longGame = await readFile(new URL('./fixtures/long-538.pgn', import.meta.url), 'utf8');
const OPERA = '[White "Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 ' +
  '6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';

function read(pgn, extra = {}) {
  const { headers, positions } = parseReviewGame(pgn);
  return {
    headers, positions, result: effectiveGameResult(headers, positions),
    white: { username: headers.White, rating: Number(headers.WhiteElo) || null },
    black: { username: headers.Black, rating: Number(headers.BlackElo) || null },
    ...extra,
  };
}
const moves = ({ positions }) => positions.slice(1).map(({ move }) => move.uci);
const open = async (game) => decodeGame(await encodeGame(game));
/** A link as someone else might write one: any fields, compressed the same way. */
async function forge(fields, version = 1) {
  const text = typeof fields === 'string' ? fields : JSON.stringify(fields);
  const packed = new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate')));
  return `${version}.${Buffer.from(await packed.arrayBuffer()).toString('base64url')}`;
}
const rejects = (code, reason) => assert.rejects(decodeGame(code), (error) => (
  error instanceof SharedLinkError && error.reason === reason && error.message === LINK_MESSAGES[reason]
));

test('a game survives the trip: moves, players, ratings, result, clocks, move and board side', async () => {
  const source = read(lichess.draw.pgn);
  const game = await open(gameToShare({ ...source, ply: 47, orientation: 'b' }));
  assert.equal(game.ply, 47);
  assert.equal(game.orientation, 'b');
  const again = parseReviewGame(sharedGamePgn(game));
  assert.deepEqual(moves(again), moves(source));
  assert.deepEqual(again.positions.map(({ practicalContext }) => practicalContext), source.positions.map(({ practicalContext }) => practicalContext));
  const { White, Black, WhiteElo, BlackElo, Result, TimeControl, Date: date } = again.headers;
  assert.deepEqual({ White, Black, WhiteElo, BlackElo, Result, TimeControl, date }, {
    White: 'Player1', Black: 'Player2', WhiteElo: '2389', BlackElo: '2498', Result: '1/2-1/2', TimeControl: '300+3', date: '2017.12.28',
  });
});

test('an ordinary 80-move game fits in a link under 2,000 characters with its clocks', async () => {
  // The 538-ply fixture cut to 80 moves, with a tenth-of-a-second clock after every move: more digits than most games have.
  const text = longGame.split('\n\n')[1].split(/\s+81\. /)[0];
  let ply = 0;
  const clocked = text.replace(/(\d+\. )?([KQRBNOa-h][^\s]*)/g, (all, number = '', san) => {
    const left = 600 - ply * 3.7 - (ply * 7 % 5) / 10;
    ply++;
    const minutes = String(Math.floor(left / 60)).padStart(2, '0');
    return `${number}${san} {[%clk 0:${minutes}:${(left % 60).toFixed(1).padStart(4, '0')}]}`;
  });
  const source = read(`[White "A_Rather_Long_Username_1"]\n[Black "Another_Long_Username_22"]\n[WhiteElo "1450"]\n[BlackElo "1523"]\n[Date "2026.12.30"]\n[TimeControl "600"]\n[Result "1-0"]\n\n${clocked} 1-0`);
  assert.equal(source.positions.length - 1, 160);
  const { url, clocks } = await shareLink(gameToShare({ ...source, ply: 120 }));
  assert.equal(clocks, true);
  assert.ok(url.startsWith(`${WEB_APP_URL}#g=1.`));
  assert.match(url.slice(WEB_APP_URL.length), /^#g=1\.[A-Za-z0-9_-]+$/);
  assert.ok(url.length < MAX_LINK_LENGTH, `${url.length} characters`);
  const game = await decodeGame(sharedGameCode(new URL(url).hash));
  assert.equal(game.clocks[159], source.positions[160].practicalContext.blackSeconds);
});

test('clock times are dropped before a link gets too long', async () => {
  const { positions } = read(longGame);
  let clock = 1;
  // Times with no pattern to compress, from a small random-number generator.
  const clocks = positions.slice(1).map(() => (clock = clock * 48271 % 2147483647) % 36000 / 10);
  const game = { ...gameToShare({ positions }), clocks };
  const { url, clocks: fitted } = await shareLink(game);
  assert.equal(fitted, false);
  assert.ok(url.length < MAX_LINK_LENGTH, `${url.length} characters`);
  assert.equal((await decodeGame(sharedGameCode(new URL(url).hash))).clocks, null);
});

test('the longest game ChessBot reviews still opens from its link', async () => {
  const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
  const game = { ...gameToShare(read(OPERA)), moves: Array.from({ length: MAX_REVIEW_PLIES }, (_, index) => `${shuffle[index % 4]}`) };
  assert.equal((await open(game)).moves.length, MAX_REVIEW_PLIES);
  await rejects(await encodeGame({ ...game, moves: [...game.moves, 'Nf3'] }), 'damaged');
});

test('hiding names keeps them out of the link', async () => {
  const code = await encodeGame(gameToShare({ ...read(lichess.draw.pgn), hideNames: true }));
  const game = await decodeGame(code);
  assert.deepEqual([game.white, game.black, game.whiteRating], ['', '', 2389]);
  const { headers } = parseReviewGame(sharedGamePgn(game));
  assert.deepEqual([headers.White, headers.Black], ['White', 'Black']);
});

test('a set-up position with Black to move keeps its start and move numbers', async () => {
  const fen = '4k3/7p/8/8/8/8/p6P/4K3 b - - 3 40';
  const source = read(`[SetUp "1"]\n[FEN "${fen}"]\n\n40... a1=Q+ 41. Kd2 Qb2+ *`);
  const game = await open(gameToShare({ ...source, ply: 1 }));
  assert.equal(game.fen, fen);
  const again = parseReviewGame(sharedGamePgn(game));
  assert.deepEqual(moves(again), ['a2a1q', 'e1d2', 'a1b2']);
  assert.equal(again.positions[0].fen, fen);
  assert.equal(again.positions[1].move.number, 40);
});

test('a game that ends in mate keeps its result', async () => {
  const game = await open(gameToShare(read(OPERA)));
  const again = parseReviewGame(sharedGamePgn(game));
  assert.equal(again.headers.Result, '1-0');
  assert.ok(again.positions.at(-1).terminal.checkmate);
  assert.equal(again.headers.Black, 'Duke Karl / Count Isouard');
});

test('a shared game never belongs to the reader, even under the same username', async () => {
  const payload = sharedGamePayload(await open(gameToShare({ ...read(lichess.draw.pgn), orientation: 'b' })));
  assert.deepEqual([payload.viewColor, payload.playedColor, payload.gameId], ['b', 'b', undefined]);
  assert.equal(confirmedSide({ ...payload, white: { username: 'Player1' }, black: { username: 'Player2' } }, 'Player1'), null);
});

test('only a "#g=" hash is a shared game', () => {
  assert.equal(sharedGameCode('#g=1.abc'), '1.abc');
  assert.equal(sharedGameCode('#g=1.abc&utm_source=x'), '1.abc');
  assert.equal(sharedGameCode('#g='), '');
  for (const hash of ['', '#', '#game', '#x=1&g=1.abc', undefined]) assert.equal(sharedGameCode(hash), null);
});

test('damaged, cut and foreign links are refused with a message', async () => {
  const code = await encodeGame(gameToShare(read(OPERA)));
  const middle = Math.floor(code.length / 2);
  const changed = `${code.slice(0, middle)}${code[middle] === 'A' ? 'B' : 'A'}${code.slice(middle + 1)}`;
  for (const bad of ['', '1.', '1', 'abc', '1.%%%', '0.abcd', code.slice(0, -6), changed, `1.${'A'.repeat(9000)}`]) await rejects(bad, 'damaged');
  for (const fields of ['not json', 'null', '[]', '{}', { m: '' }, { m: 7 }, { m: 'e4 <img>' }, { m: 'e4', f: 'x' }, { m: 'e4', f: 5 }]) {
    await rejects(await forge(fields), 'damaged');
  }
  await rejects(await forge({ m: 'e4' }, 2), 'newer');
});

test('a tiny link that unpacks to something huge is stopped at the limit', async () => {
  const bomb = await forge(JSON.stringify({ m: 'e4', w: 'a'.repeat(3_000_000) }));
  assert.ok(bomb.length < 8000, 'small enough to reach the decompressor');
  await rejects(bomb, 'damaged');
  assert.ok(MAX_DECODED_BYTES <= 64_000);
});

test('hostile text in a link stays text, and fields that are not ours are left out', async () => {
  const game = await decodeGame(await forge({
    m: 'e4 e5', w: 'Eve"]\n[Black "Mallory"]\n\n1. d4 *', b: '\u202e<script>alert(1)</script>' + 'x'.repeat(500),
    x: '2000', y: 1e9, r: 'win', t: '600"]', d: 'yesterday', c: 'zz', p: 99, o: '<b>', __proto__: { fen: 'x' }, extra: true,
  }));
  assert.deepEqual([game.whiteRating, game.blackRating, game.result, game.timeControl, game.date, game.clocks, game.ply, game.orientation],
    [null, null, '*', '', '', null, 2, 'w']);
  assert.ok([...game.black].length <= 60 && !/[\u202e\n]/.test(game.white + game.black));
  const { headers, positions } = parseReviewGame(sharedGamePgn(game));
  assert.equal(headers.White, 'Eve"] [Black "Mallory"] 1. d4 *');
  assert.equal(headers.Black, game.black);
  assert.equal(positions.length, 3);
});

test('a clock no game could show is left out without losing the game', async () => {
  const game = await decodeGame(await forge({ m: 'e4 e5 Nf3', t: '600', c: `${(6000).toString(36)},-zzzzzzz,${(20).toString(36)}` }));
  assert.deepEqual(game.clocks, [600, null, 598]);
});

test('an old browser is told so', async () => {
  const code = await encodeGame(gameToShare(read(OPERA)));
  const { DecompressionStream } = globalThis;
  try {
    globalThis.DecompressionStream = undefined;
    await rejects(code, 'unsupported');
  } finally {
    globalThis.DecompressionStream = DecompressionStream;
  }
});
