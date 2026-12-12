// Arrows and circles a player draws on the board, the way Lichess and Chess.com do it.
// Geometry is in square units: the board is 8 × 8 with (0, 0) at the top-left corner.

export const SHAPE_COLORS = ["green", "red", "blue", "yellow"];

/** Lichess's brushes: a plain right-drag is green, Shift (or Ctrl) red, Alt (or Cmd) blue, both yellow. */
export function shapeColor({ shiftKey = false, ctrlKey = false, altKey = false, metaKey = false } = {}) {
  const red = shiftKey || ctrlKey;
  const blue = altKey || metaKey;
  return SHAPE_COLORS[(red ? 1 : 0) + (blue ? 2 : 0)];
}

/** A circle when `from` equals `to`, otherwise an arrow. */
export function makeShape(from, to, color) {
  return from === to ? { from, color } : { from, to, color };
}

/**
 * Add a shape. Drawing the same arrow or circle again in the same color removes it; in another color
 * it replaces the old one.
 */
export function toggleShape(shapes, shape) {
  const same = (other) => other.from === shape.from && (other.to ?? null) === (shape.to ?? null);
  const existing = shapes.find(same);
  const rest = shapes.filter((other) => !same(other));
  return existing?.color === shape.color ? rest : [...rest, shape];
}

/** The center of a square, in square units, as the board is shown. */
export function squareCenter(square, orientation = "w") {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const col = orientation === "w" ? file : 7 - file;
  const row = orientation === "w" ? 7 - rank : rank;
  return { x: col + 0.5, y: row + 0.5 };
}

/** The square under a point given as fractions (0–1) of the board's width and height. */
export function squareAt(fx, fy, orientation = "w") {
  if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) return null;
  const col = Math.floor(fx * 8);
  const row = Math.floor(fy * 8);
  const file = orientation === "w" ? col : 7 - col;
  const rank = orientation === "w" ? 7 - row : row;
  return `${String.fromCharCode(97 + file)}${rank + 1}`;
}

/**
 * The shaft of an arrow, from the middle of `from` to just short of the middle of `to`, so the
 * arrowhead (drawn as a marker at the end) points at the center of the target square.
 */
export function arrowLine(from, to, orientation = "w", headLength = 0.34) {
  const start = squareCenter(from, orientation);
  const end = squareCenter(to, orientation);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const keep = Math.max(0, length - headLength) / length;
  return { x1: start.x, y1: start.y, x2: start.x + dx * keep, y2: start.y + dy * keep };
}

// ── The engine's arrows: best line, opponent's reply and threat ─────────────────────────────────────
// One component for every engine arrow: a dark casing under a coloured core, drawn as an SVG group in square
// units. The casing carries the 3:1 contrast on light and dark squares alike; the core carries the colour.
// Stroke widths and colours come from the `--arrow-*` tokens in review.css; only the head and the origin dot
// are geometry, so the sizes below must match the tokens (tests/board-shapes.test.js checks both).

export const ARROW_KINDS = ["best", "reply", "threat"];

/** Core and casing stroke widths and the head's length and width, in squares. "standard" is today's look. */
export const ARROW_SIZES = {
  standard: { core: 0.17, casing: 0.25, head: 0.62 },
  bold: { core: 0.22, casing: 0.3, head: 0.72 },
};
export const ARROW_WIDTHS = Object.keys(ARROW_SIZES);
export const DEFAULT_ARROW_WIDTH = "standard";

/** A minor threat is thinner, not fainter: each width and the head lose this much. */
export const MINOR_STEP = 0.05;

/** The tip stops this far short of the target square's centre, so the piece there stays readable. */
export const ARROW_TIP_OFFSET = 0.18;

/** The reply's origin dot, "they move from here": a core-coloured disc inside a casing ring. */
export const ORIGIN_DOT = { r: 0.14, ring: 0.05 };

/**
 * The arrow kind for one move of a line on the board. In a reply line only the replying side's moves are replies,
 * with the origin dot ("they move from here"); the other side's moves are drawn as best-line moves.
 */
export function lineArrowKind(kind, mover, replier) {
  return kind === "reply" && mover !== replier ? "best" : kind;
}

/** A saved or unknown width falls back to "standard". */
export function normalizeArrowWidth(name) {
  return Object.hasOwn(ARROW_SIZES, name) ? name : DEFAULT_ARROW_WIDTH;
}

const round = (value) => Math.round(value * 10000) / 10000;

/**
 * Where an arrow's parts go, in square units: the shaft from the middle of `from` to the base of the head,
 * and the head as a triangle whose tip stops `tipOffset` short of the middle of `to`.
 */
