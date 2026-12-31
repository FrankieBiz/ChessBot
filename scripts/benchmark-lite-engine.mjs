// Compares the web version's engine (stockfish-19-lite-single) with the extension's (stockfish-19-single): the same
// played moves from the repository's test games, reviewed by each engine with the shipped code at the default depth.
import { createHash } from "node:crypto";
import { appendFileSync, createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { StockfishCliWorker } from "./lib/stockfish-cli.mjs";

globalThis.Worker = StockfishCliWorker;
const rootDir = fileURLToPath(new URL("../", import.meta.url));
const at = (...parts) => join(rootDir, ...parts);
const { StockfishEngine, computeGameAccuracy } = await import("../engine.js");
const { analyzeDecision, analyzeGamePosition, parseReviewGame, scoreDecision } = await import("../analysis.js");
const { findBookMoves } = await import("../opening-book.js");

const { values: args } = parseArgs({ options: {
  positions: { type: "string", default: "24" },
  depth: { type: "string", default: "16" },
  workers: { type: "string", default: "4" },
  cache: { type: "string" },
  output: { type: "string" },
  help: { type: "boolean" },
} });
if (args.help) {
  console.log("Usage: node scripts/benchmark-lite-engine.mjs [--positions 24] [--depth 16] [--workers 4]\n" +
    "       [--cache rows.jsonl] [--output file.json]\n" +
    "The default is about a minute on an Apple M3. Doubling --positions keeps the moves already sampled, so with\n" +
    "--cache a larger comparison can be built up in short runs. Prints the comparison as JSON.\n" +
    "Needs `npm ci` and `npm test` (or `node scripts/build.mjs --test`) first.");
  process.exit(0);
}
const whole = (name) => {
  const value = Number(args[name]);
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`);
  return value;
};
const [positions, depth, workers] = ["positions", "depth", "workers"].map(whole);

// The three standard Lichess games in tests/fixtures and the Opera Game from tests/player-games.test.js. The 538-ply
// fixture is random moves, where any engine sees a blunder every other move, so it would only flatter the result.
const lichess = JSON.parse(await readFile(at("tests", "fixtures", "lichess-games.json"), "utf8"));
const opera = /const OPERA = "([^"]+)"/.exec(await readFile(at("tests", "player-games.test.js"), "utf8"))[1];
const games = [
  ...["draw", "correspondence", "liveComputer"].map((name) => ({ name: `tests/fixtures/lichess-games.json: ${name}`, pgn: lichess[name].moves })),
  { name: "tests/player-games.test.js: the Opera Game", pgn: opera },
];

/** Every move with a choice, outside the opening book, whose grade the review would show. */
const decisions = games.flatMap(({ name, pgn }, game) => {
  const { positions: played } = parseReviewGame(pgn);
  const book = findBookMoves(played);
  return played.slice(1).flatMap((after, index) => (
    book[index + 1] || played[index].legalMoves < 2 ? [] : [{ game, name, ply: index + 1, before: played[index], after }]
  ));
});
// An even spread over all the games, so a smaller run still sees every opening, middlegame and endgame.
const count = Math.min(positions, decisions.length);
const sample = Array.from({ length: count }, (_, index) => decisions[Math.floor(index * decisions.length / count)]);

async function hashFile(path) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex");
}

const cached = new Map();
if (args.cache) {
  const text = await readFile(args.cache, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  for (const line of text.split("\n").filter(Boolean)) {
    const { key, row } = JSON.parse(line);
    cached.set(key, row);
  }
}

async function review(base) {
  const script = at("node_modules", "stockfish", "bin", `${base}.js`);
  const wasm = await hashFile(script.replace(/\.js$/, ".wasm"));
  const keyOf = ({ name, ply, after }) => [wasm, depth, name, ply, after.move.uci].join(" ");
  const rows = sample.map((decision) => cached.get(keyOf(decision)));
  const missing = rows.flatMap((row, index) => (row ? [] : [index]));
  await Promise.all(Array.from({ length: Math.min(workers, missing.length) }, async () => {
    const engine = new StockfishEngine(script);
    try {
      while (missing.length) {
        const index = missing.shift();
        const { before, after } = sample[index];
        // The review clears the search table for each move too, so a result doesn't depend on the move before it.
        await engine.startNewGame();
        const root = await analyzeGamePosition(engine, before, depth);
        const comparison = await analyzeDecision(engine, before, after, depth, root);
        const { classification, winLoss } = scoreDecision(before, after, comparison, 0);
        rows[index] = { grade: classification.key, winLoss, bestMove: comparison.root.bestMove };
        if (args.cache) appendFileSync(args.cache, `${JSON.stringify({ key: keyOf(sample[index]), row: rows[index] })}\n`);
      }
    } finally {
      engine.terminate();
    }
  }));
  return { rows, wasm };
}

const SERIOUS = new Set(["mistake", "miss", "blunder"]);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value, digits = 1) => Number(value.toFixed(digits));

const full = await review("stockfish-19-single");
const lite = await review("stockfish-19-lite-single");
const pairs = sample.map((decision, index) => ({ ...decision, full: full.rows[index], lite: lite.rows[index] }));
const serious = (row) => SERIOUS.has(row.grade);

const accuracy = games.flatMap(({ name }, game) => ["w", "b"].flatMap((color) => {
  const moves = pairs.filter((pair) => pair.game === game && pair.after.move.color === color);
  if (!moves.length) return [];
  const score = (engine) => computeGameAccuracy(moves.map((pair) => ({ winLoss: pair[engine].winLoss })));
  return [{ game: name, side: color === "w" ? "White" : "Black", moves: moves.length, full: score("full"), lite: score("lite") }];
}));
const gaps = accuracy.map((side) => Math.abs(side.lite - side.full));
const differences = pairs.filter((pair) => pair.full.grade !== pair.lite.grade);
const swaps = {};
for (const pair of differences) {
  const swap = `${pair.full.grade} to ${pair.lite.grade}`;
  swaps[swap] = (swaps[swap] ?? 0) + 1;
}

const result = {
  method: "Run scripts/benchmark-lite-engine.mjs. Each sampled move is reviewed twice with the shipped review code, once by each engine, from a cleared search table. Single-threaded Stockfish is deterministic, so the results repeat.",
  games: "Three standard Lichess games from the lichess-org API examples in tests/fixtures and the Opera Game. Forced moves and moves in the opening book are left out, because the review grades them without comparing engines' choices. Accuracy is over the sampled moves of each side, not whole games.",
  depth,
  workers,
  engines: { full: full.wasm, lite: lite.wasm },
  source: Object.fromEntries(await Promise.all(["engine.js", "analysis.js", "opening-book-data.js", "tests/fixtures/lichess-games.json"]
    .map(async (name) => [name, await hashFile(at(name))]))),
  decisions: { eligible: decisions.length, sampled: pairs.length },
  sameGrade: pairs.filter((pair) => pair.full.grade === pair.lite.grade).length,
  sameSeriousOrNot: pairs.filter((pair) => serious(pair.full) === serious(pair.lite)).length,
  seriousByFull: pairs.filter((pair) => serious(pair.full)).length,
  seriousOnlyByLite: pairs.filter((pair) => serious(pair.lite) && !serious(pair.full)).length,
  seriousMissedByLite: pairs.filter((pair) => serious(pair.full) && !serious(pair.lite)).length,
  sameBestMove: pairs.filter((pair) => pair.full.bestMove === pair.lite.bestMove).length,
  meanAbsoluteLossDifference: round(mean(pairs.map((pair) => Math.abs(pair.full.winLoss - pair.lite.winLoss))), 2),
  accuracy: { meanAbsoluteDifference: round(mean(gaps)), largestDifference: round(Math.max(...gaps)), sides: accuracy },
  gradeChangesFromFullToLite: Object.fromEntries(Object.entries(swaps).sort((a, b) => b[1] - a[1])),
  gradeDifferences: differences.map(({ name, ply, after, full: a, lite: b }) => ({
    game: name, move: `${after.move.number}${after.move.color === "w" ? "." : "..."} ${after.move.san}`, ply,
    full: { grade: a.grade, loss: round(a.winLoss) }, lite: { grade: b.grade, loss: round(b.winLoss) },
  })),
};
const text = `${JSON.stringify(result, null, 2)}\n`;
if (args.output) await writeFile(args.output, text);
console.log(text);
