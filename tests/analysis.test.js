import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeDecision, compareRootMoves, deepCheckDecision, effectiveGameResult, parseReviewGame, scoreDecision } from '../analysis.js';
import { StockfishEngine, cpToWinProbability, summarizeLines, winLossToAccuracy } from '../engine.js';

// Grades now use the same Lichess win-probability curve as accuracy, so derive winWhite from cp.
const line = (uci, _winWhite, cp, depth = 14, continuation = []) => ({
  pv: [uci, ...continuation], winWhite: cpToWinProbability(cp), eval: { type: 'cp', value: cp }, depth,
});

test('PGN replay honors Black-to-move setup positions and actual mate', () => {
  const pgn = '[SetUp "1"]\n[FEN "8/8/8/8/8/5kq1/8/7K b - - 0 19"]\n[Result "0-1"]\n\n19... Qg2# 0-1';
  const { positions } = parseReviewGame(pgn);
  assert.match(positions[0].fen, / b /);
  assert.equal(positions[1].move.uci, 'g3g2');
  assert.deepEqual(positions[1].terminal.wdl, { win: 0, draw: 0, loss: 1000 });
});

test('a claimable repetition retains its history without ending an ongoing game', () => {
  const { positions } = parseReviewGame('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. e4 *');
  assert.equal(positions[8].terminal, null);
  assert.equal(positions[8].searchOptions.history.length, 8);
});

test('outside the top two, the root comparison searches both leaders and the played move together', async () => {
  const { positions } = parseReviewGame('1. a3 *');
  const root = summarizeLines([line('e2e4', 61, 55), line('d2d4', 58, 45)], 'w');
  const engine = { analyzePosition(fen, depth, options) {
    assert.equal(fen, positions[0].fen);
    assert.equal(depth, 14);
    assert.deepEqual(options.searchMoves, ['e2e4', 'd2d4', 'a2a3']);
    assert.equal(options.multiPv, 3);
    return summarizeLines([line('e2e4', 64, 250), line('d2d4', 60, 180), line('a2a3', 52, 50)], 'w');
  } };
  const result = await compareRootMoves(engine, positions[0], 'a2a3', 14, root);
  const scored = scoreDecision(positions[0], positions[1], result, 0);
  assert.ok(Math.abs(scored.winLoss - 16.92) < 0.02);
  assert.equal(scored.cpLoss, 200);
  assert.equal(scored.classification.key, 'mistake');
});

test('the top move scores 100 even when a separate next-position search would swing', () => {
  const { positions } = parseReviewGame('1. e4 *');
  const best = line('e2e4', 62, 65);
  const root = summarizeLines([best, line('d2d4', 51, 6)], 'w');
  const scored = scoreDecision(positions[0], positions[1], { root, played: best }, 0);
  assert.equal(scored.accuracy, 100);
  assert.equal(scored.cpLoss, 0);
});

test('move grades share the Lichess curve with move accuracy, not Stockfish WDL', () => {
  const { positions } = parseReviewGame('1. a3 *');
  // The same decision reads as a 30.7-point WDL loss but a 10.0-point Lichess loss.
  const best = { pv: ['e2e4'], eval: { type: 'cp', value: 110 }, winWhite: 80.65, depth: 16 };
  const played = { pv: ['a2a3'], eval: { type: 'cp', value: 0 }, winWhite: 50, depth: 16 };
  const root = summarizeLines([best, played], 'w');
  const review = scoreDecision(positions[0], positions[1], { root, played }, 0);
  assert.equal(review.classification.key, 'inaccuracy');
  assert.ok(Math.abs(review.winLoss - 9.989528148674822) < 1e-9);
  assert.equal(review.accuracy, winLossToAccuracy(review.winLoss));
  assert.ok(review.accuracy > 60, `expected a 10-point loss to keep useful accuracy, got ${review.accuracy}`);
  // The human-choice model keeps its own WDL-calibrated loss for its trained coefficients.
  assert.ok(Math.abs(review.modelWinLoss - 30.65) < 1e-9);
});

test('uses the pair of recorded clocks at the resulting position and clears missing clocks', () => {
  const pgn = '[TimeControl "180+2"]\n\n1. e4 {[%clk 0:02:58.5]} e5 {[%clk 0:02:59]} ' +
    '2. Nf3 {[%clk 0:02:53]} Nc6 {[%clk 0:02:55]} 3. Bb5 {[%clk 0:02:51]} a6 {[%clk 0:02:53]} ' +
    '4. Ba4 {[%clk 0:02:48]} Nf6 {Black offers draw} {[%clk 0:02:50.5]} 5. O-O Be7 {[%clk 0:02:42]} *';
  const { positions } = parseReviewGame(pgn);
  assert.deepEqual(positions[8].practicalContext, {
    ply: 8, timeControl: { base: 180, increment: 2 }, whiteSeconds: 168, blackSeconds: 170.5,
  });
  assert.equal(positions[9].practicalContext.whiteSeconds, null);
  assert.equal(positions[10].practicalContext.whiteSeconds, null);
});

