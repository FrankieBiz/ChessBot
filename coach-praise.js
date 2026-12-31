// What a good move does, as facts the board or Stockfish's line supports. When nothing can be verified the coach
// says only where the move ranks, so no sentence here is praise that would fit any position.
import { Chess } from "./vendor/chess.js/chess.js";
import { evalToWinForColor, formatEval } from "./engine.js";
import { describeLoss, explainError, missedGain, moveFact, ownedPhrase } from "./coach-reasons.js";
import { captureAnswer, captureQuestion, exchangeGain } from "./capture-question.js";
import { lineMaterial } from "./line-material.js";
import { threatFen } from "./lines.js";
import { PIECE_NAME, TACTIC_LABEL, describeTactic } from "./motifs.js";
import { parseUciMove } from "./variation.js";

const SIDE = { w: "White", b: "Black" };
const other = (color) => (color === "w" ? "b" : "w");
/** Grades this module describes. */
export const PRAISED = new Set(["brilliant", "great", "best", "excellent", "good"]);
// A piece the opponent could win for at least this much (in pawns) was under threat.
const THREATENED = 2;
// How far a line is read to see whether a piece called safe is lost after all.
const SAFE_PLIES = 4;
// A second-best move this far behind (in expected-score points) is clearly weaker.
const CLEAR_GAP = 10;

const TITLES = {
  brilliant: (san) => `${san} is Brilliant!`,
  great: (san) => `${san} is a Great move!`,
  best: (san) => `${san} is the best move`,
  excellent: (san) => `${san} is an excellent move`,
  good: (san) => `${san} is a good move`,
};
const FACT_TAG = {
  castles: "Castling", recapture: "Recapture", threat: "Stops a Threat", capture: "Capture", free: TACTIC_LABEL["free capture"],
};

