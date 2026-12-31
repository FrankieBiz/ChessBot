// "What if they take?": the capture a better move seems to allow, and what that capture really costs.
// The question comes from the board and Stockfish's line. The answer comes from a search of the capture itself, and
// material is counted only once the captures stop.
import { Chess } from "./vendor/chess.js/chess.js";
import { evalToWinForColor, formatEval } from "./engine.js";
import { PIECE_NAME } from "./motifs.js";
import { moveToUci, parseUciMove } from "./variation.js";

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIDE = { w: "White", b: "Black" };
const COUNT = ["", "", "two", "three", "four", "five", "six", "seven", "eight"];
// A piece that looks lost for this much more than the move won (in pawns) is worth asking about.
const MIN_APPARENT_LOSS = 2;
// Captures have stopped when the line goes on for this many plies without one, or for the shorter count when the
// board shows that none is waiting.
const CALM_PLIES = 4;
const SHORT_CALM_PLIES = 2;
// The longest line counted and played on the board, with the better move and the capture.
const MAX_PLIES = 16;
const EXTEND_DEPTH = 12;
const MAX_EXTENSIONS = 2;

const other = (color) => (color === "w" ? "b" : "w");
const promotionGain = (move) => (move.promotion ? VALUE[move.promotion] - VALUE.p : 0);
/** Where the captured piece stands: beside the destination for en passant. */
const victimSquare = (move) => (move.isEnPassant() ? move.to[0] + move.from[1] : move.to);

function load(fen) {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function tryMove(game, uci) {
  const input = parseUciMove(uci);
  try {
    return input && game.move(input);
  } catch {
    return null;
  }
}

/** The legal moves of `line` from `fen`, and the game after them. */
function replay(fen, line) {
  const game = load(fen);
  const moves = [];
  for (const uci of game ? line : []) {
    const move = tryMove(game, uci);
    if (!move) break;
    moves.push(move);
  }
  return { game, moves };
}

/**
 * Material (in pawns) the side to move wins by playing the capture `move` when every recapture on that square is
 * made with the least valuable piece. `game` is left as it was.
 */
export function exchangeGain(game, move) {
  game.move(move.san);
  const [recapture] = game.moves({ verbose: true })
    .filter((reply) => reply.captured && reply.to === move.to)
    .sort((a, b) => (VALUE[a.piece] || 99) - (VALUE[b.piece] || 99) || promotionGain(b) - promotionGain(a));
  const answer = recapture ? Math.max(0, exchangeGain(game, recapture)) : 0;
  game.undo();
  return (move.captured ? VALUE[move.captured] : 0) + promotionGain(move) - answer;
}

/** Whether Stockfish's own line answers the move with a capture that costs material once the exchange on that square ends. */
function paysInLine(moves) {
  if (!moves[1]?.captured) return false;
  let end = 2;
  while (moves[end]?.captured && moves[end].to === moves[1].to) end++;
  const net = moves.slice(0, end).reduce((sum, move) => {
    const gain = (move.captured ? VALUE[move.captured] : 0) + promotionGain(move);
    return sum + (move.color === moves[0].color ? gain : -gain);
  }, 0);
  return net <= -1;
}

/**
 * The capture a player would worry about after the move `uci`: one that takes a piece the move leaves capturable for
 * less than it is worth, or the one Stockfish's line answers with when it costs material. Null when there is none.
 * Returns { uci, san, fen, color, piece, square, captures, question }: `fen` is the position after the move, `color`
 * the side that would take, and `captures` every way to take that piece.
 */
export function captureQuestion({ fen, uci, pv = [] }) {
  const game = load(fen);
  const played = game && tryMove(game, uci);
  if (!played) return null;
  const victims = new Map();
  for (const capture of game.moves({ verbose: true }).filter((move) => move.captured)) {
    const square = victimSquare(capture);
    const victim = victims.get(square) ?? { square, piece: capture.captured, gain: -Infinity, captures: [] };
    victim.gain = Math.max(victim.gain, exchangeGain(game, capture));
    victim.captures.push(moveToUci(capture));
    victims.set(square, victim);
  }
  if (!victims.size) return null;

  const paid = (played.captured ? VALUE[played.captured] : 0) + promotionGain(played);
  const looksLost = (victim) => victim.piece !== "p" && victim.gain - paid >= MIN_APPARENT_LOSS;
  const line = pv[0] === uci ? replay(fen, pv).moves : [];
  const reply = line[1]?.captured ? victims.get(victimSquare(line[1])) : null;
  // The dearest piece is the worry, and between equals the one Stockfish's line takes.
  const pick = [...victims.values()].filter(looksLost).sort((a, b) => b.gain - a.gain || (b === reply) - (a === reply))[0] ??
    (reply && paysInLine(line) ? reply : null);
  if (!pick) return null;

  const color = other(played.color);
  const twins = [...victims.values()].filter((victim) => victim.piece === pick.piece).length > 1;
  return {
    uci, san: played.san, fen: game.fen(), color, piece: pick.piece, square: pick.square, captures: pick.captures,
    question: `What if ${SIDE[color]} takes the ${PIECE_NAME[pick.piece]}${twins ? ` on ${pick.square}` : ""}?`,
  };
}

// ── The answer ────────────────────────────────────────────────────────────────────────────────────

// One item per piece: a captured piece by its letter, a promoted one as "+q".
const itemValue = (item) => (item[0] === "+" ? VALUE[item[1]] - VALUE.p : VALUE[item]);
const isMinor = (item) => VALUE[item] === 3;

/** Remove the pieces both sides took, counting a knight and a bishop as equal. */
function cancel(won, given) {
  const left = [...won];
  const lost = [];
  for (const item of given) {
    const same = left.findIndex((candidate) => candidate === item || (isMinor(candidate) && isMinor(item)));
    if (same >= 0) left.splice(same, 1);
    else lost.push(item);
  }
  // A new queen that is taken again was a pawn all along.
  const settlePromotions = (made, taken) => {
    for (const item of made.filter((candidate) => candidate[0] === "+")) {
      const index = taken.indexOf(item[1]);
      if (index < 0) continue;
      made.splice(made.indexOf(item), 1);
      taken.splice(index, 1, "p");
    }
  };
  settlePromotions(left, lost);
  settlePromotions(lost, left);
  return { won: left, given: lost };
}

/** "the queen", "a rook and two pawns", "a new queen". */
export function materialWords(items) {
  const counts = new Map();
  for (const item of [...items].sort((a, b) => itemValue(b) - itemValue(a))) counts.set(item, (counts.get(item) ?? 0) + 1);
  const words = [...counts].map(([item, count]) => {
    const name = item[0] === "+" ? `new ${PIECE_NAME[item[1]]}` : PIECE_NAME[item];
    if (count > 1) return `${COUNT[count] ?? count} ${name}s`;
    return `${item === "q" ? "the" : "a"} ${name}`;
  });
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] ?? "";
}

