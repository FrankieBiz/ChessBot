import { Chess, DEFAULT_POSITION } from "./vendor/chess.js/chess.js";
import {
  GRADE_LOSS_LIMITS,
  IncompleteStockfishSearch,
  PIECE_VALUES,
  classifyMove,
  computeMaterialBalanceFromFen,
  computeMoveCpLoss,
  evalToWinForColor,
  winLossToAccuracy,
} from "./engine.js";
import {
  PgnError, UNREADABLE_PGN, explainParseError, noMovesError, pastedTextError, scanMoves, severalGamesError, tooLongError, variantError,
} from "./pgn-errors.js";
import { clockControl, parseClockSeconds, parseTimeControl, practicalImpact } from "./practical-model.js";
import { estimateDifficulty, readLichessRatings } from "./difficulty-model.js";
import { detectMissedMate } from "./tactics.js";

const moverScore = (whiteScore, color) => color === "w" ? whiteScore : 100 - whiteScore;

/**
 * Extra search for one reviewed decision. Depths are added to the review depth.
 *
 * broadPass chooses when the third, broader pass runs after the confirming pass:
 * - "grade-at-risk" (default): the grade changed, Great/Brilliant praise did not hold, or a
 *   same-grade loss moved by more than PASS_AGREEMENT_LOSS points toward a severity line
 *   (Inaccuracy/Mistake at 10, Mistake/Blunder at 30) far enough to reach it at the same rate.
 * - "grade-change": only the first two conditions.
 * - "unstable": the v3.3 rule, which reran every same-grade loss that moved by more than 2.5 points.
 * - "never" and "always" exist for the search benchmark.
 * research/search-policy-2026-11.json has the comparison that chose the default.
 */
export const SEARCH_POLICY = {
  confirmDepth: 2,
  broadDepth: 4,
  broadWidth: 3,
  broadPass: "grade-at-risk",
};
const PASS_AGREEMENT_LOSS = 2.5;
const SEVERITY_LIMITS = [GRADE_LOSS_LIMITS.inaccuracy, GRADE_LOSS_LIMITS.blunder];
const DEEP_CHECK_PASSES = [1_500_000, 3_000_000];
const DEEP_CHECK_MAX_DEPTH = 26;
// Each position keeps its own copy of the move list, so memory grows with the square of the length.
// The longest recorded serious game is 538 plies; 1,200 leaves room and keeps a tab far from its memory limit.
export const MAX_REVIEW_PLIES = 1200;

/** `automaticDraw`: the position is drawn by rule (fivefold repetition or the 75-move rule) whatever the result says. */
export function terminalPosition(game, last = false, result, automaticDraw = false) {
  const mate = game.isCheckmate();
  const draw = !mate && (game.isStalemate() || game.isInsufficientMaterial() || automaticDraw ||
    (last && result === "1/2-1/2" && game.isDraw()));
  if (!mate && !draw) return null;
  const winner = mate ? (game.turn() === "b" ? 1 : -1) : 0;
  return {
    checkmate: mate,
    eval: { type: mate ? "mate" : "cp", value: winner },
    winWhite: 50 + winner * 50,
    wdl: { win: winner > 0 ? 1000 : 0, draw: draw ? 1000 : 0, loss: winner < 0 ? 1000 : 0 },
    pv: [], secondPv: [], lines: [], bestMove: null, depth: 0,
  };
}

// chess.js 1.4 cannot read an escaped quote inside a tag value and keeps escapes in the values it returns,
// so escaped quotes travel through it as an unused private-use sentinel picked per input and every value is unescaped afterwards.
function absentSentinel(text) {
  if (!text.includes("\uE000")) return "\uE000";
  const used = new Set();
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if ((code >= 0xE000 && code <= 0xF8FF) || (code >= 0xF0000 && code <= 0xFFFFD)) used.add(code);
  }
  for (let code = 0xE000; code <= 0xF8FF; code++) {
    if (!used.has(code)) return String.fromCharCode(code);
  }
  for (let code = 0xF0000; code <= 0xFFFFD; code++) {
    if (!used.has(code)) return String.fromCodePoint(code);
  }
  throw new PgnError("unreadable", UNREADABLE_PGN);
}

