// Coach text speaks to the player who moved. A picture, a file or a game with no known player needs the side's name.

const VERBS = { win: "wins", lose: "loses", have: "has", are: "is", were: "was" };

/** "your queen" becomes "White's queen", and "you win" becomes "White wins". `side` is "White" or "Black". */
export function namingSide(text, side) {
  return String(text ?? "")
    .replace(/\byour\b/gi, `${side}'s`)
    .replace(/\byou(?: (win|lose|have|are|were))?\b/gi, (_match, verb) => side + (verb ? ` ${VERBS[verb.toLowerCase()]}` : ""));
}
