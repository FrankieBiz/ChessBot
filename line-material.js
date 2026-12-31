// What a line of moves wins and loses, for the sentences that name it. A piece that promoted in the line and is taken
// again was a pawn all along, and an exchange the line stops in the middle of is played to its end. Pure functions.
import { exchangeGain } from "./capture-question.js";

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };

/**
 * The captures in `moves` (verbose chess.js moves in order): { taken, promoted }. `taken` holds, for each move, the
 * type of the piece it took or null. `promoted` is what each side gained, in pawns, by promotions that still stand.
 */
export function lineMaterial(moves) {
  const made = new Map();
  const taken = moves.map((move) => {
    let type = null;
    if (move.captured) {
      const square = move.isEnPassant() ? move.to[0] + move.from[1] : move.to;
      type = made.has(square) ? "p" : move.captured;
      made.delete(square);
    }
    if (move.promotion) made.set(move.to, { color: move.color, gain: VALUE[move.promotion] - VALUE.p });
    else if (made.has(move.from)) {
      made.set(move.to, made.get(move.from));
      made.delete(move.from);
    }
    return type;
  });
  const promoted = { w: 0, b: 0 };
  for (const { color, gain } of made.values()) promoted[color] += gain;
  return { taken, promoted };
}

/**
 * The recaptures still to come when a line ends on the capture `last`, cheapest piece first, for as long as they pay.
 * `game` is the position after it, and is moved on. Stockfish's lines are cut short, often in the middle of a trade.
 */
export function finishExchange(game, last) {
  const played = [];
  while (last?.captured) {
    const [recapture] = game.moves({ verbose: true }).filter((move) => move.captured && move.to === last.to)
      .sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
    if (!recapture || exchangeGain(game, recapture) <= 0) break;
    played.push(game.move(recapture.san));
  }
  return played;
}