const unescapeTag = (value, quote = '"') => {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && (value[i + 1] === "\\" || (quote && value.startsWith(quote, i + 1)))) {
      const token = value[i + 1] === "\\" ? "\\" : quote;
      out += token;
      i += token.length;
    } else {
      out += value[i];
    }
  }
  return out;
};

const readTagValue = (value, sentinel) => typeof value === "string"
  ? unescapeTag(value, sentinel).replaceAll(sentinel, '"')
  : value;

/** The opening a PGN names in its tags: Lichess writes it out, Chess.com links to it. Empty when neither did. */
export function openingFromHeaders(headers) {
  if (!headers) return "";
  if (headers.Opening) return headers.Opening;
  if (headers.ECOUrl) {
    const slug = headers.ECOUrl.split("/openings/")[1];
    if (slug) {
      try {
        return decodeURIComponent(slug)
          .replace(/-/g, " ")
          .replace(/\b\d+\.\.\.?\S*/g, "")
          .replace(/\s+/g, " ")
          .trim();
      } catch {
        // A malformed opening URL can appear in an imported PGN.
      }
    }
  }
  return headers.ECO ? `ECO ${headers.ECO}` : "";
}

/**
 * The PGN's tag pairs, read in one pass: { tags: [{ name, value }], severalGames }. Comments ({...}, ; to end of
 * line, % lines) are skipped, quoted values are read with their escapes, and whitespace between tokens may include
 * line breaks. A tag pair after movetext means a second game in the same paste. Every character is visited once.
 */
export function readTags(pgn) {
  const text = String(pgn ?? "");
  const tags = [];
  let movetext = false;
  let severalGames = false;
  let i = 0;
  const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v";
  // Match ^%[^\r\n]* in parseReviewGame: % in column 1 ignores the rest of the line anywhere between tokens, including inside a tag pair.
  const isPercentLine = (at) => text[at] === "%" &&
    (at === 0 || text[at - 1] === "\n" || text[at - 1] === "\r" || text[at - 1] === "\u2028" || text[at - 1] === "\u2029");
  const skipToLineEnd = (at) => {
    while (at < text.length && text[at] !== "\n" && text[at] !== "\r") at++;
    return at;
  };
  const skipGap = (at) => {
    while (at < text.length) {
      if (isSpace(text[at])) at++;
      else if (isPercentLine(at)) at = skipToLineEnd(at);
      else break;
    }
    return at;
  };
  // A quoted string from the opening quote: [end index, unescaped value]. An unterminated one runs to the end.
  const quoted = (at) => {
    const start = at + 1;
    for (at++; at < text.length && text[at] !== '"'; at++) {
      if (text[at] === "\\" && at + 1 < text.length) at++;
    }
    return [at + 1, unescapeTag(text.slice(start, at))];
  };
  while (i < text.length) {
    i = skipGap(i);
    if (i >= text.length) break;
    const c = text[i];
    if (c === "{") {
      const close = text.indexOf("}", i + 1);
      i = close < 0 ? text.length : close + 1;
    } else if (c === ";") {
      i = skipToLineEnd(i);
    } else if (c === "[") {
      // A complete tag pair: [ Name "value" ]. Anything else is treated as movetext.
      let at = skipGap(i + 1);
      const nameStart = at;
      while (at < text.length && /[A-Za-z0-9_]/.test(text[at])) at++;
      const name = text.slice(nameStart, at);
      at = skipGap(at);
      if (name && text[at] === '"') {
        const [afterValue, value] = quoted(at);
        const close = skipGap(afterValue);
        if (text[close] === "]") {
          if (movetext) severalGames = true;
          tags.push({ name, value });
          i = close + 1;
          continue;
        }
      }
      movetext = true;
      i++;
    } else if (c === '"') {
      movetext = true;
      [i] = quoted(i);
    } else {
      movetext = true;
      while (i < text.length && !isSpace(text[i]) && !"{;[\"".includes(text[i])) i++;
    }
  }
  return { tags, severalGames };
}

/** True when tag pairs follow movetext: a second game in the same paste. */
export function hasSeveralGames(pgn) {
  return readTags(pgn).severalGames;
}

/**
 * A PGN tag value for display. A value that contains markup such as `<b>Alice</b>` shows `fallback` instead, so
 * the page never shows literal HTML; the PGN itself keeps the original text.
 */
export function displayTagText(value, fallback = "") {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || /<\/?[A-Za-z][^<>]*>/.test(text)) return fallback;
  return text;
}

