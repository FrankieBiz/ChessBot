// One game is stored once, however it was opened: with the site's button, from a list, or pasted.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyCredit, emptyProgress, PROGRESS_KEY } from "../progress.js";
import { TRAINING_VERSION, claimGameKey, gameKeyFor, loadTraining, movedGame, saveResult, saveReview } from "../training-store.js";
import { openStartupGame } from "../review-start.js";
import { savePracticeReview } from "../review-record.js";
import { parseReviewGame } from "../analysis.js";
import { scoreGame } from "../review-scoring.js";
import { fakeResults } from "./fixtures/batch.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const HISTORY = ["e2e4", "e7e5", "g1f3", "b8c6"];
const MOVES = "1. e4 e5 2. Nf3 Nc6 *";
const LINK = "https://www.chess.com/game/live/123456789";
const HEADERS = { Site: "Chess.com", Link: LINK };
const SITE_KEY = "chesscom:123456789";
const MOVES_KEY = await gameKeyFor({ initialFen: START, history: HISTORY });

class Area {
  constructor(initial = {}) { this.data = structuredClone(initial); }
  async get(keys) {
    if (keys === null) return structuredClone(this.data);
    return structuredClone(Object.fromEntries([].concat(keys).filter((key) => key in this.data).map((key) => [key, this.data[key]])));
  }
  async set(entries) { Object.assign(this.data, structuredClone(entries)); }
  async remove(keys) { for (const key of [].concat(keys)) delete this.data[key]; }
}

const schedule = (extra = {}) => ({
  step: 0, due: "2026-12-31", mastered: false, attempts: 0, lapses: 0, lastResult: null, lastReviewed: null, ...extra,
});
const stored = (gameKey, { plies = [3], depth = 16, color = "w", schedules = {}, pgn = MOVES, game = {} } = {}) => ({
  [`training:game:${gameKey}`]: { gameKey, gameId: "manual-1", pgn, color, depth, accuracyVersion: 2, reviewedAt: 5, ...game },
  ...Object.fromEntries(plies.map((ply) => [`training:card:${gameKey}:${ply}`, {
    id: `${gameKey}:${ply}`, gameKey, ply, createdAt: "2026-12-01", schedule: schedule(schedules[ply]),
  }])),
});
const pasted = { gameId: "manual-2", headers: HEADERS, initialFen: START, history: HISTORY };

test("a pasted PGN with a site link gets the same key as the game opened from the site", async () => {
  assert.equal(await gameKeyFor({ ...pasted }), SITE_KEY);
  assert.equal(await gameKeyFor({ gameId: "123456789", initialFen: START, history: HISTORY }), SITE_KEY);
  assert.equal(await gameKeyFor({ ...pasted, headers: { Site: "https://lichess.org/game/TJxUmbWK" } }), "lichess:TJxUmbWK");
  // The site the game was opened from wins over any tag, and a PGN without a link is known by its moves.
  assert.equal(await gameKeyFor({ ...pasted, gameId: "42424242" }), "chesscom:42424242");
  assert.equal(await gameKeyFor({ ...pasted, headers: { Site: "Chess.com" } }), MOVES_KEY);
});

test("opening a game that was pasted before moves it and its puzzles to the site's key, schedules kept", async () => {
  const area = new Area({ boardTheme: "slate", ...stored(MOVES_KEY, { plies: [1, 3], schedules: { 3: { step: 2, attempts: 4, due: "2027-01-07" } } }) });
  assert.equal(await claimGameKey(area, { gameId: "123456789", initialFen: START, history: HISTORY }), SITE_KEY);
  const { games, puzzles } = await loadTraining(area);
  assert.deepEqual([...games.keys()], [SITE_KEY]);
  assert.deepEqual([...puzzles.keys()].sort(), [`${SITE_KEY}:1`, `${SITE_KEY}:3`]);
  assert.equal(puzzles.get(`${SITE_KEY}:3`).gameKey, SITE_KEY);
  assert.deepEqual(puzzles.get(`${SITE_KEY}:3`).schedule, schedule({ step: 2, attempts: 4, due: "2027-01-07" }));
  assert.equal(area.data.boardTheme, "slate");
  // The save that follows finds the moved game and keeps its schedules as for any other re-review.
  await saveReview(area, { game: { ...games.get(SITE_KEY), depth: 18 }, puzzles: [{ ...puzzles.get(`${SITE_KEY}:3`), schedule: schedule() }], removedIds: [`${SITE_KEY}:1`] });
  const after = await loadTraining(area);
  assert.equal(after.games.size, 1);
  assert.deepEqual([...after.puzzles.values()].map((puzzle) => puzzle.schedule.step), [2]);
});