test('uses the archive time control when the PGN has no tag', () => {
  const { positions } = parseReviewGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *', '300+0');
  assert.deepEqual(positions[8].practicalContext.timeControl, { base: 300, increment: 0 });
});

test('leaves practical points out of the engine accuracy calculation', () => {
  const { positions } = parseReviewGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *');
  const best = line('e1g1', 62, 100);
  const played = line('e1f1', 51, 0);
  const root = summarizeLines([best, played], 'w');
  const result = scoreDecision(positions[8], positions[9], { root, played }, 0);
  assert.ok(Math.abs(result.winLoss - 9.1025897192) < 1e-9);
  assert.equal(result.cpLoss, 100);
  assert.ok(result.practicalImpact?.loss > 0);
  assert.equal(result.accuracy,
    scoreDecision(positions[8], { ...positions[9], practicalContext: null }, { root, played }, 0).accuracy);
});

test('retains a valid baseline when a practical-loss recheck cannot compare all candidates', async () => {
  const { positions } = parseReviewGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *');
  const before = positions[8];
  const after = positions[9];
  const baseline = summarizeLines([line('e1f1', 100, 850), line('e1g1', 99.8, 600)], 'w');
  const deeperRoot = summarizeLines([line('e1f1', 100, 840, 16), line('b1c3', 99.9, 620, 16)], 'w');
  let calls = 0;
  const engine = { analyzePosition(fen, depth, options) {
    calls++;
    assert.equal(depth, 16);
    return deeperRoot;
  } };
  const comparison = await analyzeDecision(engine, before, after, 14, baseline);
  assert.equal(calls, 2);
  assert.equal(comparison.root, baseline);
  assert.equal(comparison.confirmed, undefined);
});

test('recovers a capped baseline comparison by scoring the best and played moves together', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const best = line('e2e4', 60, 80);
  const played = line('a2a3', 59, 75);
  const root = summarizeLines([best, line('d2d4', 60, 80)], 'w');
  const searches = [];
  const engine = { analyzePosition(fen, depth, { searchMoves }) {
    searches.push([depth, searchMoves]);
    if (searches.length === 2) return summarizeLines([best, played], 'w');
    return summarizeLines([best], 'w');
  } };
  const comparison = await analyzeDecision(engine, before, after, 14, root);
  assert.deepEqual(searches, [
    [14, ['e2e4', 'd2d4', 'a2a3']], [14, ['e2e4', 'a2a3']], [16, undefined],
  ]);
  assert.deepEqual(comparison.played, played);
  assert.equal(comparison.root.depth, 14);
  assert.equal(comparison.searchConfidence, 'borderline');
});

test('keeps the complete baseline when the deeper shortlist contains only the played move', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const baseline = summarizeLines([line('e2e4', 63, 110), line('a2a3', 51, 10)], 'w');
  const incomplete = summarizeLines([line('a2a3', 56, 50, 16)], 'w');
  const engine = { analyzePosition() { return incomplete; } };
  const result = await analyzeDecision(engine, before, after, 14, baseline);
  assert.equal(result.root, baseline);
  assert.equal(result.passes.length, 1);
  assert.equal(result.searchConfidence, 'borderline');
});

test('a recheck with no exact result retains the baseline and keeps the Stockfish worker', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const baseline = summarizeLines([line('e2e4', 63, 110), line('a2a3', 51, 10)], 'w');
  const engine = new StockfishEngine('stockfish.js');
  let goCount = 0;
  let terminated = false;
  const worker = {
    postMessage(command) {
      if (!command.startsWith('go ')) return;
      const message = ++goCount === 1
        ? 'info depth 16 score cp 52 lowerbound pv e2e4' : 'info depth 14 score cp 40 pv e2e4';
      queueMicrotask(() => {
        engine.request.onLine(message);
        engine.request.onLine('bestmove e2e4');
      });
    },
    terminate() { terminated = true; },
  };
  engine.worker = worker;
  engine.ready = true;
  try {
    const result = await analyzeDecision(engine, before, after, 14, baseline);
    assert.equal(result.root, baseline);
    assert.equal(result.searchConfidence, 'borderline');
    assert.equal(engine.worker, worker);
    assert.equal(terminated, false);
    assert.equal((await engine.analyzePosition(before.fen, 14, { multiPv: 1 })).bestMove, 'e2e4');
  } finally {
    engine.terminate();
  }
});