/** Effective PGN result (`"1-0"`, `"0-1"`, `"1/2-1/2"`, or `"*"`): an unspecified marker uses a forced outcome. */
export function effectiveGameResult(headers = {}, positions = []) {
  const declared = headers.Result?.trim();
  if (declared === "1-0" || declared === "0-1" || declared === "1/2-1/2") return declared;
  const terminal = positions.at(-1)?.terminal;
  if (!terminal) return declared || "*";
  if (terminal.checkmate) return terminal.winWhite === 100 ? "1-0" : "0-1";
  return "1/2-1/2";
}

/**
 * One game as { headers, positions }. Every error it throws for bad input is a PgnError: plain words for the
 * player, with whatever the parser said in `cause`.
 */
export function parseReviewGame(pgn, archiveTimeControl) {
  const unusable = pastedTextError(pgn);
  if (unusable) throw unusable;
  const { tags, severalGames } = readTags(pgn);
  if (severalGames) throw severalGamesError();
  const conflictError = (side, first, second) => new PgnError("conflict",
    `This PGN names two different ${side} players ("${first}" and "${second}"). Keep one ${side} tag and try again.`);
  // chess.js keeps the last of two player tags while other readers take the first, so the two would disagree on sides.
  for (const side of ["White", "Black"]) {
    const [first, second] = new Set(tags.filter((tag) => tag.name === side).map((tag) => tag.value.trim()));
    if (second !== undefined) throw conflictError(side, first, second);
  }
  const variant = variantError(tags.find((tag) => tag.name === "Variant")?.value);
  if (variant) throw variant;
  // The full parse works out every position, which takes seconds for a text with thousands of moves.
  const { plies, afterResult } = scanMoves(pgn);
  if (afterResult) throw severalGamesError();
  if (plies > MAX_REVIEW_PLIES) throw tooLongError(plies, MAX_REVIEW_PLIES);
  const tagQuote = absentSentinel(pgn);
  const parser = new Chess();
  // chess.js expects one comment per move. Keep braces in line comments as text.
  // The closing quote is optional so an unterminated quote is one linear match, not a rescan from every quote.
  const withBraceComments = pgn.replace(/"(?:\\.|[^"\\])*"?|\{[^{}]*\}|;[^\r\n]*|^%[^\r\n]*/gm, (token) => {
    if (token.startsWith(";")) return `{${token.slice(1).replace(/[{}]/g, " ")}}`;
    if (token.startsWith('"')) return token.replace(/\\(.)/g, (pair, char) => (char === '"' ? `\\${tagQuote}` : pair));
    return token.startsWith("%") ? "" : token;
  });
  // Lichess can emit adjacent draw-offer and clock comments for a single move.
  // A single comment is matched too, so a quote inside it can't start a "tag value" that swallows the comments after it.
  const combined = withBraceComments.replace(/"(?:\\.|[^"\\])*"?|\{[^{}]*\}(?:\s*\{[^{}]*\})*/g,
    (block) => block.startsWith("{") ? block.replace(/\}\s*\{/g, " ") : block);
  try {
    parser.loadPgn(combined);
  } catch (error) {
    // chess.js has played every move up to the one it refused, so its board still knows which move that is.
    throw explainParseError(error, {
      text: combined, fen: tags.find((tag) => tag.name.toLowerCase() === "fen")?.value, number: parser.moveNumber(), turn: parser.turn(),
    });
  }
  const headers = Object.fromEntries(Object.entries(parser.getHeaders()).map(([key, value]) => [key, readTagValue(value, tagQuote)]));
  for (const side of ["White", "Black"]) {
    const seen = tags.find((tag) => tag.name === side)?.value.trim();
    const parsed = headers[side]?.trim();
    if ((seen === undefined && parsed && parsed !== "?") || (seen !== undefined && parsed !== seen)) {
      throw conflictError(side, seen ?? "?", parsed);
    }
  }
  const history = parser.history({ verbose: true });
  if (!history.length) throw noMovesError();
  if (history.length > MAX_REVIEW_PLIES) throw tooLongError(history.length, MAX_REVIEW_PLIES);
  // Checkmate decides the game, so a Result tag or movetext marker that disagrees would credit the wrong side.
  const explicitResults = tags.filter((tag) => tag.name === "Result").map((tag) => tag.value.trim());
  if (parser.isCheckmate()) {
    const actual = parser.turn() === "w" ? "0-1" : "1-0";
    for (const candidate of [...explicitResults, headers.Result]) {
      if (["1-0", "0-1", "1/2-1/2"].includes(candidate) && candidate !== actual) {
        throw new PgnError("conflict", `This PGN says ${candidate}, but the game ends in checkmate, so the result is ${actual}. ` +
          "Fix the Result and try again.");
      }
    }
  }

  const initialFen = history[0].before;
  const game = new Chess(initialFen);
  const tag = headers.TimeControl;
  const rawTimeControl = tag && tag !== "?" ? tag : archiveTimeControl;
  const timeControl = parseTimeControl(rawTimeControl);
  const practicalSupported = initialFen === DEFAULT_POSITION && (!rawTimeControl || timeControl) &&
    headers.WhiteTitle !== "BOT" && headers.BlackTitle !== "BOT";
  const comments = new Map(parser.getComments().map(({ fen, comment }) => [fen, comment]));
  // Recorded clocks belong to every game that has them. Only the prediction models are limited to timeControl.
  const seconds = history.map(({ after }) => parseClockSeconds(comments.get(after)));
  const control = seconds.some(Number.isFinite) ? clockControl(rawTimeControl, seconds) : null;
  const clocks = { w: null, b: null };
  const lichessRatings = readLichessRatings(headers);
  const played = [];
  const positions = [];
  // How often each position (placement, side to move, castling, en passant) has occurred.
  const repeats = new Map();
  const badDrawResult = [...explicitResults, headers.Result].find((r) => r === "1-0" || r === "0-1");
  for (let ply = 0; ply <= history.length; ply++) {
    let move = null;
    if (ply > 0) {
      const { from, to, san, color, piece, captured, promotion } = game.move(history[ply - 1]);
      const uci = `${from}${to}${promotion || ""}`;
      move = { from, to, san, uci, color, piece, captured, promotion,
        number: Number(positions[ply - 1].fen.split(" ")[5]),
      };
      played.push(uci);
    }
    const fen = game.fen();
    // Automatic draws end the game at once, like checkmate: stalemate (no legal move anyway),
    // insufficient material, the fifth occurrence of a position, and 75 moves by each side without a pawn move
    // or capture. A claimable draw (threefold, 50 moves) can be played on.
    const [placement, side, castling, enPassant, halfMoves] = fen.split(" ");
    const seen = (repeats.get(`${placement} ${side} ${castling} ${enPassant}`) ?? 0) + 1;
    repeats.set(`${placement} ${side} ${castling} ${enPassant}`, seen);
    // Checkmate takes precedence: a mate on the 150th half-move still wins.
    const automaticDraw = game.isCheckmate() ? null
      : game.isStalemate() ? "stalemate"
        : game.isInsufficientMaterial() ? "insufficient material"
          : seen >= 5 ? "fivefold repetition"
            : Number(halfMoves) >= 150 ? "the 75-move rule" : null;
    if (automaticDraw && ply < history.length) {
      if (!move) throw new PgnError("conflict", `This PGN starts from a position that is already drawn by ${automaticDraw}.`);
      const ended = `${move.number}${move.color === "w" ? "." : "..."} ${move.san}`;
      throw new PgnError("conflict", automaticDraw === "insufficient material"
        ? `This PGN continues after the game ended in a draw by insufficient material after ${ended}.`
        : `This PGN continues after the game was drawn by ${automaticDraw} after ${ended}.`);
    }
    if (automaticDraw && badDrawResult) {
      throw new PgnError("conflict", `This PGN says ${badDrawResult}, but the game ended in a draw by ${automaticDraw}. ` +
        "Fix the Result and try again.");
    }
    if (move) clocks[move.color] = seconds[ply - 1];
    positions.push({
      ply, fen, move,
      ...describePosition(game, fen),
      lichessRatings,
      searchOptions: { initialFen, history: played.slice() },
      terminal: terminalPosition(game, ply === history.length, headers.Result, Boolean(automaticDraw)),
      clock: control ? { ...control, whiteSeconds: clocks.w, blackSeconds: clocks.b } : null,
      practicalContext: practicalSupported ? {
        ply, timeControl, whiteSeconds: timeControl ? clocks.w : null, blackSeconds: timeControl ? clocks.b : null,
      } : null,
    });
  }
  return { headers, positions };
}

