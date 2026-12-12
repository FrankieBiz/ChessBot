import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowLine, makeShape, shapeColor, squareAt, squareCenter, toggleShape } from "../board-shapes.js";

test("modifier keys pick Lichess's brush colors", () => {
  assert.equal(shapeColor({}), "green");
  assert.equal(shapeColor({ shiftKey: true }), "red");
  assert.equal(shapeColor({ ctrlKey: true }), "red");
  assert.equal(shapeColor({ altKey: true }), "blue");
  assert.equal(shapeColor({ metaKey: true }), "blue");
  assert.equal(shapeColor({ shiftKey: true, altKey: true }), "yellow");
});

test("drawing a shape again removes it, and a new color replaces it", () => {
  const arrow = makeShape("e2", "e4", "green");
  const circle = makeShape("d5", "d5", "red");
  assert.deepEqual(circle, { from: "d5", color: "red" });
  let shapes = toggleShape(toggleShape([], arrow), circle);
  assert.equal(shapes.length, 2);
  shapes = toggleShape(shapes, makeShape("e2", "e4", "blue"));
  assert.deepEqual(shapes, [circle, { from: "e2", to: "e4", color: "blue" }]);
  shapes = toggleShape(shapes, makeShape("d5", "d5", "red"));
  assert.deepEqual(shapes, [{ from: "e2", to: "e4", color: "blue" }]);
  // An arrow and a circle on the same starting square are different shapes.
  assert.equal(toggleShape(shapes, makeShape("e2", "e2", "blue")).length, 2);
});

test("squares map to board positions for both orientations", () => {
  assert.deepEqual(squareCenter("a1"), { x: 0.5, y: 7.5 });
  assert.deepEqual(squareCenter("h8"), { x: 7.5, y: 0.5 });
  assert.deepEqual(squareCenter("a1", "b"), { x: 7.5, y: 0.5 });
  assert.equal(squareAt(0.01, 0.99), "a1");
  assert.equal(squareAt(0.99, 0.01), "h8");
  assert.equal(squareAt(0.01, 0.99, "b"), "h8");
  assert.equal(squareAt(0.5, 0.5), "e4");
  assert.equal(squareAt(1, 0.5), null);
  assert.equal(squareAt(-0.1, 0.5), null);
});

test("an arrow's shaft stops short of the target so its head points at the center", () => {
  const line = arrowLine("e2", "e4", "w", 0.5);
  assert.deepEqual(line, { x1: 4.5, y1: 6.5, x2: 4.5, y2: 5 });
  const flipped = arrowLine("e2", "e4", "b", 0.5);
  assert.deepEqual(flipped, { x1: 3.5, y1: 1.5, x2: 3.5, y2: 3 });
});

// ── The engine arrow component ───────────────────────────────────────────────────────────────────────
import { readFileSync } from "node:fs";
import {
  ARROW_SIZES, ARROW_TIP_OFFSET, MINOR_STEP, ORIGIN_DOT, arrowGeometry, arrowParts, legendParts, lineArrowKind,
  normalizeArrowWidth,
} from "../board-shapes.js";

const css = readFileSync(new URL("../review.css", import.meta.url), "utf8");
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-4, `${message}: ${actual} != ${expected}`);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test("an engine arrow's tip stops 0.18 square short of the target's centre", () => {
  const straight = arrowGeometry("e2", "e4");
  assert.deepEqual(straight.tip, { x: 4.5, y: 4.68 });
  assert.deepEqual(straight.shaft, { x1: 4.5, y1: 6.5, x2: 4.5, y2: 5.3 });
  near(distance(straight.tip, squareCenter("e4")), ARROW_TIP_OFFSET, "straight tip");
  // A knight's move and a long diagonal, both orientations.
  for (const [from, to, side] of [["g1", "f3", "w"], ["a1", "h8", "w"], ["g1", "f3", "b"], ["h2", "b8", "b"]]) {
    const { tip, shaft, head } = arrowGeometry(from, to, side);
    near(distance(tip, squareCenter(to, side)), ARROW_TIP_OFFSET, `${from}-${to} tip`);
    near(distance(tip, { x: shaft.x2, y: shaft.y2 }), head, `${from}-${to} head length`);
  }
  // Next to each other: the shaft shrinks, the head and the offset stay.
  const short = arrowGeometry("e4", "e5");
  near(distance(short.tip, squareCenter("e5")), ARROW_TIP_OFFSET, "short tip");
  assert.ok(short.shaft.y1 > short.shaft.y2);
});