test('marks a grade borderline when a required broad search cannot finish', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const first = summarizeLines([line('e2e4', 65.4, 200), line('a2a3', 50, 0)], 'w');
  const second = summarizeLines([line('e2e4', 62.1, 150, 16), line('a2a3', 50, 0, 16)], 'w');
  const searches = [];
  const engine = { analyzePosition(fen, depth) {
    searches.push(depth);
    return second;
  } };
  const result = await analyzeDecision(engine, before, after, 14, first);
  assert.deepEqual(searches, [16, 18]);
  assert.equal(result.root, second);
  assert.equal(result.searchConfidence, 'borderline');
});

test('rechecks moves close to a grade threshold and resolves a grade that moved between depths', async () => {
  const { positions } = parseReviewGame('1. a3 *');
  const first = summarizeLines([line('e2e4', 55, 250), line('a2a3', 52.2, 120)], 'w');
  const second = summarizeLines([line('e2e4', 55, 250, 16), line('a2a3', 51.6, 170, 16)], 'w');
  const third = summarizeLines([line('e2e4', 55, 250, 18), line('a2a3', 51.5, 170, 18),
    line('d2d4', 50, 160, 18)], 'w');
  const searches = [];
  const engine = { analyzePosition(fen, depth, opts) {
    searches.push([depth, opts.multiPv]);
    return searches.length === 1 ? second : third;
  } };
  const result = await analyzeDecision(engine, positions[0], positions[1], 14, first);
  assert.deepEqual(searches, [[16, 2], [18, 3]]);
  assert.equal(result.root.depth, 18);
  assert.equal(result.searchConfidence, 'stable');
});

test('does not confirm special praise when the winning gap disappears at the next depth', async () => {
  const { positions } = parseReviewGame('1. e4 *');
  const first = summarizeLines([line('e2e4', 67, 250), line('d2d4', 41, -200)], 'w');
  const second = summarizeLines([line('e2e4', 61, 250, 16), line('d2d4', 57, 200, 16)], 'w');
  const third = summarizeLines([line('e2e4', 61, 250, 18), line('d2d4', 59, 200, 18),
    line('c2c4', 57, 180, 18)], 'w');
  let calls = 0;
  const engine = { analyzePosition() { return calls++ === 0 ? second : third; } };
  const comparison = await analyzeDecision(engine, positions[0], positions[1], 14, first);
  const result = scoreDecision(positions[0], positions[1], comparison, 0);
  assert.equal(calls, 2);
  assert.equal(result.classification.key, 'best');
  assert.equal(comparison.confirmed, false);
});

test('an equally evaluated alternative earns Best without sole-move praise', () => {
  const { positions } = parseReviewGame('1. d4 *');
  const best = line('e2e4', 54, 32);
  const played = line('d2d4', 54, 32);
  const root = summarizeLines([best, played], 'w');
  const review = scoreDecision(positions[0], positions[1], { root, played, confirmed: true }, 0);
  assert.equal(review.classification.key, 'best');
  assert.equal(review.accuracy, 100);
});

test('checks a Miss with the same opponent move context used by the final grade', async () => {
  const { positions } = parseReviewGame('1. a3 *');
  const first = summarizeLines([line('e2e4', 64, 160), line('a2a3', 51, 40)], 'w');
  const second = summarizeLines([line('e2e4', 66, 180, 16), line('a2a3', 53, 40, 16)], 'w');
  const third = summarizeLines([line('e2e4', 66.2, 185, 18), line('a2a3', 53, 40, 18),
    line('c2c4', 51, 35, 18)], 'w');
  let searches = 0;
  const engine = { analyzePosition() { return searches++ === 0 ? second : third; } };
  const result = await analyzeDecision(engine, positions[0], positions[1], 14, first, 20);
  assert.equal(searches, 2);
  assert.equal(result.searchConfidence, 'stable');
  assert.equal(scoreDecision(positions[0], positions[1], result, 20).classification.key, 'miss');
});

test('keeps clock annotations and later moves after a PGN line comment with braces', () => {
  const pgn = '[TimeControl "300"]\n\n1. e4 ; note {literal braces}\n{[%clk 0:04:59]} e5 2. Nf3 Nc6 *';
  const { positions } = parseReviewGame(pgn);
  assert.equal(positions.length, 5);
  assert.equal(positions[1].practicalContext.whiteSeconds, 299);
});

