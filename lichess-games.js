// A Lichess player's recent public games and single games, read from the public Lichess API.
// Rows have the same shape as player-games.js makes for Chess.com, so the page treats both sites alike.
// Nothing here touches the DOM, so the rules are testable in Node with a fake fetch.

export const LICHESS_API = "https://lichess.org/";
export const LICHESS_LIMIT = 20;
const REQUEST_TIMEOUT_MS = 20000;
const FRESH_MS = 5 * 60 * 1000;
// Lichess asks clients to wait a full minute after an HTTP 429, so nothing is sent again before then.
const RATE_LIMIT_WAIT_MS = 60 * 1000;

const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,29}$/;
const GAME_ID = /^[a-zA-Z0-9]{8}$/;
// Lichess pages whose path looks like a game ID: eight letters.
const PAGES = new Set(["analysis", "practice", "training", "streamer", "timeline", "variants", "features", "insights"]);

export class LichessError extends Error {
  /** kind: "rate-limited" | "network" | "not-found" | "unfinished" | "unsupported" | "http" */
  constructor(kind, message) {
    super(message);
    this.name = "LichessError";
    this.kind = kind;
  }
}

/** A Lichess username in lower case, or null when the text can't be one. */
export function normalizeLichessName(name) {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return USERNAME.test(trimmed) ? trimmed.toLowerCase() : null;
}

/**
 * The 8-character game ID in a Lichess game link, or null. A player's own link has 12 characters (their secret
 * suffix is dropped and never sent on), and any link can end in /white, /black or a move number.
 */
export function lichessGameId(link) {
  let url;
  try {
    url = new URL(String(link ?? "").trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !["lichess.org", "www.lichess.org"].includes(url.hostname)) return null;
  const match = /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?\/?$/.exec(url.pathname);
  return match && !PAGES.has(match[1]) ? match[1] : null;
}

/** The ID ChessBot stores for a Lichess game. The prefix keeps it apart from Chess.com's numeric IDs. */
export const lichessKey = (id) => (GAME_ID.test(String(id ?? "")) ? `lichess:${id}` : null);

const LIVE = new Set(["created", "started"]);
const NEVER_PLAYED = new Set(["aborted", "noStart"]);
const RULES = new Set(["standard", "fromPosition"]);

/** Why a game can't be reviewed: "unfinished", "aborted", "variant" or "empty"; null when it can. */
export function whyNotReviewable(game) {
  if (LIVE.has(game?.status)) return "unfinished";
  if (NEVER_PLAYED.has(game?.status)) return "aborted";
  if (!RULES.has(game?.variant)) return "variant";
  if (typeof game?.moves !== "string" || !game.moves.trim() || typeof game?.pgn !== "string" || !game.pgn.trim()) return "empty";
  if (!game.players?.white || !game.players?.black) return "empty";
  return null;
}

export const ANONYMOUS = "Anonymous";

/** A player as the board shows them: an account, the computer, or someone without an account. */
function playerOf(side) {
  if (side?.user?.name) return { username: side.user.name, rating: side.rating ?? null };
  if (Number.isFinite(side?.aiLevel)) return { username: `Stockfish level ${side.aiLevel}`, rating: null };
  return { username: ANONYMOUS, rating: null };
}

const TIME_CLASS = {
  ultraBullet: "bullet", bullet: "bullet", blitz: "blitz", rapid: "rapid", classical: "classical", correspondence: "daily",
};
const CLASS_LABEL = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", classical: "Classical", daily: "Correspondence" };

function timeText(game, timeClass) {
  const label = CLASS_LABEL[timeClass] ?? "";
  if (game.clock) {
    const { initial, increment } = game.clock;
    const base = { 15: "¼", 30: "½", 45: "¾" }[initial] ?? String(Number((initial / 60).toFixed(1)));
    return `${base}+${increment} ${label}`.trim();
  }
  if (Number.isFinite(game.daysPerTurn)) return `${label} · ${game.daysPerTurn} ${game.daysPerTurn === 1 ? "day" : "days"}`;
  return label;
}

const LOSS_REASON = { mate: "by checkmate", resign: "by resignation", outoftime: "on time", timeout: "by abandonment", cheat: "after a fair-play check" };
const DRAW_TEXT = { stalemate: "Drew by stalemate", outoftime: "Drew on time against insufficient material", insufficientMaterialClaim: "Drew by insufficient material" };

/** The result in words from one side, like player-games.js resultForPlayer. */
function resultFor(game, color) {
  if (!game.winner) {
    if (game.status === "unknownFinish") return { outcome: null, text: "Result unknown" };
    return { outcome: "draw", text: DRAW_TEXT[game.status] ?? "Draw" };
  }
  const won = game.winner === (color === "w" ? "white" : "black");
  const reason = LOSS_REASON[game.status];
  return { outcome: won ? "win" : "loss", text: `${won ? "Won" : "Lost"}${reason ? ` ${reason}` : ""}` };
}

/** What review.js loads for a Lichess game. */
export function lichessPayload(game) {
  const timeClass = TIME_CLASS[game.speed] ?? "";
  const white = playerOf(game.players.white);
  const black = playerOf(game.players.black);
  const result = (color) => (game.winner ? (game.winner === color ? "win" : "lose") : "draw");
  return {
    gameId: lichessKey(game.id),
    url: `https://lichess.org/${game.id}`,
    pgn: game.pgn,
    timeClass,
    timeControl: game.clock ? `${game.clock.initial}+${game.clock.increment}` : "",
    rated: Boolean(game.rated),
    // Chess.com's end time is in seconds.
    endTime: Math.floor((game.lastMoveAt ?? game.createdAt) / 1000),
    accuracies: null,
    white: { ...white, result: result("white") },
    black: { ...black, result: result("black") },
  };
}

/** One list row for `username`, or null when they did not play in the game or it can't be reviewed. */
export function lichessRow(game, username) {
  if (whyNotReviewable(game)) return null;
  const user = normalizeLichessName(username);
  const color = game.players.white.user?.id === user ? "w" : game.players.black.user?.id === user ? "b" : null;
  if (!user || !color) return null;
  const payload = lichessPayload(game);
  const me = color === "w" ? payload.white : payload.black;
  const them = color === "w" ? payload.black : payload.white;
  const { outcome, text } = resultFor(game, color);
  return {
    id: payload.gameId,
    url: payload.url,
    endTime: payload.endTime,
    timeClass: payload.timeClass,
    timeControl: payload.timeControl,
    timeText: timeText(game, payload.timeClass),
    rated: payload.rated,
    color,
    player: { username: me.username, rating: me.rating },
    opponent: { username: them.username, rating: them.rating },
    outcome,
    resultText: text,
    payload,
  };
}

/** Newline-delimited JSON. A line that can't be read is skipped, so one bad game doesn't hide the others. */
export function parseNdjson(text) {
  const rows = [];
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {
      console.warn("ChessBot: skipped an unreadable Lichess game");
    }
  }
  return rows;
}