test("a game already stored twice becomes one, with the deeper review and the most practised schedule", async () => {
  const area = new Area({
    ...stored(SITE_KEY, { plies: [1, 3, 5], depth: 14, schedules: { 1: { step: 3, attempts: 5 }, 5: { step: 4, attempts: 6 } } }),
    ...stored(MOVES_KEY, { plies: [1, 3], depth: 18, schedules: { 1: { step: 1, attempts: 2 }, 3: { step: 1, attempts: 1 } } }),
  });
  assert.equal(await claimGameKey(area, pasted), SITE_KEY);
  const { games, puzzles } = await loadTraining(area);
  assert.deepEqual([...games.keys()], [SITE_KEY]);
  assert.equal(games.get(SITE_KEY).depth, 18);
  assert.deepEqual([...puzzles.values()].map(({ ply, schedule: { step } }) => [ply, step]).sort(), [[1, 3], [3, 1], [5, 4]]);
});

test("an edited PGN that kept its site link never replaces the real game", async () => {
  const area = new Area(stored(SITE_KEY));
  const edited = { ...pasted, history: ["d2d4", "d7d5"] };
  const key = await claimGameKey(area, edited);
  assert.match(key, /^pgn:/);
  assert.deepEqual(area.data, stored(SITE_KEY));
  // The site's own copy is the authority when the game is opened from the site.
  assert.equal(await claimGameKey(area, { ...edited, gameId: "123456789" }), SITE_KEY);
});

test("a move that fails leaves everything as it was, under the earlier key", async () => {
  const before = { ...stored(MOVES_KEY, { plies: [1, 3] }) };
  for (const step of ["set", "remove"]) {
    const area = new Area(before);
    const original = area[step].bind(area);
    let failed = false;
    area[step] = async (value) => {
      if (failed) return original(value);
      failed = true;
      // Web Storage writes key by key, so a failure can land part-way.
      if (step === "set") await original(Object.fromEntries(Object.entries(value).slice(0, 1)));
      else await original([].concat(value).slice(0, 1));
      throw new Error("QuotaExceededError");
    };
    assert.equal(await claimGameKey(area, pasted), MOVES_KEY, step);
    assert.deepEqual(area.data, before, step);
  }
});

test("nothing is moved for a plain PGN, a first review, or data from a newer version", async () => {
  const plain = new Area(stored(MOVES_KEY));
  assert.equal(await claimGameKey(plain, { ...pasted, headers: {} }), MOVES_KEY);
  assert.deepEqual(plain.data, stored(MOVES_KEY));
  assert.equal(await claimGameKey(new Area(), pasted), SITE_KEY);
  const newer = new Area({ "training:version": TRAINING_VERSION + 1, ...stored(MOVES_KEY) });
  const untouched = structuredClone(newer.data);
  await claimGameKey(newer, pasted);
  assert.deepEqual(newer.data, untouched);
});

test("credit still waiting on a card is settled before two cards become one", async () => {
  const progress = applyCredit(emptyProgress(), { today: "2026-12-01", earns: true, token: "first" }).progress;
  const both = {
    ...stored(SITE_KEY, { schedules: { 3: { attempts: 9 } } }), ...stored(MOVES_KEY), [PROGRESS_KEY]: progress,
  };
  both[`training:card:${MOVES_KEY}:3`].practiceWrite = {
    token: "second", day: "2026-12-02", earns: true, kind: null, rate: null, writesProgress: true, priorRev: progress.rev,
  };
  const area = new Area(both);
  await claimGameKey(area, pasted);
  assert.equal(area.data[PROGRESS_KEY].solves, 2);
  assert.ok(area.data[PROGRESS_KEY].receipts.includes("second"));
});

test("pasting a game opened from the site before keeps what the site said about it", async () => {
  const site = { gameId: "123456789", timeClass: "blitz", timeControl: "180+2", endTime: 1_790_000_000, chesscomAccuracy: { white: 80, black: 70 }, date: "2026-09-21" };
  const area = new Area(stored(SITE_KEY, { game: site }));
  await saveReview(area, {
    game: { gameKey: SITE_KEY, gameId: "manual-2", pgn: MOVES, color: "w", depth: 18, timeClass: "Custom PGN", timeControl: null, endTime: null, chesscomAccuracy: null, date: "2026-12-30" },
    puzzles: [],
  });
  const saved = (await loadTraining(area)).games.get(SITE_KEY);
  assert.equal(saved.depth, 18);
  for (const [name, value] of Object.entries(site)) assert.deepEqual(saved[name], value, name);
});

