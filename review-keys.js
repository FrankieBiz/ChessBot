// What a key press means on the review page. Pure functions; review.js carries out the answer.
//
// Two controls want the arrow keys for themselves: the tabs and the board. Both take them only when the reader got
// there with the keyboard. After a click the arrows keep doing what they do everywhere else: step through the game.

/**
 * The tab an arrow, Home or End moves to, or null when the key isn't for the tabs.
 * `fromKeyboard` is whether focus reached the tab from the keyboard.
 */
export function tabKeyTarget({ key, fromKeyboard, index, count }) {
  if (!fromKeyboard || index < 0 || count < 1) return null;
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: count - 1 }[key];
  return next === undefined ? null : (next + count) % count;
}

/** Whether the board takes the arrow keys, for its square cursor. A puzzle has no moves to step through. */
export function boardTakesKeys({ fromKeyboard, drilling }) {
  return Boolean(fromKeyboard || drilling);
}

const COMMANDS = {
  ArrowLeft: "back", k: "back", ArrowRight: "forward", j: "forward", Enter: "forward",
  ArrowUp: "first", Home: "first", ArrowDown: "last", End: "last",
  " ": "play", f: "flip", x: "threat", r: "retry", n: "nextMoment", p: "previousMoment", "?": "shortcuts",
};

/**
 * The command for a key that no open dialog, list or field has taken, or null.
 * `onControl` is true on a button or link, which keep Enter and Space for themselves. In a puzzle only the view
 * commands and R, which tries again, work; Escape (see escapeTarget) is the way out. "stay" swallows the key: at the last move, and on the
 * recap, one more press forward must not start anything.
 */
export function reviewKeyCommand({ key, onControl = false }, { drilling = false, recap = false, ply = 0, lastPly = 0 } = {}) {
  const command = COMMANDS[key.length === 1 ? key.toLowerCase() : key] ?? null;
  if (!command) return null;
  if (onControl && (key === "Enter" || key === " ")) return null;
  if (drilling) return ["flip", "threat", "retry", "shortcuts"].includes(command) ? command : null;
  if (command !== "forward") return command;
  if (recap || (lastPly > 0 && ply >= lastPly)) return "stay";
  // At the start Enter takes the card's own offer; the arrow keys still step in order.
  return key === "Enter" && ply === 0 ? "accept" : "forward";
}

const ESCAPE_ORDER = ["shortcuts", "settings", "start", "games", "variation", "drills", "recap", "gamesReturn"];

/** The one thing Escape closes: the first open item, from the top layer down. Null when nothing is open. */
export function escapeTarget(open) {
  return ESCAPE_ORDER.find((name) => open[name]) ?? null;
}

/** Which of `count` focusable controls Tab moves to inside a dialog, or null to leave the browser to it. */
export function trapTarget({ index, count, shift }) {
  if (count < 1) return null;
  if (index < 0) return shift ? count - 1 : 0;
  if (shift) return index === 0 ? count - 1 : null;
  return index === count - 1 ? 0 : null;
}
