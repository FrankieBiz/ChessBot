import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReviewGame } from "../analysis.js";
import { CLASSIFICATIONS } from "../engine.js";
import {
  API_ROOT, ChessComError, avatarUrl, createChessComClient, flaggedMoveText, formatTimeControl, gameIdFromUrl, gameRow,
  initialsFor, isEligibleGame, normalizeUsername, pickFlaggedMove, pruneReviewIndex, resultForPlayer, reviewSummary,
  selectRecentGames, tally, withRecentGame,
} from "../player-games.js";

const OPERA = "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0";

let nextId = 100;
function game({ id = nextId++, end, white = "alice", black = "bob", whiteResult = "win", blackResult = "resigned", rules = "chess", timeClass = "blitz", timeControl = "180+2", pgn = "1. e4 e5 *" } = {}) {
  return {
    url: `https://www.chess.com/game/live/${id}`, uuid: `u-${id}`, pgn, end_time: end, rules, rated: true,
    time_class: timeClass, time_control: timeControl,
    white: { username: white, rating: 1500, result: whiteResult },
    black: { username: black, rating: 1480, result: blackResult },
  };
}

/** A fake fetch serving a player's archive list and monthly archives, recording every URL requested. */
function fakeApi(routes) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const route = routes[url];
    if (typeof route === "function") return route();
    if (route === undefined) return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => route };
  };
  return { fetch, calls };
}

const month = (user, y, m) => `${API_ROOT}${user}/games/${y}/${String(m).padStart(2, "0")}`;
const DAY = 86400;
const DEC_1 = Date.UTC(2026, 11, 1) / 1000;

test("the archive walk reads months newest first and counts a game listed in two months once", async () => {
  // The same game sits in November's and December's archives, as a game finishing at the month boundary can.
  const boundary = game({ id: 777, end: DEC_1 - 30 });
  const dec = [game({ end: DEC_1 + 2 * DAY }), game({ end: DEC_1 + DAY }), boundary];
  const nov = [game({ end: DEC_1 - 5 * DAY }), boundary];
  const { fetch, calls } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [month("alice", 2026, 11), month("alice", 2026, 12)] },
    [month("alice", 2026, 12)]: { games: dec },
    [month("alice", 2026, 11)]: { games: nov },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const result = await client.recentGames("Alice");
  assert.equal(result.status, "ok");
  assert.deepEqual(calls, [`${API_ROOT}alice/games/archives`, month("alice", 2026, 12), month("alice", 2026, 11)]);
  assert.equal(result.games.length, 4);
  assert.equal(result.games.filter((row) => row.id === "777").length, 1);
  assert.deepEqual(result.games.map((row) => row.endTime), [...result.games.map((row) => row.endTime)].sort((a, b) => b - a));
});

test("the list is the latest 20 by finish time, and the walk stops once 20 are in hand", async () => {
  // December holds 15 games, listed oldest first; November 10; October is never needed.
  const dec = Array.from({ length: 15 }, (_, i) => game({ end: DEC_1 + i * 3600 }));
  const nov = Array.from({ length: 10 }, (_, i) => game({ end: DEC_1 - (i + 1) * DAY }));
  const { fetch, calls } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [month("alice", 2026, 10), month("alice", 2026, 11), month("alice", 2026, 12)] },
    [month("alice", 2026, 12)]: { games: dec },
    [month("alice", 2026, 11)]: { games: [...nov].reverse() },
    [month("alice", 2026, 10)]: { games: [game({ end: DEC_1 - 40 * DAY })] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const { games, months } = await client.recentGames("alice");
  assert.equal(games.length, 20);
  assert.equal(months, 2);
  assert.ok(!calls.includes(month("alice", 2026, 10)));
  assert.equal(games[0].endTime, DEC_1 + 14 * 3600);
  // The 20th newest: all 15 December games, then the five newest of November.
  assert.equal(games[19].endTime, DEC_1 - 5 * DAY);

  // The rule on its own: finish time decides, not the order the archive lists games in.
  const shuffled = [game({ end: 30 }), game({ end: 10 }), game({ end: 50 }), game({ end: 20 }), game({ end: 40 })];
  assert.deepEqual(selectRecentGames(shuffled, 3).map((g) => g.end_time), [50, 40, 30]);
});

test("a variant game, an unfinished game and a game without a PGN are left out", () => {
  const standard = game({ end: 100 });
  const chess960 = game({ end: 200, rules: "chess960" });
  const crazyhouse = game({ end: 300, rules: "crazyhouse" });
  const noPgn = { ...game({ end: 400 }), pgn: "" };
  const noEnd = { ...game({}), end_time: undefined };
  assert.equal(isEligibleGame(standard), true);
  for (const excluded of [chess960, crazyhouse, noPgn, noEnd]) assert.equal(isEligibleGame(excluded), false);
  assert.deepEqual(selectRecentGames([standard, chess960, crazyhouse, noPgn, noEnd]), [standard]);
});