function describePosition(game, fen) {
  const [placement, , , , , fullMove] = fen.split(" ");
  const pieces = placement.toLowerCase().match(/[nbrq]/g) ?? [];
  const material = pieces.reduce((sum, piece) => sum + PIECE_VALUES[piece], 0);
  const endgame = material <= 22 || (!pieces.includes("q") && material <= 28);
  const opening = !endgame && Number(fullMove) <= 10 && material >= 48;
  const moves = game.moves();
  return {
    phase: endgame ? "endgame" : opening ? "opening" : "middlegame",
    material,
    legalMoves: moves.length,
    captureCount: moves.filter((san) => san.includes("x")).length,
    inCheck: game.isCheck(),
  };
}

export function analyzeGamePosition(engine, position, depth, multiPv = 2, nodes) {
  if (position.terminal) return Promise.resolve(position.terminal);
  return engine.analyzePosition(position.fen, depth, {
    ...position.searchOptions, multiPv: Math.min(position.legalMoves, multiPv), nodes,
  });
}

class IncompleteMoveComparison extends Error {}

async function searchRootMoves(engine, position, playedUci, depth, searchMoves, nodes) {
  try {
    const root = await engine.analyzePosition(position.fen, depth, {
      ...position.searchOptions, multiPv: searchMoves.length, searchMoves, nodes,
    });
    const played = root.lines.find((line) => line.pv[0] === playedUci);
    return root.lines.length === searchMoves.length && played ? { root, played } : null;
  } catch (error) {
    if (error instanceof IncompleteStockfishSearch) return null;
    throw error;
  }
}

