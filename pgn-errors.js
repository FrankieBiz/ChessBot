// Why a pasted text can't be reviewed, in words a player can act on. No DOM access.
// The parser's own text ("Expected NAG, brace comment…") stays in `cause`, for the console.

/** One game with heavy comments is well under 1 MB; past this the text is a collection or not chess at all. */
export const MAX_PGN_CHARS = 5_000_000;

export class PgnError extends Error {
  /** @param {string} kind "empty" | "too-large" | "link" | "position" | "no-moves" | "variant" | "null-move" |
   *  "several-games" | "too-long" | "illegal-move" | "conflict" | "unreadable" */
  constructor(kind, message, cause) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "PgnError";
    this.kind = kind;
  }
}

export const UNREADABLE_PGN = "ChessBot couldn't read this PGN. Copy the whole PGN again and paste it on its own.";

// The names sites and databases give the ordinary game. "From Position" is standard chess from a set-up position.
const STANDARD = new Set(["", "standard", "standardchess", "chess", "classical", "normal", "regular", "orthodox", "fromposition"]);
const CHESS960 = new Set(["chess960", "960", "fischerandom", "fischerrandom", "fischerrandomchess", "freestyle", "freestylechess"]);

const standardOnly = (name) => new PgnError("variant",
  `This is ${name ? `a game of ${name}` : "a chess variant"}. ChessBot reviews standard chess only.`);