test("the result is written from the selected player's side", () => {
  const resigned = game({ white: "alice", black: "Bob", whiteResult: "win", blackResult: "resigned" });
  assert.deepEqual(resultForPlayer(resigned, "alice"), { outcome: "win", text: "Won by resignation" });
  assert.deepEqual(resultForPlayer(resigned, "bob"), { outcome: "loss", text: "Lost by resignation" });
  const flagged = game({ whiteResult: "timeout", blackResult: "win" });
  assert.equal(resultForPlayer(flagged, "alice").text, "Lost on time");
  assert.equal(resultForPlayer(flagged, "BOB").text, "Won on time");
  const mated = game({ whiteResult: "checkmated", blackResult: "win" });
  assert.equal(resultForPlayer(mated, "bob").text, "Won by checkmate");
  assert.equal(resultForPlayer(game({ whiteResult: "repetition", blackResult: "repetition" }), "bob").text, "Drew by repetition");
  assert.equal(resultForPlayer(game({ whiteResult: "agreed", blackResult: "agreed" }), "alice").outcome, "draw");
  assert.deepEqual(resultForPlayer(resigned, "carol"), { outcome: null, text: "" });

  const row = gameRow(resigned, "bob");
  assert.equal(row.color, "b");
  assert.equal(row.opponent.username, "alice");
  assert.equal(row.player.username, "Bob");
  assert.equal(row.payload.pgn, resigned.pgn);
  assert.deepEqual(tally([gameRow(resigned, "alice"), row, gameRow(mated, "bob")]), { win: 2, draw: 0, loss: 1 });
});

test("a flagged move by Black shows Black's move number with an ellipsis", () => {
  const { positions } = parseReviewGame(OPERA);
  const moveReviews = positions.map(() => null);
  const grade = (ply, key, winLoss) => { moveReviews[ply] = { classification: CLASSIFICATIONS[key], winLoss }; };
  // 16...Nxb8 is ply 32; 13...Rxd7 is ply 26; White's 10. Nxb5 is ply 19.
  grade(32, "blunder", 40);
  grade(26, "mistake", 60);
  grade(19, "inaccuracy", 5);
  const summary = reviewSummary({ positions, moveReviews, accuracy: { w: 92.04, b: 61.25 }, depth: 14, reviewedAt: 5 });
  assert.equal(positions[32].move.color, "b");
  assert.deepEqual(summary.flagged.b, { ply: 32, number: 16, color: "b", san: "Nxb8", grade: "blunder", label: "Blunder" });
  assert.equal(flaggedMoveText(summary.flagged.b), "16…Nxb8 · Blunder");
  // An inaccuracy is not flagged, so White's side has nothing to open at.
  assert.equal(summary.flagged.w, null);
  assert.deepEqual(summary.accuracy, { w: 92, b: 61.3 });
  assert.equal(flaggedMoveText({ number: 18, color: "w", san: "Qb6", label: "Mistake" }), "18.Qb6 · Mistake");
});

test("the flagged move is the most serious error, then the biggest loss, then the earliest", () => {
  const moves = [
    { ply: 10, color: "b", grade: "mistake", winLoss: 30 },
    { ply: 12, color: "b", grade: "blunder", winLoss: 25 },
    { ply: 20, color: "b", grade: "blunder", winLoss: 35 },
    { ply: 24, color: "b", grade: "blunder", winLoss: 35 },
    { ply: 9, color: "w", grade: "miss", winLoss: 50 },
  ];
  assert.equal(pickFlaggedMove(moves, "b").ply, 20);
  assert.equal(pickFlaggedMove(moves, "w").ply, 9);
  assert.equal(pickFlaggedMove([], "w"), null);
});

test("HTTP 429 backs off and retries, honouring Retry-After, then gives a rate-limit error", async () => {
  const sleeps = [];
  let served = 0;
  const limited = { ok: false, status: 429, headers: { get: (name) => (name === "retry-after" ? "2" : null) }, json: async () => ({}) };
  const { fetch } = fakeApi({
    [`${API_ROOT}alice`]: () => (served++ < 2 ? limited : { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ username: "alice", avatar: "https://images.chesscomfiles.com/uploads/v1/user/1.png" }) }),
    [`${API_ROOT}bob`]: () => limited,
  });
  const client = createChessComClient({ fetch, sleep: async (ms) => { sleeps.push(ms); } });
  const profile = await client.profile("alice");
  assert.equal(profile.avatar, "https://images.chesscomfiles.com/uploads/v1/user/1.png");
  assert.deepEqual(sleeps, [2000, 2000]);
  await assert.rejects(client.profile("bob"), (error) => error instanceof ChessComError && error.kind === "rate-limited");
});

