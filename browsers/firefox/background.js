/**
 * ChessBot — Background Script (Firefox MV3)
 *
 * Queries Chess.com's official PubAPI across candidate player usernames with
 * automatic retry/backoff, month-boundary & archive fallback, stores the game
 * in browser.storage.local, and opens review.html in a new extension tab.
 */
"use strict";

const MAX_RETRIES = 4;
const RETRY_DELAYS_MS = [0, 1500, 3000, 4500];
const REQUEST_TIMEOUT_MS = 8000;
// Firefox stops an idle event page after 30 s even while a fetch is pending, so the whole lookup must end sooner.
const LOOKUP_BUDGET_MS = 25000;
const TIMEOUT_MESSAGE = "Chess.com took too long to answer. Check your connection, then click again.";
const MAX_RETRY_AFTER_MS = 10000;
const BUSY_MESSAGE = "Chess.com is busy and asked ChessBot to slow down. Wait a minute, then click again.";
const NETWORK_MESSAGE = "Couldn't reach Chess.com. Check your connection, then click again.";
const BAD_RESPONSE_MESSAGE = "Chess.com sent a response ChessBot couldn't read. Click again in a moment.";

const RESERVED_USERNAMES = new Set([
  "profile",
  "settings",
  "friends",
  "clubs",
  "home",
  "play",
  "messages",
  "login",
  "register",
  "upgrade",
  "membership",
  "notifications",
  "puzzles",
  "learn",
  "watch",
  "news",
  "social",
  "more",
  "stats",
  "games",
  "archive",
  "member",
  "members",
  "undefined",
  "null",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function isValidUsername(name) {
  if (!name || typeof name !== "string") return false;
  const trimmed = name.trim();
  if (!/^[a-zA-Z0-9_-]{3,30}$/.test(trimmed)) return false;
  return !RESERVED_USERNAMES.has(trimmed.toLowerCase());
}

/**
 * Returns [currentMonth, previousMonth] as { year, month } in UTC.
 */
function getRecentYearMonths() {
  const now = new Date();
  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth() + 1;

  const prevDate = new Date(Date.UTC(curYear, curMonth - 2, 1));
  const prevYear = prevDate.getUTCFullYear();
  const prevMonth = prevDate.getUTCMonth() + 1;

  return [
    { year: curYear, month: pad2(curMonth) },
    { year: prevYear, month: pad2(prevMonth) },
  ];
}

/**
 * GET a Chess.com PubAPI URL with a timeout that also covers reading the body.
 * Returns { res, data } where data is the parsed JSON for an OK answer and null otherwise.
 */
async function requestChessCom(url, deadline) {
  const signal = AbortSignal.timeout(Math.max(1000, Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now())));
  // The browser's own text ("Failed to fetch", JSON parser wording) goes to the console, not to the page.
  let stage = "connect";
  try {
    const res = await fetch(url, {
      method: "GET",
      // Only CORS-safelisted headers: any other header (such as User-Agent) forces a preflight that api.chess.com rejects.
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    if (!res.ok) return { res, data: null };
    stage = "read";
    return { res, data: await res.json() };
  } catch (err) {
    console.warn(`ChessBot: Chess.com request failed (${stage})`, url, err);
    if (signal.aborted) throw new Error(TIMEOUT_MESSAGE);
    throw new Error(stage === "read" ? BAD_RESPONSE_MESSAGE : NETWORK_MESSAGE);
  }
}

/**
 * Fetch a monthly games archive from Chess.com PubAPI.
 */
/** Chess.com asked ChessBot to slow down: the whole lookup stops, since every further request would be early. */
class RateLimitError extends Error {
  constructor() {
    super(BUSY_MESSAGE);
    this.name = "RateLimitError";
  }
}

/**
 * requestChessCom, waiting out an HTTP 429 once when its Retry-After fits inside the lookup's time. A 429 that
 * can't be waited out (no Retry-After, too long, or a second 429) throws RateLimitError.
 */
async function getChessCom(url, deadline) {
  const answer = await requestChessCom(url, deadline);
  if (answer.res.status !== 429) return answer;
  const wait = Number(answer.res.headers?.get?.("retry-after")) * 1000;
  if (!(wait > 0 && wait <= MAX_RETRY_AFTER_MS && Date.now() + wait < deadline)) throw new RateLimitError();
  await sleep(wait);
  const retried = await requestChessCom(url, deadline);
  if (retried.res.status === 429) throw new RateLimitError();
  return retried;
}

async function fetchMonthlyGames(username, year, month, deadline) {
  const cleanUser = encodeURIComponent(username.trim().toLowerCase());
  const url = `https://api.chess.com/pub/player/${cleanUser}/games/${year}/${month}`;

  const { res, data } = await getChessCom(url, deadline);

  if (res.status === 404) {
    return { status: 404, games: [] };
  }
  if (!res.ok) {
    throw new Error(`Chess.com returned HTTP ${res.status}. Click again in a moment.`);
  }

  if (!Array.isArray(data?.games)) throw new Error(BAD_RESPONSE_MESSAGE);
  return { status: res.status, games: data.games };
}

/**
 * Fetch list of archive URLs for older games if not found in the last 2 months.
 */
async function fetchPlayerArchives(username, deadline) {
  const cleanUser = encodeURIComponent(username.trim().toLowerCase());
  const url = `https://api.chess.com/pub/player/${cleanUser}/games/archives`;

  const { res, data } = await getChessCom(url, deadline);

  if (res.status === 404) return [];
  // An error answer is not a clean "no archives": it must not turn the result into "not found yet".
  if (!res.ok) throw new Error(`Chess.com returned HTTP ${res.status}. Click again in a moment.`);
  if (!Array.isArray(data?.archives)) throw new Error(BAD_RESPONSE_MESSAGE);
  return data.archives.filter((entry) => typeof entry === "string");
}

/**
 * Match a Chess.com PubAPI game object against a numeric gameId.
 */
// A row from Chess.com's own site, with both players named. Anything else is skipped, not trusted.
function isWellFormedGame(g) {
  if (!g || typeof g.url !== "string") return false;
  if (typeof g.white?.username !== "string" || typeof g.black?.username !== "string") return false;
  try {
    const host = new URL(g.url).hostname;
    return host === "chess.com" || host.endsWith(".chess.com");
  } catch {
    return false;
  }
}

function findGameById(games, gameId) {
  const suffix = `/${gameId}`;
  return (
    games.find((g) => {
      if (!isWellFormedGame(g) || !hasPgn(g)) return false;
      const cleanUrl = g.url.split("?")[0].replace(/\/+$/, "");
      return cleanUrl.endsWith(suffix);
    }) || null
  );
}

// A game is ready once Chess.com has its PGN text.
const hasPgn = (game) => typeof game?.pgn === "string" && game.pgn.trim().length > 0;

/**
 * Retrieve the game PGN & metadata across all valid candidate usernames with retry/backoff.
 */
async function fetchGameWithRetry(candidateUsernames, gameId) {
  const users = candidateUsernames.filter(isValidUsername);
  if (users.length === 0) {
    throw new Error("Could not detect a valid Chess.com username on this page.");
  }

  const recentMonths = getRecentYearMonths();
  const deadline = Date.now() + LOOKUP_BUDGET_MS;
  // Each request that could hold the game, by key, while its latest answer is an error. A later clean answer to the
  // same request clears it, so "not found yet" is only said when every month that was asked answered cleanly.
  const failures = new Map();
  const ask = async (key, request) => {
    try {
      const value = await request();
      failures.delete(key);
      return value;
    } catch (err) {
      failures.delete(key);
      failures.set(key, err);
      throw err;
    }
  };
  // The previous month is read once per player, on the first attempt that gets that far.
  const previousMonthRead = new Set();

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const delay = RETRY_DELAYS_MS[attempt] ?? 3000;
    if (Date.now() + delay >= deadline) break;
    if (delay > 0) {
      await sleep(delay);
    }

    for (const user of users) {
      if (Date.now() >= deadline) break;
      try {
        const cur = recentMonths[0];
        const curRes = await ask(`${user} current`, () => fetchMonthlyGames(user, cur.year, cur.month, deadline));
        const matchCur = findGameById(curRes.games, gameId);
        if (hasPgn(matchCur)) {
          return { game: matchCur, matchedUser: user };
        }

        if (!previousMonthRead.has(user)) {
          const prev = recentMonths[1];
          const prevRes = await ask(`${user} previous`, () => fetchMonthlyGames(user, prev.year, prev.month, deadline));
          previousMonthRead.add(user);
          const matchPrev = findGameById(prevRes.games, gameId);
          if (hasPgn(matchPrev)) {
            return { game: matchPrev, matchedUser: user };
          }
        }
      } catch (err) {
        // Recorded in failures; the next attempt asks again, unless Chess.com asked for a pause.
        if (err instanceof RateLimitError) throw err;
      }
    }
  }

  // Older months, up to six per player, from each player's archive list. Every request is tried on its own, so one
  // failed month or list does not end the search. Their errors are reported only when nothing older could be read.
  const checked = new Set(recentMonths.map((m) => `${m.year}/${m.month}`));
  const olderKeys = [];
  let olderRead = false;
  const askOlder = async (key, request) => {
    olderKeys.push(key);
    try {
      return await ask(key, request);
    } catch (err) {
      // Recorded in failures.
      if (err instanceof RateLimitError) throw err;
      return null;
    }
  };
  for (const user of users) {
    if (Date.now() >= deadline) break;
    const archives = await askOlder(`${user} archives`, () => fetchPlayerArchives(user, deadline));
    if (!archives) continue;
    const olderMonths = archives
      .slice()
      .reverse()
      .map((u) => u.match(/\/(\d{4})\/(\d{2})$/))
      .filter((m) => m && !checked.has(`${m[1]}/${m[2]}`))
      .slice(0, 6);
    // A list with nothing older is a complete answer for this player.
    if (olderMonths.length === 0) olderRead = true;

    for (const [, year, month] of olderMonths) {
      if (Date.now() >= deadline) break;
      const res = await askOlder(`${user} ${year}/${month}`, () => fetchMonthlyGames(user, year, month, deadline));
      if (!res) continue;
      olderRead = true;
      const match = findGameById(res.games, gameId);
      if (hasPgn(match)) {
        return { game: match, matchedUser: user };
      }
    }
  }
  if (olderRead) {
    for (const key of olderKeys) failures.delete(key);
  }

  if (failures.size) {
    throw [...failures.values()].at(-1);
  }
  throw new Error(
    `Game #${gameId} was not found yet for ${users.join(" / ")}. Wait a few seconds and click again.`
  );
}

/**
 * Determine which color the user played, preferring the signed-in account over the bottom player.
 */
function detectPlayedColor(game, primaryUsername, accountUsername = null) {
  const whiteUser = (game.white?.username || "").trim().toLowerCase();
  const blackUser = (game.black?.username || "").trim().toLowerCase();
  for (const name of [accountUsername, primaryUsername]) {
    const lower = (name || "").trim().toLowerCase();
    if (!lower) continue;
    if (blackUser === lower) return "b";
    if (whiteUser === lower) return "w";
  }
  return "w";
}

/**
 * Build a clean normalized game record for review.html.
 */
function buildGamePayload(game, gameId, primaryUsername, accountUsername = null) {
  return {
    gameId,
    url: game.url || "",
    pgn: game.pgn || "",
    timeClass: game.time_class || "",
    timeControl: game.time_control || "",
    rated: Boolean(game.rated),
    endTime: game.end_time || Math.floor(Date.now() / 1000),
    accuracies: game.accuracies ?? null,
    username: primaryUsername,
    accountUsername,
    playedColor: detectPlayedColor(game, primaryUsername, accountUsername),
    white: {
      username: game.white?.username || "White",
      rating: game.white?.rating ?? null,
      result: game.white?.result || "",
    },
    black: {
      username: game.black?.username || "Black",
      rating: game.black?.rating ?? null,
      result: game.black?.result || "",
    },
    fetchedAt: Date.now(),
  };
}

/**
 * Save activeGame and maintain a rolling list of up to 15 recent games.
 */
async function saveGameToStorage(payload) {
  const stored = await browser.storage.local.get("fallbackUsername");
  // The review page adds the game to the recent list once its PGN has loaded, so a game that can't be read
  // never pushes a good one out of the list.
  const updates = { activeGame: payload };

  // Auto-clean a stale invalid fallback username only when the signed-in account is known.
  if (stored.fallbackUsername && !isValidUsername(stored.fallbackUsername) && isValidUsername(payload.accountUsername)) {
    updates.fallbackUsername = payload.accountUsername;
  }

  await browser.storage.local.set(updates);
}

// One lookup per game at a time: a second click or a second tab joins the lookup already running.
const lookupsInFlight = new Map();

function openGameReviewOnce(message) {
  const key = String(message.gameId ?? "");
  if (key && lookupsInFlight.has(key)) return lookupsInFlight.get(key);
  const run = openGameReview(message).finally(() => lookupsInFlight.delete(key));
  if (key) lookupsInFlight.set(key, run);
  return run;
}

async function openGameReview(message) {
  try {
    const { gameId, username, candidateUsernames } = message;
    const accountUsername = isValidUsername(message.accountUsername) ? message.accountUsername.trim() : null;
    if (!gameId) {
      return { ok: false, error: "Missing game ID." };
    }

    const candidates = [];
    if (isValidUsername(username)) candidates.push(username.trim());
    if (Array.isArray(candidateUsernames)) {
      for (const c of candidateUsernames) {
        if (isValidUsername(c) && !candidates.some((u) => u.toLowerCase() === c.trim().toLowerCase())) {
          candidates.push(c.trim());
        }
      }
    }

    if (candidates.length === 0) {
      return { ok: false, error: "Could not detect a valid Chess.com username on this page." };
    }

    const { game, matchedUser } = await fetchGameWithRetry(candidates, gameId);
    if (game.rules !== undefined && game.rules !== "chess") {
      return { ok: false, error: `ChessBot reviews standard chess games only, and this game was played as ${game.rules}.` };
    }
    const primaryUser = accountUsername || matchedUser || candidates[0];
    const payload = buildGamePayload(game, gameId, primaryUser, accountUsername);
    await saveGameToStorage(payload);

    await browser.tabs.create({
      url: browser.runtime.getURL("review.html"),
    });

    return { ok: true };
  } catch (err) {
    console.warn("ChessBot: review lookup failed", err);
    return {
      ok: false,
      error: err && err.message ? err.message : String(err),
    };
  }
}

/**
 * Message listener from content.js
 */
browser.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== "OPEN_GAME_REVIEW") {
    return undefined;
  }
  return openGameReviewOnce(message);
});

/**
 * Clicking the toolbar icon opens review.html directly (supports manual PGN paste or recent games).
 */
browser.action.onClicked.addListener(() => {
  browser.tabs.create({
    url: browser.runtime.getURL("review.html"),
  });
});
