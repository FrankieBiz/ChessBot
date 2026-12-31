import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  estimateWidth, fitText, shareCardSvg, shareFileName, spriteDefinitions, wrapText, xmlText,
} from '../share-card.js';
import { namingSide } from '../side-text.js';

const sprite = await readFile(new URL('../node_modules/cm-chessboard/assets/pieces/standard.svg', import.meta.url), 'utf8');
const base = {
  sprite, colors: { light: '#f0ead6', dark: '#5f7d4e' },
  fen: 'r2q1rk1/pppnbppp/2np4/4p1Nb/2B1P3/2PP3P/PP1N1PP1/R1BQR1K1 b - - 2 10',
  lastMove: { from: 'f3', to: 'g5' }, reply: { from: 'h5', to: 'd1' },
  moment: { grade: { key: 'blunder', label: 'Blunder', color: '#ca3431' }, move: '10. Ng5', sentence: 'Black wins the queen.' },
  white: { name: 'one', rating: 1240, accuracy: 86 }, black: { name: 'two', rating: null, accuracy: null }, result: '0-1',
};
const count = (text, pattern) => (text.match(pattern) ?? []).length;

test('the card draws every piece, both accuracies and the moment', () => {
  const svg = shareCardSvg(base);
  assert.equal(count(svg, /<use href="#[wb][kqrbnp]"/g), base.fen.split(' ')[0].match(/[a-z]/gi).length);
  for (const expected of ['>86.0<', '>—<', '>10. Ng5<', '>Blunder<', '>0-1<', '>(1240)<', 'Black wins the queen.']) assert.ok(svg.includes(expected), expected);
  assert.equal(count(svg, /<polygon/g) >= 2, true, 'the reply arrow');
});

test('names cannot break out of the picture', () => {
  const svg = shareCardSvg({ ...base, white: { ...base.white, name: '<script>"&\u0007\ud800' } });
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('\u0007'));
  assert.ok(svg.isWellFormed());
  assert.equal(xmlText('a<b>&"\''), 'a&#60;b&#62;&#38;&#34;&#39;');
});

test('the card holds nothing that loads from elsewhere', () => {
  const svg = shareCardSvg(base);
  for (const [, link] of svg.matchAll(/href="([^"]*)"/g)) assert.match(link, /^#/);
  assert.doesNotMatch(svg, /url\(|@import|<image|<foreignObject/i);
});

test('a flipped board mirrors the squares', () => {
  const white = shareCardSvg({ ...base, fen: '8/8/8/8/8/8/8/K7 w - - 0 1', lastMove: null, reply: null });
  const black = shareCardSvg({ ...base, fen: '8/8/8/8/8/8/8/K7 w - - 0 1', lastMove: null, reply: null, orientation: 'b' });
  assert.ok(white.includes('<use href="#wk" transform="translate(0 7) scale(0.025)"'));
  assert.ok(black.includes('<use href="#wk" transform="translate(7 0) scale(0.025)"'));
});

test('a clean game shows its opening instead of a moment', () => {
  const svg = shareCardSvg({ ...base, moment: null, opening: 'Italian Game' });
  assert.ok(svg.includes('Italian Game'));
  assert.ok(!svg.includes('Blunder'));
});

test('long text is cut to fit', () => {
  const name = fitText('A_Very_Long_Username_With_30_Chars', 120, 26, 600);
  assert.ok(name.endsWith('…') && estimateWidth(name, 26, 600) <= 120);
  assert.equal(fitText('short', 500, 20, 400), 'short');
  const rows = wrapText('one two three four five six seven eight nine ten', 90, 20, 3);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => estimateWidth(row, 20) <= 90));
  assert.ok(rows.at(-1).endsWith('…'));
  assert.deepEqual(wrapText('', 90, 20, 3), []);
});

test('a shared sentence names the side instead of saying your', () => {
  assert.equal(namingSide('Black wins your queen.', 'White'), "Black wins White's queen.");
  assert.equal(namingSide('You had a mate; you win a rook and it keeps you ahead.', 'White'), 'White had a mate; White wins a rook and it keeps White ahead.');
});

test('an unreadable piece set is an error, not an empty board', () => {
  assert.throws(() => spriteDefinitions('<html>'), /could not be read/);
});

test('file names are safe', () => {
  assert.equal(shareFileName('Club_Player', 'Ünï/../x'), 'chessbot-club-player-vs-uni-x.png');
  assert.equal(shareFileName('王', ''), 'chessbot-review.png');
});
