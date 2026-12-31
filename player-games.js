// A Chess.com player's recent public games, read from the PubAPI: the profile photo, then the monthly archives,
// newest month first, one request at a time. Pure helpers plus a small client with caching and 429 backoff.
// Nothing here touches the DOM, so the rules are testable in Node with a fake fetch.

export const API_ROOT = "https://api.chess.com/pub/player/";
export const RECENT_LIMIT = 20;
// A player with one game a month for years would otherwise cost a request per month.
export const MAX_MONTHS = 24;
const RETRY_DELAYS_MS = [1000, 2000, 4000];
const FRESH_MS = 5 * 60 * 1000;
// A stalled connection otherwise leaves "Loading games…" on screen forever.
const REQUEST_TIMEOUT_MS = 15000;

const USERNAME = /^[a-zA-Z0-9_-]{3,30}$/;

/** A Chess.com handle in lower case, or null when the text cannot be one. */
export function normalizeUsername(name) {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return USERNAME.test(trimmed) ? trimmed.toLowerCase() : null;
}

/** The numeric game ID at the end of a Chess.com game URL, or null. */
export function gameIdFromUrl(url) {
  const match = /\/(\d+)\/?(?:[?#].*)?$/.exec(String(url ?? ""));
  return match ? match[1] : null;
}

/** A photo URL safe to show: HTTPS on Chess.com's image CDN or Chess.com itself. Anything else gets initials. */
export function avatarUrl(url) {
  try {
    const parsed = new URL(String(url ?? ""));
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    const trusted = ["chesscomfiles.com", "chess.com"].some((domain) => host === domain || host.endsWith(`.${domain}`));
    return trusted ? parsed.href : null;
  } catch {
    return null;
  }
}

/** One or two letters for a handle: the first letter of each word or capitalised hump, else the first letter. */
export function initialsFor(name) {
  const text = String(name ?? "").trim();
  if (!text) return "?";
  const words = text.split(/[_\-\s.]+/).filter(Boolean);
  const humps = text.match(/[A-Z][a-z0-9]*/g) ?? [];
  const parts = words.length > 1 ? words : humps.length > 1 ? humps : [text];
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

/** A completed, standard-rules game with a playable PGN and both players named. Variants are left out. */
export function isEligibleGame(game) {
  return Boolean(game)
    && game.rules === "chess"
    && typeof game.pgn === "string" && game.pgn.trim().length > 0
    && Number.isFinite(game.end_time) && game.end_time > 0
    && typeof game.white?.username === "string" && typeof game.black?.username === "string"
    && typeof game.white?.result === "string" && typeof game.black?.result === "string";
}

/**
 * The latest `limit` eligible games by finish time, newest first. A game listed twice (a game can appear in two
 * monthly archives around a month boundary) counts once.
 */
export function selectRecentGames(games, limit = RECENT_LIMIT) {
  const byId = new Map();
  for (const game of games ?? []) {
    if (!isEligibleGame(game)) continue;
    const id = gameIdFromUrl(game.url) ?? game.uuid;
    if (!id || byId.has(id)) continue;
    byId.set(id, game);
  }
  return [...byId.values()]
    .sort((a, b) => b.end_time - a.end_time || String(b.url).localeCompare(String(a.url)))
    .slice(0, limit);
}

/** "w" or "b" for the handle in this game, or null when they did not play in it. */
export function playerColor(game, username) {
  const user = normalizeUsername(username);
  if (!user) return null;
  if (game?.white?.username?.toLowerCase() === user) return "w";
  if (game?.black?.username?.toLowerCase() === user) return "b";
  return null;
}

const DRAW_CODES = {
  agreed: "Drew by agreement",
  repetition: "Drew by repetition",
  stalemate: "Drew by stalemate",
  insufficient: "Drew by insufficient material",
  "50move": "Drew by the 50-move rule",
  timevsinsufficient: "Drew on time against insufficient material",
};
const LOSS_REASON = {
  checkmated: "by checkmate",
  resigned: "by resignation",
  timeout: "on time",
  abandoned: "by abandonment",
  lose: "",
};

/**
 * The game's result from one player's side, in words: { outcome: "win" | "loss" | "draw" | null, text }.
 * Chess.com records the winner as "win" and the loser's reason, so a win takes its reason from the loser.
 */
export function resultForPlayer(game, username) {
  const color = playerColor(game, username);
  if (!color) return { outcome: null, text: "" };
  const mine = game[color === "w" ? "white" : "black"]?.result;
  const theirs = game[color === "w" ? "black" : "white"]?.result;
  if (mine === "win") {
    const reason = LOSS_REASON[theirs];
    return { outcome: "win", text: reason ? `Won ${reason}` : "Won" };
  }
  if (theirs === "win") {
    const reason = LOSS_REASON[mine];
    return { outcome: "loss", text: reason ? `Lost ${reason}` : "Lost" };
  }
  if (DRAW_CODES[mine]) return { outcome: "draw", text: DRAW_CODES[mine] };
  if (DRAW_CODES[theirs]) return { outcome: "draw", text: DRAW_CODES[theirs] };
  // A code Chess.com hasn't documented is not evidence of a draw.
  return { outcome: null, text: "Result unknown" };
}

const CLASS_LABEL = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", daily: "Daily" };
export const TIME_CLASSES = Object.keys(CLASS_LABEL);

/** "3+2 Blitz", "10 min Rapid", "30 sec Bullet", "Daily · 3 days". */
export function formatTimeControl(timeControl, timeClass) {
  if (typeof timeClass !== "string") timeClass = "";
  if (typeof timeControl !== "string" && typeof timeControl !== "number") timeControl = "";
  const label = CLASS_LABEL[timeClass] ?? (timeClass ? timeClass[0].toUpperCase() + timeClass.slice(1) : "");
  const text = String(timeControl ?? "");
  const daily = /^1\/(\d+)$/.exec(text);
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400);
    return `${label || "Daily"} · ${days} ${days === 1 ? "day" : "days"}`;
  }
  const live = /^(\d+)(?:\+(\d+))?$/.exec(text);
  if (!live) return label;
  const base = Number(live[1]);
  const increment = live[2] === undefined ? null : Number(live[2]);
  const minutes = base / 60;
  if (increment === null || increment === 0) {
    const clock = base < 60 ? `${base} sec` : `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)} min`;
    return `${clock} ${label}`.trim();
  }
  const baseText = Number.isInteger(minutes) ? String(minutes) : minutes.toFixed(1).replace(/\.0$/, "");
  return `${baseText}+${increment} ${label}`.trim();
}

/** "18…Qb6 · Blunder": the move number, an ellipsis for Black, the move and its grade. */
export function flaggedMoveText({ number, color, san, label }) {
  return `${number}${color === "b" ? "…" : "."}${san} · ${label}`;
}

// The errors worth opening a game at, most serious first.
const FLAG_RANK = { blunder: 3, miss: 2, mistake: 1 };

/**
 * The one move worth opening a reviewed game at, for one side: the most serious error, then the biggest loss,
 * then the earliest. `moves` holds { ply, number, color, san, grade, winLoss }. Returns null for a clean game.
 */
export function pickFlaggedMove(moves, color) {
  let best = null;
  for (const move of moves ?? []) {
    if (move?.color !== color || !FLAG_RANK[move.grade]) continue;
    if (!best
      || FLAG_RANK[move.grade] > FLAG_RANK[best.grade]
      || (FLAG_RANK[move.grade] === FLAG_RANK[best.grade] && (move.winLoss ?? 0) > (best.winLoss ?? 0))) {
      best = move;
    }
  }
  return best;
}

/**
 * A finished review, reduced to what a games list shows: each side's game accuracy and the move to open at.
 * `moves` come from the review's positions, so a game from a set-up position keeps its own move numbers.
 */
export function reviewSummary({ positions, moveReviews, accuracy, depth, reviewedAt }) {
  const moves = [];
  for (let ply = 1; ply < (positions?.length ?? 0); ply++) {
    const move = positions[ply]?.move;
    const review = moveReviews?.[ply];
    if (!move || !review?.classification || review.book) continue;
    moves.push({ ply, number: move.number, color: move.color, san: move.san, grade: review.classification.key, label: review.classification.label, winLoss: review.winLoss ?? 0 });
  }
  const strip = (move) => (move ? { ply: move.ply, number: move.number, color: move.color, san: move.san, grade: move.grade, label: move.label } : null);
  const round = (value) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : null);
  return {
    accuracy: { w: round(accuracy?.w), b: round(accuracy?.b) },
    flagged: { w: strip(pickFlaggedMove(moves, "w")), b: strip(pickFlaggedMove(moves, "b")) },
    depth: depth ?? null,
    reviewedAt: reviewedAt ?? null,
  };
}