test('the broad pass runs when the label is at risk and skips stable same-grade drift', async () => {
  const { needsBroaderSearch } = await import('../analysis.js');
  const pass = (key, winLoss) => ({ key, winLoss });
  // The grade changed between depths.
  assert.equal(needsBroaderSearch(pass('mistake', 29), pass('blunder', 31)), true);
  // Praise must hold its loss as well as its label.
  assert.equal(needsBroaderSearch(pass('great', 0), pass('great', 3)), true);
  assert.equal(needsBroaderSearch(pass('great', 0), pass('great', 1)), false);
  // A blunder drifting deeper into blunder territory, or an inaccuracy moving inside its band, is settled.
  assert.equal(needsBroaderSearch(pass('blunder', 35), pass('blunder', 40)), false);
  assert.equal(needsBroaderSearch(pass('inaccuracy', 9.8), pass('inaccuracy', 7.2)), false);
  // A mistake sliding toward the Inaccuracy line at the same rate would reach it.
  assert.equal(needsBroaderSearch(pass('mistake', 15.4), pass('mistake', 12.1)), true);
  assert.equal(needsBroaderSearch(pass('mistake', 15.4), pass('mistake', 12.1), 'grade-change'), false);
  // Small movements never trigger it, and the benchmark modes keep their meaning.
  assert.equal(needsBroaderSearch(pass('mistake', 12), pass('mistake', 10.5)), false);
  assert.equal(needsBroaderSearch(pass('blunder', 35), pass('blunder', 40), 'unstable'), true);
  assert.equal(needsBroaderSearch(pass('mistake', 29), pass('blunder', 31), 'never'), false);
});

test('Deep Check reranks the played move at the discovery depth and flags a changed grade', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const searches = [];
  const engine = { analyzePosition(fen, depth, { multiPv, nodes, searchMoves }) {
    searches.push({ depth, multiPv, nodes, searchMoves });
    if (!searchMoves) return summarizeLines([
      line('e2e4', 70, 155, depth - 1), line('d2d4', 62, 110, depth - 1),
      line('c2c4', 59, 90, depth - 1),
    ], 'w');
    const played = line('a2a3', depth === 17 ? 48 : 53, depth === 17 ? 25 : 60, depth);
    return summarizeLines([
      line('e2e4', 69, 154, depth), line('d2d4', 63, 110, depth), line('c2c4', 59, 90, depth), played,
    ], 'w');
  } };
  const comparison = await deepCheckDecision(engine, before, after, 16, 0);
  assert.deepEqual(searches.map(({ depth, multiPv }) => [depth, multiPv]), [[18, 3], [17, 4], [20, 3], [19, 4]]);
  assert.equal(searches.reduce((sum, { nodes }) => sum + nodes, 0), 9_000_000);
  assert.deepEqual(searches[1].searchMoves, ['e2e4', 'd2d4', 'c2c4', 'a2a3']);
  assert.deepEqual(comparison.passes.map(({ depth, key }) => ({ depth, key })), [
    { depth: 17, key: 'mistake' }, { depth: 19, key: 'inaccuracy' },
  ]);
  assert.ok(Math.abs(comparison.passes[0].winLoss - 11.5083200775) < 1e-9);
  assert.ok(Math.abs(comparison.passes[1].winLoss - 8.307231593) < 1e-9);
  assert.equal(comparison.searchConfidence, 'borderline');
  assert.equal(scoreDecision(before, after, comparison, 0).depth, 19);
});

test('Deep Check declines truncated, mixed-depth, and non-deeper evidence', async () => {
  const { positions: [before, after] } = parseReviewGame('1. a3 *');
  const incomplete = summarizeLines([line('a2a3', 60, 90, 20)], 'w');
  const mixed = summarizeLines([
    line('e2e4', 70, 150, 21), line('a2a3', 60, 90, 20), line('d2d4', 55, 45, 21),
  ], 'w');
  const shallower = summarizeLines([
    line('e2e4', 70, 150, 16), line('a2a3', 60, 90, 16), line('d2d4', 55, 45, 16),
  ], 'w');
  for (const root of [incomplete, mixed, shallower]) {
    const engine = { analyzePosition() { return root; } };
    assert.equal(await deepCheckDecision(engine, before, after, 16, 0), null);
  }
});

