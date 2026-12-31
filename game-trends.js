// Accuracy over time and results by opening, from the saved game summaries. Pure functions: no DOM, storage or clock.
import { displayTagText, openingFromHeaders, readTags } from "./analysis.js";
import { ACCURACY_MODEL_VERSION } from "./engine.js";

/** The accuracy chart covers this many of the latest games. */
export const TREND_GAMES = 30;
/** Two runs of this many games are compared in words. Fewer games say too little about a change. */
export const TREND_RUN = 10;
/** An opening is listed for a colour once it was played this often. */
export const OPENING_MIN_GAMES = 3;

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** When a game was played, for ordering: its end time when the site gave one, else noon on its date. */
function playedAt({ endTime, date }) {
  if (Number.isFinite(endTime) && endTime > 0) return endTime * 1000;
  const [year, month, day] = String(date ?? "").split("-").map(Number);
  const time = Date.UTC(year, month - 1, day, 12);
  return Number.isFinite(time) ? time : 0;
}

// Accuracy changed scale once (engine.js). Numbers from two scales never share a chart or an average.
const hasAccuracy = (game) => game.accuracyVersion === ACCURACY_MODEL_VERSION && Number.isFinite(game.accuracy);

/** One point per game, oldest first, over the latest `limit` games, with the averages the page says in words. */
export function accuracyTrend(summaries, limit = TREND_GAMES) {
  const points = summaries.filter(hasAccuracy)
    .sort((a, b) => playedAt(a) - playedAt(b) || (a.reviewedAt ?? 0) - (b.reviewedAt ?? 0))
    .slice(-limit)
    .map(({ gameKey, date, opponent, color, result, accuracy }) => ({ gameKey, date, opponent, color, result, accuracy }));
  const values = points.map(({ accuracy }) => accuracy);
  const compared = values.length >= 2 * TREND_RUN;
  return {
    points, average: mean(values),
    latest: compared ? mean(values.slice(-TREND_RUN)) : null,
    before: compared ? mean(values.slice(-2 * TREND_RUN, -TREND_RUN)) : null,
  };
}

/** The chart in words, for the line above it and for anyone who can't see it. */
export function trendText({ points, average, latest, before }) {
  if (!points.length) return "No game has an accuracy on the current scale yet.";
  if (points.length === 1) return `One game so far, at ${average.toFixed(1)}%.`;
  const values = points.map(({ accuracy }) => accuracy);
  const parts = [`Average ${average.toFixed(1)}% over ${plural(points.length, "game")}, from ${Math.min(...values).toFixed(1)}% to ${Math.max(...values).toFixed(1)}%.`];
  if (latest !== null) parts.push(`The latest ${TREND_RUN} average ${latest.toFixed(1)}%, the ${TREND_RUN} before them ${before.toFixed(1)}%.`);
  return parts.join(" ");
}

/** The chart's range in whole tens, always up to 100, and the lines drawn across it. */
export function trendScale(points) {
  const lowest = Math.min(100, ...points.map(({ accuracy }) => accuracy));
  const low = Math.max(0, Math.min(80, Math.floor((lowest - 2) / 10) * 10));
  const step = 100 - low > 40 ? 20 : 10;
  const lines = [];
  for (let value = 100; value >= low; value -= step) lines.push(value);
  return { low, high: 100, lines };
}

/** Where a value sits on a chart `height` tall, with `pad` left free above and below. */
export const trendY = (value, { low, high }, height, pad) => pad + ((high - value) / (high - low)) * (height - 2 * pad);

/** Evenly spaced points, oldest at the left. One game sits in the middle. `left` keeps room for the scale. */
export function trendPoints(points, scale, { width, height, left, pad }) {
  const room = width - left - pad;
  return points.map((point, index) => ({
    ...point,
    x: left + (points.length > 1 ? (index / (points.length - 1)) * room : room / 2),
    y: trendY(point.accuracy, scale, height, pad),
  }));
}

/** "Won", "Drew", "Lost", or a dash when the game's result isn't known. */
export const resultWord = (result) => ({ 1: "Won", 0.5: "Drew", 0: "Lost" })[result] ?? "—";

// The first of these words ends an opening's own name; what follows is its variation.
const FAMILY_END = /\b(?:defen[cs]e|counter ?gambit|gambit|game|opening|attack|system)\b(?: (?:accepted|declined))?/i;

/**
 * The opening a variation belongs to. Lichess writes "Sicilian Defense: Najdorf Variation" and Chess.com
 * "Sicilian Defense Najdorf Variation"; both are the Sicilian Defense. A bare ECO code stays as it is.
 */
export function openingFamily(name) {
  const text = String(name ?? "").split(":")[0].replace(/\s+/g, " ").trim();
  if (/^ruy lopez\b/i.test(text)) return text.slice(0, "ruy lopez".length);
  const end = FAMILY_END.exec(text);
  return end ? text.slice(0, end.index + end[0].length) : text;
}

// The two sites also differ in apostrophes and hyphens: "King's Indian Defense", "Kings Indian Defense".
const familyKey = (family) => family.toLowerCase().replace(/['’]/g, "").replace(/-/g, " ").replace(/defence/g, "defense");

/** A game's opening. Reviews from before it was saved still have their PGN, whose tags usually name it. */
function openingOf({ opening, pgn }) {
  if (typeof opening === "string") return opening;
  const { tags } = readTags(pgn);
  return displayTagText(openingFromHeaders(Object.fromEntries(tags.map(({ name, value }) => [name, value])))) || null;
}

/**
 * Results by opening for each colour, the most played first. Only openings with OPENING_MIN_GAMES games are listed.
 * `score` is the share of points from games with a known result, and `accuracy` covers games on the current scale;
 * either is null without such games. `unknown` counts reviews from before the opening was saved whose PGN
 * doesn't name it either.
 */
export function openingResults(summaries) {
  const groups = { w: new Map(), b: new Map() };
  let unknown = 0;
  let named = 0;
  for (const game of summaries) {
    const opening = openingOf(game);
    if (opening === null) {
      unknown++;
      continue;
    }
    const family = openingFamily(opening);
    if (!family || !groups[game.color]) continue;
    named++;
    const key = familyKey(family);
    const group = groups[game.color].get(key) ?? { names: new Map(), games: [] };
    group.names.set(family, (group.names.get(family) ?? 0) + 1);
    group.games.push(game);
    groups[game.color].set(key, group);
  }
  const rows = (color) => [...groups[color].values()].filter(({ games }) => games.length >= OPENING_MIN_GAMES)
    .map(({ names, games }) => {
      const results = games.map(({ result }) => result).filter(Number.isFinite);
      return {
        name: [...names].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0],
        games: games.length, score: mean(results), accuracy: mean(games.filter(hasAccuracy).map(({ accuracy }) => accuracy)),
      };
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
  return { white: rows("w"), black: rows("b"), named, unknown };
}
