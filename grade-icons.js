// Original move-grade glyphs. Each grade gets one distinct shape, so the set still reads with colour off.
// Drawn on a 24 x 24 grid with one stroke weight; the badge supplies the colour and the glyph uses currentColor.

const SVG_NS = "http://www.w3.org/2000/svg";

const dot = (cx, cy, r) => ["circle", { cx, cy, r, fill: "currentColor", stroke: "none" }];
const bang = () => [["path", { d: "M12 5.8v7.6" }], dot(12, 18.2, 1.35)];
const query = () => [
  ["path", { d: "M9 9.3a3 3 0 1 1 5.1 2.1c-1.1.9-2.1 1.5-2.1 3.1" }],
  dot(12, 18.2, 1.35),
];
// Place a glyph at an x offset and scale about the centre so a pair fits inside the badge.
const placed = (shapes, dx, scale) => [["g", { transform: `translate(${12 + dx} 12) scale(${scale}) translate(-12 -12)` }, shapes]];

function starPoints(cx, cy, outer, inner) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return points.join(" ");
}

export const GRADE_GLYPHS = {
  brilliant: [...placed(bang(), -3.9, 0.84), ...placed(bang(), 3.9, 0.84)],
  great: bang(),
  best: [["polygon", { points: starPoints(12, 12.6, 6.9, 2.9), fill: "currentColor" }]],
  excellent: [["path", { d: "M7.2 11.1h2.4v7.2H7.2z M9.6 11.6l2.5-5c1.4-.2 2.4.9 2.1 2.2l-.5 2.2h3.3c1 0 1.7.9 1.5 1.8l-1 4.3c-.2.8-.9 1.2-1.7 1.2H9.6" }]],
  good: [["path", { d: "M7.4 12.6l3.1 3.1 6.1-6.7" }]],
  book: [["path", { d: "M12 8c-1.4-1.1-3.2-1.5-5.3-1.3v9.6c2.1-.2 3.9.2 5.3 1.3 1.4-1.1 3.2-1.5 5.3-1.3V6.7C15.2 6.5 13.4 6.9 12 8z M12 8v9.6" }]],
  inaccuracy: [...placed(query(), -3.9, 0.84), ...placed(bang(), 4.4, 0.84)],
  mistake: query(),
  miss: [["path", { d: "M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" }]],
  blunder: [...placed(query(), -3.9, 0.84), ...placed(query(), 3.9, 0.84)],
};

function build(shape) {
  const [tag, attrs, children] = shape;
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  if (children) for (const child of children) el.appendChild(build(child));
  return el;
}

/** An inline SVG glyph for a grade key. `label` makes it a named image; without one it is decorative. */
export function gradeIcon(key, label = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `grade-icon grade-icon-${key}`);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }
  for (const shape of GRADE_GLYPHS[key] ?? GRADE_GLYPHS.good) svg.appendChild(build(shape));
  return svg;
}
