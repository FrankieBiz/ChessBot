// Move scoring and the Stockfish UCI worker transport.

import { Chess } from "./vendor/chess.js/chess.js";
import { STOCKFISH_LOAD_FAILED } from "./engine-source.js";

export const CLASSIFICATIONS = {
  brilliant:  { key: "brilliant",  label: "Brilliant",  symbol: "!!", color: "#26c6da" },
  great:      { key: "great",      label: "Great",      symbol: "!",  color: "#5c8bb0" },
  best:       { key: "best",       label: "Best",       symbol: "★",  color: "#81b64c" },
  excellent:  { key: "excellent",  label: "Excellent",  symbol: "✓",  color: "#96bc4b" },
  good:       { key: "good",       label: "Good",       symbol: "•",  color: "#a2b578" },
  inaccuracy: { key: "inaccuracy", label: "Inaccuracy", symbol: "?!", color: "#f7c631" },
  mistake:    { key: "mistake",    label: "Mistake",    symbol: "?",  color: "#e68a2e" },
  miss:       { key: "miss",       label: "Miss",       symbol: "×",  color: "#f26b5e" },
  blunder:    { key: "blunder",    label: "Blunder",    symbol: "??", color: "#ca3431" },
};

export const PIECE_VALUES = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const MAX_CP_CAP = 1000;

/**
 * Convert a centipawn evaluation (White's perspective) into White's Win% (0–100).
 * Formula: Win% = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1)
 */
export function cpToWinProbability(cpWhite) {
  const clampedCp = Math.max(-MAX_CP_CAP, Math.min(MAX_CP_CAP, cpWhite));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1);
}

/**
 * Convert an engine evaluation { type: 'cp'|'mate', value: number } (White's perspective)
 * into a capped centipawn integer [-1000, 1000] for ACPL calculation.
 */
export function evalToCappedCpWhite(evalObj) {
  if (!evalObj) return 0;
  if (evalObj.type === "mate") {
    if (evalObj.value > 0) return MAX_CP_CAP;
    if (evalObj.value < 0) return -MAX_CP_CAP;
    return 0;
  }
  return Math.max(-MAX_CP_CAP, Math.min(MAX_CP_CAP, evalObj.value));
}

/**
 * Convert an engine evaluation { type: 'cp'|'mate', value: number } (White's perspective)
 * into White's Win% (0–100).
 */
export function evalToWinWhite(evalObj) {
  if (!evalObj) return 50;
  if (evalObj.type === "mate") {
    if (evalObj.value > 0) return 100;
    if (evalObj.value < 0) return 0;
    return 50;
  }
  return cpToWinProbability(evalObj.value);
}

/** The moving side's expected score (0–100) on the Lichess win-probability curve. */
export function evalToWinForColor(evalObj, color) {
  const white = evalToWinWhite(evalObj);
  return color === "w" ? white : 100 - white;
}

/** Expected-score points a move loses for its mover on the Lichess win-probability curve. */
export function evalMoveWinLoss(beforeEval, afterEval, color) {
  const loss = evalToWinForColor(beforeEval, color) - evalToWinForColor(afterEval, color);
  // Discard floating-point subtraction noise at an inclusive grade boundary.
  return Math.max(0, Number(loss.toFixed(10)));
}

/**
 * Compute per-move Centipawn Loss (0..1000) for the moving side.
 */
export function computeMoveCpLoss(evalBefore, evalAfter, color) {
  const cpBefore = evalToCappedCpWhite(evalBefore);
  const cpAfter = evalToCappedCpWhite(evalAfter);
  const signedBefore = color === "w" ? cpBefore : -cpBefore;
  const signedAfter = color === "w" ? cpAfter : -cpAfter;
  return Math.max(0, Math.min(MAX_CP_CAP, signedBefore - signedAfter));
}

/**
 * Compute Average Centipawn Loss (ACPL) for an array of per-move cp losses.
 */
export function computeACPL(cpLosses) {
  if (!cpLosses || cpLosses.length === 0) return null;
  const sum = cpLosses.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / cpLosses.length);
}

/**
 * Convert a Win% loss (0–100) into per-move accuracy (0–100).
 * Lichess official formula with +1.0 uncertainty allowance, clamped [0, 100].
 */