/** Keep the newest `max` review summaries, by review time. */
export function pruneReviewIndex(index, max = 300) {
  const entries = Object.entries(index ?? {}).filter(([, value]) => value && typeof value === "object");
  if (entries.length <= max) return Object.fromEntries(entries);
  entries.sort(([, a], [, b]) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0));
  return Object.fromEntries(entries.slice(0, max));
}

/** One list row's data for `username`, or null when they did not play in the game. */
export function gameRow(game, username) {
  const color = playerColor(game, username);
  if (!color) return null;
  const me = color === "w" ? game.white : game.black;
  const them = color === "w" ? game.black : game.white;
  const { outcome, text } = resultForPlayer(game, username);
  return {
    id: gameIdFromUrl(game.url) ?? game.uuid,
    url: game.url ?? "",
    endTime: game.end_time,
    timeClass: typeof game.time_class === "string" ? game.time_class : "",
    timeControl: typeof game.time_control === "string" ? game.time_control : "",
    timeText: formatTimeControl(game.time_control, game.time_class),
    rated: Boolean(game.rated),
    color,
    player: { username: me.username, rating: me.rating ?? null },
    opponent: { username: them.username, rating: them.rating ?? null },
    outcome,
    resultText: text,
    // The payload review.js loads: the same shape the background script builds for a game opened on Chess.com.
    payload: {
      gameId: gameIdFromUrl(game.url) ?? game.uuid,
      url: game.url ?? "",
      pgn: game.pgn,
      timeClass: typeof game.time_class === "string" ? game.time_class : "",
      timeControl: typeof game.time_control === "string" ? game.time_control : "",
      rated: Boolean(game.rated),
      endTime: game.end_time,
      accuracies: game.accuracies ?? null,
      white: { username: game.white.username, rating: game.white.rating ?? null, result: game.white.result },
      black: { username: game.black.username, rating: game.black.rating ?? null, result: game.black.result },
    },
  };
}