test("the head is as wide as it is long, centred on the shaft", () => {
  const { headPoints: [tip, left, right], shaft, head } = arrowGeometry("e2", "e4");
  near(distance(left, right), head, "head width");
  near((left.x + right.x) / 2, shaft.x2, "base centre x");
  near((left.y + right.y) / 2, shaft.y2, "base centre y");
  near(tip.x, shaft.x2, "tip on the shaft's line");
});

test("standard is today's answer arrow, bold is wider, and a minor threat is thinner, not fainter", () => {
  assert.deepEqual(ARROW_SIZES.standard, { core: 0.17, casing: 0.25, head: 0.62 });
  const bold = arrowGeometry("e2", "e4", "w", { width: "bold" });
  assert.deepEqual([bold.core, bold.casing, bold.head], [0.22, 0.3, 0.72]);
  const minor = arrowGeometry("e2", "e4", "w", { minor: true });
  assert.deepEqual([minor.core, minor.casing], [0.12, 0.2]);
  assert.equal(normalizeArrowWidth("bold"), "bold");
  for (const bad of [undefined, null, "huge", "__proto__", 3]) assert.equal(normalizeArrowWidth(bad), "standard");
  assert.deepEqual(arrowGeometry("e2", "e4", "w", { width: "huge" }).core, 0.17);
});

test("the reply gets an origin dot, the threat a minor class, and nothing carries a colour or a style", () => {
  const reply = arrowParts({ from: "g5", to: "g2", kind: "reply" });
  assert.equal(reply.attrs.class, "arrow arrow-reply");
  const dots = reply.children.filter((child) => child.tag === "circle");
  const origin = squareCenter("g5");
  assert.deepEqual(dots.map((dot) => [dot.attrs.class, dot.attrs.cx, dot.attrs.cy, dot.attrs.r]), [
    ["arrow-casing-dot", origin.x, origin.y, ORIGIN_DOT.r + ORIGIN_DOT.ring],
    ["arrow-core-dot", origin.x, origin.y, ORIGIN_DOT.r],
  ]);
  // Casing first, core on top.
  const classes = reply.children.map((child) => child.attrs.class);
  assert.ok(classes.indexOf("arrow-casing") < classes.indexOf("arrow-core"));
  assert.ok(classes.indexOf("arrow-casing-head") < classes.indexOf("arrow-core-head"));

  const best = arrowParts({ from: "e2", to: "e4", kind: "best" });
  assert.equal(best.children.some((child) => child.tag === "circle"), false);
  assert.equal(arrowParts({ from: "e2", to: "e4", kind: "threat", minor: true }).attrs.class, "arrow arrow-threat is-minor");
  assert.equal(arrowParts({ from: "e2", to: "e4", kind: "best", minor: true }).attrs.class, "arrow arrow-best");
  assert.equal(arrowParts({ from: "e2", to: "e4", kind: "nonsense" }).attrs.class, "arrow arrow-best");
  for (const node of [reply, best, legendParts("reply"), legendParts("threat")]) {
    for (const child of node.children) {
      for (const name of ["style", "stroke", "fill", "opacity"]) assert.equal(child.attrs[name], undefined, name);
    }
  }
  assert.equal(legendParts("reply").children.filter((child) => child.tag === "circle").length, 2);
});