function load(fen) {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

/** The moves of a UCI line from `fen`, stopping at the first illegal one. */
function movesOf(fen, line) {
  const game = load(fen);
  const moves = [];
  for (const uci of game ? line : []) {
    const input = parseUciMove(uci);
    try {
      moves.push(game.move(input));
    } catch {
      break;
    }
  }
  return moves;
}

/**
 * A threat on the board before the move that isn't there after it: a mate in one, or a piece the opponent could win.
 * Both are read from the position with the opponent to move, so nothing here is a guess about plans.
 */
function stoppedThreat({ fenBefore, fenAfter, move, playedPv, color }) {
  const before = load(threatFen(fenBefore));
  const after = load(fenAfter);
  // A check only delays the threat until it is answered.
  if (!before || !after || after.inCheck()) return null;
  const threats = before.moves({ verbose: true });
  const replies = after.moves({ verbose: true });
  const mate = threats.find(({ san }) => san.endsWith("#"));
  if (mate && !replies.some(({ san }) => san.endsWith("#"))) return `stops the threat of ${mate.san}`;

  const [target] = threats.filter(({ captured }) => captured && captured !== "p")
    .map((threat) => ({ square: threat.to, piece: threat.captured, gain: exchangeGain(before, threat) }))
    .filter(({ gain }) => gain >= THREATENED)
    .sort((a, b) => b.gain - a.gain);
  if (!target) return null;
  const moved = target.square === move.from;
  const square = moved ? move.to : target.square;
  if (replies.some((reply) => reply.captured && reply.to === square && exchangeGain(after, reply) > 0)) return null;
  const lostLater = movesOf(fenBefore, playedPv).slice(1, 1 + SAFE_PLIES)
    .some((reply) => reply.color !== color && reply.captured && reply.to === square);
  if (lostLater) return null;
  const piece = PIECE_NAME[target.piece];
  return moved ? `moves the attacked ${piece} to safety` : `keeps the ${piece} on ${square} safe`;
}

/** How the move answers a check, when it isn't a capture. */
function answeredCheck({ fenBefore, move }) {
  const before = load(fenBefore);
  if (!before?.inCheck()) return null;
  return move.piece === "k" ? "moves the king out of check" : "blocks the check";
}

/**
 * One verified fact about the move, as { does, kind }: "develops the knight". Null when there is none. `undefended`
 * says that Stockfish's line showed the captured piece was there for the taking.
 */
export function praiseFact({ fenEarlier, fenBefore, fenAfter, previousMove, move, playedPv = [], color, phase, undefended = false }) {
  const uci = move.uci ?? playedPv[0];
  const found = moveFact({ fenBefore, uci, color, phase });
  // The move's own notation already names its square.
  const does = found?.does.replace(/\byour /g, "the ").replace(` to ${move.to} in the center`, " to the center")
    .replace(` to ${move.to}`, "").replace(/^(takes the \w+) on \w\d$/, "$1");
  if (does?.startsWith("castles")) return { does, kind: "castles" };
  if (move.promotion && does) return { does: does.replace(/ on \w\d /, " "), kind: "fact" };
  if (move.captured) {
    if (previousMove?.captured && previousMove.uci?.slice(2, 4) === move.to) return { does: "takes back", kind: "recapture" };
    if (undefended) return { does: `takes the undefended ${PIECE_NAME[move.captured]}`, kind: "free" };
    const gain = playedPv[0] === uci ? missedGain({
      fenEarlier, fenBefore, previousUci: previousMove?.uci, previousCaptured: previousMove?.captured, bestPv: playedPv, color,
    }) : null;
    if (gain) {
      const won = gain.gain.phrase.replace(/\byour queen/, "the queen").replace(/\byour /g, "a ");
      return { does: `wins ${won} in Stockfish's line`, kind: "capture" };
    }
    return does ? { does, kind: "capture" } : null;
  }
  const threat = stoppedThreat({ fenBefore, fenAfter, move, playedPv, color });
  if (threat) return { does: threat, kind: "threat" };
  if (does) return { does, kind: "fact" };
  const check = answeredCheck({ fenBefore, move });
  return check ? { does: check, kind: "fact" } : null;
}

function standing(score) {
  if (score >= 80) return "winning";
  if (score >= 58) return "better";
  if (score > 42) return "about even";
  return score > 20 ? "worse off" : "losing";
}

/** What Stockfish's second choice would have cost, in words. "" without a second line. */
export function secondBestCost({ fenEarlier, fenBefore, previousMove, root, color, phase, gap = 0, you = true }) {
  const second = root?.secondPv ?? [];
  const [reply] = movesOf(fenBefore, second.slice(0, 1));
  if (!reply || !root.secondEval) return gap >= CLEAR_GAP ? "The next best move is clearly weaker." : "";
  const opponent = SIDE[other(color)];
  const lead = `The next best move, ${reply.san}, `;
  const mateFor = (evaluation) => (evaluation?.type === "mate" ? evaluation.value * (color === "w" ? 1 : -1) : 0);
  const against = mateFor(root.secondEval);
  if (against < 0 && mateFor(root.eval) >= 0) {
    return `${lead}lets ${opponent} ${against === -1 ? "checkmate on the next move" : `force checkmate in ${-against}`}.`;
  }
  if (mateFor(root.eval) > 0 && against <= 0) return "No other move forces checkmate.";
  const reasons = explainError({
    fenEarlier, fenBefore, fenAfter: reply.after, previousUci: previousMove?.uci, previousCaptured: previousMove?.captured,
    playedUci: second[0], playedPv: second, bestPv: root.pv ?? [], color, phase, winLoss: gap,
  });
  const cost = reasons?.consequence;
  if (cost?.kind === "material" && !cost.later) return `${lead}loses ${ownedPhrase(cost.loss.phrase, color, you)}.`;
  const [now, then] = [root.eval, root.secondEval].map((evaluation) => standing(evalToWinForColor(evaluation, color)));
  if (now !== then) return `${lead}would have left ${you ? "you" : SIDE[color]} ${then} instead of ${now}.`;
  return gap >= CLEAR_GAP ? `${lead}is clearly weaker.` : "";
}

/** What a Brilliant gives up, and what Stockfish's line gets for it. */
function describeSacrifice({ fenBefore, move, playedPv, root, evaluation, color, you }) {
  const moves = movesOf(fenBefore, playedPv);
  // The grade counts the material down over the move and the four plies after it.
  const window = moves.slice(0, 5);
  const material = lineMaterial(window).taken;
  const taken = (side) => material.filter((type, index) => type && window[index].color !== side);
  const loss = describeLoss(taken(color), taken(other(color)));
  if (!loss) return "";
  const gives = `${move.san} gives up ${ownedPhrase(loss.phrase, color, you)}.`;
  const uci = playedPv[0];
  const question = captureQuestion({ fen: fenBefore, uci, pv: playedPv });
  // A mate is counted here from before the move, and there from after it.
  const mate = evaluation?.type === "mate" ? evaluation.value : 0;
  const afterMove = Math.abs(mate) > 1 ? { type: "mate", value: mate - Math.sign(mate) } : evaluation;
  const answer = question?.captures.includes(playedPv[1])
    ? captureAnswer({ question, fen: fenBefore, line: playedPv, evaluation: afterMove }) : null;
  if (answer && ["mate", "gain", "level"].includes(answer.kind)) return `${gives} ${answer.text}`;
  const score = evaluation ?? root?.eval;
  const stands = score ? standing(evalToWinForColor(score, color)) : "";
  if (!stands) return gives;
  return `${gives} Stockfish still calls ${stands === "about even" ? "the position about even" : `${you ? "you" : SIDE[color]} ${stands}`} (${formatEval(score)}).`;
}

/**
 * The coach's title, text and tag for a sound move. The first sentence is the one the move card shows, so it carries
 * the most concrete fact. `you` says whether the reader played the move; otherwise the text names the side.
 */
export function describeGoodMove({
  key, move, review, root = null, fenEarlier, fenBefore, fenAfter, previousMove = null, phase, you = true,
}) {
  const { san, color } = move;
  const bestSan = review.bestSan && review.bestSan !== san ? review.bestSan : "";
  const playedPv = review.playedPv ?? [];
  const title = key === "best" && bestSan ? `${san} matches the best evaluation` : TITLES[key](san);
  const cost = key === "great"
    ? secondBestCost({ fenEarlier, fenBefore, previousMove, root, color, phase, gap: review.pvGap, you }) : "";
  const tactic = key === "good" ? null : review.tactics?.found;
  // Taking an undefended piece is a plain fact, told as one below.
  if (tactic && tactic.kind !== "free capture") {
    const text = describeTactic(tactic, { owner: "player", color, you });
    return { title, text: cost ? `${text} ${cost}` : text, tag: TACTIC_LABEL[tactic.kind] };
  }

  const fact = praiseFact({
    fenEarlier, fenBefore, fenAfter, previousMove, move, playedPv, color, phase, undefended: tactic?.kind === "free capture",
  });
  const sentences = fact ? [`${san} ${fact.does}.`] : [];
  let tag = FACT_TAG[fact?.kind] ?? null;
  if (key === "brilliant") {
    const sacrifice = describeSacrifice({ fenBefore, move, playedPv, root, evaluation: review.playedEval, color, you });
    return {
      title, tag: "Sacrifice",
      text: sacrifice || [...sentences, fact ? "It is one of Stockfish's top choices." : "One of Stockfish's top choices."].join(" "),
    };
  }
  if (key === "great") {
    // What the alternative costs is the point of a Great move, so it comes first.
    sentences.unshift(cost || "Stockfish's top choice.");
    tag = "Critical Move";
  } else if (key === "best") {
    sentences.push(bestSan ? `Stockfish rates ${san} and ${bestSan} the same.`
      : fact ? "It is Stockfish's top choice." : "Stockfish's top choice.");
  } else if (!fact) {
    sentences.push(bestSan ? key === "excellent" ? `Nearly as good as ${bestSan}, Stockfish's top choice.`
      : `A sound move. Stockfish prefers ${bestSan}.` : "A sound move.");
  } else if (bestSan) {
    sentences.push(`Stockfish ${key === "excellent" ? "slightly " : ""}prefers ${bestSan}.`);
  }
  return { title, text: sentences.join(" "), tag };
}
