// Finds one game on Chess.com or Lichess, telling the page what it is doing. No DOM access.
//
// Chess.com's public API has no request for a single game: a game appears in its players' monthly archives, often some
// minutes after it ends. So the finder looks in this month and the last, then decides from the game's number whether it
// is older than what is published (search back) or newer (wait for it).
import { gameIdFromUrl, gameRow, normalizeUsername, playerColor } from "./player-games.js";

/** How long to wait for a finished game to appear, and how often to look. */
export const WAIT_LIMIT_MS = 12 * 60 * 1000;
const OUT_OF_ORDER_LIMIT_MS = 60 * 1000;
const WAIT_STEPS_MS = [3000, 5000, 8000, 10000, 15000];
const WAIT_REPEAT_MS = 20000;
const RATE_LIMIT_PAUSE_MS = 60000;
const MAX_OLDER_MONTHS = 36;
const MAX_FAILED_ROUNDS = 3;
const LICHESS_FINISH_WAIT_MS = 11000;
const LICHESS_FINISH_TRIES = 2;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class FindError extends Error {
  /** kind: "need-player" | "not-found" | "not-published" | "unsupported" | "cancelled", or a client error's kind */
  constructor(kind, message) {
    super(message);
    this.name = "FindError";
    this.kind = kind;
  }
}

const findIn = (games, id) => games.find((game) => gameIdFromUrl(game?.url) === id && typeof game?.pgn === "string" && game.pgn.trim());

/** Chess.com numbers live and daily games separately, each in the order they were created. */
function isNewerThan(games, id, daily) {
  const ids = games.filter((game) => /\/daily\//.test(String(game?.url)) === daily).map((game) => Number(gameIdFromUrl(game?.url))).filter(Boolean);
  return ids.length ? ids.every((other) => other < Number(id)) : null;
}

const monthAt = (time, back) => {
  const date = new Date(time);
  const month = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - back, 1));
  return { year: month.getUTCFullYear(), month: month.getUTCMonth() + 1 };
};

/** The payload for a found game, with the side of the account or the first named player. */
function payloadFor(game, players, account) {
  if (game.rules !== undefined && game.rules !== "chess") {
    throw new FindError("unsupported", "ChessBot reviews standard chess. This game is a variant.");
  }
  const named = [account, ...players].find((name) => name && playerColor(game, name)) ?? game.white?.username;
  const row = gameRow(game, named);
  if (!row) throw new FindError("unsupported", "Chess.com's record of this game is incomplete.");
  return { ...row.payload, playedColor: row.color, accountUsername: account || null };
}

/**
 * Find a Chess.com game in its players' archives.
 * `onStatus` receives { step: "looking" }, { step: "older", year, month }, { step: "waiting", seconds } or
 * { step: "paused", seconds }.
 */
export async function findChessComGame({
  gameId, players = [], account = "", daily = false, client, onStatus = () => {}, isCancelled = () => false,
  sleep = pause, now = () => Date.now(),
}) {
  const users = [...new Set([account, ...players].map(normalizeUsername).filter(Boolean))];
  if (!users.length) throw new FindError("need-player", "Enter the Chess.com name of either player to find this game.");
  const stopIfCancelled = () => { if (isCancelled()) throw new FindError("cancelled", "Cancelled"); };

  onStatus({ step: "looking" });
  const started = now();
  let newer = null;
  let searchedOlder = false;
  let failedRounds = 0;
  for (let round = 0; ; round++) {
    let failure = null;
    let answered = false;
    for (const user of users) {
      for (const back of round === 0 ? [0, 1] : [0]) {
        stopIfCancelled();
        const { year, month } = monthAt(now(), back);
        try {
          const games = await client.month(user, year, month, { fresh: back === 0 });
          answered = true;
          const found = findIn(games, gameId);
          if (found) return payloadFor(found, players, account);
          // One later game anywhere settles it: this game is not the newest.
          const verdict = isNewerThan(games, gameId, daily);
          if (verdict === false || newer === null) newer = verdict;
        } catch (error) {
          if (error instanceof FindError) throw error;
          failure = error;
        }
      }
    }
    stopIfCancelled();

    if (!answered && failure) {
      // A pause Chess.com asked for is respected once; other trouble is worth a few more tries.
      if (++failedRounds >= (failure.kind === "rate-limited" ? 2 : MAX_FAILED_ROUNDS)) throw failure;
      if (failure.kind === "rate-limited") {
        onStatus({ step: "paused", seconds: RATE_LIMIT_PAUSE_MS / 1000 });
        await sleep(RATE_LIMIT_PAUSE_MS);
        continue;
      }
    } else {
      failedRounds = 0;
    }

    if (newer !== true && !searchedOlder) {
      searchedOlder = true;
      const found = await searchOlder({ users, gameId, client, onStatus, stopIfCancelled, now });
      if (found) return payloadFor(found, players, account);
    }

    const waited = now() - started;
    // With later games already published, this one is probably not theirs. A short wait covers games published out of order.
    if (newer === false && waited >= OUT_OF_ORDER_LIMIT_MS) {
      throw new FindError("not-found", `This game isn't in ${users.length === 1 ? "that player's" : "those players'"} public games on Chess.com.`);
    }
    if (waited >= WAIT_LIMIT_MS) {
      throw new FindError("not-published", "Chess.com still hasn't published this game. Paste its PGN, or try again later.");
    }
    onStatus({ step: "waiting", seconds: Math.round(waited / 1000) });
    await sleep(WAIT_STEPS_MS[round] ?? WAIT_REPEAT_MS);
  }
}

async function searchOlder({ users, gameId, client, onStatus, stopIfCancelled, now }) {
  const recent = [0, 1].map((back) => monthAt(now(), back)).map(({ year, month }) => year * 12 + month);
  for (const user of users) {
    let months = [];
    try {
      months = (await client.archiveMonths(user)).filter(({ year, month }) => !recent.includes(year * 12 + month)).slice(0, MAX_OLDER_MONTHS);
    } catch (error) {
      if (error.kind === "rate-limited") throw error;
      // The other player's archives may still answer.
      continue;
    }
    for (const { year, month } of months) {
      stopIfCancelled();
      onStatus({ step: "older", year, month });
      try {
        const found = findIn(await client.month(user, year, month), gameId);
        if (found) return found;
      } catch (error) {
        if (error.kind === "rate-limited") throw error;
        // One unreadable month doesn't end the search.
      }
    }
  }
  return null;
}

/** Find a game on either site from a stored request: { site, gameId, players, account }. */
export async function findGame(request, { clients, ...options }) {
  if (request.site === "lichess") {
    const { onStatus = () => {}, isCancelled = () => false, sleep = pause } = options;
    onStatus({ step: "looking" });
    for (let tries = 1; ; tries++) {
      try {
        const payload = await clients.lichess.game(request.gameId);
        if (isCancelled()) throw new FindError("cancelled", "Cancelled");
        return { ...payload, accountUsername: request.account || null };
      } catch (error) {
        // Lichess answers "started" for up to ten seconds after a game ends, because it caches games in progress.
        if (error.kind !== "unfinished" || tries > LICHESS_FINISH_TRIES) throw error;
        await sleep(LICHESS_FINISH_WAIT_MS);
        if (isCancelled()) throw new FindError("cancelled", "Cancelled");
      }
    }
  }
  return findChessComGame({ ...request, ...options, client: clients.chesscom });
}
