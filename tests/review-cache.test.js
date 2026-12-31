import assert from 'node:assert/strict';
import test from 'node:test';

import { parseReviewGame, scoreDecision } from '../analysis.js';
import {
  REVIEW_CACHE_VERSION, createReviewCache, packSnapshot, snapshotFits, snapshotReview, unpackSnapshot,
} from '../review-cache.js';

const PGN = '[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *';
const { positions } = parseReviewGame(PGN);
const evaluation = (pv, cp) => ({ depth: 16, multipv: 1, eval: { type: 'cp', value: cp }, winWhite: 52, pv });
const root = (pv, cp, second) => ({
  ...evaluation(pv, cp), lines: [evaluation(pv, cp), evaluation(second, cp - 10)], bestMove: pv[0],
  secondEval: { type: 'cp', value: cp - 10 }, secondWinWhite: 51, secondMove: second[0], secondPv: second, pvGap: 1,
});
const roots = [root(['e2e4', 'e7e5'], 30, ['d2d4']), root(['e7e5', 'g1f3'], 28, ['c7c5']), root(['g1f3', 'b8c6'], 31, ['f1c4']),
  root(['b8c6', 'f1b5'], 29, ['g8f6']), root(['f1b5', 'a7a6'], 33, ['f1c4'])];
const comparisons = [null, ...roots.slice(0, 4).map((r) => ({ root: r, played: r.lines[0], searchConfidence: 'single' }))];
const review = { positions, comparisons, initialRoots: roots, evals: roots, depth: 16, engine: 'sf19' };

test('a cached review scores exactly as the fresh one', async () => {
  const restored = await unpackSnapshot(await packSnapshot(snapshotReview(review)));
  assert.equal(snapshotFits(restored, { positions, depth: 16, engine: 'sf19' }), true);
  for (let ply = 1; ply < positions.length; ply++) {
    assert.deepEqual(
      scoreDecision(positions[ply - 1], positions[ply], restored.comparisons[ply], 0),
      scoreDecision(positions[ply - 1], positions[ply], comparisons[ply], 0),
    );
  }
});

test('an unfinished review is not stored', () => {
  assert.equal(snapshotReview({ ...review, comparisons: comparisons.with(3, null) }), null);
  assert.equal(snapshotReview({ ...review, evals: roots.with(4, null) }), null);
  assert.equal(snapshotReview({ ...review, positions: [] }), null);
});

test('a stored review is used only for the same moves, engine and version, at the asked depth or deeper', () => {
  const snapshot = snapshotReview(review);
  const wanted = { positions, depth: 16, engine: 'sf19' };
  assert.equal(snapshotFits(snapshot, { ...wanted, depth: 12 }), true);
  assert.equal(snapshotFits(snapshot, { ...wanted, depth: 18 }), false);
  assert.equal(snapshotFits(snapshot, { ...wanted, engine: 'sf19-lite' }), false);
  assert.equal(snapshotFits({ ...snapshot, version: REVIEW_CACHE_VERSION + 1 }, wanted), false);
  const other = parseReviewGame(PGN.replace('Nc6', 'Nf6')).positions;
  assert.equal(snapshotFits(snapshot, { ...wanted, positions: other }), false);
  assert.equal(snapshotFits(null, wanted), false);
  // A damaged entry is a miss, not a crash.
  assert.equal(snapshotFits({ ...snapshot, comparisons: [] }, wanted), false);
  assert.equal(snapshotFits({ ...snapshot, comparisons: snapshot.comparisons.with(2, {}) }, wanted), false);
});

test('without IndexedDB every read is a miss and nothing throws', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const cache = createReviewCache({ indexedDB: null });
  assert.equal(await cache.get('chesscom:1', {}), null);
  assert.equal(await cache.put('chesscom:1', snapshotReview(review)), false);
  assert.equal(await cache.clear(), false);
});

test('an incomplete snapshot is not written', async () => {
  assert.equal(await createReviewCache({ indexedDB: null }).put('chesscom:1', null), false);
});