export async function compareRootMoves(engine, position, playedUci, depth, root, { allowNarrowerSearch = false, nodes } = {}) {
  const played = root.lines.find((line) => line.pv[0] === playedUci);
  if (played) return { root, played };

  const searchMoves = [...new Set([...root.lines.map((line) => line.pv[0]), playedUci])];
  const comparison = await searchRootMoves(engine, position, playedUci, depth, searchMoves, nodes);
  if (comparison) return comparison;

  if (allowNarrowerSearch && searchMoves.length > 2) {
    const narrower = await searchRootMoves(engine, position, playedUci, depth, [root.bestMove, playedUci], nodes);
    if (narrower) return { ...narrower, incomplete: true };
  }
  throw new IncompleteMoveComparison("Stockfish did not finish comparing the played move with its alternatives.");
}

function sacrificeInLine(before, after, played) {
  const { move } = after;
  const reply = played.pv[1];
  if (PIECE_VALUES[move.piece] < 3 || !reply || reply.slice(2, 4) !== move.to) return false;

  const game = new Chess(before.fen);
  try {
    for (const uci of played.pv.slice(0, 5)) game.move(uci);
  } catch {
    return false;
  }
  const sign = move.color === "w" ? 1 : -1;
  return sign * (computeMaterialBalanceFromFen(before.fen) - computeMaterialBalanceFromFen(game.fen())) >= 2;
}

function estimateImpact(before, after, root, played) {
  if (before.legalMoves < 2 || after.terminal) return null;
  return practicalImpact(root.eval, played.eval, after.practicalContext, after.move.color);
}

function gradeInputs(before, after, { root, played }) {
  const { move } = after;
  const forced = before.legalMoves === 1;
  const playedEval = forced ? root : after.terminal ?? played;
  return {
    playedEval,
    forced,
    grade: {
      playedUci: move.uci,
      bestMoveUci: root.bestMove,
      // Grade on the same win-probability curve as move accuracy and the move card's loss.
      winBefore: evalToWinForColor(root.eval, move.color),
      winAfter: evalToWinForColor(playedEval.eval, move.color),
      legalMoves: before.legalMoves,
      secondScore: root.secondEval ? evalToWinForColor(root.secondEval, move.color) : null,
      equivalentBest: root.eval.type === playedEval.eval.type && root.eval.value === playedEval.eval.value,
      isSacrifice: !forced && sacrificeInLine(before, after, played),
      missedMate: forced ? null : detectMissedMate(root.eval, playedEval.eval, move.color),
    },
  };
}

function signal(before, after, comparison, prevOpponentWinLoss) {
  const { grade } = gradeInputs(before, after, comparison);
  return { ...classifyMove({ ...grade, confirmed: true, prevOpponentWinLoss }), sacrifice: grade.isSacrifice };
}

