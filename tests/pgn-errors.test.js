import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReviewGame } from "../analysis.js";
import { MAX_PGN_CHARS, PgnError, pastedTextError, pgnErrorText, scanMoves } from "../pgn-errors.js";

/** The message a player sees for this text, or null when it opens. */
function shown(pgn) {
  try {
    parseReviewGame(pgn);
    return null;
  } catch (error) {
    assert.ok(error instanceof PgnError, `${error.name}: ${error.message.slice(0, 80)}`);
    // What chess.js and the JavaScript engine say about bad input never reaches the page.
    assert.doesNotMatch(error.message, /Expected|NAG|Invalid|call stack|undefined|SyntaxError|RangeError/);
    assert.ok(error.message.length < 260, error.message);
    return error.message;
  }
}

test("an illegal move is named with its number and side", () => {
  assert.equal(shown("1. e4 e5 2. Nf3 Nc6 3. Bb5 Nxe3 *"), "Move 3... Nxe3 isn't legal in this game.");
  assert.equal(shown("1. e4 e5 2. Nf4 *"), "Move 2. Nf4 isn't legal in this game.");
  // The number comes from the game, also when it starts from a set-up position with Black to move.
  assert.equal(shown('[SetUp "1"]\n[FEN "4k3/p7/8/8/8/8/8/R3K3 b - - 0 40"]\n\n40... a5 41. Rxa7 *'), "Move 41. Rxa7 isn't legal in this game.");
});

test("a pasted link, a position and plain text are each called what they are", () => {
  for (const link of ["https://www.chess.com/game/live/123456789", " http://lichess.org/abcdefgh/black\n", "www.chess.com/games", "lichess.org/TJxUmbWK"]) {
    assert.equal(shown(link), "This is a link, not a PGN. Open the game, copy its PGN and paste that here.", link);
  }
  for (const fen of ["rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", "8/8/8/8/8/8/4k3/4K2R w K -", "  8/8/8/8/8/8/4k3/4K2R "]) {
    assert.equal(shown(fen), "This is one position (FEN), not a game. ChessBot reviews whole games, so paste a PGN with the moves.", fen);
  }
  for (const text of ["hello there this is not a game", "asdf", "x".repeat(1_000_000)]) {
    assert.equal(shown(text), "There are no chess moves in this text. Paste the PGN of one game.");
  }
  assert.equal(shown(""), "There is nothing to read yet. Paste the PGN of one game.");
  assert.equal(shown('[White "a"]\n[Black "b"]\n\n*'), "This PGN has no moves to review.");
});

test("games that are not standard chess are refused by name", () => {
  const moves = "\n\n1. e4 e5 *";
  assert.equal(shown(`[Variant "Chess960"]${moves}`), "This is a game of Chess960. ChessBot reviews standard chess only.");
  assert.equal(shown(`[Variant "Fischerandom"]${moves}`), "This is a game of Chess960. ChessBot reviews standard chess only.");
  assert.equal(shown(`[Variant "King of the Hill"]${moves}`), "This is a game of King of the Hill. ChessBot reviews standard chess only.");
  assert.equal(shown(`[Variant "<b>x</b>"]${moves}`), "This is a chess variant. ChessBot reviews standard chess only.");
  // A Chess960 start without a Variant tag still gives itself away in its castling rights.
  assert.equal(shown('[SetUp "1"]\n[FEN "nrkbqrbn/pppppppp/8/8/8/8/PPPPPPPP/NRKBQRBN w FBfb - 0 1"]\n\n1. e4 e5 *'),
    "This is a game of Chess960. ChessBot reviews standard chess only.");
  assert.equal(shown("1. e4 d5 2. exd5 Qxd5 3. P@e4 *"), "This is a game of Crazyhouse. ChessBot reviews standard chess only.");
  for (const standard of ["Standard", "standard", "From Position", "Chess", "?", ""]) assert.equal(shown(`[Variant "${standard}"]${moves}`), null, standard);
});

test("null moves, several games and foreign piece letters each get their own sentence", () => {
  const nullMove = "This PGN has a null move, where a side passes. ChessBot can only review games of real moves.";
  assert.equal(shown("1. e4 -- 2. d4 *"), nullMove);
  assert.equal(shown("1. e4 Z0 2. d4 *"), nullMove);
  assert.equal(shown("1. e4 (1. d4 --) e5 *"), nullMove);
  // Text in a comment is not a move.
  assert.equal(shown("1. e4 { -- a plan } e5 *"), null);

  const several = "This PGN has several games. Paste one game at a time.";
  assert.equal(shown('[White "A"]\n\n1. e4 *\n\n[White "B"]\n\n1. d4 *'), several);
  assert.equal(shown("1. e4 e5 1-0\n\n1. d4 d5 0-1"), several);

  assert.equal(shown("1. e4 e5 2. Sf3 Sc6 *"), "ChessBot can't read the move Sf3. It needs English piece letters: K, Q, R, B and N.");
  assert.equal(shown("1. ♘f3 d5 *"), "ChessBot can't read the move ♘f3. It needs English piece letters: K, Q, R, B and N.");
});

