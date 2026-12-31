// Finds one game on Chess.com or Lichess, telling the page what it is doing. No DOM access.
//
// Chess.com's public API has no request for a single game: a game appears in its players' monthly archives, often some
// minutes after it ends. Its game numbers grow over the months but not from day to day (a game from the 30th can have a
// lower number than one from the 13th), so they only decide what is tried first. The finder reads this month and the
// last, then waits for a game that looks new or reads the older months for one that looks old, and in the end does both.
import { gameIdFromUrl, gameRow, normalizeUsername, playerColor } from "./player-games.js";

/** How long to wait for a finished game to appear, and how often to look. */
export const WAIT_LIMIT_MS = 12 * 60 * 1000;
const WAIT_STEPS_MS = [3000, 5000, 8000, 10000, 15000];
const WAIT_REPEAT_MS = 20000;
const RATE_LIMIT_PAUSE_MS = 60000;
/** Older months read before the recent ones are looked at again. */
const OLDER_PER_LOOK = 6;
/** How long a game that looks new is waited for before the older months are read as well. */
const NEW_GAME_WAIT_MS = 60 * 1000;
const MAX_FAILED_ROUNDS = 3;
const LICHESS_FINISH_WAIT_MS = 11000;
const LICHESS_FINISH_TRIES = 2;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class FindError extends Error {
  /** kind: "need-player" | "no-player" | "not-published" | "unsupported" | "cancelled", or a client error's kind */
  constructor(kind, message) {
    super(message);
    this.name = "FindError";
    this.kind = kind;
  }
}

const findIn = (games, id) => games.find((game) => gameIdFromUrl(game?.url) === id && typeof game?.pgn === "string" && game.pgn.trim());