export function arrowGeometry(from, to, orientation = "w", { width = DEFAULT_ARROW_WIDTH, minor = false, tipOffset = ARROW_TIP_OFFSET } = {}) {
  const size = ARROW_SIZES[normalizeArrowWidth(width)];
  const step = minor ? MINOR_STEP : 0;
  const core = round(size.core - step);
  const casing = round(size.casing - step);
  const head = round(size.head - 2 * step);
  const start = squareCenter(from, orientation);
  const end = squareCenter(to, orientation);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const tipAt = Math.max(0, length - tipOffset);
  const baseAt = Math.max(0, tipAt - head);
  const tip = { x: round(start.x + ux * tipAt), y: round(start.y + uy * tipAt) };
  const base = { x: start.x + ux * baseAt, y: start.y + uy * baseAt };
  const half = head / 2;
  const left = { x: round(base.x - uy * half), y: round(base.y + ux * half) };
  const right = { x: round(base.x + uy * half), y: round(base.y - ux * half) };
  return {
    core,
    casing,
    head,
    origin: start,
    tip,
    shaft: { x1: start.x, y1: start.y, x2: round(base.x), y2: round(base.y) },
    headPoints: [tip, left, right],
  };
}

/**
 * The arrow as a tree of SVG elements to create: `{ tag, attrs, children }`. Colours and stroke widths are left to
 * CSS classes, so a colour preset needs no repaint and no style attribute is ever written.
 * `arrow` is `{ from, to, kind, minor }`; the reply gets an origin dot, the threat a dashed core (by CSS class).
 */
export function arrowParts(arrow, orientation = "w", width = DEFAULT_ARROW_WIDTH) {
  const kind = ARROW_KINDS.includes(arrow.kind) ? arrow.kind : "best";
  const minor = kind === "threat" && Boolean(arrow.minor);
  const geometry = arrowGeometry(arrow.from, arrow.to, orientation, { width, minor });
  const points = geometry.headPoints.map(({ x, y }) => `${x},${y}`).join(" ");
  const casing = [
    { tag: "line", attrs: { ...geometry.shaft, class: "arrow-casing" } },
    { tag: "polygon", attrs: { points, class: "arrow-casing-head" } },
  ];
  const core = [
    { tag: "line", attrs: { ...geometry.shaft, class: "arrow-core" } },
    { tag: "polygon", attrs: { points, class: "arrow-core-head" } },
  ];
  if (kind === "reply") {
    const { x, y } = geometry.origin;
    casing.push({ tag: "circle", attrs: { cx: x, cy: y, r: round(ORIGIN_DOT.r + ORIGIN_DOT.ring), class: "arrow-casing-dot" } });
    core.push({ tag: "circle", attrs: { cx: x, cy: y, r: ORIGIN_DOT.r, class: "arrow-core-dot" } });
  }
  return {
    tag: "g",
    attrs: { class: `arrow arrow-${kind}${minor ? " is-minor" : ""}` },
    children: [...casing, ...core],
  };
}

/** Create the elements `arrowParts` describes. */
export function buildSvg(node, doc = globalThis.document) {
  const element = doc.createElementNS("http://www.w3.org/2000/svg", node.tag);
  for (const [name, value] of Object.entries(node.attrs ?? {})) element.setAttribute(name, String(value));
  for (const child of node.children ?? []) element.append(buildSvg(child, doc));
  return element;
}

/** The arrow as a 16 by 6 legend glyph, in pixels: the same casing, core, head and dot as on the board. */
export function legendParts(kind) {
  const safe = ARROW_KINDS.includes(kind) ? kind : "best";
  const shaft = { x1: 2, y1: 3, x2: 10, y2: 3 };
  const points = "15,3 10,0.5 10,5.5";
  const children = [
    { tag: "line", attrs: { ...shaft, class: "arrow-casing" } },
    { tag: "polygon", attrs: { points, class: "arrow-casing-head" } },
    { tag: "line", attrs: { ...shaft, class: "arrow-core" } },
    { tag: "polygon", attrs: { points, class: "arrow-core-head" } },
  ];
  if (safe === "reply") {
    children.splice(2, 0, { tag: "circle", attrs: { cx: 2, cy: 3, r: 2.6, class: "arrow-casing-dot" } });
    children.push({ tag: "circle", attrs: { cx: 2, cy: 3, r: 1.8, class: "arrow-core-dot" } });
  }
  return { tag: "g", attrs: { class: `arrow arrow-${safe}` }, children };
}