test("anything else says where reading stopped, in the player's own text", () => {
  assert.equal(shown("1. e4 d5 2. e5 f5 3. exf6 e.p. *"), "ChessBot couldn't read this PGN. It stops making sense at “e.p.”.");
  assert.equal(shown('[SetUp "1"]\n[FEN "hello"]\n\n1. e4 *'), "The starting position in this PGN isn't valid.");
  // A copied web page: its markup is not repeated back.
  assert.equal(shown("<div>1. e4 e5</div>"), "ChessBot couldn't read this PGN. Copy the whole PGN again and paste it on its own.");
  // Thousands of nested variations overflow the parser.
  assert.equal(shown(`1. e4 ${"(1. d4 ".repeat(5000)}${")".repeat(5000)} e5 *`), "ChessBot couldn't read this PGN. Copy the whole PGN again and paste it on its own.");
});

test("a very large number of different player names is refused without overflowing the stack", () => {
  const tags = Array.from({ length: 125_000 }, (_, index) => `[White "n${index}"]`).join("\n");
  assert.equal(shown(`${tags}\n\n1. e4 *`), 'This PGN names two different White players ("n0" and "n1"). Keep one White tag and try again.');
});

test("text over the size limit is refused before anything reads it", () => {
  const start = performance.now();
  assert.equal(shown(`1. e4 {${"a".repeat(MAX_PGN_CHARS)}} e5 *`), "This text is too large to be one game (over 5 MB). Paste one game at a time.");
  assert.ok(performance.now() - start < 100);
});

test("moves are counted before the full parse, so a huge game is refused quickly", () => {
  const cycle = ["Nf3", "Nf6", "Ng1", "Ng8"];
  const long = `${Array.from({ length: 60_000 }, (_, i) => (i % 2 ? cycle[i % 4] : `${i / 2 + 1}. ${cycle[i % 4]}`)).join(" ")} *`;
  const start = performance.now();
  assert.match(shown(long), /too long to review \(30000 moves\).*up to 600 moves/);
  const ms = performance.now() - start;
  assert.ok(ms < 700, `refusing took ${Math.round(ms)} ms`);
});

test("the count takes the main line only: no comments, variations, tags, numbers or results", () => {
  const { plies } = scanMoves('[Event "e4 e5"]\n[White "Nf3"]\n\n1.e4 $1 {e5 Nf3} (1. d4 d5 (1... Nf6 2. c4)) 1... e5!? ; Nc6 Bb5\n2. Nf3+ Nc6 3. O-O 0-0-0 4. exd8=Q# e2e4 1/2-1/2');
  assert.equal(plies, 8);
  // Unclosed marks only lower the count; the full parse then reports them.
  assert.equal(scanMoves("1. e4 {e5 Nf3").plies, 1);
  const start = performance.now();
  scanMoves(`${'"\\'.repeat(200_000)}${"{".repeat(200_000)}${"[".repeat(200_000)}${"(".repeat(200_000)}`);
  assert.ok(performance.now() - start < 500);
});

test("the text shown for any error is plain, and the raw one goes to the console", (t) => {
  const warned = [];
  t.mock.method(console, "warn", (...args) => warned.push(args));
  const raw = new RangeError("Maximum call stack size exceeded");
  assert.equal(pgnErrorText(raw), "ChessBot couldn't read this PGN. Copy the whole PGN again and paste it on its own.");
  assert.equal(warned.at(-1).at(-1), raw);
  const wrapped = new PgnError("unreadable", "Plain words.", raw);
  assert.equal(pgnErrorText(wrapped), "Plain words.");
  assert.equal(warned.at(-1).at(-1), raw);
  assert.equal(pgnErrorText(pastedTextError("https://example.com/")), "This is a link, not a PGN. Open the game, copy its PGN and paste that here.");
  assert.equal(warned.length, 2, "an expected mistake is not logged");
});

test("text that might be a game has nothing wrong with it yet", () => {
  assert.equal(pastedTextError('[White "A"]\n\n1. e4 *'), null);
  assert.equal(pastedTextError("1. e4 e5"), null);
  // A link inside a PGN is not a pasted link.
  assert.equal(pastedTextError('[Site "https://lichess.org/TJxUmbWK"]\n\n1. e4 *'), null);
});