const forWords = (items) => (items.length ? ` for ${materialWords(items)}` : "");
const total = (items) => items.reduce((sum, item) => sum + itemValue(item), 0);

/** What `color` has won and given up over `moves`. */
function balance(moves, color) {
  const taken = (side) => moves.filter((move) => move.color === side)
    .flatMap((move) => [move.captured, move.promotion && `+${move.promotion}`].filter(Boolean));
  const { won, given } = cancel(taken(color), taken(other(color)));
  return { won, given, net: total(won) - total(given) };
}

/** Whether the side to move could still win something by a capture, so the exchange may not be over. */
function captureWaiting(fen) {
  const game = load(fen);
  return Boolean(game) && game.moves({ verbose: true }).some((move) => move.captured && exchangeGain(game, move) > 0);
}

/**
 * How many moves of the line to count: up to a point where the captures have stopped, and, within what the board will
 * play, where the material no longer changes from one calm point to the next. 0 when they don't stop inside the line.
 */
function settledPly(moves, over, color) {
  const calm = [];
  for (let ply = 2; ply <= Math.min(moves.length, MAX_PLIES); ply++) {
    const change = moves.slice(ply, ply + CALM_PLIES).findIndex((move) => move.captured || move.promotion);
    const quiet = change < 0 ? Math.min(CALM_PLIES, moves.length - ply) : change;
    const ended = over && ply + quiet === moves.length;
    if (quiet === CALM_PLIES || ended || (quiet >= SHORT_CALM_PLIES && !captureWaiting(moves[ply - 1].after))) calm.push(ply);
  }
  if (!calm.length) return 0;
  const netAt = (count) => balance(moves.slice(0, count), color).net;
  const final = netAt(calm.at(-1));
  let first = calm.length - 1;
  while (first > 0 && netAt(calm[first - 1]) === final) first--;
  return calm[first];
}