// The tokens live in review.css; the head geometry lives in board-shapes.js. They must agree.
function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} not found in review.css`);
  return css.slice(start, css.indexOf("}", start));
}
const token = (body, name) => {
  const found = body.match(new RegExp(`${name}:\\s*([^;]+);`));
  assert.ok(found, `${name} not set`);
  return found[1].trim();
};

test("the arrow tokens in review.css match the component's sizes", () => {
  const root = block(":root");
  const bold = block('[data-arrow-width="bold"]');
  for (const [body, size] of [[root, ARROW_SIZES.standard], [bold, ARROW_SIZES.bold]]) {
    near(Number(token(body, "--arrow-core")), size.core, "core");
    near(Number(token(body, "--arrow-casing-w")), size.casing, "casing");
    near(Number(token(body, "--arrow-core-minor")), size.core - MINOR_STEP, "minor core");
    near(Number(token(body, "--arrow-casing-w-minor")), size.casing - MINOR_STEP, "minor casing");
  }
  // The casing head's rim is half the width difference on each side, about 0.04 square.
  near(Number(token(root, "--arrow-rim")), ARROW_SIZES.standard.casing - ARROW_SIZES.standard.core, "rim");
  near(Number(token(root, "--arrow-rim")), ARROW_SIZES.bold.casing - ARROW_SIZES.bold.core, "bold rim");
  assert.equal(token(root, "--arrow-opacity"), "0.9");
});

// WCAG 1.4.11: non-text contrast of at least 3:1.
const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
const luminance = (color) => {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (top, bottom, alpha) => top.map((value, index) => value * alpha + bottom[index] * (1 - alpha));

test("over every board theme, the arrow casing keeps 3:1 against both squares", () => {
  const themes = {};
  for (const [, name, square, hex] of css.matchAll(/\.theme-(\w+) \.cm-chessboard \.board \.square\.(white|black) \{ fill: (#[0-9a-f]{6}); \}/g)) {
    (themes[name] ??= {})[square] = hex;
  }
  assert.deepEqual(Object.keys(themes).sort(), ["emerald", "slate", "tournament", "walnut"]);
  // Both squares of every theme, so a square written in another form can't slip past the check.
  for (const [name, squares] of Object.entries(themes)) assert.deepEqual(Object.keys(squares).sort(), ["black", "white"], name);
  const root = block(":root");
  const casing = rgb(token(root, "--arrow-casing"));
  const opacity = Number(token(root, "--arrow-opacity"));
  for (const [name, squares] of Object.entries(themes)) {
    for (const [square, hex] of Object.entries(squares)) {
      const ground = rgb(hex);
      const ratio = contrast(over(casing, ground, opacity), ground);
      assert.ok(ratio >= 3, `${name} ${square} square: casing ${ratio.toFixed(2)}:1`);
    }
  }
});

test("every arrow core, standard and colour-blind, stands out from the casing by 3:1", () => {
  const root = block(":root");
  const presets = { standard: root, colorblind: block('[data-arrow-colors="colorblind"]') };
  const casing = rgb(token(root, "--arrow-casing"));
  for (const [preset, body] of Object.entries(presets)) {
    for (const kind of ["best", "reply", "threat"]) {
      const ratio = contrast(rgb(token(body, `--arrow-${kind}`)), casing);
      assert.ok(ratio >= 3, `${preset} ${kind}: ${ratio.toFixed(2)}:1 against the casing`);
    }
  }
});

test("in a reply line only the replying side's moves get the reply's origin dot", () => {
  // Black replies to White's move; the line then alternates Black, White, Black.
  const kinds = ["b", "w", "b", "w"].map((mover) => lineArrowKind("reply", mover, "b"));
  assert.deepEqual(kinds, ["reply", "best", "reply", "best"]);
  const dots = kinds.map((kind) => arrowParts({ from: "e7", to: "e5", kind }).children.some((child) => child.tag === "circle"));
  assert.deepEqual(dots, [true, false, true, false]);
  // A best line keeps one kind for both sides.
  assert.deepEqual(["w", "b"].map((mover) => lineArrowKind("best", mover, "w")), ["best", "best"]);
});
