// What a mistake cost, in words: where the player stood before the move and where they stand after it.
import { evalToWinForColor, formatEval } from "./engine.js";
import { moverMateDistance } from "./tactics.js";

const MINUS = "−";
const signed = (value) => formatEval(value).replace(/^-/, MINUS);

/**
 * The score after a move, as a sentence that starts before it counts: `next` is the next position's own score, the one
 * beside the board. A mate the mover still has is one move longer from here, because the move just played counts too.
 */
export function scoreAfter({ next, played = null, color }) {
  if (!next) return played;
  return moverMateDistance(next, color) > 0 ? { ...next, value: next.value + Math.sign(next.value) } : next;
}

/** Where a side stands, from its winning chances (0 to 100). */
function standing(evaluation, color) {
  if (evaluation.type === "mate") return (evaluation.value > 0) === (color === "w") ? "winning" : "losing";
  const chances = evalToWinForColor(evaluation, color);
  if (chances >= 80) return "winning";
  if (chances >= 65) return "ahead";
  if (chances > 55) return "slightly ahead";
  if (chances >= 45) return "level";
  if (chances > 35) return "slightly behind";
  return chances > 20 ? "behind" : "losing";
}

/**
 * "You were winning (+8.1). Now the game is level (−0.5)." Evaluations are from White's side, as everywhere on the
 * page. `you` says whether the reader made the move; otherwise the side is named. Empty without both evaluations.
 */
export function swingSentence({ before, after, color, you = false }) {
  if (!Number.isFinite(before?.value) || !Number.isFinite(after?.value)) return "";
  const who = you ? "you" : color === "w" ? "White" : "Black";
  const Who = you ? "You" : who;
  const [was, is] = you ? ["were", "are"] : ["was", "is"];
  const [from, to] = [standing(before, color), standing(after, color)];
  const numbers = `${signed(before)} to ${signed(after)}`;
  if (from === to) {
    if (from === "level") return `The game stays level, but ${who} gave up some ground (${numbers}).`;
    if (from === "winning" || from.endsWith("ahead")) return `${Who} ${is} still ${from}, but by less (${numbers}).`;
    return `${Who} ${was} already ${from}, and it got worse (${numbers}).`;
  }
  const start = from === "level" ? "The game was level" : `${Who} ${was} ${from}`;
  const end = to === "level" ? "the game is level" : `${who} ${is} ${to}`;
  return `${start} (${signed(before)}). Now ${end} (${signed(after)}).`;
}
