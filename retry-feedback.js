// What a retry teaches: why a wrong try fails, shown with the reply that refutes it, and why a solution works.
// Shared by the Mistakes tab and Practice. No DOM here: the pages draw what these functions return.
import { Chess } from "./vendor/chess.js/chess.js";
import { describeConsequence, explainError, missedGain, moveFact, ownedPhrase } from "./coach-reasons.js";
import { formatEval } from "./engine.js";
import { lineSteps, lineText } from "./lines.js";
import { PIECE_NAME, findTactic, tacticSentence } from "./motifs.js";
import { givesAway } from "./retry-guard.js";
import { moverMateDistance } from "./tactics.js";
import { moveToUci, parseUciMove } from "./variation.js";

const SIDE = { w: "White", b: "Black" };
const other = (color) => (color === "w" ? "b" : "w");
/** How long the tried move stays on the board before the reply is played. */
export const REPLY_PAUSE_MS = 600;
/** The time between two moves of a line played on the board. */
export const LINE_STEP_MS = 700;
// Moves of the refuting line shown in small print.
const LINE_PLIES = 4;

/**
 * Timed steps that end as soon as the page moves on. One run at a time: starting another, or cancelling, drops the
 * rest. Before each step `isCurrent` is asked again, so a step never lands on a board that shows something else.
 * With `instant` (reduced motion) every step runs at once, in order.
 */
export class StepTimer {
  constructor({ schedule = (run, wait) => setTimeout(run, wait), unschedule = (id) => clearTimeout(id) } = {}) {
    this.schedule = schedule;
    this.unschedule = unschedule;
    this.timer = null;
    this.run = 0;
  }

  get running() {
    return this.timer !== null;
  }

  /** `steps`: [{ wait, run }], where `wait` is the pause before the step, in milliseconds. */
  start(steps, { isCurrent = () => true, instant = false } = {}) {
    this.cancel();
    const { run } = this;
    const live = () => run === this.run && isCurrent();
    const next = (index) => {
      if (index >= steps.length) return;
      const step = () => {
        // A step that was cancelled, or belongs to an earlier run, leaves the newer run's timer alone.
        if (run !== this.run) return;
        this.timer = null;
        if (!live()) return;
        steps[index].run();
        if (live()) next(index + 1);
      };
      if (instant) step();
      else this.timer = this.schedule(step, steps[index].wait);
    };
    next(0);
  }

  cancel() {
    this.run++;
    if (this.timer !== null) this.unschedule(this.timer);
    this.timer = null;
  }
}