test("a missing profile is unavailable, a failed request is a network error, and answers are cached", async () => {
  const { fetch, calls } = fakeApi({ [`${API_ROOT}alice/games/archives`]: { archives: [] } });
  const client = createChessComClient({ fetch, sleep: async () => {} });
  assert.deepEqual(await client.recentGames("ghost_player"), { status: "unavailable", games: [] });
  assert.deepEqual(await client.recentGames("alice"), { status: "ok", games: [], months: 0 });
  await client.recentGames("alice");
  assert.equal(calls.filter((url) => url.endsWith("alice/games/archives")).length, 1);
  assert.equal(await client.profile("ghost_player"), null);

  const offline = createChessComClient({ fetch: async () => { throw new TypeError("Failed to fetch"); }, sleep: async () => {} });
  await assert.rejects(offline.recentGames("alice"), (error) => error.kind === "network");
  assert.deepEqual(await createChessComClient({ fetch }).recentGames("not a name!"), { status: "unavailable", games: [] });
});

test("handles, game IDs, photos, initials and time controls", () => {
  assert.equal(normalizeUsername("  Hikaru "), "hikaru");
  assert.equal(normalizeUsername("White"), "white");
  assert.equal(normalizeUsername("a b"), null);
  assert.equal(gameIdFromUrl("https://www.chess.com/game/live/123456?tab=review"), "123456");
  assert.equal(gameIdFromUrl("https://www.chess.com/game/daily/987/"), "987");
  assert.equal(avatarUrl("https://images.chesscomfiles.com/uploads/v1/user/1.png"), "https://images.chesscomfiles.com/uploads/v1/user/1.png");
  assert.equal(avatarUrl("http://images.chesscomfiles.com/a.png"), null);
  assert.equal(avatarUrl("https://evil.example/chesscomfiles.com.png"), null);
  assert.equal(avatarUrl(undefined), null);
  assert.equal(initialsFor("magnus_carlsen"), "MC");
  assert.equal(initialsFor("MagnusCarlsen"), "MC");
  assert.equal(initialsFor("hikaru"), "H");
  assert.equal(formatTimeControl("180+2", "blitz"), "3+2 Blitz");
  assert.equal(formatTimeControl("600", "rapid"), "10 min Rapid");
  assert.equal(formatTimeControl("30", "bullet"), "30 sec Bullet");
  assert.equal(formatTimeControl("1/259200", "daily"), "Daily · 3 days");
  assert.equal(formatTimeControl("90+1", "bullet"), "1.5+1 Bullet");
});

test("the review index keeps the newest summaries", () => {
  const index = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [String(i), { reviewedAt: i }]));
  assert.deepEqual(Object.keys(pruneReviewIndex(index, 2)).sort(), ["3", "4"]);
  assert.equal(Object.keys(pruneReviewIndex(index, 10)).length, 5);
});

test("a month with 150,000 rows is read without overflowing the stack and its valid game still appears", async () => {
  const valid = game({ id: 4242, end: DEC_1 + DAY });
  const { fetch } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [month("alice", 2026, 12)] },
    [month("alice", 2026, 12)]: { games: [...Array(150000).fill(null), valid] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const result = await client.recentGames("alice");
  assert.equal(result.status, "ok");
  assert.deepEqual(result.games.map((row) => row.id), ["4242"]);
});

test("an archive entry on another host or for another player never reaches fetch, while a canonical month still loads", async () => {
  const valid = game({ id: 5151, end: DEC_1 + DAY });
  const { fetch, calls } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [
      "https://example.invalid/pub/player/alice/games/2026/11",
      "http://api.chess.com/pub/player/alice/games/2026/10",
      `${API_ROOT}mallory/games/2026/09`,
      `${API_ROOT}alice/games/2026/08?x=/games/2026/08`,
      "https://API.chess.com/pub/player/Alice/games/2026/12/",
    ] },
    [month("alice", 2026, 12)]: { games: [valid] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const result = await client.recentGames("alice");
  assert.deepEqual(calls, [`${API_ROOT}alice/games/archives`, month("alice", 2026, 12)]);
  assert.deepEqual(result.games.map((row) => row.id), ["5151"]);
});

test("a stalled games request times out as a network error, so the panel offers Try again", { timeout: 3000 }, async () => {
  const limits = [];
  const fetch = (_url, opts = {}) => new Promise((_resolve, reject) => {
    opts.signal?.addEventListener("abort", () => reject(opts.signal.reason));
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, timeout: (ms) => { limits.push(ms); return AbortSignal.timeout(5); } });
  await assert.rejects(client.recentGames("alice"), (error) => error instanceof ChessComError && error.kind === "network");
  assert.ok(limits.length === 1 && limits[0] > 0 && limits[0] <= 15000, `timeout ${limits[0]} ms`);
});

