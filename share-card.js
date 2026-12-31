// The share image: one picture of a review, drawn on this computer. It is built as an SVG string, so its content
// can be tested without a browser, and shareCardImage() turns it into a PNG. Nothing is uploaded.
import { arrowGeometry, squareCenter } from "./board-shapes.js";
import { GRADE_GLYPHS } from "./grade-icons.js";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
// The web version: whoever sees the picture can try it at once, and it links to the extension and the source.
export const PROJECT_ADDRESS = "frankiebiz.github.io/ChessBot";

const COLOR = {
  bg: "#11100e", panel: "#181714", edge: "#1a1916", line: "#2f2c27", text: "#f3f1ec", secondary: "#c8c5be", muted: "#9c998f",
  accent: "#81b64c", casing: "#14120f", reply: "#e8823c", played: "#e0a43a", ivory: "#f0ead6",
};
const BOARD = { x: 40, y: 40, size: 550 };
const COLUMN = { x: 634, right: 1160 };
const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Text safe inside XML: markup escaped, and characters XML can't hold (control codes, broken surrogates) dropped. */
export function xmlText(value) {
  return String(value ?? "").toWellFormed()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A rough text width for when no canvas is at hand: wide enough that a line never overflows the card. */
export const estimateWidth = (text, size, weight = 400) => [...String(text)].reduce((sum, char) => (
  sum + (/[\u1100-\u{1faff}]/u.test(char) ? 1 : /[MW@%]/.test(char) ? 0.92 : /[A-Z]/.test(char) ? 0.68 : /[ijlt.,:;'!| ]/.test(char) ? 0.31 : 0.56)
), 0) * size * (weight >= 600 ? 1.05 : 1);

/** Coach text for a reader who isn't the player: "your queen" becomes "White's queen". */
export function namingSide(sentence, side) {
  return String(sentence ?? "")
    .replace(/\byour\b/gi, `${side}'s`)
    .replace(/\byou (win|lose)\b/gi, `${side} $1s`)
    .replace(/\byou\b/gi, side);
}

/** `text` cut to `width` with an ellipsis. */
export function fitText(text, width, size, weight, measure = estimateWidth) {
  const chars = [...String(text ?? "")];
  if (measure(chars.join(""), size, weight) <= width) return chars.join("");
  while (chars.length && measure(`${chars.join("")}…`, size, weight) > width) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** `text` in at most `lines` lines; what doesn't fit ends in an ellipsis. */
export function wrapText(text, width, size, lines, measure = estimateWidth) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const rows = [];
  while (words.length && rows.length < lines) {
    let row = words.shift();
    if (rows.length === lines - 1) {
      rows.push(fitText([row, ...words].join(" "), width, size, 400, measure));
      break;
    }
    while (words.length && measure(`${row} ${words[0]}`, size, 400) <= width) row += ` ${words.shift()}`;
    rows.push(fitText(row, width, size, 400, measure));
  }
  return rows;
}

const attributes = (attrs) => Object.entries(attrs).filter(([, value]) => value !== undefined && value !== null)
  .map(([name, value]) => ` ${name}="${xmlText(value)}"`).join("");
const tag = (name, attrs, children = "") => `<${name}${attributes(attrs)}>${children}</${name}>`;
const text = (value, { x, y, size, weight = 400, fill = COLOR.text, anchor }) => tag("text", {
  x, y, "font-size": size, "font-weight": weight, fill, "text-anchor": anchor,
}, xmlText(value));

function glyph(shape) {
  const [name, attrs, children] = shape;
  return tag(name, attrs, children?.map(glyph).join("") ?? "");
}

const gradeGlyph = (key, { x, y, size, color }) => tag("g", {
  transform: `translate(${x} ${y}) scale(${size / 24})`, color, fill: "none", stroke: "currentColor", "stroke-width": 2.5,
  "stroke-linecap": "round", "stroke-linejoin": "round",
}, (GRADE_GLYPHS[key] ?? GRADE_GLYPHS.good).map(glyph).join(""));

/** The piece drawings from a cm-chessboard sprite file, as definitions a card can point to. */
export function spriteDefinitions(sprite) {
  const body = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(String(sprite ?? ""))?.[1];
  if (!body) throw new Error("The piece set could not be read.");
  return tag("defs", {}, body);
}

function piecesOf(fen) {
  const pieces = [];
  fen.split(" ")[0].split("/").forEach((row, index) => {
    let file = 0;
    for (const char of row) {
      if (/\d/.test(char)) file += Number(char);
      else {
        const color = char === char.toUpperCase() ? "w" : "b";
        pieces.push({ id: `${color}${char.toLowerCase()}`, square: `${"abcdefgh"[file]}${8 - index}` });
        file++;
      }
    }
  });
  return pieces;
}

/** The board in square units (8 by 8), with the played move, the reply arrow and the grade badge. */
function boardSvg({ fen, orientation, colors, lastMove, reply, grade }) {
  const corner = (square) => {
    const { x, y } = squareCenter(square, orientation);
    return { x: x - 0.5, y: y - 0.5 };
  };
  const parts = [];
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      parts.push(tag("rect", { x: file, y: rank, width: 1.01, height: 1.01, fill: (rank + file) % 2 ? colors.dark : colors.light }));
    }
  }
  if (lastMove) {
    parts.push(tag("rect", { ...corner(lastMove.from), width: 1, height: 1, fill: COLOR.played, "fill-opacity": 0.32 }));
    parts.push(tag("rect", { ...corner(lastMove.to), width: 1, height: 1, fill: COLOR.played, "fill-opacity": 0.55 }));
  }
  for (const { id, square } of piecesOf(fen)) {
    const { x, y } = corner(square);
    parts.push(tag("use", { href: `#${id}`, transform: `translate(${x} ${y}) scale(0.025)` }));
  }
  if (reply) {
    const { shaft, headPoints, core, casing } = arrowGeometry(reply.from, reply.to, orientation);
    const points = headPoints.map(({ x, y }) => `${x},${y}`).join(" ");
    parts.push(tag("g", { opacity: 0.92 }, [
      tag("line", { ...shaft, stroke: COLOR.casing, "stroke-width": casing }),
      tag("polygon", { points, fill: COLOR.casing, stroke: COLOR.casing, "stroke-width": 0.08 }),
      tag("line", { ...shaft, stroke: COLOR.reply, "stroke-width": core }),
      tag("polygon", { points, fill: COLOR.reply }),
    ].join("")));
  }
  if (lastMove && grade) {
    const { x, y } = corner(lastMove.to);
    // Kept inside the board on the top rank and the right-hand file.
    const cx = Math.min(x + 0.94, 7.74);
    const cy = Math.max(y + 0.06, 0.26);
    parts.push(tag("circle", { cx, cy, r: 0.26, fill: grade.color, stroke: COLOR.bg, "stroke-width": 0.04 }));
    parts.push(gradeGlyph(grade.key, { x: cx - 0.19, y: cy - 0.19, size: 0.38, color: grade.ink ?? COLOR.bg }));
  }
  return parts.join("");
}

/**
 * The card as an SVG document. `white` and `black` are { name, rating, accuracy }, `moment` is
 * { grade: { key, label, color, ink }, move, sentence } or null for a game with nothing to point at, and `measure`
 * is a (text, size, weight) => width function when a canvas can measure real text. `note` is the line at the bottom
 * right, where the web version names its smaller engine.
 */
export function shareCardSvg({
  sprite, fen, orientation = "w", colors, lastMove = null, reply = null, moment = null, title = "Game review", white, black,
  result = "", opening = "", note = "Free game review", measure = estimateWidth,
}) {
  const width = COLUMN.right - COLUMN.x;
  const parts = [
    tag("rect", { width: CARD_WIDTH, height: CARD_HEIGHT, fill: COLOR.bg }),
    tag("rect", { x: BOARD.x - 2, y: BOARD.y - 2, width: BOARD.size + 4, height: BOARD.size + 4, rx: 4, fill: COLOR.edge }),
    tag("g", { transform: `translate(${BOARD.x} ${BOARD.y}) scale(${BOARD.size / 8})` },
      boardSvg({ fen, orientation, colors, lastMove, reply, grade: moment?.grade })),
    // The knight from the ChessBot icon.
    tag("rect", { x: COLUMN.x, y: 40, width: 44, height: 44, rx: 8, fill: "#262420" }),
    tag("path", { d: KNIGHT, transform: `translate(${COLUMN.x} 40) scale(0.34375)`, fill: COLOR.accent }),
    text("ChessBot", { x: COLUMN.x + 58, y: 71, size: 26, weight: 700 }),
  ];
  if (result) parts.push(text(result, { x: COLUMN.right, y: 71, size: 24, weight: 700, anchor: "end", fill: COLOR.secondary }));

  parts.push(text("Game accuracy", { x: COLUMN.x, y: 132, size: 18, fill: COLOR.muted }));
  [[white, true], [black, false]].forEach(([player, isWhite], index) => {
    const y = 178 + index * 58;
    const accuracy = Number.isFinite(player.accuracy) ? player.accuracy.toFixed(1) : "—";
    const rating = player.rating ? `(${player.rating})` : "";
    const room = width - 34 - measure(accuracy, 40, 700) - (rating ? measure(rating, 20, 400) + 12 : 0) - 24;
    const name = fitText(player.name, room, 26, 600, measure);
    parts.push(tag("rect", { x: COLUMN.x + 1, y: y - 17, width: 18, height: 18, rx: 4, fill: isWhite ? COLOR.ivory : COLOR.bg, stroke: COLOR.muted, "stroke-width": 1.5 }));
    parts.push(text(name, { x: COLUMN.x + 34, y, size: 26, weight: 600 }));
    if (rating) parts.push(text(rating, { x: COLUMN.x + 34 + measure(name, 26, 600) + 12, y, size: 20, fill: COLOR.muted }));
    parts.push(text(accuracy, { x: COLUMN.right, y: y + 5, size: 40, weight: 700, anchor: "end" }));
  });

  parts.push(tag("rect", { x: COLUMN.x, y: 272, width, height: 1, fill: COLOR.line }));
  parts.push(text(title, { x: COLUMN.x, y: 316, size: 18, fill: COLOR.muted }));
  if (moment) {
    const { grade, move, sentence } = moment;
    parts.push(gradeGlyph(grade.key, { x: COLUMN.x - 4, y: 336, size: 38, color: grade.color }));
    const moveWidth = measure(move, 34, 700);
    parts.push(text(move, { x: COLUMN.x + 44, y: 367, size: 34, weight: 700 }));
    parts.push(text(grade.label, { x: COLUMN.x + 44 + moveWidth + 14, y: 367, size: 24, weight: 600, fill: grade.color }));
    wrapText(sentence, width, 24, 4, measure).forEach((row, index) => {
      parts.push(text(row, { x: COLUMN.x, y: 412 + index * 34, size: 24, fill: COLOR.secondary }));
    });
  } else if (opening) {
    wrapText(opening, width, 30, 2, measure).forEach((row, index) => {
      parts.push(text(row, { x: COLUMN.x, y: 364 + index * 40, size: 30, weight: 600 }));
    });
  }
  parts.push(tag("rect", { x: COLUMN.x, y: 550, width, height: 1, fill: COLOR.line }));
  parts.push(text(PROJECT_ADDRESS, { x: COLUMN.x, y: 586, size: 18, weight: 600, fill: COLOR.secondary }));
  parts.push(text(note, { x: COLUMN.right, y: 586, size: 18, anchor: "end", fill: COLOR.muted }));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" font-family="${xmlText(SANS)}">${spriteDefinitions(sprite)}${parts.join("")}</svg>`;
}

const KNIGHT = "M35 99h58v-9H35v9zm5-14h48c0-15-4-27-12-35 4-4 7-9 7-15 0-4-3-7-7-7-4 0-8 2-11 6-4-3-9-4-15-3-9 2-17 9-21 18-2 4 0 8 4 9l8 3c3 1 6-1 8-4l4-5c3 3 4 7 3 11-3 7-11 11-16 22z";

/** A canvas-backed `measure` for shareCardSvg. */
export function canvasMeasure(doc = globalThis.document) {
  const context = doc.createElement("canvas").getContext("2d");
  return (value, size, weight = 400) => {
    context.font = `${weight} ${size}px ${SANS}`;
    return context.measureText(String(value)).width;
  };
}

/** The card as a PNG blob, at twice its size so it stays sharp when a site scales it. */
export async function shareCardImage(svg, { scale = 2, doc = globalThis.document } = {}) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = doc.createElement("canvas");
    canvas.width = CARD_WIDTH * scale;
    canvas.height = CARD_HEIGHT * scale;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image could not be drawn."))), "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A file name such as "chessbot-player1-vs-player2.png". */
export function shareFileName(white, black) {
  const part = (name) => String(name ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  const names = [part(white), part(black)].filter(Boolean);
  return names.length ? `chessbot-${names.join("-vs-")}.png` : "chessbot-review.png";
}
