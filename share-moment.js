// What the share dialog offers and what each choice puts in the picture. No DOM access: share-dialog.js draws it.
// A shared picture reaches people who don't know who sent it, so it names White and Black and never says "you".
import { moveLabel } from "./eval-chart.js";
import { namingSide } from "./share-card.js";

const SIDE = { w: "White", b: "Black" };

/**
 * The moments a finished review can share, the default first: { id, ply, linkPly, label, title }. `ply` is the
 * position in the picture and `linkPly` is where the link opens. `invitation` is review-guide.js's openingInvitation.
 */
export function shareChoices({ invitation, currentPly, positions }) {
  const last = positions.length - 1;
  const { kind, ply, color } = invitation ?? {};
  const choices = [];
  if ((kind === "error" || kind === "strong") && positions[ply]?.move) {
    const name = kind === "error" ? "turning point" : "best moment";
    choices.push({
      id: "key", ply, linkPly: ply, title: `${SIDE[color]}'s ${name}`,
      label: `${name[0].toUpperCase()}${name.slice(1)}: ${moveLabel(positions[ply])}`,
    });
  } else {
    // A clean game has no one move to point at. The picture ends the game; the link starts it.
    choices.push({ id: "end", ply: last, linkPly: 0, title: "Final position", label: "Final position" });
  }
  // The selected move can already be the first choice, or be no move at all.
  if (currentPly > 0 && currentPly <= last && currentPly !== ply) {
    const { move } = positions[currentPly];
    choices.push({
      id: "selected", ply: currentPly, linkPly: currentPly, title: `${SIDE[move.color]}'s move`,
      label: `Selected move: ${moveLabel(positions[currentPly])}`,
    });
  }
  return choices;
}

/**
 * Everything the picture says, for shareCardSvg. `moment` is { grade, sentence, reply } for the choice's move.
 * `white` and `black` are { username, rating }, and `accuracy` is { w, b }.
 */
export function shareCard({ choice, positions, moment, white, black, accuracy, result = "", opening = "", hideNames = false }) {
  const position = positions[choice.ply];
  const { move } = position;
  const player = ({ username, rating } = {}, side) => ({
    name: hideNames ? SIDE[side] : username || SIDE[side], rating: rating ?? null, accuracy: accuracy?.[side] ?? null,
  });
  const pointed = choice.id !== "end" && moment;
  return {
    fen: position.fen,
    lastMove: move ? { from: move.from, to: move.to } : null,
    // The opponent's checked answer to a mistake (coach-evidence.js); other moves have none.
    reply: pointed && moment.reply ? { from: moment.reply.from, to: moment.reply.to } : null,
    moment: pointed ? { grade: moment.grade, move: moveLabel(position), sentence: namingSide(moment.sentence, SIDE[move.color]) } : null,
    title: choice.title,
    white: player(white, "w"),
    black: player(black, "b"),
    result: result === "*" ? "" : result,
    opening: opening || "Chess game",
  };
}

/** The picture in words, for its alt text. */
export function shareCardText({ moment, title, white, black, result, opening }) {
  const score = ({ name, accuracy }) => `${name} ${Number.isFinite(accuracy) ? accuracy.toFixed(1) : "no score"}`;
  // A book move's text is its opening's name, without a full stop.
  const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
  const subject = moment ? `${title}: ${moment.move}, ${moment.grade.label}. ${sentence(moment.sentence)}` : `${title}. ${sentence(opening)}`;
  return `${subject} Game accuracy: ${score(white)}, ${score(black)}.${result ? ` Result ${result}.` : ""}`;
}
