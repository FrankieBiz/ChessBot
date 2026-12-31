import assert from 'node:assert/strict';
import test from 'node:test';

import { parseReviewGame } from '../analysis.js';
import { shareCard, shareCardText, shareChoices } from '../share-moment.js';

const { positions } = parseReviewGame('1. e4 e5 2. Nf3 f6 3. Nxe5 fxe5 4. Qh5+ *');
const blunder = { grade: { key: 'blunder', label: 'Blunder', color: '#ca3431', ink: '#11100e' }, sentence: 'White wins your rook.', reply: { from: 'f3', to: 'e5', text: 'x' } };
const players = { white: { username: 'one', rating: 1240 }, black: { username: 'two', rating: null }, accuracy: { w: 91.24, b: null } };

test('the turning point comes first, and the selected move is offered beside it', () => {
  const choices = shareChoices({ invitation: { kind: 'error', ply: 4, color: 'b' }, currentPly: 7, positions });
  assert.deepEqual(choices, [
    { id: 'key', ply: 4, linkPly: 4, title: "Black's turning point", label: 'Turning point: 2... f6' },
    { id: 'selected', ply: 7, linkPly: 7, title: "White's move", label: 'Selected move: 4. Qh5+' },
  ]);
});

test('one choice is enough when the selected move is the turning point or there is none', () => {
  const invitation = { kind: 'error', ply: 4, color: 'b' };
  for (const currentPly of [0, 4]) assert.deepEqual(shareChoices({ invitation, currentPly, positions }).map(({ id }) => id), ['key']);
});

test('a game without mistakes shares its best moment, or its last position', () => {
  assert.equal(shareChoices({ invitation: { kind: 'strong', ply: 7, color: 'w' }, currentPly: 0, positions })[0].title, "White's best moment");
  const [end] = shareChoices({ invitation: { kind: 'start' }, currentPly: 0, positions });
  assert.deepEqual([end.id, end.ply, end.linkPly], ['end', 7, 0]);
  const card = shareCard({ choice: end, positions, moment: blunder, ...players, opening: 'Damiano Defense' });
  assert.equal(card.moment, null);
  assert.equal(card.reply, null);
  assert.deepEqual(card.lastMove, { from: 'd1', to: 'h5' });
  assert.match(shareCardText(card), /^Final position\. Damiano Defense\. Game accuracy: one 91\.2, two no score\.$/);
});

test('the picture names the side and never says your', () => {
  const [choice] = shareChoices({ invitation: { kind: 'error', ply: 4, color: 'b' }, currentPly: 0, positions });
  const card = shareCard({ choice, positions, moment: blunder, ...players, result: '1-0' });
  assert.deepEqual(card.moment, { grade: blunder.grade, move: '2... f6', sentence: "White wins Black's rook." });
  assert.deepEqual(card.reply, { from: 'f3', to: 'e5' });
  assert.equal(card.fen, positions[4].fen);
  assert.equal(shareCardText(card), "Black's turning point: 2... f6, Blunder. White wins Black's rook. Game accuracy: one 91.2, two no score. Result 1-0.");
});

test('hidden names reach neither the picture nor its description', () => {
  const [choice] = shareChoices({ invitation: { kind: 'error', ply: 4, color: 'b' }, currentPly: 0, positions });
  const card = shareCard({ choice, positions, moment: blunder, ...players, hideNames: true, result: '*' });
  assert.deepEqual([card.white.name, card.black.name, card.result], ['White', 'Black', '']);
  assert.doesNotMatch(shareCardText(card), /one|two/);
});

test('a book move is described by its opening', () => {
  const book = { grade: { key: 'book', label: 'Book', color: '#a88865' }, sentence: 'King\'s Pawn Game', reply: null };
  const [, selected] = shareChoices({ invitation: { kind: 'error', ply: 4, color: 'b' }, currentPly: 1, positions });
  assert.match(shareCardText(shareCard({ choice: selected, positions, moment: book, ...players })), /^White's move: 1\. e4, Book\. King's Pawn Game\. Game accuracy/);
});

test('a move without a review yet draws the position alone', () => {
  const [choice] = shareChoices({ invitation: { kind: 'error', ply: 4, color: 'b' }, currentPly: 0, positions });
  assert.equal(shareCard({ choice, positions, moment: null, ...players }).moment, null);
});