test("every games request carries an abort signal by default", async () => {
  const { fetch: serve } = fakeApi({ [`${API_ROOT}alice/games/archives`]: { archives: [] } });
  const signals = [];
  const fetch = (url, opts = {}) => { signals.push(opts.signal); return serve(url); };
  const client = createChessComClient({ fetch, sleep: async () => {} });
  await client.recentGames("alice");
  assert.ok(signals.length > 0 && signals.every((signal) => signal instanceof AbortSignal));
});

test("an unrecognised result code is reported as unknown, not as a draw", () => {
  const odd = game({ end: DEC_1, whiteResult: "oops", blackResult: "oops" });
  assert.deepEqual(resultForPlayer(odd, "alice"), { outcome: null, text: "Result unknown" });
  assert.equal(resultForPlayer(game({ end: DEC_1, whiteResult: "agreed", blackResult: "agreed" }), "alice").outcome, "draw");
  assert.deepEqual(tally([gameRow(odd, "alice")]), { win: 0, draw: 0, loss: 0 });
});

test("games the player is not in are dropped before the limit, so the player's game still fills the list", async () => {
  const mine = game({ id: 9001, end: DEC_1 + DAY });
  const others = game({ id: 9002, end: DEC_1 + 2 * DAY, white: "carol", black: "bobby" });
  const { fetch } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [month("alice", 2026, 12)] },
    [month("alice", 2026, 12)]: { games: [others, mine] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const result = await client.recentGames("alice", { limit: 1 });
  assert.deepEqual(result.games.map((row) => row.id), ["9001"]);
});

test("an archive list without its archives field is an unreadable answer, not an empty list, and is not cached", async () => {
  let broken = true;
  const valid = game({ id: 7001, end: DEC_1 + DAY });
  const { fetch, calls } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => (broken ? {} : { archives: [month("alice", 2026, 12)] }) }),
    [month("alice", 2026, 12)]: { games: [valid] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  await assert.rejects(client.recentGames("alice"), (error) => error instanceof ChessComError && /couldn't read/.test(error.message));
  broken = false;
  const retry = await client.recentGames("alice");
  assert.deepEqual(retry.games.map((row) => row.id), ["7001"]);
  assert.equal(calls.filter((url) => url.endsWith("/games/archives")).length, 2);
});

test("a past month whose games field is not a list is unreadable and is fetched again on retry", async () => {
  let broken = true;
  const valid = game({ id: 7002, end: Date.UTC(2026, 10, 5) / 1000 });
  const nov = month("alice", 2026, 11);
  const { fetch, calls } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [nov] },
    [nov]: () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => (broken ? { games: {} } : { games: [valid] }) }),
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  await assert.rejects(client.recentGames("alice"), ChessComError);
  broken = false;
  assert.deepEqual((await client.recentGames("alice")).games.map((row) => row.id), ["7002"]);
  assert.equal(calls.filter((url) => url === nov).length, 2);
});

test("a row with a non-text time class keeps the list working and keeps the other rows", async () => {
  const odd = { ...game({ id: 7003, end: DEC_1 + 2 * DAY }), time_class: 12, time_control: { x: 1 } };
  const valid = game({ id: 7004, end: DEC_1 + DAY });
  const { fetch } = fakeApi({
    [`${API_ROOT}alice/games/archives`]: { archives: [month("alice", 2026, 12)] },
    [month("alice", 2026, 12)]: { games: [odd, valid] },
  });
  const client = createChessComClient({ fetch, sleep: async () => {}, now: () => Date.UTC(2026, 11, 10) });
  const result = await client.recentGames("alice");
  assert.deepEqual(result.games.map((row) => row.id), ["7003", "7004"]);
  assert.equal(result.games[0].timeClass, "");
  assert.equal(result.games[0].timeText, "");
});

test("withRecentGame puts a game that loaded first, once, and keeps fifteen", () => {
  const recent = Array.from({ length: 15 }, (_, i) => ({ gameId: String(i + 1) }));
  const next = withRecentGame(recent, { gameId: "99" });
  assert.deepEqual(next.map((g) => g.gameId), ["99", ...recent.slice(0, 14).map((g) => g.gameId)]);
  assert.deepEqual(withRecentGame(next, { gameId: "5" }).map((g) => g.gameId).slice(0, 2), ["5", "99"]);
  assert.equal(withRecentGame(next, { gameId: "5" }).filter((g) => g.gameId === "5").length, 1);
  assert.deepEqual(withRecentGame("junk", { gameId: "1" }).map((g) => g.gameId), ["1"]);
});
