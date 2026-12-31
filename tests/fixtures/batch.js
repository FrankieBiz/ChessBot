// A stand-in for Stockfish's results and the page's storage, for the review queue's tests.
import { parseReviewGame } from "../../analysis.js";
import { summarizeLines } from "../../engine.js";
import { Chess } from "../../vendor/chess.js/chess.js";

export function memoryArea(initial = {}) {
  const data = new Map(Object.entries(structuredClone(initial)));
  return {
    data,
    async get(keys) {
      const list = keys === null || keys === undefined ? [...data.keys()] : [].concat(keys);
      return Object.fromEntries(list.filter((key) => data.has(key)).map((key) => [key, structuredClone(data.get(key))]));
    },
    async set(entries) {
      for (const [key, value] of Object.entries(entries)) data.set(key, structuredClone(value));
    },
    async remove(keys) {
      for (const key of [].concat(keys)) data.delete(key);
    },
  };
}

const line = (pv, cp, depth) => ({ pv, eval: { type: "cp", value: cp }, winWhite: 50 + cp / 20, depth, multipv: 1 });

/**
 * What a search would return for a game: every move is the best one, except that each ply in `errors` throws away
 * four pawns against another legal move.
 */
export function fakeResults(positions, { errors = [], depth = 12 } = {}) {
  const last = positions.length - 1;
  const roots = positions.map((position, index) => {
    if (position.terminal) return position.terminal;
    const turn = position.fen.split(" ")[1];
    const sign = turn === "w" ? 1 : -1;
    const legal = new Chess(position.fen).moves({ verbose: true }).map((move) => move.lan);
    const played = positions[index + 1]?.move.uci ?? legal[0];
    const other = legal.find((uci) => uci !== played);
    const bad = errors.includes(index + 1);
    // The line after the played move is the game's own, so a blunder is answered the way it was.
    const rest = positions.slice(index + 1, index + 5).map(({ move }) => move.uci);
    const playedPv = rest.length ? rest : [played];
    const lines = [line(bad ? [other] : playedPv, bad ? 0 : 10 * sign, depth)];
    if (other) lines.push(line(bad ? playedPv : [other], bad ? -400 * sign : 0, depth));
    return summarizeLines(lines, turn);
  });
  const comparisons = positions.map((position, ply) => (ply ? {
    root: roots[ply - 1], played: roots[ply - 1].lines.find(({ pv }) => pv[0] === position.move.uci),
    confirmed: true, searchConfidence: "stable",
  } : null));
  return { comparisons, roots, last };
}

/** Stands in for runReview: hands out fakeResults one ply at a time, giving other work a turn in between. */
export function fakeReview({ errors = () => [], onStart = () => {}, tick = () => new Promise((resolve) => setImmediate(resolve)) } = {}) {
  return async ({ positions, depth, pool, isCancelled, onRoot, onQuick, onFinal }) => {
    onStart(positions);
    const { comparisons, roots } = fakeResults(positions, { errors: errors(positions), depth });
    for (let index = 0; index < positions.length; index++) {
      await tick(index);
      if (pool.closed) throw new Error("Analysis cancelled");
      if (isCancelled()) return;
      onRoot(index, roots[index]);
      if (index + 1 < positions.length) {
        onQuick(index + 1, { comparison: comparisons[index + 1], needsRefinement: false });
        onFinal(index + 1, comparisons[index + 1]);
      }
    }
  };
}

export const pgnOf = (moves, tags = {}) => `${Object.entries({ White: "Me", Black: "Rival", Result: "*", ...tags })
  .map(([name, value]) => `[${name} "${value}"]`).join("\n")}\n\n${moves}`;

/** White gives the queen away on move 3 (ply 5). */
export const LOSES_QUEEN = "1. e4 e5 2. Qh5 Nf6 3. Qxh7 Nxh7 4. d3 d6 *";

/** A games-list row, shaped like player-games.js makes them. */
export function row(id, { color = "w", opponent = "Rival", timeClass = "blitz", moves = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *", tags = {} } = {}) {
  const me = { username: "Me", rating: 1500, result: "win" };
  const them = { username: opponent, rating: 1500, result: "resigned" };
  const [white, black] = color === "w" ? [me, them] : [them, me];
  return {
    id: String(id), color, timeClass, opponent: { username: opponent, rating: 1500 },
    payload: {
      gameId: String(id), pgn: pgnOf(moves, { White: white.username, Black: black.username, ...tags }), timeClass, timeControl: "180",
      endTime: 1_790_000_000 + Number(id) * 1000, accuracies: null, white, black,
    },
  };
}

export const reviewOf = (pgn, options) => {
  const { headers, positions } = parseReviewGame(pgn);
  const { comparisons, roots } = fakeResults(positions, options);
  return { headers, positions, comparisons, initialRoots: roots, evals: roots };
};
