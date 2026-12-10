// Original move-grade glyphs. Each grade gets one distinct shape, so the set still reads with colour off.
// Two optical sizes: GRADE_GLYPHS is drawn on a 24 x 24 grid for 16px and larger (and the solid badge over a board
// square); GRADE_GLYPHS_SMALL is drawn directly on a 12 x 12 grid for 12px, where shrinking the large drawing would
// lose the detail. Glyphs use currentColor; the caller supplies the colour.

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
  // A double tick: two parallel ticks with a clear gap between them.
  excellent: [["path", { d: "M3.6 12.6l3.4 3.4 6.4-7.4 M11.2 14.9l1.1 1.1 7.9-8.9" }]],
  good: [["path", { d: "M7.4 12.6l3.1 3.1 6.1-6.7" }]],
  book: [["path", { d: "M12 8c-1.4-1.1-3.2-1.5-5.3-1.3v9.6c2.1-.2 3.9.2 5.3 1.3 1.4-1.1 3.2-1.5 5.3-1.3V6.7C15.2 6.5 13.4 6.9 12 8z M12 8v9.6" }]],
  inaccuracy: [...placed(query(), -3.9, 0.84), ...placed(bang(), 4.4, 0.84)],
  mistake: query(),
  miss: [["path", { d: "M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" }]],
  blunder: [...placed(query(), -3.9, 0.84), ...placed(query(), 3.9, 0.84)],
};

// ── 12-unit glyphs ──────────────────────────────────────────────────────────────────────────────────────
// Stroke 1.4 units. Each part reports its ink extent (stroke included) on x, so a pair can prove its clear gap.
const SMALL_STROKE = 1.4;
const half = SMALL_STROKE / 2;
const smallDot = (cx, cy) => ["circle", { cx, cy, r: 0.95, fill: "currentColor", stroke: "none" }];
const bang12 = (x) => ({ shapes: [["path", { d: `M${x} 1.9v5.2` }], smallDot(x, 10.1)], ink: [x - half - 0.25, x + half + 0.25] });
// A question mark around centre cx: a 1.5-unit hook, a short stem, then the dot with a clear gap above it.
const query12 = (cx) => ({
  shapes: [["path", { d: `M${cx - 1.5} 3.6A1.5 1.5 0 1 1 ${cx + 0.9} 4.8Q${cx} 5.5 ${cx} 6.6v.3` }], smallDot(cx, 10.1)],
  ink: [cx - 1.5 - half, cx + 1.5 + half],
});
const pair12 = (left, right) => ({ shapes: [...left.shapes, ...right.shapes], parts: [left.ink, right.ink] });

const SMALL_PAIRS = {
  brilliant: pair12(bang12(3.75), bang12(8.25)),
  inaccuracy: pair12(query12(3.4), bang12(9.1)),
  blunder: pair12(query12(2.75), query12(9.25)),
};

/** Ink extents of the paired 12-unit glyphs, left part then right part, for checking their clear gap. */
export const SMALL_PAIR_INK = Object.fromEntries(Object.entries(SMALL_PAIRS).map(([key, pair]) => [key, pair.parts]));

export const GRADE_GLYPHS_SMALL = {
  brilliant: SMALL_PAIRS.brilliant.shapes,
  great: bang12(6).shapes,
  best: [["polygon", { points: starPoints(6, 6.4, 5.3, 2.2), fill: "currentColor" }]],
  excellent: [["path", { d: "M0.9 6.4L3 8.5L6.9 3.9 M5.3 7.9L5.9 8.5L10.9 3.1" }]],
  good: [["path", { d: "M2.6 6.3L5 8.7L9.5 3.6" }]],
  book: [["path", { d: "M6 3.5C4.9 2.7 3.4 2.4 1.6 2.6v7c1.8-.2 3.3.1 4.4.9 1.1-.8 2.6-1.1 4.4-.9v-7C8.6 2.4 7.1 2.7 6 3.5z M6 3.5v7" }]],
  inaccuracy: SMALL_PAIRS.inaccuracy.shapes,
  mistake: [["path", { d: "M4.1 4A1.9 1.9 0 1 1 7.1 5.6Q6 6.3 6 7.3v.2" }], smallDot(6, 10.1)],
  miss: [["path", { d: "M3.3 3.3l5.4 5.4M8.7 3.3l-5.4 5.4" }]],
  blunder: SMALL_PAIRS.blunder.shapes,
};

function build(shape) {
  const [tag, attrs, children] = shape;
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  if (children) for (const child of children) el.appendChild(build(child));
  return el;
}

/**
 * An inline SVG glyph for a grade key. `label` makes it a named image; without one it is decorative.
 * `small` picks the drawing made for 12px.
 */
export function gradeIcon(key, label = "", { small = false } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", small ? "0 0 12 12" : "0 0 24 24");
  svg.setAttribute("class", `grade-icon grade-icon-${key}${small ? " grade-icon-small" : ""}`);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", small ? String(SMALL_STROKE) : "2.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }
  const set = small ? GRADE_GLYPHS_SMALL : GRADE_GLYPHS;
  for (const shape of set[key] ?? set.good) svg.appendChild(build(shape));
  return svg;
}