function agreesAtDepth(previous, current) {
  return previous.key === current.key && Math.abs(previous.winLoss - current.winLoss) <= PASS_AGREEMENT_LOSS;
}

const isPraise = ({ key }) => key === "brilliant" || key === "great";
const comparisonDepth = ({ root, played }) => Math.min(root.depth, played.depth);
const describePass = (comparison, { key, winLoss }) => ({
  depth: comparisonDepth(comparison), key, winLoss,
});

export function needsBroaderSearch(previous, current, mode = SEARCH_POLICY.broadPass) {
  if (mode === "never") return false;
  if (mode === "always") return true;
  if (mode === "unstable") return !agreesAtDepth(previous, current);
  if (previous.key !== current.key) return true;
  if (isPraise(previous) || isPraise(current)) return !agreesAtDepth(previous, current);
  if (mode === "grade-change") return false;
  // Same grade, but the loss is moving fast enough to cross a severity line at the next depth.
  const shift = current.winLoss - previous.winLoss;
  if (Math.abs(shift) <= PASS_AGREEMENT_LOSS) return false;
  const [low, high] = [current.winLoss, current.winLoss + shift].sort((a, b) => a - b);
  return SEVERITY_LIMITS.some((limit) => low <= limit && limit <= high);
}

async function refineDecision(engine, before, after, depth, width, minimumDepth, nodes) {
  try {
    const root = await analyzeGamePosition(engine, before, depth, width, nodes);
    if (root.lines.length < Math.min(before.legalMoves, width) ||
        root.lines.some((line) => line.depth !== root.depth)) return null;
    // Deep Check uses the actual discovery depth when the node budget cut the search short.
    if (nodes !== undefined && root.depth <= minimumDepth) return null;
    const target = nodes === undefined ? depth : root.depth;
    const comparison = await compareRootMoves(engine, before, after.move.uci, target, root, { nodes });
    return comparisonDepth(comparison) > minimumDepth &&
      comparison.root.lines.every((line) => line.depth === comparison.root.depth) ? comparison : null;
  } catch (error) {
    if (error instanceof IncompleteMoveComparison || error instanceof IncompleteStockfishSearch) return null;
    throw error;
  }
}

/**
 * Compare the played move at the review depth. The result says whether deeper passes could change the grade.
 * Returns { comparison, needsRefinement }; finishDecision runs those passes later.
 */
export async function quickDecision(engine, before, after, depth, initialRoot, prevOpponentWinLoss = 0) {
  const root = initialRoot ?? await analyzeGamePosition(engine, before, depth);
  const baseline = await compareRootMoves(engine, before, after.move.uci, depth, root, { allowNarrowerSearch: true });
  if (before.legalMoves < 2) return { comparison: { ...baseline, searchConfidence: "forced" }, needsRefinement: false };
  const completeBaseline = root.lines.length >= 2 && !baseline.incomplete;

  const previous = signal(before, after, baseline, prevOpponentWinLoss);
  // Each completed pass, for the search-confidence display and the policy benchmark.
  const passes = [describePass(baseline, previous)];
  const practicalLoss = estimateImpact(before, after, baseline.root, baseline.played)?.loss ?? 0;
  const nearBoundary = Object.values(GRADE_LOSS_LIMITS).some((cutoff) => Math.abs(previous.winLoss - cutoff) <= 1);
  const praise = previous.key === "brilliant" || previous.key === "great";
  if (completeBaseline && Math.max(previous.winLoss, practicalLoss) < 5 && baseline.root.pvGap < 10 &&
      !nearBoundary && !praise && !previous.sacrifice) {
    return { comparison: { ...baseline, passes, searchConfidence: "single" }, needsRefinement: false };
  }
  return { comparison: { ...baseline, passes, searchConfidence: "pending" }, needsRefinement: true, completeBaseline };
}