function load(fen) {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function play(game, uci) {
  const input = parseUciMove(uci ?? "");
  try {
    return input && game.move(input);
  } catch {
    return null;
  }
}

/** The moves of a line, up to the first illegal one. */
function replayed(fen, line) {
  const game = load(fen);
  const moves = [];
  for (const uci of line) {
    const move = play(game, uci);
    if (!move) break;
    moves.push(move);
  }
  return moves;
}

// A reason follows a colon, so words that aren't names lose their capital.
const lowerFirst = (text) => text.replace(/^(Your|After|Further)\b/, (word) => word.toLowerCase());
const wonWords = (phrase) => phrase.replace(/\byour queen/, "the queen").replace(/\byour /g, "a ");

/** How the reply gets out of a mating attack, as a clause: "the king steps away with Kg7". */
function escapeClause(after, reply) {
  const { san, piece, captured } = reply;
  if (!after.inCheck()) return `${SIDE[reply.color]} has time for ${san}`;
  if (piece === "k") return captured ? `the king takes the ${PIECE_NAME[captured]} with ${san}` : `the king steps away with ${san}`;
  return captured ? `${san} takes the ${PIECE_NAME[captured]} that gave check` : `${san} blocks the check`;
}

/** The verified reason the reply refutes the tried move. "" when nothing concrete is verified. */
function refutingReason({ reasons, tactic, reply, played, root, color, you, best, known }) {
  const opponent = SIDE[other(color)];
  const mate = moverMateDistance(played.eval, color);
  if (reply.san.endsWith("#")) return `${reply.san} is checkmate.`;
  if (mate < 0 && !(moverMateDistance(root?.eval, color) < 0)) return `${opponent} forces checkmate in ${-mate}, starting with ${reply.san}.`;

  const safe = (...wordings) => wordings.find((text) => text && !givesAway(text, best, known)) ?? "";
  const cost = reasons?.consequence;
  const immediate = cost?.kind === "material" && !cost.later;
  const wins = immediate ? `${opponent} wins ${ownedPhrase(cost.loss.phrase, color, you)}.` : "";
  if (immediate && !cost.key.lead.length) {
    // The reply itself takes the piece that decides it.
    const { key, loss, why } = cost;
    const guarded = why === ", which was undefended" ? ", which nothing protected" : why;
    const takes = `${key.san} takes the ${PIECE_NAME[key.piece]}${guarded}.`;
    // When that piece is the whole loss, naming it again adds nothing.
    const whole = loss.left.length === 1 && loss.left[0] === key.piece && !loss.phrase.includes(" for ");
    return whole ? takes : safe(`${takes} ${wins}`) || takes;
  }
  if (tactic && tactic.kind !== "free capture") {
    const lead = tactic.lead.length ? `after ${tactic.lead.join(" ")}, ` : "";
    const sentence = `${lead}${tacticSentence(tactic, { your: you })}`;
    const text = safe(wins && `${sentence} ${wins}`, sentence);
    if (text) return text;
  }
  const describe = (detail) => describeConsequence(cost, { san: "", color, you, detail })?.text;
  return safe(describe(true), describe(false));
}

/** The refuting line in small print, cut before a later move by the player could give the answer away. */
function quietLine(fen, pv, best) {
  const steps = lineSteps(fen, pv, LINE_PLIES);
  const cut = steps.findIndex((step, index) => index > 1 && index % 2 === 0 &&
    (givesAway(step.san, best) || step.from === best?.uci?.slice(0, 2)));
  return lineText(cut < 0 ? steps : steps.slice(0, cut));
}

/**
 * Feedback for a wrong try. `comparison` is what judged it: { root, played }, with `played.pv` starting with the try.
 * `best` ({ uci, san }) is never named. `target` is the mate a missed-mate drill asks for, `gameMove` marks the move
 * from the game, and `you` says whether the reader is the side that moved.
 * Returns { text, detail, reply }: `reply` is { uci, san, from, to, fen } to play on the board, or null, and `detail`
 * holds the line and the evaluations for small print. Null when the comparison has no line for the try.
 */
export function describeWrongTry({
  fenEarlier, fenBefore, uci, comparison, best, color, phase, loss = 0, target = null, gameMove = false, you = true,
}) {
  const { root, played } = comparison ?? {};
  const game = load(fenBefore);
  const tried = game && played?.pv?.[0] === uci ? play(game, uci) : null;
  // A try that mates is a solution, never a wrong one.
  if (!tried || game.isCheckmate()) return null;
  const opponent = SIDE[other(color)];
  const evals = root?.eval && played.eval ? `Evaluation ${formatEval(played.eval)} instead of ${formatEval(root.eval)}` : "";
  if (game.isGameOver()) {
    const why = game.isStalemate() ? "is stalemate, so the game is a draw"
      : game.isInsufficientMaterial() ? "leaves too little material to win, so the game is a draw"
        : `lets ${opponent} claim a draw: 50 moves without a capture or a pawn move`;
    return { text: `${tried.san} ${why}.`, detail: evals, reply: null };
  }

  const fenAfter = game.fen();
  const after = load(fenAfter);
  const moved = play(game, played.pv[1]);
  const reply = moved ? { uci: moveToUci(moved), san: moved.san, from: moved.from, to: moved.to, fen: game.fen() } : null;
  const detail = [quietLine(fenBefore, played.pv, best), evals].filter(Boolean).join(" · ");
  const lead = (verdict) => (gameMove ? `${tried.san} is what ${you ? "you" : SIDE[color]} played in the game: ` : `${tried.san} ${verdict}: `);
  const known = [uci, reply?.uci];
  const mate = moverMateDistance(played.eval, color);

  if (target) {
    const goal = `there is a mate in ${target} here`;
    let text;
    if (mate > 0) text = `${tried.san} is too slow: it mates in ${mate}, and ${goal}.`;
    else if (moved?.san.endsWith("#")) text = `${lead("doesn't mate")}${moved.san} is checkmate.`;
    else if (!moved) text = `${tried.san} doesn't force mate, and ${goal}.`;
    else {
      text = `${lead("doesn't mate")}${mate < 0 ? `${opponent} forces checkmate in ${-mate}, starting with ${moved.san}`
        : `${escapeClause(after, moved)}, and Stockfish finds no forced mate after it`}.`;
    }
    return { text, detail, reply };
  }

  const worse = `${you ? "your" : `${SIDE[color]}'s`} position gets worse`;
  if (!moved) return { text: `${lead("isn't the move")}${worse}.`, detail, reply };
  const reasons = explainError({
    fenEarlier, fenBefore, fenAfter, playedUci: uci, playedPv: played.pv, bestPv: root?.pv ?? [], color, phase, winLoss: loss,
  });
  const tactic = findTactic(fenAfter, played.pv.slice(1), { baselineFen: fenBefore });
  const reason = refutingReason({ reasons, tactic, reply: moved, played, root, color, you, best, known });
  if (reason) return { text: `${lead("doesn't work")}${lowerFirst(reason)}`, detail, reply };

  // No concrete cause was verified, so say only what the engine shows.
  const missesGain = root?.pv?.length && missedGain({ fenBefore, bestPv: root.pv, color }) &&
    !missedGain({ fenBefore, bestPv: played.pv, color });
  return {
    text: `${lead("isn't the move")}${opponent}'s best reply is ${reply.san}, and ${worse}.` +
      `${missesGain ? " There is a way to win material here." : ""}`,
    detail, reply,
  };
}

/**
 * One sentence on why a solving move works, from the same verified reasons as the coach card. `pv` is Stockfish's
 * line for that move and `evaluation` its evaluation, from White's side. `game` is the game move, as
 * { san, line, evaluation }, so a solution that keeps what it lost can say so. "" when nothing is verified.
 */
export function solveReason({
  fenEarlier, fenBefore, uci, pv = [], evaluation = null, previousUci, previousCaptured, game = null,
  color, phase, you = true,
}) {
  const board = load(fenBefore);
  const move = board && play(board, uci);
  if (!move || board.isCheckmate()) return "";
  const line = pv?.[0] === uci ? pv : [];
  const takesBack = previousCaptured && move.captured && previousUci?.slice(2, 4) === move.to;
  if (line.length) {
    const mate = moverMateDistance(evaluation, color);
    if (mate > 0) return `It forces checkmate in ${mate}.`;
    const tactic = findTactic(fenBefore, line, { baselineFen: fenEarlier ?? fenBefore });
    if (tactic && !(takesBack && tactic.kind === "free capture")) return `${tactic.lead.length ? `After ${tactic.lead.join(" ")}, ` : ""}${tacticSentence(tactic)}`;
    const gain = missedGain({ fenBefore, previousUci, previousCaptured, bestPv: line, color });
    if (gain && !takesBack) return `It wins ${wonWords(gain.gain.phrase)} in Stockfish's line.`;
  }
  if (takesBack) return `It takes back on ${move.to}.`;

  if (game?.san && game.line?.length && line.length && game.line[0] !== uci) {
    if (moverMateDistance(game.evaluation, color) < 0 && evaluation && moverMateDistance(evaluation, color) === null) {
      return `It stops the checkmate that ${game.san} allowed.`;
    }
    const costOf = (moves) => {
      const after = load(fenBefore);
      if (!play(after, moves[0])) return null;
      return explainError({
        fenEarlier, fenBefore, fenAfter: after.fen(), playedUci: moves[0], playedPv: moves, color, phase,
      })?.consequence;
    };
    const lost = costOf(game.line);
    if (lost?.kind === "material" && costOf(line)?.kind !== "material") {
      // "Keeps" is for a piece that stays. In an even trade the solution gives it up as well, and gets as much for it.
      const given = replayed(fenBefore, line).filter((played) => played.color !== color && played.captured).map(({ captured }) => captured);
      if (lost.loss.left.some((type) => given.includes(type))) return `It avoids the loss of material that ${game.san} allowed.`;
      const kept = ownedPhrase(lost.loss.phrase, color, you).replace(/^(the exchange) .*/, "$1").replace(/ for .*/, "");
      return `It keeps ${kept}, which ${game.san} lost.`;
    }
  }
  const fact = moveFact({ fenBefore, uci, color, phase });
  return fact ? `It ${you ? fact.does : fact.does.replace(/\byour /g, "the ")}.` : "";
}
