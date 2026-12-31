// Accuracy over time and results by opening, as sections of Practice's weakness report. game-trends.js does the maths.
import { linePath } from "./eval-chart.js";
import {
  OPENING_MIN_GAMES, TREND_GAMES, accuracyTrend, openingResults, resultWord, trendPoints, trendScale, trendText, trendY,
} from "./game-trends.js";

const SVG_NS = "http://www.w3.org/2000/svg";
// The chart's own space in pixels: room for "100%" on the left, and for half a dot at every edge.
const SCALE_WIDTH = 40;
const PAD = 10;

function el(tag, className = "", text = undefined) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attributes, text = undefined) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title, ...children) {
  const node = el("section", "report-section");
  const header = el("div", "section-header");
  header.append(el("h3", "", title));
  node.append(header, ...children);
  return node;
}

const percent = (value) => (Number.isFinite(value) ? `${value.toFixed(1)}%` : "—");
const gameHref = (gameKey) => `./review.html?game=${encodeURIComponent(gameKey)}`;

/** Draw the chart at its real size in pixels, so dots stay round and labels keep the page's type size. */
export function drawTrend(svg, trend, width, height) {
  const scale = trendScale(trend.points);
  const box = { width, height, left: SCALE_WIDTH, pad: PAD };
  const points = trendPoints(trend.points, scale, box);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const parts = scale.lines.flatMap((value) => {
    const y = trendY(value, scale, height, PAD).toFixed(1);
    return [
      svgEl("line", { class: "trend-grid", x1: SCALE_WIDTH, y1: y, x2: width - PAD, y2: y }),
      svgEl("text", { class: "trend-label", x: SCALE_WIDTH - 6, y, dy: "0.35em", "text-anchor": "end" }, String(value)),
    ];
  });
  const average = trendY(trend.average, scale, height, PAD).toFixed(1);
  parts.push(
    svgEl("line", { class: "trend-average", x1: SCALE_WIDTH, y1: average, x2: width - PAD, y2: average }),
    svgEl("path", { class: "trend-line", d: linePath(points) }),
    ...points.map((point) => {
      const dot = svgEl("circle", { class: "trend-dot", cx: point.x.toFixed(1), cy: point.y.toFixed(1), r: 3.4 });
      dot.append(svgEl("title", {}, `${point.date} · vs ${point.opponent || "your opponent"} · ${percent(point.accuracy)}`));
      return dot;
    }),
  );
  svg.replaceChildren(...parts);
}

function trendChart(trend) {
  const wrap = el("div", "trend-chart");
  const svg = svgEl("svg", { class: "trend-svg", role: "img", "aria-label": `Accuracy per game, oldest first. ${trendText(trend)}` });
  wrap.append(svg);
  let drawn = 0;
  const observer = new ResizeObserver(() => {
    // The report is rebuilt often; a chart that left the page stops watching.
    if (!wrap.isConnected) {
      observer.disconnect();
      return;
    }
    const { width, height } = wrap.getBoundingClientRect();
    // Hidden behind another tab: nothing to draw until it has a size.
    if (!width || Math.round(width) === drawn) return;
    drawn = Math.round(width);
    drawTrend(svg, trend, drawn, Math.round(height));
  });
  observer.observe(wrap);
  return wrap;
}

function table(caption, heads, rows) {
  const scroller = el("div", "trend-scroll");
  const node = el("table", "trend-table");
  const head = el("tr");
  for (const text of heads) {
    const cell = el("th", "", text);
    cell.scope = "col";
    head.append(cell);
  }
  const thead = el("thead");
  thead.append(head);
  const body = el("tbody");
  for (const cells of rows) {
    const row = el("tr");
    row.append(...cells.map((content, index) => {
      const cell = el(index ? "td" : "th");
      if (!index) cell.scope = "row";
      cell.append(content);
      return cell;
    }));
    body.append(row);
  }
  node.append(el("caption", "", caption), thead, body);
  scroller.append(node);
  return scroller;
}

function trendTable(points) {
  const details = el("details", "trend-details");
  details.append(el("summary", "", "Show as a table"), table("Newest first", ["Date", "Opponent", "Result", "Accuracy"], points.toReversed().map((point) => {
    const link = el("a", "trend-link", point.opponent || "Open game");
    link.href = gameHref(point.gameKey);
    link.target = "_blank";
    link.rel = "noopener";
    return [point.date, link, resultWord(point.result), percent(point.accuracy)];
  })));
  return details;
}

function accuracySection(games) {
  const trend = accuracyTrend(games);
  const text = el("p", "report-summary", trendText(trend));
  if (trend.points.length < 2) return section("Accuracy over time", text);
  const note = el("p", "report-empty", `One dot per game, oldest first, over your latest ${Math.min(TREND_GAMES, trend.points.length)}. The dashed line is the average.`);
  return section("Accuracy over time", text, trendChart(trend), note, trendTable(trend.points));
}

function openingsSection(games) {
  const { white, black, named, unknown } = openingResults(games);
  const parts = [];
  const openingTable = (caption, rows) => table(caption, ["Opening", "Games", "Score", "Accuracy"],
    rows.map((row) => [row.name, String(row.games), Number.isFinite(row.score) ? `${Math.round(row.score * 100)}%` : "—", percent(row.accuracy)]));
  if (white.length) parts.push(openingTable("As White", white));
  if (black.length) parts.push(openingTable("As Black", black));
  if (parts.length) {
    parts.unshift(el("p", "report-summary", `From all your saved games. An opening is listed once you have played it ${OPENING_MIN_GAMES} times with one colour.`));
  } else {
    parts.push(el("p", "report-empty", named
      ? `No opening has come up ${OPENING_MIN_GAMES} times with one colour yet.`
      : "No saved game has an opening name yet."));
  }
  if (unknown) {
    parts.push(el("p", "report-empty", unknown === 1
      ? "1 game was reviewed before openings were saved. Review it again to add its opening."
      : `${unknown} games were reviewed before openings were saved. Review them again to add their openings.`));
  }
  return section("Results by opening", ...parts);
}

/** The report's sections about how the player's games go over time. */
export const trendSections = (games) => [accuracySection(games), openingsSection(games)];

/** What the report shows before there are enough games: review several at once instead of opening each by hand. */
export function batchOffer(report) {
  const box = el("div", "report-offer");
  const link = el("a", "btn btn-primary", "Review your last 10 games");
  link.href = "./review.html?batch=10";
  box.append(
    el("p", "report-summary", `The report appears after ${report.needed} reviewed games. You've reviewed ${report.games} so far.`),
    el("p", "report-empty", "ChessBot can review your recent games one after another on this computer. You choose the time controls first."),
    link,
  );
  return box;
}