/** Wins, draws and losses among rows. */
export function tally(rows) {
  const counts = { win: 0, draw: 0, loss: 0 };
  for (const row of rows ?? []) if (counts[row.outcome] !== undefined) counts[row.outcome]++;
  return counts;
}

export const RECENT_GAMES_LIMIT = 15;

/** The recent-games list with `payload` first and no other copy of its game, at most RECENT_GAMES_LIMIT long. */
export function withRecentGame(recent, payload, limit = RECENT_GAMES_LIMIT) {
  const others = (Array.isArray(recent) ? recent : []).filter((game) => game?.gameId !== payload.gameId);
  return [payload, ...others].slice(0, limit);
}

export class ChessComError extends Error {
  /** kind: "rate-limited" | "network" | "unavailable" | "http" */
  constructor(kind, message) {
    super(message);
    this.name = "ChessComError";
    this.kind = kind;
  }
}

const monthOf = (url) => /\/games\/(\d{4})\/(\d{2})\/?$/.exec(String(url ?? ""));

/**
 * The PubAPI URL for one of `user`'s monthly archives, rebuilt from API_ROOT, or null unless `entry` is exactly
 * such a URL (HTTPS, api.chess.com, this player, no query). The archive list never chooses where requests go.
 */
export function canonicalMonthUrl(entry, user) {
  let parsed;
  let owner;
  try {
    parsed = new URL(String(entry ?? ""));
    owner = decodeURIComponent(/^\/pub\/player\/([^/]+)\//.exec(parsed.pathname)?.[1] ?? "");
  } catch {
    return null;
  }
  const root = new URL(API_ROOT);
  if (parsed.protocol !== root.protocol || parsed.host !== root.host || parsed.search || parsed.hash) return null;
  const match = /^\/pub\/player\/[^/]+\/games\/(\d{4})\/(\d{2})\/?$/.exec(parsed.pathname);
  if (!match || normalizeUsername(owner) !== user) return null;
  return `${API_ROOT}${encodeURIComponent(user)}/games/${match[1]}/${match[2]}`;
}

/**
 * A PubAPI client: sequential JSON requests, a short-lived cache (past months are kept for the session, since a
 * finished month no longer changes), and backoff on HTTP 429 that honours Retry-After.
 */
export function createChessComClient({
  fetch = globalThis.fetch,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(),
  timeout = (ms) => AbortSignal.timeout(ms),
} = {}) {
  const cache = new Map();

  const isPastMonth = (url) => {
    const match = monthOf(url);
    if (!match) return false;
    const today = new Date(now());
    return Number(match[1]) * 12 + Number(match[2]) < today.getUTCFullYear() * 12 + today.getUTCMonth() + 1;
  };

  /** `isValid(data)` checks an OK answer's shape before it is cached; a wrong shape is an unreadable answer. */
  async function getJson(url, isValid = () => true, { fresh = false } = {}) {
    const hit = cache.get(url);
    if (hit && !fresh && (hit.permanent || now() - hit.at < FRESH_MS)) return hit.value;
    for (let attempt = 0; ; attempt++) {
      let response;
      // One signal covers the request and reading its body.
      const signal = timeout(REQUEST_TIMEOUT_MS);
      try {
        // `fresh` also skips the browser's own cache: a just-finished game must not hide behind an older answer.
        response = await fetch(url, { headers: { Accept: "application/json" }, signal, ...(fresh ? { cache: "no-store" } : {}) });
      } catch (error) {
        console.warn("ChessBot: Chess.com request failed", url, error);
        throw new ChessComError("network", signal.aborted ? "Chess.com took too long to answer." : "Couldn't reach Chess.com.");
      }
      if (response.status === 429) {
        if (attempt >= RETRY_DELAYS_MS.length) throw new ChessComError("rate-limited", "Chess.com is limiting requests right now.");
        const retryAfter = Number(response.headers?.get?.("retry-after"));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 10000) : RETRY_DELAYS_MS[attempt];
        await sleep(wait);
        continue;
      }
      if (response.status === 404 || response.status === 410) {
        const value = { status: response.status, data: null };
        cache.set(url, { value, at: now() });
        return value;
      }
      if (!response.ok) throw new ChessComError("http", `Chess.com returned HTTP ${response.status}.`);
      let data;
      try {
        data = await response.json();
      } catch (error) {
        console.warn("ChessBot: Chess.com response unreadable", url, error);
        if (signal.aborted) throw new ChessComError("network", "Chess.com took too long to answer.");
        throw new ChessComError("http", "Chess.com sent a response ChessBot couldn't read.");
      }
      if (!isValid(data)) {
        console.warn("ChessBot: Chess.com answer has an unexpected shape", url, data);
        throw new ChessComError("http", "Chess.com sent a response ChessBot couldn't read.");
      }
      const value = { status: response.status, data };
      cache.set(url, { value, at: now(), permanent: isPastMonth(url) });
      return value;
    }
  }

  /** The public profile, or null when Chess.com has no such public profile. */
  async function profile(username) {
    const user = normalizeUsername(username);
    if (!user) return null;
    const { data } = await getJson(`${API_ROOT}${encodeURIComponent(user)}`, (body) => Boolean(body) && typeof body === "object");
    if (!data) return null;
    return { username: data.username ?? user, avatar: avatarUrl(data.avatar), name: typeof data.name === "string" ? data.name : "" };
  }

  /** Every game in one month of a player's public archive, as Chess.com lists them. `fresh` skips the cache. */
  async function month(username, year, monthNumber, { fresh = false } = {}) {
    const user = normalizeUsername(username);
    if (!user) return [];
    const url = `${API_ROOT}${encodeURIComponent(user)}/games/${year}/${String(monthNumber).padStart(2, "0")}`;
    const { data } = await getJson(url, (body) => Array.isArray(body?.games), { fresh });
    return data?.games ?? [];
  }

  /** The months a player has public games in, newest first: [{ year, month }], or null when there is no such player. */
  async function archiveMonths(username) {
    const user = normalizeUsername(username);
    if (!user) return null;
    const { data } = await getJson(`${API_ROOT}${encodeURIComponent(user)}/games/archives`, (body) => Array.isArray(body?.archives));
    if (!data) return null;
    return data.archives.map((entry) => canonicalMonthUrl(entry, user)).filter(Boolean)
      .map((url) => ({ year: Number(monthOf(url)[1]), month: Number(monthOf(url)[2]) }))
      .sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
  }

  /**
   * The latest `limit` eligible games, newest first: { status: "ok", games, months } or { status: "unavailable" }.
   * Months are read newest first and the walk stops once `limit` eligible games are in hand.
   */
  async function recentGames(username, { limit = RECENT_LIMIT, maxMonths = MAX_MONTHS, isCancelled = () => false } = {}) {
    const user = normalizeUsername(username);
    if (!user) return { status: "unavailable", games: [] };
    const archives = await getJson(`${API_ROOT}${encodeURIComponent(user)}/games/archives`, (body) => Array.isArray(body?.archives));
    if (!archives.data) return { status: "unavailable", games: [] };
    const months = [...new Set((Array.isArray(archives.data.archives) ? archives.data.archives : [])
      .map((entry) => canonicalMonthUrl(entry, user))
      .filter(Boolean))]
      .sort((a, b) => {
        const [, ya, ma] = monthOf(a);
        const [, yb, mb] = monthOf(b);
        return (yb * 12 + Number(mb)) - (ya * 12 + Number(ma));
      })
      .slice(0, maxMonths);
    const collected = [];
    let read = 0;
    for (const url of months) {
      if (isCancelled()) return { status: "cancelled", games: [] };
      const { data } = await getJson(url, (body) => Array.isArray(body?.games));
      read++;
      // One push per row: spreading a large month into a single call overflows the argument stack.
      // Only the player's own games count toward the limit; a month can list games they did not play.
      if (Array.isArray(data?.games)) {
        for (const game of data.games) if (isEligibleGame(game) && playerColor(game, user)) collected.push(game);
      }
      if (selectRecentGames(collected, limit).length >= limit) break;
    }
    const games = selectRecentGames(collected, limit).map((game) => gameRow(game, user)).filter(Boolean);
    return { status: "ok", games, months: read };
  }

  return { getJson, profile, month, archiveMonths, recentGames, clear: () => cache.clear() };
}