const monthAt = (time, back) => {
  const date = new Date(time);
  const month = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - back, 1));
  return { year: month.getUTCFullYear(), month: month.getUTCMonth() + 1 };
};
/** True when every recent game of the same kind has a higher number, or there is none to compare with. */
function looksOld(games, id, daily) {
  return games.filter((game) => /\/daily\//.test(String(game?.url)) === daily).map((game) => Number(gameIdFromUrl(game?.url)))
    .filter(Boolean).every((other) => other > Number(id));
}

const monthKey = ({ year, month }) => year * 12 + month;

/** The payload for a found game, with the side of the account or the first named player. */
function payloadFor(game, players, account, savedAccount) {
  if (game.rules !== undefined && game.rules !== "chess") {
    throw new FindError("unsupported", "ChessBot reviews standard chess. This game is a variant.");
  }
  const named = [account, ...players].find((name) => name && playerColor(game, name)) ?? game.white?.username;
  const row = gameRow(game, named);
  if (!row) throw new FindError("unsupported", "Chess.com's record of this game is incomplete.");
  return { ...row.payload, playedColor: row.color, accountUsername: savedAccount ? null : account || null };
}

/**
 * Find a Chess.com game in its players' archives.
 *
 * `players` are names from the game's own page or typed for it; `account` is the reader's own name, who may not be in
 * the game at all. With `savedAccount` it is the name they saved, not the one the site has them signed in with, and the
 * game's record doesn't keep it. `typed` is the one of `players` the reader typed, so a mistake in it is reported at
 * once. `daily` says which of Chess.com's two series of numbers the game belongs to. `onStatus` receives { step: "looking" }, { step: "older", year, month }, { step: "waiting", seconds,
 * searched } (`searched` once every older month has been read) or { step: "paused", seconds }.
 */
export async function findChessComGame({
  gameId, players = [], account = "", savedAccount = false, typed = "", daily = false, client, onStatus = () => {}, isCancelled = () => false, sleep = pause, now = () => Date.now(),
}) {
  const named = [...new Set(players.map(normalizeUsername).filter(Boolean))];
  const users = [...new Set([...named, normalizeUsername(account)].filter(Boolean))];
  if (!users.length) throw new FindError("need-player", "Enter the Chess.com name of either player to find this game.");
  const stopIfCancelled = () => { if (isCancelled()) throw new FindError("cancelled", "Cancelled"); };

  onStatus({ step: "looking" });
  const started = now();
  // Months a clean answer was read for, by player. A month that failed is asked for again later.
  const read = new Set();
  // Older months still to read, newest first, once every player's list is known.
  let older = null;
  let old = true;
  // Players with a game this month or last. A named player without one may not exist, which only their list can tell.
  const seen = new Set();
  let failedRounds = 0;

  /** Read one month: { games, found } from a clean answer, or { failure }. */
  const look = async (user, when, options) => {
    stopIfCancelled();
    let games;
    try {
      games = await client.month(user, when.year, when.month, options);
    } catch (failure) {
      return { failure };
    }
    read.add(`${user} ${monthKey(when)}`);
    const game = findIn(games, gameId);
    return { games, found: game && payloadFor(game, players, account, savedAccount) };
  };

  for (let round = 0; ; round++) {
    let failure = null;
    let answered = false;
    for (const user of users) {
      for (const back of [0, 1]) {
        const when = monthAt(now(), back);
        // Last month is final once read, except in the first days of a month: a game can end just before midnight.
        if (back === 1 && read.has(`${user} ${monthKey(when)}`) && new Date(now()).getUTCDate() > 2) continue;
        const result = await look(user, when, { fresh: true });
        if (result.found) return result.found;
        if (result.failure) failure = result.failure;
        else {
          answered = true;
          if (result.games.length) seen.add(user);
          old &&= looksOld(result.games, gameId, daily);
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
      const unseen = named.length > 0 && !(typed ? [normalizeUsername(typed)] : named).some((user) => seen.has(user));
      if (old || unseen || now() - started >= NEW_GAME_WAIT_MS) {
        older ??= { months: [], unknown: [], waiting: users, tries: 0, failed: false };
        if (older.waiting.length && older.tries < 2 * MAX_FAILED_ROUNDS) await listOlder({ older, client, now, stopIfCancelled });
        // A wrong name is reported at once, even when the reader's own archives could still be searched.
        const wrong = normalizeUsername(typed) ? [normalizeUsername(typed)] : named.length ? named : users;
        if (wrong.every((user) => older.unknown.includes(user))) {
          throw new FindError("no-player", `Chess.com has no player called ${wrong.join(" or ")}. Check the name.`);
        }
        if (older.waiting.length === users.length && old && older.tries >= MAX_FAILED_ROUNDS) throw older.failure;
        for (const entry of older.months.splice(0, OLDER_PER_LOOK)) {
          onStatus({ step: "older", year: entry.year, month: entry.month });
          const result = await look(entry.user, entry);
          if (result.found) return result.found;
          if (result.failure?.kind === "rate-limited") throw result.failure;
          // Asked for once more after the others. A month that keeps failing doesn't end the search.
          if (result.failure && !entry.again) older.months.push({ ...entry, again: true });
          else if (result.failure) older.failed = true;
        }
        // More to read: look at the recent months again without waiting.
        if (older.months.length) continue;
      }
    }

    const waited = now() - started;
    if (waited >= WAIT_LIMIT_MS) {
      const unread = users.some((user) => !older?.unknown.includes(user) && [0, 1].some((back) => !read.has(`${user} ${monthKey(monthAt(now(), back))}`)));
      throw new FindError("not-published", older?.failed || older?.waiting.length || unread
        ? "Some of Chess.com's archives couldn't be read, and this game isn't in the others. Try again later, or paste its PGN."
        : `This game isn't in the public games of ${users.join(" or ")}. Enter the name of a player in the game, or paste its PGN.`);
    }
    onStatus({ step: "waiting", seconds: Math.round(waited / 1000), searched: Boolean(older) && !older.waiting.length });
    await sleep(WAIT_STEPS_MS[round] ?? WAIT_REPEAT_MS);
  }
}

/**
 * Add the older months of every player still `waiting` to `older`, interleaved newest first, and note the players
 * Chess.com doesn't know. A list that can't be read is asked for again in the next round.
 */
async function listOlder({ older, client, now, stopIfCancelled }) {
  const recent = [0, 1].map((back) => monthKey(monthAt(now(), back)));
  older.tries++;
  const waiting = [];
  for (const user of older.waiting) {
    stopIfCancelled();
    try {
      const months = await client.archiveMonths(user);
      if (months === null) older.unknown.push(user);
      else older.months.push(...months.filter((when) => !recent.includes(monthKey(when))).map((when) => ({ ...when, user })));
    } catch (error) {
      if (error.kind === "rate-limited") throw error;
      // The other player's archives may still answer.
      older.failure = error;
      waiting.push(user);
    }
  }
  older.waiting = waiting;
  older.months.sort((a, b) => monthKey(b) - monthKey(a));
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
        return { ...payload, accountUsername: request.savedAccount ? null : request.account || null };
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