function standing(score, side) {
  if (score >= 80) return `${side} is winning`;
  if (score >= 58) return `${side} is better`;
  return score > 42 ? "even" : "worse";
}

/**
 * Turn the searched line into a sentence. `line` starts with the better move and the capture; `evaluation` is
 * Stockfish's, from White's side, for the position with the capture on the board.
 * Returns { text, line, kind }: `line` is the part worth playing on the board, and `kind` is "mate", "gain", "level",
 * "down" or "open". Null when the line doesn't start with the move and a capture of that piece.
 */
export function captureAnswer({ question, fen, line, evaluation }) {
  const { game, moves } = replay(fen, line);
  if (!moves[1] || line[0] !== question.uci || !question.captures.includes(line[1])) return null;
  const mover = moves[0].color;
  const [side, taker] = [SIDE[mover], SIDE[question.color]];
  const after = `After ${moves[1].san}, `;
  const uci = moves.map(moveToUci);

  if (evaluation?.type === "mate" && evaluation.value) {
    const winner = evaluation.value > 0 ? "w" : "b";
    const count = Math.abs(evaluation.value);
    const mates = game.isCheckmate() ? moves.length : Math.min(moves.length, MAX_PLIES);
    // Stockfish counts the winner's moves, and the capture is the taker's first.
    const text = winner === mover
      ? `${after}${side} ${count === 1 ? "checkmates on the next move" : `forces checkmate in ${count}`}.`
      : `${taker} can take. ${moves[1].san} ${moves[1].san.endsWith("#") ? "is checkmate" : `starts a forced checkmate in ${count}`}, ` +
        `and Stockfish found nothing better for ${side}.`;
    return { text, line: uci.slice(0, mates), kind: winner === mover ? "mate" : "down" };
  }

  const settled = settledPly(moves, game.isGameOver(), mover);
  const score = evaluation ? formatEval(evaluation) : "";
  if (!settled) {
    return {
      text: `${after}the captures go on past the end of Stockfish's line.${score ? ` It gives ${score}.` : ""}`,
      line: uci.slice(0, MAX_PLIES), kind: "open",
    };
  }
  // End on the last capture: the quiet moves after it only prove that the captures stopped.
  let end = settled;
  while (end > 2 && !moves[end - 1].captured && !moves[end - 1].promotion) end--;
  const { won, given, net } = balance(moves.slice(0, settled), mover);
  const result = { line: uci.slice(0, end) };
  if (net > 0) return { ...result, kind: "gain", text: `${after}${side} wins ${materialWords(won)}${forWords(given)}.` };
  if (net === 0) {
    return {
      ...result, kind: "level",
      text: won.length ? `${after}${side} gets ${materialWords(won)}${forWords(given)}.` : `${after}${side} wins the material back.`,
    };
  }
  const loss = `${taker} wins ${materialWords(given)}${forWords(won)}`;
  const stands = evaluation ? standing(evalToWinForColor(evaluation, mover), side) : "";
  const text = !stands ? `${after}${loss}.`
    : stands === "even" ? `${taker} can take. ${after}${loss}. Stockfish calls the position about even (${score}).`
      : stands === "worse"
        ? `${taker} can take. ${after}${loss}. Stockfish prefers ${taker} (${score}) and found nothing better for ${side}.`
        : `${after}${loss}, but ${stands} (${score}).`;
  return { ...result, kind: "down", text };
}

/**
 * Ask Stockfish about the capture: the best way to take that piece, and what follows. The line is searched further
 * when it stops in the middle of an exchange. `searchOptions` is the position's own, before the better move.
 */
export async function answerCapture(engine, { question, fen, searchOptions, depth }) {
  const { initialFen = fen, history = [] } = searchOptions ?? {};
  const search = await engine.analyzePosition(question.fen, depth, {
    initialFen, history: [...history, question.uci], searchMoves: question.captures, multiPv: 1,
  });
  let line = [question.uci, ...search.pv];
  let answer = captureAnswer({ question, fen, line, evaluation: search.eval });
  for (let extra = 0; answer?.kind === "open" && line.length < MAX_PLIES && extra < MAX_EXTENSIONS; extra++) {
    const { game, moves } = replay(fen, line);
    line = moves.map(moveToUci);
    const further = await engine.analyzePosition(game.fen(), EXTEND_DEPTH, {
      initialFen, history: [...history, ...line], multiPv: 1,
    });
    line = [...line, ...further.pv];
    answer = captureAnswer({ question, fen, line, evaluation: search.eval });
  }
  return answer;
}