test("a deeper paste merged over the site's review keeps what the site said", async () => {
  const site = { gameId: "123456789", timeClass: "blitz", timeControl: "180+2", endTime: 1796000000, chesscomAccuracy: { white: 90, black: 80 }, date: "2026-12-01" };
  const area = new Area({
    ...stored(SITE_KEY, { depth: 16, game: site }),
    ...stored(MOVES_KEY, { depth: 20, game: { timeClass: "Custom PGN", timeControl: null, endTime: null, chesscomAccuracy: null, date: "2026-12-05" } }),
  });
  await claimGameKey(area, { gameId: "123456789", initialFen: START, history: HISTORY });
  const game = (await loadTraining(area)).games.get(SITE_KEY);
  assert.equal(game.depth, 20);
  for (const [name, value] of Object.entries(site)) assert.deepEqual(game[name], value, name);
});

test("a link and an open puzzle from before a game moved still find it", async () => {
  const area = new Area(stored(MOVES_KEY, { plies: [3] }));
  const card = area.data[`training:card:${MOVES_KEY}:3`];
  await claimGameKey(area, pasted);
  const { games, puzzles } = await loadTraining(area);
  // The save that follows the move replaces the record and keeps the trace.
  await saveReview(area, { game: { ...games.get(SITE_KEY), movedFrom: undefined, depth: 18 }, puzzles: [puzzles.get(`${SITE_KEY}:3`)], removedIds: [] });

  const opened = [];
  const open = (key) => openStartupGame({ params: new URLSearchParams({ game: key }), area, loadTraining, load: (payload) => { opened.push(payload.pgn); return { ok: true }; } });
  assert.deepEqual(await open(MOVES_KEY), { status: "loaded", source: "practice" });
  assert.deepEqual(opened, [MOVES]);
  assert.equal((await open("pgn:0000000000000000")).missingGame, true);
  assert.equal(movedGame(games.values(), "chesscom:1"), null);

  const after = schedule({ step: 1, attempts: 1, due: "2027-01-03", lastResult: "pass", lastReviewed: "2026-12-31" });
  const saved = await saveResult(area, { id: card.id, before: card.schedule, after, today: "2026-12-31", outcome: "pass", token: "t1" });
  assert.equal(saved.status, "saved");
  assert.deepEqual(area.data[`training:card:${SITE_KEY}:3`].schedule, after);
  assert.equal(`training:card:${MOVES_KEY}:3` in area.data, false);
  assert.equal((await saveResult(area, { id: `${MOVES_KEY}:9`, before: card.schedule, after, today: "2026-12-31", outcome: "pass", token: "t2" })).status, "removed");
});

test("a pasted game that moved to its site's key is never saved a second time", async () => {
  const { positions, headers } = parseReviewGame(MOVES);
  const save = (area, depth, meta, tags = headers) => {
    const { comparisons, roots } = fakeResults(positions, { errors: [3], depth });
    const moveReviews = scoreGame({ positions, bookMoves: [], comparisons, initialRoots: roots });
    return savePracticeReview({
      area, review: { positions, evals: roots, initialRoots: roots, moveReviews }, headers: tags, playedColor: "w", depth, today: "2026-12-31",
      meta: { gameId: "manual-1", pgn: MOVES, white: { username: "Me" }, black: { username: "Rival" }, ...meta },
    });
  };
  const only = async (area) => {
    const { games, puzzles } = await loadTraining(area);
    return [[...games.keys()], [...puzzles.keys()], [...puzzles.values()].map(({ schedule: { attempts } }) => attempts)];
  };
  // Pasted at depth 16 and practised once, then reviewed from the site: shallower, as in the queue, or as deep.
  for (const siteDepth of [12, 16]) {
    const area = new Area();
    await save(area, 16, {});
    const id = `training:card:${MOVES_KEY}:3`;
    area.data[id].schedule = schedule({ step: 1, attempts: 1, due: "2027-01-03" });
    assert.equal(await save(area, siteDepth, { gameId: "123456789" }), siteDepth === 12 ? "kept" : "saved");
    const expected = [[SITE_KEY], [`${SITE_KEY}:3`], [1]];
    assert.deepEqual(await only(area), expected);
    // Through the old Practice link, the current one, and by pasting it again.
    for (const key of [MOVES_KEY, SITE_KEY]) {
      let payload;
      await openStartupGame({ params: new URLSearchParams({ game: key }), area, loadTraining, load: (game) => { payload = game; return { ok: true }; } });
      await save(area, 16, payload);
      assert.deepEqual(await only(area), expected);
    }
    await save(area, 18, { gameId: "manual-7" });
    assert.deepEqual(await only(area), expected);
  }
});