/** The error for a PGN whose Variant tag names another game, or null for standard chess. */
export function variantError(variant) {
  const name = String(variant ?? "").trim();
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (STANDARD.has(key)) return null;
  if (CHESS960.has(key)) return standardOnly("Chess960");
  return standardOnly(/^[\p{L}\p{N} .'-]{1,40}$/u.test(name) ? name : "");
}

export const severalGamesError = () => new PgnError("several-games", "This PGN has several games. Paste one game at a time.");

export const tooLongError = (plies, maxPlies) => new PgnError("too-long",
  `This game is too long to review (${Math.ceil(plies / 2)} moves). ChessBot reviews games of up to ${maxPlies / 2} moves.`);

export const noMovesError = () => new PgnError("no-moves", "This PGN has no moves to review.");

const notChess = (cause) => new PgnError("no-moves", "There are no chess moves in this text. Paste the PGN of one game.", cause);

// Every mark that opens something may stay unclosed, so each character is read once however broken the text is.
const TOKEN = /\{[^}]*\}?|;[^\r\n]*|^%[^\r\n]*|"(?:\\.|[^"\\])*"?|[()[\]]|[^\s{}()[\]";]+/gm;
const MOVE = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=?[QRBNqrbn])?|[a-h][1-8]-?[a-h][1-8]=?[QRBNqrbn]?|[O0]-[O0](?:-[O0])?)[+#]?[!?]*$/;
const NULL_MOVE = /^(?:--|Z0|@@@@|0000)[+#]?[!?]*$/;
const DROP = /^[PNBRQ]@[a-h][1-8][+#]?[!?]*$/;
const RESULT = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;

/**
 * A quick read of the movetext, without checking any move: how many moves the main line has, and whether the text
 * has a null move, a Crazyhouse drop, or more moves after a result. Broken text only lowers the count.
 */
export function scanMoves(text) {
  const found = { plies: 0, nullMove: false, drop: false, afterResult: false };
  let depth = 0;
  let inTag = false;
  let ended = false;
  for (const [token] of text.matchAll(TOKEN)) {
    if (token === "[") inTag = true;
    else if (token === "]") inTag = false;
    else if (inTag || "{;\"%".includes(token[0])) continue;
    else if (token === "(") depth++;
    else if (token === ")") depth = Math.max(0, depth - 1);
    else {
      // "1.e4" and "12...Nf6" are one word.
      const move = token.replace(/^\d+\.+/, "");
      if (NULL_MOVE.test(move)) found.nullMove = true;
      else if (DROP.test(move)) found.drop = true;
      if (depth) continue;
      if (RESULT.test(token)) ended = true;
      else if (MOVE.test(move)) {
        found.plies++;
        if (ended) found.afterResult = true;
      }
    }
  }
  return found;
}

/** Why this text can't be a game at all, or null when it might be one. Cheap: nothing is parsed. */
export function pastedTextError(text) {
  const value = String(text ?? "");
  if (value.length > MAX_PGN_CHARS) {
    return new PgnError("too-large", "This text is too large to be one game (over 5 MB). Paste one game at a time.");
  }
  const trimmed = value.trim();
  if (!trimmed) return new PgnError("empty", "There is nothing to read yet. Paste the PGN of one game.");
  if (/^(?:https?:\/\/|www\.|(?:chess\.com|lichess\.org)\/)\S*$/i.test(trimmed)) {
    return new PgnError("link", "This is a link, not a PGN. Open the game, copy its PGN and paste that here.");
  }
  if (/^(?:[pnbrqk1-8]{1,8}\/){7}[pnbrqk1-8]{1,8}(?:\s+[wb]\b[^\r\n]*)?$/i.test(trimmed)) {
    return new PgnError("position",
      "This is one position (FEN), not a game. ChessBot reviews whole games, so paste a PGN with the moves.");
  }
  return null;
}

/** The whole word around the point where the parser gave up, when it is short and readable enough to show. */
function wordAt(text, offset) {
  if (!Number.isInteger(offset)) return "";
  const from = text.slice(Math.max(0, offset - 24), offset).search(/\S*$/) + Math.max(0, offset - 24);
  const word = /^\S*/.exec(text.slice(from, offset + 24))[0];
  // Quotes and escapes may have been rewritten for the parser, and markup is noise.
  return word.length <= 24 && !/["\\<>\p{C}]/u.test(word) ? word : "";
}

/**
 * The plain-language error for whatever the parser threw.
 * `text` is what was parsed, `fen` the FEN tag, and `number` and `turn` the move it was about to play.
 */
export function explainParseError(error, { text = "", fen = "", number = 1, turn = "w" } = {}) {
  if (error instanceof PgnError) return error;
  const scan = scanMoves(text);
  if (scan.drop) return standardOnly("Crazyhouse");
  if (scan.nullMove) {
    return new PgnError("null-move",
      "This PGN has a null move, where a side passes. ChessBot can only review games of real moves.", error);
  }
  const message = String(error?.message ?? "");
  if (message.startsWith("Invalid FEN")) {
    // Chess960 positions name the castling rooks by file.
    if (/^[A-Ha-h]{1,4}$/.test(fen.trim().split(/\s+/)[2] ?? "")) return standardOnly("Chess960");
    return new PgnError("position", "The starting position in this PGN isn't valid.", error);
  }
  if (!scan.plies) return notChess(error);
  const refused = /^Invalid move in PGN: (\S{1,16})$/.exec(message)?.[1];
  if (refused && MOVE.test(refused)) {
    return new PgnError("illegal-move", `Move ${number}${turn === "w" ? "." : "..."} ${refused} isn't legal in this game.`, error);
  }
  const word = refused ?? wordAt(text, error?.location?.start?.offset);
  // Notation in another language, or with figurines.
  if (/^(?:\p{Lu}|[♔-♟])[a-h]?[1-8]?x?[a-h][1-8][+#]?[!?]*$/u.test(word)) {
    return new PgnError("unreadable", `ChessBot can't read the move ${word}. It needs English piece letters: K, Q, R, B and N.`, error);
  }
  return new PgnError("unreadable", word ? `ChessBot couldn't read this PGN. It stops making sense at “${word}”.` : UNREADABLE_PGN, error);
}

/** The text to show for any error from reading a game. The raw error goes to the console. */
export function pgnErrorText(error) {
  const plain = error instanceof PgnError;
  const raw = plain ? error.cause : error;
  if (raw) console.warn("ChessBot: could not read a PGN", raw);
  return plain ? error.message : UNREADABLE_PGN;
}