test('Deep Check accepts a single complete mating comparison and skips a forced move', async () => {
  const pgn = '[SetUp "1"]\n[FEN "8/8/8/8/8/5kq1/8/7K b - - 0 19"]\n[Result "0-1"]\n\n19... Qg2# 0-1';
  const { positions: [before, after] } = parseReviewGame(pgn);
  const mate = { ...line('g3g2', 0, 0, 21), eval: { type: 'mate', value: -1 } };
  const full = summarizeLines([mate, line('g3h3', 2, -480, 21), line('g3g1', 9, -260, 21)], 'b');
  let searches = 0;
  const engine = { analyzePosition() { return searches++ === 0 ? full : summarizeLines([mate], 'b'); } };
  const comparison = await deepCheckDecision(engine, before, after, 20, 0);
  assert.equal(comparison.searchConfidence, 'single');
  assert.equal(comparison.confirmed, false);
  assert.deepEqual(scoreDecision(before, after, comparison, 0).playedEval, { type: 'mate', value: -1 });
  const forcedPgn = '[SetUp "1"]\n[FEN "7k/8/8/8/8/8/6q1/7K w - - 0 1"]\n\n1. Kxg2 1/2-1/2';
  const { positions: [forcedBefore, forcedAfter] } = parseReviewGame(forcedPgn);
  assert.equal(forcedBefore.legalMoves, 1);
  assert.equal(await deepCheckDecision(engine, forcedBefore, forcedAfter, 20, 0), null);
  assert.equal(searches, 2);
});

test('Deep Check corroborates praise from two distinct deeper depths', async () => {
  const { positions: [before, after] } = parseReviewGame('1. e4 *');
  const engine = { analyzePosition(fen, depth) {
    return summarizeLines([
      line('e2e4', 68, 155, depth), line('d2d4', 42, -100, depth), line('c2c4', 40, -120, depth),
    ], 'w');
  } };
  const comparison = await deepCheckDecision(engine, before, after, 12);
  assert.deepEqual(comparison.passes.map(({ depth }) => depth), [18, 20]);
  assert.equal(comparison.searchConfidence, 'stable');
  assert.equal(scoreDecision(before, after, comparison, 0).classification.key, 'great');
});