const REFUSED = {
  unfinished: ["unfinished", "This game isn't finished yet. ChessBot reviews a game once it is over."],
  aborted: ["unsupported", "This game was aborted before it was played."],
  variant: ["unsupported", "ChessBot reviews standard chess. This game is a variant."],
  empty: ["unsupported", "Lichess has no moves for this game."],
};

/** A client for the public API: one request at a time, a short cache, and a full minute's rest after HTTP 429. */
export function createLichessClient({
  fetch = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  timeout = (ms) => AbortSignal.timeout(ms),
} = {}) {
  const cache = new Map();
  let queue = Promise.resolve();
  let restUntil = 0;

  async function request(url, accept) {
    if (now() < restUntil) throw new LichessError("rate-limited", "Lichess asked ChessBot to slow down. Try again in a minute.");
    const signal = timeout(REQUEST_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(url, { headers: { Accept: accept }, signal });
      if (response.ok) return await response.text();
    } catch (error) {
      console.warn("ChessBot: Lichess request failed", url, error);
      throw new LichessError("network", signal.aborted ? "Lichess took too long to answer." : "Couldn't reach Lichess.");
    }
    if (response.status === 429) {
      restUntil = now() + RATE_LIMIT_WAIT_MS;
      throw new LichessError("rate-limited", "Lichess asked ChessBot to slow down. Try again in a minute.");
    }
    if (response.status === 404) throw new LichessError("not-found", "Lichess couldn't find that.");
    throw new LichessError("http", `Lichess returned HTTP ${response.status}.`);
  }

  function getText(url, accept) {
    const hit = cache.get(url);
    if (hit && now() - hit.at < FRESH_MS) return Promise.resolve(hit.text);
    const run = queue.then(async () => {
      const again = cache.get(url);
      if (again && now() - again.at < FRESH_MS) return again.text;
      const text = await request(url, accept);
      cache.set(url, { text, at: now() });
      return text;
    });
    queue = run.catch(() => {});
    return run;
  }

  /** The latest reviewable games, newest first: { status: "ok", games } or { status: "unavailable", games: [] }. */
  async function recentGames(username, { limit = LICHESS_LIMIT, isCancelled = () => false } = {}) {
    const user = normalizeLichessName(username);
    if (!user) return { status: "unavailable", games: [] };
    const query = new URLSearchParams({
      max: String(limit), pgnInJson: "true", clocks: "true", opening: "true", evals: "false",
      perfType: "ultraBullet,bullet,blitz,rapid,classical,correspondence",
    });
    let text;
    try {
      text = await getText(`${LICHESS_API}api/games/user/${encodeURIComponent(user)}?${query}`, "application/x-ndjson");
    } catch (error) {
      if (error.kind === "not-found") return { status: "unavailable", games: [] };
      throw error;
    }
    if (isCancelled()) return { status: "cancelled", games: [] };
    return { status: "ok", games: parseNdjson(text).map((game) => lichessRow(game, user)).filter(Boolean) };
  }

  /** One finished game as a review payload. Throws a LichessError that says why a game can't be reviewed. */
  async function game(id) {
    if (!GAME_ID.test(String(id ?? ""))) throw new LichessError("not-found", "That isn't a Lichess game link.");
    const query = new URLSearchParams({ pgnInJson: "true", clocks: "true", opening: "true", evals: "false" });
    const url = `${LICHESS_API}game/export/${id}?${query}`;
    let data;
    try {
      data = JSON.parse(await getText(url, "application/json"));
    } catch (error) {
      if (error instanceof LichessError) throw error;
      throw new LichessError("http", "Lichess sent a response ChessBot couldn't read.");
    }
    const refused = REFUSED[whyNotReviewable(data)];
    if (refused) {
      // A game still being played changes: don't answer the next try from the cache.
      cache.delete(url);
      throw new LichessError(...refused);
    }
    return lichessPayload(data);
  }

  return { recentGames, game, clear: () => cache.clear() };
}