/** Run the deeper passes that quickDecision asked for. A finished quick result comes back unchanged. */
export async function finishDecision(engine, before, after, depth, quick, prevOpponentWinLoss = 0,
  policy = SEARCH_POLICY) {
  if (!quick.needsRefinement) return quick.comparison;
  const { passes: quickPasses, searchConfidence: _pending, ...baseline } = quick.comparison;
  const passes = [...quickPasses];
  let previous = signal(before, after, baseline, prevOpponentWinLoss);

  let result = await refineDecision(engine, before, after, depth + policy.confirmDepth, 2, comparisonDepth(baseline));
  if (!result) return { ...baseline, passes, searchConfidence: "borderline" };

  let completePrevious = quick.completeBaseline;
  let current = signal(before, after, result, prevOpponentWinLoss);
  passes.push(describePass(result, current));
  if (needsBroaderSearch(previous, current, policy.broadPass)) {
    const broader = await refineDecision(engine, before, after, depth + policy.broadDepth, policy.broadWidth,
      comparisonDepth(result));
    if (!broader) return { ...result, passes, searchConfidence: "borderline" };
    completePrevious = true;
    previous = current;
    result = broader;
    current = signal(before, after, result, prevOpponentWinLoss);
    passes.push(describePass(result, current));
  }
  // Praise needs the loss to hold as well; other grades need only the label to hold.
  const agrees = agreesAtDepth(previous, current);
  const stable = completePrevious && (policy.broadPass === "unstable" || isPraise(current)
    ? agrees : previous.key === current.key);
  return {
    ...result,
    passes,
    confirmed: completePrevious && agrees && isPraise(current) && result.root.lines.length >= 2,
    searchConfidence: stable ? "stable" : "borderline",
  };
}

export async function analyzeDecision(engine, before, after, depth, initialRoot, prevOpponentWinLoss = 0,
  policy = SEARCH_POLICY) {
  const quick = await quickDecision(engine, before, after, depth, initialRoot, prevOpponentWinLoss);
  return finishDecision(engine, before, after, depth, quick, prevOpponentWinLoss, policy);
}

/** Run an optional deeper check starting from the original comparison's actual depth. */
export async function deepCheckDecision(engine, before, after, reviewDepth, prevOpponentWinLoss = 0) {
  if (before.terminal || before.legalMoves < 2 || !after.move) return null;

  const passes = [];
  const firstTarget = Math.max(18, reviewDepth + 2);
  let result = null;
  for (const [index, nodes] of DEEP_CHECK_PASSES.entries()) {
    const minimumDepth = result ? comparisonDepth(result) : reviewDepth;
    const target = Math.min(DEEP_CHECK_MAX_DEPTH, firstTarget + index * 2);
    if (target <= minimumDepth) break;
    const comparison = await refineDecision(engine, before, after, target, 3, minimumDepth, nodes);
    if (!comparison) continue;
    result = comparison;
    passes.push(describePass(result, signal(before, after, result, prevOpponentWinLoss)));
  }
  if (!result) return null;

  const [first, second] = passes;
  const corroborated = Boolean(second && agreesAtDepth(first, second));
  return {
    ...result,
    passes,
    confirmed: corroborated && isPraise(second),
    searchConfidence: corroborated ? "stable" : second ? "borderline" : "single",
  };
}

export function scoreDecision(before, after, comparison, prevOpponentWinLoss) {
  const { root, played, confirmed, searchConfidence } = comparison;
  const { playedEval, forced, grade } = gradeInputs(before, after, comparison);
  const classification = classifyMove({ ...grade, confirmed, prevOpponentWinLoss });
  const { color } = after.move;
  // Move accuracy uses the graded expected-score loss, so a Mistake cannot show as 90% accuracy.
  // modelWinLoss keeps the human-choice model's Stockfish WDL scale, which its coefficients were fitted on.
  const rawModelLoss = moverScore(root.winWhite, color) - moverScore(playedEval.winWhite, color);
  const modelWinLoss = Number.isFinite(rawModelLoss)
    ? Math.max(0, Number(rawModelLoss.toFixed(10)))
    : classification.winLoss;
  return {
    classification,
    forced,
    accuracy: winLossToAccuracy(classification.winLoss),
    cpLoss: computeMoveCpLoss(root.eval, playedEval.eval, color),
    practicalImpact: estimateImpact(before, after, root, played),
    difficulty: estimateDifficulty(before, root.eval, color),
    winBefore: grade.winBefore,
    winAfter: grade.winAfter,
    winLoss: classification.winLoss,
    modelWinLoss,
    pvGap: root.pvGap,
    bestMoveUci: root.bestMove,
    playedPv: played.pv,
    playedEval: playedEval.eval,
    missedMate: grade.missedMate,
    depth: comparisonDepth(comparison),
    searchConfidence,
  };
}