test('an unterminated quoted tag with escaped quotes is rejected in linear time', () => {
  const pgn = '1. e4 e5 ' + '"\\'.repeat(128000);
  const start = performance.now();
  // The page shows plain words; the parser's own error is kept for the console.
  assert.throws(() => parseReviewGame(pgn), ({ message, cause }) => /^ChessBot couldn't read this PGN\./.test(message) &&
    cause.name === 'SyntaxError' && /^Expected .* but "\\"" found\.$/.test(cause.message));
  const ms = performance.now() - start;
  assert.ok(ms < 2000, `parsing took ${Math.round(ms)} ms`);
});

test('quoted tag values still keep braces and semicolons inside them as text', () => {
  const pgn = '[Event "A {brace} ; semi"]\n[White "W"]\n[Black "B"]\n\n1. e4 {ok} e5 *';
  const { headers, positions } = parseReviewGame(pgn);
  assert.equal(positions.length, 3);
  assert.match(headers.Event, /\{brace\} ; semi/);
});

const knightShuffle = (plies) => {
  const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
  const sans = Array.from({ length: plies }, (_, i) => cycle[i % 4]);
  return sans.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ') + ' *';
};

test('a game longer than 1,200 plies is refused with a readable length message', () => {
  assert.throws(() => parseReviewGame(knightShuffle(1300)), /too long to review \(650 moves\).*up to 600 moves/);
});

test('a 538-ply game, the longest recorded serious game, still parses', async () => {
  // A legal game with no fivefold repetition or 75-move draw (scripts/make-legal-game.mjs); a knight shuffle
  // that long would now be refused as a fivefold repetition.
  const { readFileSync } = await import('node:fs');
  const { positions } = parseReviewGame(readFileSync(new URL('./fixtures/long-538.pgn', import.meta.url), 'utf8'));
  assert.equal(positions.length, 539);
  assert.equal(positions.at(-1).searchOptions.history.length, 538);
});

test('a decisive or drawn Result that contradicts a checkmate on the board is refused', () => {
  assert.throws(() => parseReviewGame('1. f3 e5 2. g4 Qh4# 1-0'), /says 1-0, but the game ends in checkmate.*0-1/);
  assert.throws(() => parseReviewGame('1. f3 e5 2. g4 Qh4# 1/2-1/2'), /says 1\/2-1\/2, but the game ends in checkmate.*0-1/);
  // Final review N1: a movetext marker used to overwrite an explicit contradictory Result tag in chess.js.
  assert.throws(() => parseReviewGame('[Result "1-0"]\n\n1. f3 e5 2. g4 Qh4# 0-1'), /says 1-0, but the game ends in checkmate.*0-1/);
  assert.throws(() => parseReviewGame('[Result "1-0"]\n\n1. f3 e5 2. g4 Qh4# *'), /says 1-0, but the game ends in checkmate.*0-1/);
});

test('a checkmate with the matching result, and resignations and timeouts on open boards, still parse', () => {
  assert.equal(parseReviewGame('1. f3 e5 2. g4 Qh4# 0-1').headers.Result, '0-1');
  assert.equal(parseReviewGame('1. f3 e5 2. g4 Qh4# *').positions.length, 5);
  assert.equal(parseReviewGame('1. e4 e5 2. Nf3 1-0').headers.Result, '1-0');
  assert.equal(parseReviewGame('1. e4 e5 2. Nf3 0-1').headers.Result, '0-1');
  assert.equal(parseReviewGame('1. e4 e5 2. Nf3 1/2-1/2').headers.Result, '1/2-1/2');
});

test('a paste with several games is refused with a readable message', () => {
  const one = (white) => `[Event "Casual"]\n[White "${white}"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:03:00]} e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n`;
  assert.throws(() => parseReviewGame(`${one('A')}\n${one('C')}`), /several games\. Paste one game at a time/);
  assert.equal(parseReviewGame(one('A')).positions.length, 8);
});

test('conflicting duplicate White or Black tags are refused, so the wrong side is never credited', () => {
  const body = '\n\n1. f3 e5 2. g4 Qh4# 0-1';
  assert.throws(() => parseReviewGame('[White "Alice"]\n[White "Carol"]\n[Black "Alice"]' + body), /two different White players/);
  assert.throws(() => parseReviewGame('[White "Carol"]\n[Black "Alice"]\n[Black "Bob"]' + body), /two different Black players/);
  // The same value twice is harmless.
  assert.equal(parseReviewGame('[White "Carol"]\n[White "Carol"]\n[Black "Alice"]' + body).headers.White, 'Carol');
});

test('moves after a draw by insufficient material are refused', () => {
  const pgn = '[SetUp "1"]\n[FEN "7k/8/8/8/8/8/1r6/K7 w - - 0 1"]\n\n1. Kxb2 Kg8 *';
  assert.throws(() => parseReviewGame(pgn), /ended in a draw by insufficient material after 1\. Kxb2/);
  // Ending on the drawn position is fine, as is a claimable repetition that play continues past.
  assert.equal(parseReviewGame('[SetUp "1"]\n[FEN "7k/8/8/8/8/8/1r6/K7 w - - 0 1"]\n\n1. Kxb2 1/2-1/2').positions.length, 2);
  assert.equal(parseReviewGame('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. e4 *').positions.length, 10);
});

test('tag values that look like markup are shown as a neutral label, and ordinary names are unchanged', async () => {
  const { displayTagText } = await import('../analysis.js');
  assert.equal(displayTagText('<b>Alice</b>', 'White'), 'White');
  assert.equal(displayTagText('<script>window.cbMarker=1</script>', 'Black'), 'Black');
  assert.equal(displayTagText('<i>Opening</i>', ''), '');
  for (const name of ['Alice', 'אליס', 'محمد', 'Ωmega', 'Alice <3', 'a < b > c', 'R♚']) assert.equal(displayTagText(name, 'White'), name);
  assert.equal(displayTagText('', 'White'), 'White');
  assert.equal(displayTagText(undefined, 'Black'), 'Black');
});

test('a quote inside a single comment does not stop the next adjacent comments from merging', () => {
  for (const pgn of ['1. e4 { comment " } e5 {a} {b} *', '1. e4 ; comment with " quote\ne5 {a} {b} *']) {
    const { positions } = parseReviewGame(pgn);
    assert.equal(positions.length, 3, pgn);
  }
});

test('tag text inside comments, and braces inside tag values, do not confuse the several-games and player checks', async () => {
  const { hasSeveralGames } = await import('../analysis.js');
  assert.equal(hasSeveralGames('[Event "A {1"]\n[White "A"]\n\n1. e4 *\n\n[White "B"]\n\n1. d4 *'), true);
  const commented = '[White "Alice"]\n[Black "Bob"]\n\n1. e4 {\n[White "Carol"]\n} e5 *';
  assert.equal(hasSeveralGames(commented), false);
  assert.equal(parseReviewGame(commented).headers.White, 'Alice');
});

const shuffleMoves = (plies) => knightShuffle(plies).replace(/ \*$/, '');

test('a game that plays on after a fivefold repetition is refused', () => {
  // The start position occurs for the fifth time after 16 plies of knight moves.
  assert.throws(() => parseReviewGame(`${shuffleMoves(17)} *`), /continues after the game was drawn by fivefold repetition after 8\.\.\. Ng8/);
});

test('a game that ends in a fivefold repetition is accepted, with or without a draw result', () => {
  assert.equal(parseReviewGame(`${shuffleMoves(16)} 1/2-1/2`).positions.length, 17);
  assert.equal(parseReviewGame(`${shuffleMoves(16)} *`).positions.length, 17);
  // Four occurrences are not an automatic draw.
  assert.equal(parseReviewGame(`${shuffleMoves(13)} *`).positions.length, 14);
});

test('a game that plays on after the 75-move rule is refused, and one that ends there is accepted', () => {
  // The half-move clock starts at 148, so two quiet moves reach 150 (75 moves by each side).
  const setUp = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 148 80"]\n\n';
  assert.throws(() => parseReviewGame(`${setUp}80. Ra2 Kd7 81. Ra3 *`), /continues after the game was drawn by the 75-move rule after 80\.\.\. Kd7/);
  assert.equal(parseReviewGame(`${setUp}80. Ra2 Kd7 1/2-1/2`).positions.length, 3);
  // A pawn move or capture resets the count.
  assert.equal(parseReviewGame('[SetUp "1"]\n[FEN "4k3/p7/8/8/8/8/8/R3K3 b - - 148 80"]\n\n80... a6 81. Ra2 Kd7 82. Ra3 *').positions.length, 5);
});

test('a long run of blank lines is read in linear time by the parser and the side picker', async () => {
  // Final review M3: a multiline ^\s* rescanned every remaining blank line at each line start.
  const { pgnSideFor } = await import('../weakness.js');
  const pgn = '[White "A"]\n[Black "B"]' + '\n'.repeat(64000) + '1. e4 *';
  let start = performance.now();
  assert.equal(pgnSideFor(pgn, ['a']), 'w');
  const picker = performance.now() - start;
  start = performance.now();
  assert.equal(parseReviewGame(pgn).positions.length, 2);
  const parser = performance.now() - start;
  assert.ok(picker < 250, `side picker took ${Math.round(picker)} ms`);
  assert.ok(parser < 250, `parser took ${Math.round(parser)} ms`);
});

test('tags are read as complete pairs, wherever the line breaks fall', async () => {
  // Final review M1: line-based checks missed a second White tag on the same line and split one tag into two games.
  const { pgnSideFor } = await import('../weakness.js');
  const { readTags } = await import('../analysis.js');
  const sameLine = '[White "Alice"] [White "Carol"] [Black "Bob"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
  assert.throws(() => parseReviewGame(sameLine), /two different White players \("Alice" and "Carol"\)/);
  assert.equal(pgnSideFor(sameLine, ['Alice']), null);

  const split = '[White\n"Alice"]\n[Black "Bob"]\n\n1. e4 *';
  assert.equal(parseReviewGame(split).headers.White, 'Alice');
  assert.equal(pgnSideFor(split, ['alice']), 'w');

  assert.equal(pgnSideFor('[White "Carol"] [Black "Alice"]\n\n1. e4 *', ['alice']), 'b');
  assert.deepEqual(readTags('[Event "A {1"] ; note\n[White "Al\\"ice"]\n1. e4 {[White "X"]} *'), {
    tags: [{ name: 'Event', value: 'A {1' }, { name: 'White', value: 'Al"ice' }], severalGames: false,
  });
  assert.equal(readTags('[White "A"]\n1. e4 *\n\n[White "B"]\n1. d4 *').severalGames, true);
});

test('automatic draws score as draws: a decisive result is refused and an unfinished one is drawn', () => {
  // Final review M2.
  const rook = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 148 80"]\n\n';
  assert.throws(() => parseReviewGame(`${rook}80. Ra2 Kd7 1-0`), /says 1-0, but the game ended in a draw by the 75-move rule/);
  assert.throws(() => parseReviewGame(`${shuffleMoves(16)} 1-0`), /says 1-0, but the game ended in a draw by fivefold repetition/);
  const unfinished = parseReviewGame(`${shuffleMoves(16)} *`).positions.at(-1);
  assert.equal(unfinished.terminal?.winWhite, 50);
  assert.equal(parseReviewGame(`${rook}80. Ra2 Kd7 *`).positions.at(-1).terminal?.winWhite, 50);
});

test('play from a position that is already an automatic draw is refused', () => {
  assert.throws(() => parseReviewGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 150 80"]\n\n80. Ra2 *'),
    /starts from a position that is already drawn by the 75-move rule/);
  assert.throws(() => parseReviewGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/4K3 w - - 0 1"]\n\n1. Kd2 *'),
    /starts from a position that is already drawn by insufficient material/);
});

test('checkmate on the 150th half-move without a capture or pawn move still wins', () => {
  const { positions, headers } = parseReviewGame('[SetUp "1"]\n[FEN "k7/8/1K6/8/8/8/8/7R w - - 149 80"]\n\n80. Rh8# 1-0');
  assert.equal(headers.Result, '1-0');
  assert.equal(positions.at(-1).terminal.winWhite, 100);
});

test('tag reading shares escape and comment line-ending rules with the parser', async () => {
  const { readTags } = await import('../analysis.js');
  const backslashConflict = '[White "Alice"] [White "A\\lice"] [Black "Bob"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
  assert.throws(() => parseReviewGame(backslashConflict), /two different White players/);
  assert.throws(() => parseReviewGame('[White "Alice"]\n[White "A\\lice"]\n[Black "Bob"]\n\n1. e4 *'), /two different White players/);

  const singleUnknownEscape = '[White "A\\lice"] [Black "Bob"]\n\n1. e4 *';
  assert.equal(readTags(singleUnknownEscape).tags[0].value, 'A\\lice');
  assert.equal(parseReviewGame(singleUnknownEscape).headers.White, 'A\\lice');

  for (const comment of ['% ignored', '; ignored']) {
    const crSplit = `[White "Alice"]\n${comment}\r[White "Carol"]\n\n1. e4 *`;
    assert.deepEqual(readTags(crSplit).tags.map((tag) => tag.value), ['Alice', 'Carol']);
    assert.throws(() => parseReviewGame(crSplit), /two different White players/);
  }
  const afterCr = '[White "Alice"]\r% ignored\r[White "Carol"]\n\n1. e4 *';
  assert.deepEqual(readTags(afterCr).tags.map((tag) => tag.value), ['Alice', 'Carol']);
  assert.throws(() => parseReviewGame(afterCr), /two different White players/);
});

test('stalemate rejects decisive results and forced outcomes derive an effective result when unspecified', () => {
  const stalemateSetup = '[SetUp "1"]\n[FEN "k7/8/1QK5/8/8/8/8/8 w - - 0 1"]\n\n';
  assert.throws(() => parseReviewGame(`${stalemateSetup}1. Qc7 1-0`), /says 1-0, but the game ended in a draw by stalemate/);
  assert.throws(() => parseReviewGame(`[Result "0-1"]\n${stalemateSetup}1. Qc7 *`), /says 0-1, but the game ended in a draw by stalemate/);

  const stalemate = parseReviewGame(`${stalemateSetup}1. Qc7 *`);
  assert.equal(stalemate.headers.Result, '*');
  assert.equal(stalemate.positions.at(-1).terminal.winWhite, 50);
  assert.equal(effectiveGameResult(stalemate.headers, stalemate.positions), '1/2-1/2');

  const rook75 = parseReviewGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 148 80"]\n\n80. Ra2 Kd7 *');
  assert.equal(rook75.headers.Result, '*');
  assert.equal(effectiveGameResult(rook75.headers, rook75.positions), '1/2-1/2');

  const mate = parseReviewGame('1. f3 e5 2. g4 Qh4# *');
  assert.equal(mate.headers.Result, '*');
  assert.equal(effectiveGameResult(mate.headers, mate.positions), '0-1');

  const open = parseReviewGame('1. e4 e5 *');
  assert.equal(effectiveGameResult(open.headers, open.positions), '*');
});

test('sentinel selection falls back outside the BMP private-use block when all BMP sentinels are in use', () => {
  const allBmpPrivateUse = Array.from({ length: 0xF8FF - 0xE000 + 1 }, (_, i) => String.fromCharCode(0xE000 + i)).join('');
  const pgn = `[White "A\uE000B"]\n[Black "Al\\"ice"]\n\n1. e4 {${allBmpPrivateUse}} e5 *`;
  const { headers } = parseReviewGame(pgn);
  assert.equal(headers.White, 'A\uE000B');
  assert.equal(headers.Black, 'Al"ice');
});

test('column-one percent lines inside the final duplicate tag are still read and rejected', async () => {
  const { readTags } = await import('../analysis.js');
  const m1 = '[White "Alice"] [Black "Bob"]\n[White\n% ignored\n"Carol"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
  assert.deepEqual(readTags(m1).tags, [
    { name: 'White', value: 'Alice' },
    { name: 'Black', value: 'Bob' },
    { name: 'White', value: 'Carol' },
  ]);
  assert.throws(() => parseReviewGame(m1), /two different White players \("Alice" and "Carol"\)/);

  const variants = [
    '[White "Alice"] [Black "Bob"]\n[\n% ignored\nWhite "Carol"]\n\n1. e4 *',
    '[White "Alice"] [Black "Bob"]\n[White "Carol"\n% ignored\n]\n\n1. e4 *',
    '[White "Alice"] [Black "Bob"]\n[White\r% first\r% second\r"Carol"]\n\n1. e4 *',
    '[White "Alice"] [Black "Bob"]\n[Black\n% ignored\n"Carol"]\n\n1. e4 *',
  ];
  for (const pgn of variants) {
    assert.equal(readTags(pgn).tags.length, 3, pgn);
    assert.throws(() => parseReviewGame(pgn), /two different (White|Black) players/);
  }
});