export function winLossToAccuracy(winLoss) {
  const clampedLoss = Math.max(0, Math.min(100, winLoss));
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * clampedLoss) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Standard deviation of a numeric array.
 */
function standardDeviation(values) {
  if (!values || values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Game accuracy model version. Stored with each reviewed game so old summaries on the previous
 * Lichess-style aggregation are not mixed with the current Chess.com-compatible scale.
 */
export const ACCURACY_MODEL_VERSION = 2;

/**
 * Chess.com publishes CAPS2's intent but not its arithmetic. This curve and power mean were fitted
 * to public Chess.com `accuracies` labels from 96 rated sides (72 fitting, 24 held out), then checked
 * on held-out games and at depth 16. CAPS2 is categorical and mostly arithmetic; a power mean around
 * 0.47 keeps one bad move from crushing the game the way Lichess's harmonic mean does, while still
 * making it count. Forced moves and sound book moves score 100. See docs/methodology.md and docs/benchmarks.md.
 */
export const GAME_ACCURACY_MODEL = Object.freeze({
  lossScale: 0.04206615,
  lossExponent: 1.47572392,
  power: 0.47131702,
});

/** A move's contribution to game accuracy on the calibrated Chess.com-compatible curve. */
export function gameMoveScore(winLoss) {
  if (!Number.isFinite(winLoss)) return 0;
  return Math.max(0, Math.min(100, 100 * Math.exp(-GAME_ACCURACY_MODEL.lossScale *
    Math.max(0, winLoss) ** GAME_ACCURACY_MODEL.lossExponent)));
}

/**
 * Game accuracy on the Chess.com-compatible scale. `moves` entries need `winLoss`, and may set
 * `book` or `forced`; either scores 100. `book` is set only for a sound opening-book match;
 * forced moves offer no choice. A side with only book/forced moves scores 100. The output is rounded to 0.1.
 */
export function computeGameAccuracy(moves) {
  let total = 0;
  let count = 0;
  for (const move of moves ?? []) {
    const exempt = move.book || move.forced;
    if (!exempt && !Number.isFinite(move.winLoss)) continue;
    const score = exempt ? 100 : gameMoveScore(move.winLoss);
    if (!Number.isFinite(score)) continue;
    total += score ** GAME_ACCURACY_MODEL.power;
    count++;
  }
  if (!count) return null;
  const blended = (total / count) ** (1 / GAME_ACCURACY_MODEL.power);
  return Math.round(blended * 10) / 10;
}

/**
 * Lichess-style game accuracy kept for comparison and for older saved reviews. Lichess combines
 * a volatility-weighted mean with a harmonic mean; see its AccuracyPercent source.
 */
export function computeProGameAccuracy(timeline, playerMoves) {
  if (!playerMoves.length) return null;

  const windowSize = Math.min(timeline.length, Math.max(2, Math.min(8, Math.floor((timeline.length - 1) / 10))));
  let weightedSum = 0;
  let totalWeight = 0;
  let reciprocalSum = 0;

  for (const { ply, accuracy } of playerMoves) {
    const end = Math.max(windowSize, ply + 1);
    const window = timeline.slice(end - windowSize, end);
    const sigma = window.every(Number.isFinite) ? standardDeviation(window) : 0;
    const weight = Math.max(0.5, Math.min(12, sigma));
    weightedSum += accuracy * weight;
    totalWeight += weight;
    reciprocalSum += 1 / Math.max(1, accuracy);
  }

  const blended = (weightedSum / totalWeight + playerMoves.length / reciprocalSum) / 2;
  return Math.round(blended * 10) / 10;
}

/**
 * Format an eval object (White's perspective) for display (e.g., "+2.4", "-0.8", "M3", "-M2").
 */
export function formatEval(evalObj) {
  if (!evalObj || !Number.isFinite(evalObj.value)) return "0.0";
  if (evalObj.type === "mate") {
    if (evalObj.value === 0) return "#";
    const sign = evalObj.value > 0 ? "" : "-";
    return `${sign}M${Math.abs(evalObj.value)}`;
  }
  const pawns = evalObj.value / 100;
  // Avoid "-0.0" and "+0.0" for evaluations that round to zero.
  if (Math.abs(pawns) < 0.05) return "0.0";
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(1)}`;
}

/**
 * Compute material balance (White minus Black) from a FEN string.
 */
export function computeMaterialBalanceFromFen(fen) {
  if (!fen) return 0;
  const placement = fen.split(" ")[0] || "";
  let white = 0;
  let black = 0;
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in PIECE_VALUES)) continue;
    const val = PIECE_VALUES[lower];
    if (ch === lower) black += val;
    else white += val;
  }
  return white - black;
}

export const GRADE_LOSS_LIMITS = { excellent: 3, good: 5, inaccuracy: 10, mistake: 20, blunder: 30 };

/** Grade only the quality that the evaluated decision actually establishes. */
export function classifyMove({
  playedUci,
  bestMoveUci,
  winBefore,
  winAfter,
  legalMoves,
  isSacrifice = false,
  equivalentBest = false,
  secondScore,
  confirmed = false,
  prevOpponentWinLoss = 0,
  missedMate = null,
}) {
  // Discard floating-point subtraction noise at an inclusive grade boundary.
  const winLoss = Math.max(0, Number((winBefore - winAfter).toFixed(10)));
  const isTopEngineMove = Boolean(bestMoveUci && playedUci === bestMoveUci);
  const classified = (key) => ({ ...CLASSIFICATIONS[key], winLoss });

  if (legalMoves === 1) return classified("best");
  if (confirmed && isSacrifice && winLoss <= 2 && winAfter >= 52 && Number.isFinite(secondScore) && secondScore < 90) {
    return classified("brilliant");
  }
  if (confirmed && isTopEngineMove && Number.isFinite(secondScore) && winBefore - secondScore >= 10 &&
      ((winBefore >= 60 && secondScore <= 45) || (winBefore >= 45 && secondScore <= 35))) {
    return classified("great");
  }

  // A missed short mate is a Miss even when the position stays won. Larger losses keep their severity grade.
  if (missedMate?.drill && winLoss <= GRADE_LOSS_LIMITS.inaccuracy) return classified("miss");
  if ((isTopEngineMove || equivalentBest) && winLoss <= 1.5) return classified("best");
  if (winLoss <= GRADE_LOSS_LIMITS.excellent) return classified("excellent");
  if (winLoss <= GRADE_LOSS_LIMITS.good) return classified("good");
  if (winLoss <= GRADE_LOSS_LIMITS.inaccuracy) return classified("inaccuracy");
  if (winLoss <= GRADE_LOSS_LIMITS.mistake) {
    const missedOpportunity = prevOpponentWinLoss >= 15 && winBefore >= 65 && winAfter < 60;
    return classified(missedOpportunity ? "miss" : "mistake");
  }
  // Lichess reserves Blunder for a loss of 30 points or more; 20–30 stays a Mistake.
  if (winLoss <= GRADE_LOSS_LIMITS.blunder) return classified("mistake");
  return classified("blunder");
}

const UCI_SCORE_BOUND = /\b(?:upperbound|lowerbound)\b/;

export function parseUciInfoLine(line, turn = "w") {
  if (!line.startsWith("info ") || UCI_SCORE_BOUND.test(line)) return null;
  const score = line.match(/\bscore (cp|mate) (-?\d+)/);
  const depth = line.match(/\bdepth (\d+)/);
  const pv = line.match(/\bpv (.+)$/);
  if (!score || !depth || !pv) return null;

  const evaluation = { type: score[1], value: Number(score[2]) * (turn === "w" ? 1 : -1) };
  const rawWdl = line.match(/\bwdl (\d+) (\d+) (\d+)/)?.slice(1).map(Number);
  const wdl = rawWdl && {
    win: rawWdl[turn === "w" ? 0 : 2], draw: rawWdl[1], loss: rawWdl[turn === "w" ? 2 : 0],
  };
  return {
    multipv: Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1),
    depth: Number(depth[1]),
    eval: evaluation,
    wdl: wdl ?? null,
    winWhite: wdl ? (wdl.win + wdl.draw / 2) / 10 : evalToWinWhite(evaluation),
    pv: pv[1].trim().split(/\s+/),
  };
}

export function summarizeLines(lines, turn) {
  const [first, second] = lines;
  // The gap that drives praise and deeper checks is on the same curve as the grade and accuracy.
  const firstWin = evalToWinWhite(first.eval);
  const secondWin = second ? evalToWinWhite(second.eval) : null;
  return {
    ...first,
    lines,
    bestMove: first.pv[0],
    secondEval: second?.eval ?? null,
    secondWinWhite: second?.winWhite ?? null,
    secondMove: second?.pv[0] ?? null,
    secondPv: second?.pv ?? [],
    pvGap: second ? Math.max(0, (firstWin - secondWin) * (turn === "w" ? 1 : -1)) : 0,
  };
}

const MAX_SEARCH_NODES = 4_000_000;
const INIT_TIMEOUT_MS = 20000;

export class IncompleteStockfishSearch extends Error {}

/** The engine itself died or stopped answering, as opposed to a search that was cancelled or came back incomplete. */
export class EngineCrash extends Error {}

export class StockfishEngine {
  /** @param {string|{start: () => Promise<Worker>}} source a worker script's path, or a StockfishSource that starts workers. */
  constructor(source) {
    this.source = source;
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.request = null;
    this.queue = Promise.resolve();
    this.generation = 0;
  }

  init() {
    if (this.ready) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    if (typeof this.source !== "string") {
      this.initPromise = this.startFromSource();
      return this.initPromise;
    }
    try {
      return this.connect(new Worker(this.source));
    } catch (error) {
      return Promise.reject(new Error(`Could not start Stockfish: ${error.message}`));
    }
  }

  /** Wait for the shared engine, then connect. terminate() ends the wait at once, however long the download takes. */
  async startFromSource() {
    const { generation } = this;
    let worker;
    try {
      worker = await new Promise((resolve, reject) => {
        this.request = { onLine: () => {}, reject };
        this.source.start().then((started) => {
          if (generation === this.generation) resolve(started);
          else started.terminate();
        }, reject);
      });
    } catch (error) {
      if (generation === this.generation) this.terminate(error);
      throw error;
    }
    if (generation !== this.generation) {
      worker.terminate();
      throw new Error("Analysis cancelled");
    }
    this.request = null;
    return this.connect(worker);
  }

  /** Attach to a new worker and complete the UCI handshake. */
  connect(worker) {
    this.worker = worker;
    worker.onmessage = ({ data }) => {
      if (this.worker !== worker) return;
      for (const line of String(data).split(/\r?\n/)) this.request?.onLine(line.trim());
    };
    worker.onerror = ({ message }) => {
      if (this.worker === worker) this.terminate(new EngineCrash(`Stockfish worker error: ${message || "unknown error"}`));
    };

    // A healthy engine answers in a second or two. A failed WASM read is a rejection inside the worker that never
    // reaches onerror, so this wait is the only way to notice it: keep it short and say what to do.
    this.initPromise = this.waitForOutput(INIT_TIMEOUT_MS, STOCKFISH_LOAD_FAILED, (finish) => (line) => {
      if (line === "uciok") {
        worker.postMessage("setoption name Hash value 32");
        worker.postMessage("setoption name UCI_ShowWDL value true");
        worker.postMessage("isready");
      } else if (line === "readyok") {
        this.ready = true;
        finish();
      }
    });
    worker.postMessage("uci");
    return this.initPromise;
  }

  /**
   * Wait for the handler to finish. With `idle`, the timeout counts from the engine's last output
   * instead of the start, so a search slowed by a busy computer still finishes while a stuck one fails.
   * An engine that stops answering is as lost as one that crashed, so a timeout is an EngineCrash too.
   */
  waitForOutput(timeout, errorMessage, handler, { idle = false } = {}) {
    return new Promise((resolve, reject) => {
      const settle = (callback) => (value) => {
        clearTimeout(timer);
        this.request = null;
        callback(value);
      };
      const expire = () => this.terminate(new EngineCrash(errorMessage));
      let timer = setTimeout(expire, timeout);
      const fail = settle(reject);
      const onLine = handler(settle(resolve), fail);
      this.request = {
        onLine: idle ? (line) => {
          clearTimeout(timer);
          timer = setTimeout(expire, timeout);
          onLine(line);
        } : onLine,
        reject: fail,
      };
    });
  }

  enqueue(operation) {
    const generation = this.generation;
    const result = this.queue.then(async () => {
      if (generation !== this.generation) throw new Error("Analysis cancelled");
      await this.init();
      if (generation !== this.generation) throw new Error("Analysis cancelled");
      return operation();
    });
    this.queue = result.catch(() => {});
    return result;
  }

  startNewGame() {
    return this.enqueue(() => {
      const response = this.waitForOutput(30000, "Stockfish did not reset for the new game", (finish) => (line) => {
        if (line === "readyok") finish();
      });
      this.worker.postMessage("ucinewgame");
      this.worker.postMessage("isready");
      return response;
    });
  }

  analyzePosition(fen, depth = 16, options = {}) {
    return this.enqueue(() => this.search(fen, depth, options));
  }

  search(fen, depth, {
    initialFen = fen, history = [], searchMoves = [], multiPv = 2,
    nodes = Math.min(MAX_SEARCH_NODES, Math.round(90_000 * 2 ** ((depth - 10) / 2))),
  } = {}) {
    if (!Number.isInteger(nodes) || nodes < 1 || nodes > MAX_SEARCH_NODES) {
      throw new RangeError(`Stockfish node budget must be an integer from 1 to ${MAX_SEARCH_NODES}`);
    }
    const turn = fen.split(" ")[1];
    // Every line must start with a move that is legal here and inside searchmoves; anything else is not graded.
    // Each reported root move is tried once on a board, which is far cheaper than listing every legal move.
    const checked = new Map();
    let board = null;
    const allowed = (uci) => {
      if (!checked.has(uci)) {
        let ok = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) && (!searchMoves.length || searchMoves.includes(uci));
        if (ok) {
          board ??= new Chess(fen);
          try {
            const moved = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) });
            board.undo();
            // chess.js ignores a promotion letter on an ordinary move, so compare the move it actually made.
            ok = moved.lan === uci;
          } catch {
            ok = false;
          }
        }
        checked.set(uci, ok);
      }
      return checked.get(uci);
    };
    const exactLeaders = new Map();
    let iteration = [];
    let complete;
    const response = this.waitForOutput(45000, "Stockfish search timed out", (finish, fail) => (line) => {
      const parsed = parseUciInfoLine(line, turn);
      if (parsed && !allowed(parsed.pv[0])) {
        // A batch with a move that can't be played here is never complete.
        iteration = [];
        return;
      }
      if (parsed) {
        // A stopped search can emit a new batch with some ranks from the previous depth.
        if (parsed.multipv === 1) {
          iteration = [parsed];
          exactLeaders.set(parsed.pv[0], parsed);
        } else if (parsed.multipv === iteration.length + 1 && parsed.multipv <= multiPv &&
                   parsed.depth === iteration[0]?.depth) {
          iteration.push(parsed);
        } else {
          iteration = [];
        }
        if (iteration.length === multiPv && (!complete || parsed.depth >= complete[0].depth) &&
            new Set(iteration.map(({ pv }) => pv[0])).size === multiPv) {
          complete = iteration;
        }
        return;
      }
      if (line.startsWith("info depth ") && UCI_SCORE_BOUND.test(line)) iteration = [];
      if (!line.startsWith("bestmove ")) return;
      const best = line.split(/\s+/)[1];
      // bestmove may come from a later partial iteration than the complete comparison.
      const leader = exactLeaders.get(best);
      const candidateLines = complete ?? (leader && [leader]);
      if (candidateLines) finish(summarizeLines(candidateLines, turn));
      else fail(new IncompleteStockfishSearch("Stockfish returned no complete evaluation"));
    }, { idle: true });
    this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
    const played = history.length ? ` moves ${history.join(" ")}` : "";
    const restrict = searchMoves.length ? ` searchmoves ${searchMoves.join(" ")}` : "";
    this.worker.postMessage(`position fen ${initialFen}${played}`);
    this.worker.postMessage(`go depth ${depth} nodes ${nodes}${restrict}`);
    return response;
  }

  abort() {
    this.terminate();
  }

  terminate(error = new Error("Analysis cancelled")) {
    this.generation++;
    this.request?.reject(error);
    this.request = null;
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.queue = Promise.resolve();
  }
}
