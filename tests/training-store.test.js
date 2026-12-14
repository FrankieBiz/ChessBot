import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  MAX_GAMES, TRAINING_VERSION, TrainingTooLargeError, TrainingVersionError, gameKeyFor, loadTraining, pruneGames, savePuzzle, saveResult,
  saveReview, saveSettings, webStorageArea, UNREADABLE,
} from "../training-store.js";
import { OUTCOMES, applyResult } from "../deck.js";
import { MAX_RECEIPTS, PROGRESS_KEY, analysisFingerprint, attemptStep, emptyProgress, newAttempt, qualifies } from "../progress.js";

class MemoryArea {
  constructor(initial = {}) {
    this.data = structuredClone(initial);
  }

  async get(keys) {
    if (keys === null) return structuredClone(this.data);
    const list = [].concat(keys).filter((key) => key in this.data);
    return structuredClone(Object.fromEntries(list.map((key) => [key, this.data[key]])));
  }

  async set(entries) {
    Object.assign(this.data, structuredClone(entries));
  }

  async remove(keys) {
    for (const key of [].concat(keys)) delete this.data[key];
  }
}

const gameRecord = (gameKey, reviewedAt) => ({ gameKey, reviewedAt, pgn: "1. e4 *" });
const savedPuzzle = (id, gameKey, mastered = false) => ({
  id, gameKey, schedule: { step: 0, due: mastered ? null : "2026-11-25", mastered },
});

test("a reviewed game and each of its puzzles are stored under their own keys", async () => {
  const area = new MemoryArea({ boardTheme: "slate" });
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1"), savedPuzzle("g1:9", "g1")] });
  assert.deepEqual(Object.keys(area.data).sort(), [
    "boardTheme", "training:card:g1:5", "training:card:g1:9", "training:game:g1", "training:version",
  ]);
  const data = await loadTraining(area);
  assert.equal(data.version, TRAINING_VERSION);
  assert.equal(data.writable, true);
  assert.deepEqual([...data.games.keys()], ["g1"]);
  assert.deepEqual([...data.puzzles.keys()].sort(), ["g1:5", "g1:9"]);
  assert.deepEqual(data.settings, {});
});

test("saving a game again deletes puzzles that no longer qualify", async () => {
  const area = new MemoryArea();
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1"), savedPuzzle("g1:9", "g1")] });
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1")], removedIds: ["g1:9"] });
  assert.deepEqual([...(await loadTraining(area)).puzzles.keys()], ["g1:5"]);
});

test("two pages saving different puzzles from stale copies keep both changes", async () => {
  const area = new MemoryArea();
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1"), savedPuzzle("g1:9", "g1")] });
  const reviewTab = await loadTraining(area);
  const practiceTab = await loadTraining(area);
  await savePuzzle(area, { ...practiceTab.puzzles.get("g1:5"), schedule: { step: 1, due: "2026-11-28", mastered: false } });
  await savePuzzle(area, { ...reviewTab.puzzles.get("g1:9"), schedule: { step: 2, due: "2026-12-01", mastered: false } });
  const { puzzles } = await loadTraining(area);
  assert.equal(puzzles.get("g1:5").schedule.step, 1);
  assert.equal(puzzles.get("g1:9").schedule.step, 2);
});

test("data written by a newer version is read-only", async () => {
  const area = new MemoryArea({ "training:version": TRAINING_VERSION + 1 });
  assert.equal((await loadTraining(area)).writable, false);
  await assert.rejects(saveReview(area, { game: gameRecord("g1", 1), puzzles: [] }), TrainingVersionError);
  await assert.rejects(savePuzzle(area, savedPuzzle("g1:5", "g1")), TrainingVersionError);
  assert.deepEqual(Object.keys(area.data), ["training:version"]);
});

test("pruning drops the oldest games and their mastered puzzles but keeps unmastered ones", async () => {
  const area = new MemoryArea({
    "training:game:old": gameRecord("old", 1),
    "training:game:mid": gameRecord("mid", 2),
    "training:game:new": gameRecord("new", 3),
    "training:card:old:5": savedPuzzle("old:5", "old", true),
    "training:card:old:9": savedPuzzle("old:9", "old", false),
    "training:card:mid:5": savedPuzzle("mid:5", "mid", true),
  });
  assert.deepEqual(await pruneGames(area, 2), ["old"]);
  const { games, puzzles } = await loadTraining(area);
  assert.deepEqual([...games.keys()].sort(), ["mid", "new"]);
  assert.deepEqual([...puzzles.keys()].sort(), ["mid:5", "old:9"]);
});

test(`saving a review keeps at most ${MAX_GAMES} games`, async () => {
  const entries = {};
  for (let i = 0; i < MAX_GAMES; i++) entries[`training:game:g${i}`] = gameRecord(`g${i}`, i + 1);
  const area = new MemoryArea(entries);
  await saveReview(area, { game: gameRecord("latest", MAX_GAMES + 1), puzzles: [] });
  const { games } = await loadTraining(area);
  assert.equal(games.size, MAX_GAMES);
  assert.equal(games.has("g0"), false);
  assert.equal(games.has("latest"), true);
});

test("a game is identified by its Chess.com ID or by a fingerprint of its moves", async () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  assert.equal(await gameKeyFor({ gameId: "123456789", initialFen: start, history: ["e2e4"] }), "chesscom:123456789");
  const pasted = await gameKeyFor({ gameId: "manual-1", initialFen: start, history: ["e2e4", "e7e5"] });
  assert.match(pasted, /^pgn:[0-9a-f]{16}$/);
  assert.equal(await gameKeyFor({ gameId: "manual-2", initialFen: start, history: ["e2e4", "e7e5"] }), pasted);
  assert.notEqual(await gameKeyFor({ gameId: null, initialFen: start, history: ["d2d4", "e7e5"] }), pasted);
});

test("settings are saved under their own key", async () => {
  const area = new MemoryArea();
  await saveSettings(area, { dailyCap: 30 });
  assert.deepEqual((await loadTraining(area)).settings, { dailyCap: 30 });
});

test("pages opened outside the extension keep the same data in Web Storage", async () => {
  const backing = new Map([["unrelated", "not json"]]);
  const storage = {
    get length() { return backing.size; },
    key: (index) => [...backing.keys()][index] ?? null,
    getItem: (key) => backing.get(key) ?? null,
    setItem: (key, value) => backing.set(key, String(value)),
    removeItem: (key) => backing.delete(key),
  };
  const area = webStorageArea(storage);
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1")] });
  const data = await loadTraining(area);
  assert.equal(data.games.get("g1").pgn, "1. e4 *");
  assert.deepEqual([...data.puzzles.keys()], ["g1:5"]);
  assert.deepEqual(await area.get("training:version"), { "training:version": TRAINING_VERSION });
  await area.remove("training:card:g1:5");
  assert.equal(backing.has("training:card:g1:5"), false);
});

test("a mastered puzzle whose game was pruned earlier is removed on a later prune", async () => {
  const area = new MemoryArea({
    "training:game:old": gameRecord("old", 1),
    "training:game:mid": gameRecord("mid", 2),
    "training:card:old:9": savedPuzzle("old:9", "old", false),
  });
  assert.deepEqual(await pruneGames(area, 1), ["old"]);
  assert.equal("training:card:old:9" in area.data, true);
  area.data["training:card:old:9"] = savedPuzzle("old:9", "old", true);
  assert.deepEqual(await pruneGames(area, 1), []);
  assert.equal("training:card:old:9" in area.data, false);
});

test("unmastered orphans above the cap are removed oldest first", async () => {
  const orphan = (id, createdAt) => ({ ...savedPuzzle(id, "gone", false), createdAt });
  const area = new MemoryArea({
    "training:card:gone:1": orphan("gone:1", "2026-01-01"),
    "training:card:gone:2": orphan("gone:2", "2026-01-02"),
    "training:card:gone:3": orphan("gone:3", "2026-01-03"),
  });
  await pruneGames(area, 5, 2);
  assert.deepEqual(Object.keys(area.data).sort(), ["training:card:gone:2", "training:card:gone:3"]);
});

test("re-saving an existing game at exactly the game limit drops nothing", async () => {
  const entries = {};
  for (let i = 0; i < MAX_GAMES; i++) entries[`training:game:g${i}`] = gameRecord(`g${i}`, i + 1);
  const area = new MemoryArea(entries);
  await saveReview(area, { game: gameRecord("g0", 1), puzzles: [] });
  assert.equal((await loadTraining(area)).games.size, MAX_GAMES);
  assert.equal("training:game:g0" in area.data, true);
});

test("a game without reviewedAt is treated as the oldest", async () => {
  const area = new MemoryArea({
    "training:game:a": gameRecord("a", 5),
    "training:game:b": { gameKey: "b", pgn: "1. e4 *" },
    "training:game:c": gameRecord("c", 1),
  });
  assert.deepEqual(await pruneGames(area, 2), ["b"]);
});

test("malformed records are skipped while valid ones still load", async () => {
  const area = new MemoryArea({
    "training:card:x": null,
    "training:game:y": "text",
    "training:card:z": { id: "z" },
    "training:game:ok": gameRecord("ok", 1),
    "training:card:ok:1": savedPuzzle("ok:1", "ok"),
  });
  const { games, puzzles } = await loadTraining(area);
  assert.deepEqual([...games.keys()], ["ok"]);
  assert.deepEqual([...puzzles.keys()], ["ok:1"]);
});

test("savePuzzle returns false and writes nothing for a removed puzzle, true for an existing one", async () => {
  const area = new MemoryArea();
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1")] });
  assert.equal(await savePuzzle(area, savedPuzzle("g1:9", "g1")), false);
  assert.equal("training:card:g1:9" in area.data, false);
  assert.equal(await savePuzzle(area, savedPuzzle("g1:5", "g1", true)), true);
  assert.equal(area.data["training:card:g1:5"].schedule.mastered, true);
});

test("a non-numeric version is read-only everywhere", async () => {
  const area = new MemoryArea({ "training:version": "v2" });
  assert.equal((await loadTraining(area)).writable, false);
  await assert.rejects(savePuzzle(area, savedPuzzle("g1:5", "g1")), TrainingVersionError);
  await assert.rejects(saveSettings(area, { dailyCap: 1 }), TrainingVersionError);
});

test("saveReview still resolves when the best-effort prune fails (the full scan throws)", async () => {
  class PruneFailsArea extends MemoryArea {
    async get(keys) {
      if (keys === null) throw new Error("scan failed");
      return super.get(keys);
    }
  }
  const area = new PruneFailsArea();
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [savedPuzzle("g1:5", "g1")] });
  assert.equal("training:game:g1" in area.data, true);
});

test("saving a practiced puzzle keeps a newer re-review's analysis", async () => {
  const area = new MemoryArea();
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [{ ...savedPuzzle("g1:5", "g1"), grade: "blunder" }] });
  const schedule = { step: 1, due: "2026-11-28", mastered: false };
  assert.equal(await savePuzzle(area, { ...savedPuzzle("g1:5", "g1"), grade: "mistake", schedule }), true);
  const stored = (await loadTraining(area)).puzzles.get("g1:5");
  assert.equal(stored.grade, "blunder");
  assert.deepEqual(stored.schedule, schedule);
});

test("pruning keeps practice data under the byte budget: orphans go first, then the oldest games", async () => {
  const orphan = (id, createdAt) => ({ ...savedPuzzle(id, "gone"), createdAt });
  const data = {
    "training:game:g1": gameRecord("g1", 1),
    "training:game:g2": gameRecord("g2", 2),
    "training:card:g1:1": savedPuzzle("g1:1", "g1"),
    "training:card:g2:1": savedPuzzle("g2:1", "g2"),
    "training:card:o1": orphan("o1", "2026-01-01"),
    "training:card:o2": orphan("o2", "2026-01-02"),
  };
  const size = (key) => key.length + JSON.stringify(data[key]).length;
  const total = Object.keys(data).reduce((sum, key) => sum + size(key), 0);
  const remaining = async (byteLimit) => {
    const area = new MemoryArea(data);
    const dropped = await pruneGames(area, 300, 500, byteLimit);
    return { dropped, keys: Object.keys(area.data).sort() };
  };
  assert.deepEqual((await remaining(total)).keys, Object.keys(data).sort());
  const oneOrphan = await remaining(total - size("training:card:o1"));
  assert.deepEqual(oneOrphan.keys, ["training:card:g1:1", "training:card:g2:1", "training:card:o2", "training:game:g1", "training:game:g2"]);
  assert.deepEqual(oneOrphan.dropped, []);
  const noOrphans = await remaining(total - size("training:card:o1") - size("training:card:o2"));
  assert.deepEqual(noOrphans.keys, ["training:card:g1:1", "training:card:g2:1", "training:game:g1", "training:game:g2"]);
  const oldestGame = await remaining(total - size("training:card:o1") - size("training:card:o2") - 1);
  assert.deepEqual(oldestGame.dropped, ["g1"]);
  assert.deepEqual(oldestGame.keys, ["training:card:g2:1", "training:game:g2"]);
  assert.deepEqual((await remaining(0)).keys, []);
});

test("a full storage area makes room and retries the save", async () => {
  const bytes = (data) => Object.entries(data).reduce((sum, [key, value]) => sum + key.length + JSON.stringify(value).length, 0);
  class QuotaArea extends MemoryArea {
    constructor(initial, quota) {
      super(initial);
      this.quota = quota;
    }

    async set(entries) {
      if (bytes({ ...this.data, ...entries }) > this.quota) throw new Error("QUOTA_BYTES quota exceeded");
      await super.set(entries);
    }
  }
  const initial = {};
  for (let index = 1; index <= 5; index += 1) initial[`training:game:old${index}`] = gameRecord(`old${index}`, index);
  const fresh = gameRecord("fresh", 100);
  const incoming = { "training:version": TRAINING_VERSION, "training:game:fresh": fresh };
  const area = new QuotaArea(initial, bytes(initial) + bytes(incoming) - 1);
  await saveReview(area, { game: fresh, puzzles: [] });
  assert.equal("training:game:fresh" in area.data, true);
  assert.equal("training:game:old1" in area.data, false);
  assert.equal("training:game:old5" in area.data, true);
});

test("a second failure still rejects", async () => {
  class FullArea extends MemoryArea {
    async set() {
      throw new Error("QUOTA_BYTES quota exceeded");
    }
  }
  await assert.rejects(saveReview(new FullArea(), { game: gameRecord("g1", 1), puzzles: [] }), /quota/);
});

test("a save failure that isn't a full quota rejects at once without pruning", async () => {
  class BrokenArea extends MemoryArea {
    async set() {
      throw new Error("IO error");
    }
  }
  const area = new BrokenArea({ "training:game:old": gameRecord("old", 1) });
  await assert.rejects(saveReview(area, { game: gameRecord("g1", 2), puzzles: [] }), /IO error/);
  assert.equal("training:game:old" in area.data, true);
});

/* Practice results and progress */

const TODAY = "2026-12-12";
const dueCard = (id, gameKey = "g1", extra = {}) => ({
  id, gameKey, grade: "mistake", fen: "8/8/8/8/8/8/8/K6k w - - 0 1", opponent: "Rival",
  best: { uci: "a1a2", pv: ["a1a2"] }, root: { lines: [{ pv: ["a1a2"], eval: { type: "cp", value: 40 } }] },
  schedule: { step: 1, due: TODAY, mastered: false, attempts: 1, lapses: 0, lastResult: "pass", lastReviewed: "2026-12-09" },
  ...extra,
});
const legacyStore = () => ({
  "training:version": TRAINING_VERSION,
  "training:game:g1": gameRecord("g1", 1),
  "training:card:g1:5": dueCard("g1:5"),
  "training:card:g1:9": dueCard("g1:9"),
  "training:card:g1:12": dueCard("g1:12", "g1", { schedule: { ...dueCard("x").schedule, due: "2026-12-15", lastReviewed: TODAY } }),
  "practice:settings": { dailyCap: 20 },
  boardTheme: "walnut",
});
let tokens = 0;
/** The arguments saveResult takes for one result on a stored card, as the page judged it. */
const resultFor = (card, outcome, credit = outcome === OUTCOMES.pass ? { kind: null } : null) => ({
  id: card.id, before: card.schedule, after: applyResult(card, outcome, TODAY).schedule, today: TODAY, outcome, credit,
  fingerprint: analysisFingerprint(card), token: `t-${++tokens}`,
});
const solved = (extra = {}) => ({ ...emptyProgress(), solves: 1, days: 1, lastDay: TODAY, ...extra });

/** A Web Storage stand-in whose setItem can be made to fail for chosen keys. */
function failingStorage(initial = {}) {
  const backing = new Map(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  const failures = new Map();
  return {
    backing, failures,
    get length() { return backing.size; },
    key: (index) => [...backing.keys()][index] ?? null,
    getItem: (key) => backing.get(key) ?? null,
    setItem(key, value) {
      const left = failures.get(key) ?? 0;
      if (left > 0) {
        failures.set(key, left - 1);
        throw new Error("QuotaExceededError");
      }
      backing.set(key, String(value));
    },
    removeItem: (key) => backing.delete(key),
  };
}

test("a legacy store loads with empty progress and today's reviews, and loading twice changes nothing", async () => {
  const area = new MemoryArea(legacyStore());
  const before = structuredClone(area.data);
  const first = await loadTraining(area);
  const second = await loadTraining(area);
  assert.deepEqual(first.progress, { status: "absent", progress: emptyProgress() });
  assert.deepEqual(second.progress, first.progress);
  assert.deepEqual(area.data, before);
  assert.equal([...first.puzzles.values()].filter((card) => card.schedule.lastReviewed === TODAY).length, 1);
});

test("a first-try pass on a due card saves the schedule and the progress in one write, card first", async () => {
  const area = new MemoryArea(legacyStore());
  const untouched = structuredClone(area.data);
  const writes = [];
  const set = area.set.bind(area);
  area.set = async (entries) => {
    writes.push(Object.keys(entries));
    await set(entries);
  };
  const card = area.data["training:card:g1:5"];
  const args = resultFor(card, OUTCOMES.pass, { kind: "fork" });
  const saved = await saveResult(area, args);
  assert.equal(saved.status, "saved");
  assert.deepEqual(saved.award, { xp: 10, bonus: 0, newDay: true, kind: "fork", firstFind: true, level: 1, levelUp: false });
  assert.deepEqual(writes, [["training:card:g1:5", PROGRESS_KEY]]);
  assert.deepEqual(area.data[PROGRESS_KEY], solved({ finds: { fork: 1 }, rev: 1, receipts: [args.token] }));
  assert.deepEqual(area.data["training:card:g1:5"].practiceWrite.award, saved.award);
  assert.equal(area.data["training:card:g1:5"].practiceWrite.priorRev, 0);
  assert.equal(area.data["training:card:g1:5"].schedule.step, 2);
  assert.equal(area.data["training:card:g1:5"].practiceWrite.token, args.token);
  for (const key of ["training:game:g1", "training:card:g1:9", "training:card:g1:12", "practice:settings", "boardTheme", "training:version"]) {
    assert.deepEqual(area.data[key], untouched[key], key);
  }
});

test("a fail saves the schedule and never touches progress", async () => {
  const area = new MemoryArea({ ...legacyStore(), [PROGRESS_KEY]: { v: 1, solves: 4, days: 2, lastDay: "2026-12-10", finds: {} } });
  const saved = await saveResult(area, resultFor(area.data["training:card:g1:5"], OUTCOMES.fail));
  assert.equal(saved.status, "saved");
  assert.equal(saved.award, null);
  assert.deepEqual(area.data[PROGRESS_KEY], { v: 1, solves: 4, days: 2, lastDay: "2026-12-10", finds: {} });
  assert.equal(area.data["training:card:g1:5"].schedule.lapses, 1);
});

test("the same result sent again, or a result another tab overtook, is never applied twice", async () => {
  const area = new MemoryArea(legacyStore());
  const card = area.data["training:card:g1:5"];
  const args = resultFor(card, OUTCOMES.pass);
  assert.equal((await saveResult(area, args)).status, "saved");
  // The same submission again: its own write is already there.
  const again = await saveResult(area, args);
  assert.deepEqual([again.status, again.replayed, again.award?.xp], ["saved", true, 10]);
  // Another tab judged the same card from the old schedule and failed it.
  const other = await saveResult(area, resultFor(card, OUTCOMES.fail));
  assert.deepEqual([other.status, other.award], ["stale", null]);
  assert.equal(area.data["training:card:g1:5"].schedule.step, 2);
  assert.equal(area.data[PROGRESS_KEY].solves, 1);
});

test("two tabs saving the same card award it once, the second is a duplicate, and different cards both count", async () => {
  const area = new MemoryArea(legacyStore());
  const five = area.data["training:card:g1:5"];
  const nine = area.data["training:card:g1:9"];
  const results = await Promise.all([
    saveResult(area, resultFor(five, OUTCOMES.pass)),
    saveResult(area, resultFor(five, OUTCOMES.pass)),
    saveResult(area, resultFor(nine, OUTCOMES.pass)),
  ]);
  assert.deepEqual(results.map((result) => result.status), ["saved", "duplicate", "saved"]);
  assert.equal(area.data[PROGRESS_KEY].solves, 2);
  assert.equal(area.data[PROGRESS_KEY].days, 1);
});

test("a removed card saves nothing and earns nothing", async () => {
  const area = new MemoryArea(legacyStore());
  const card = dueCard("g1:30");
  const saved = await saveResult(area, resultFor(card, OUTCOMES.pass));
  assert.deepEqual([saved.status, saved.award], ["removed", null]);
  assert.equal("training:card:g1:30" in area.data, false);
  assert.equal(PROGRESS_KEY in area.data, false);
});

test("early practice and practice past the saved daily limit save their schedule without credit", async () => {
  const area = new MemoryArea({ ...legacyStore(), "practice:settings": { dailyCap: 1 } });
  const early = { ...area.data["training:card:g1:12"] };
  const earlySaved = await saveResult(area, { ...resultFor(early, OUTCOMES.pass), credit: { kind: "fork" } });
  assert.deepEqual([earlySaved.status, earlySaved.award], ["saved", null]);
  // One review today already; the saved limit of 1 leaves no room.
  const capped = await saveResult(area, resultFor(area.data["training:card:g1:5"], OUTCOMES.pass));
  assert.deepEqual([capped.status, capped.award, capped.cap], ["saved", null, 1]);
  assert.equal(area.data["training:card:g1:5"].schedule.step, 2);
  assert.equal(PROGRESS_KEY in area.data, false);
});

test("a lower limit saved by another tab between loading and judging is honoured", async () => {
  const area = new MemoryArea(legacyStore());
  // This tab loaded with a limit of 20 and one review already today.
  const loaded = await loadTraining(area);
  assert.equal(loaded.settings.dailyCap, 20);
  // Another tab lowers the limit to 1 before this tab's move is judged.
  await saveSettings(area, { dailyCap: 1 });
  const saved = await saveResult(area, resultFor(loaded.puzzles.get("g1:5"), OUTCOMES.pass, { kind: "fork" }));
  assert.deepEqual([saved.status, saved.award, saved.cap], ["saved", null, 1]);
  assert.equal(PROGRESS_KEY in area.data, false);
});

test("an out-of-range saved limit falls back to the default limit", async () => {
  for (const dailyCap of [0, 201, 2.5, "20", null]) {
    const area = new MemoryArea({ ...legacyStore(), "practice:settings": { dailyCap } });
    const saved = await saveResult(area, resultFor(area.data["training:card:g1:5"], OUTCOMES.pass));
    assert.deepEqual([saved.cap, saved.award?.xp], [20, 10], String(dailyCap));
  }
});

test("a re-review preserves a confirmed retry's award without crediting a stale attempt", async () => {
  const area = new MemoryArea(legacyStore());
  const key = "training:card:g1:5";
  const judged = area.data[key];
  const args = { ...resultFor(judged, OUTCOMES.pass, { kind: "fork" }), puzzleRating: 1200 };
  const original = await saveResult(area, args);
  const revised = { ...judged, best: { uci: "a1b1", pv: ["a1b1"] } };
  await saveReview(area, { game: gameRecord("g1", 2), puzzles: [revised] });
  const snapshot = structuredClone(area.data);
  const retry = await saveResult(area, args);
  assert.deepEqual([retry.status, retry.replayed, retry.award, retry.rating], ["saved", true, original.award, original.rating]);
  assert.deepEqual(retry.card.best, revised.best);
  for (const change of [{ token: "other" }, { after: args.before }]) {
    const stale = await saveResult(area, { ...args, ...change });
    assert.deepEqual([stale.status, stale.award, stale.rating], ["revised", null, null]);
  }
  assert.deepEqual(area.data, snapshot);
});

test("a re-review that changed the analysis since judging stops the save; other metadata changes don't", async () => {
  const area = new MemoryArea(legacyStore());
  const judged = structuredClone(area.data["training:card:g1:5"]);
  const args = resultFor(judged, OUTCOMES.pass, { kind: "fork" });
  // Another tab re-reviews the game: a new best move and evaluations for the same puzzle.
  await saveReview(area, { game: gameRecord("g1", 2), puzzles: [{
    ...judged, best: { uci: "a1b1", pv: ["a1b1"] }, root: { lines: [{ pv: ["a1b1"], eval: { type: "cp", value: 900 } }] },
  }] });
  const revised = await saveResult(area, args);
  assert.deepEqual([revised.status, revised.award], ["revised", null]);
  assert.equal(area.data["training:card:g1:5"].schedule.step, 1);
  assert.equal(PROGRESS_KEY in area.data, false);
  // A re-review that only renames the opponent keeps the judgement valid.
  const nine = structuredClone(area.data["training:card:g1:9"]);
  const nineArgs = resultFor(nine, OUTCOMES.pass);
  await saveReview(area, { game: gameRecord("g1", 3), puzzles: [{ ...nine, opponent: "Renamed" }] });
  const saved = await saveResult(area, nineArgs);
  assert.equal(saved.status, "saved");
  assert.equal(area.data["training:card:g1:9"].opponent, "Renamed");
});

test("malformed, null or newer progress stays untouched while schedules still save", async () => {
  for (const progress of [{ v: 1, solves: "lots" }, { v: 2, xp: 900 }, null]) {
    const area = new MemoryArea({ ...legacyStore(), [PROGRESS_KEY]: progress });
    assert.notEqual((await loadTraining(area)).progress.status, "absent");
    const saved = await saveResult(area, resultFor(area.data["training:card:g1:5"], OUTCOMES.pass));
    assert.equal(saved.status, "saved");
    assert.equal(saved.award, null);
    assert.deepEqual(area.data[PROGRESS_KEY], progress);
    assert.equal(area.data["training:card:g1:5"].schedule.step, 2);
  }
});

test("outside the extension, unreadable progress is malformed rather than missing", async () => {
  const storage = failingStorage(legacyStore());
  storage.backing.set(PROGRESS_KEY, "{not json");
  const area = webStorageArea(storage);
  assert.deepEqual((await area.get(PROGRESS_KEY))[PROGRESS_KEY], UNREADABLE);
  assert.equal((await loadTraining(area)).progress.status, "malformed");
  const card = (await loadTraining(area)).puzzles.get("g1:5");
  const saved = await saveResult(area, resultFor(card, OUTCOMES.pass));
  assert.deepEqual([saved.status, saved.award], ["saved", null]);
  assert.equal(storage.backing.get(PROGRESS_KEY), "{not json");
});

test("newer training data is read-only for results too", async () => {
  const area = new MemoryArea({ ...legacyStore(), "training:version": TRAINING_VERSION + 1 });
  await assert.rejects(saveResult(area, resultFor(area.data["training:card:g1:5"], OUTCOMES.pass)), TrainingVersionError);
  assert.equal(PROGRESS_KEY in area.data, false);
});

test("a rejected save applies nothing, and the retry applies it once", async () => {
  class FlakyArea extends MemoryArea {
    failures = 1;

    async set(entries) {
      if (this.failures-- > 0) throw new Error("IO error");
      await super.set(entries);
    }
  }
  const area = new FlakyArea(legacyStore());
  const args = resultFor(area.data["training:card:g1:5"], OUTCOMES.pass);
  await assert.rejects(saveResult(area, args), /IO error/);
  assert.equal(PROGRESS_KEY in area.data, false);
  assert.equal(area.data["training:card:g1:5"].schedule.step, 1);
  const retried = await saveResult(area, args);
  assert.deepEqual([retried.status, retried.award?.xp, retried.replayed], ["saved", 10, false]);
  assert.equal(area.data[PROGRESS_KEY].solves, 1);
  const third = await saveResult(area, args);
  assert.deepEqual([third.replayed, third.award?.xp, area.data[PROGRESS_KEY].solves], [true, 10, 1]);
});

test("a write that lands but reports an error is not applied again on retry", async () => {
  class LyingArea extends MemoryArea {
    lie = true;

    async set(entries) {
      await super.set(entries);
      if (this.lie) {
        this.lie = false;
        throw new Error("IO error");
      }
    }
  }
  const area = new LyingArea(legacyStore());
  const args = resultFor(area.data["training:card:g1:5"], OUTCOMES.pass);
  await assert.rejects(saveResult(area, args), /IO error/);
  const retried = await saveResult(area, args);
  // The award comes back for display; storage is not touched again.
  assert.deepEqual([retried.status, retried.replayed, retried.award?.xp], ["saved", true, 10]);
  assert.equal(area.data[PROGRESS_KEY].solves, 1);
});

test("outside the extension, a write that stops after the card is finished by the retry, once", async () => {
  const storage = failingStorage(legacyStore());
  storage.failures.set(PROGRESS_KEY, 1);
  const area = webStorageArea(storage);
  const card = (await loadTraining(area)).puzzles.get("g1:5");
  const args = resultFor(card, OUTCOMES.pass, { kind: "pin" });
  await assert.rejects(saveResult(area, args), /Quota/);
  // The card landed; the progress did not.
  assert.equal(JSON.parse(storage.backing.get("training:card:g1:5")).schedule.step, 2);
  assert.equal(storage.backing.has(PROGRESS_KEY), false);
  const retried = await saveResult(area, args);
  assert.deepEqual([retried.status, retried.award?.kind], ["saved", "pin"]);
  assert.equal(JSON.parse(storage.backing.get(PROGRESS_KEY)).solves, 1);
  const third = await saveResult(area, args);
  assert.deepEqual([third.status, third.replayed, third.award?.kind], ["saved", true, "pin"]);
  assert.equal(JSON.parse(storage.backing.get(PROGRESS_KEY)).solves, 1);
});

/* A retry after another card was saved in between (re-review blocker 1) */

/** Two due fork cards A and B, with one lost save on A, then B, then A's retry. */
async function aThenBThenRetryA({ area, storage = null, bFails = false }) {
  const loaded = await loadTraining(area);
  const a = resultFor(loaded.puzzles.get("g1:5"), OUTCOMES.pass, { kind: "fork" });
  const b = bFails
    ? { ...resultFor(loaded.puzzles.get("g1:9"), OUTCOMES.fail), puzzleRating: 1200 }
    : resultFor(loaded.puzzles.get("g1:9"), OUTCOMES.pass, { kind: "fork" });
  await assert.rejects(saveResult(area, a));
  const bSaved = await saveResult(area, b);
  const aRetry = await saveResult(area, a);
  const read = async () => (storage ? JSON.parse(storage.backing.get(PROGRESS_KEY)) : area.data[PROGRESS_KEY]);
  return { bSaved, aRetry, progress: await read() };
}

test("a lost confirmation on A, then B, then Try again on A, adds A's credit once", async () => {
  class LostOnce extends MemoryArea {
    lose = 1;

    async set(entries) {
      await super.set(entries);
      if (this.lose-- > 0) throw new Error("IO error");
    }
  }
  const { bSaved, aRetry, progress } = await aThenBThenRetryA({ area: new LostOnce(legacyStore()) });
  assert.equal(bSaved.award.xp, 10);
  assert.deepEqual([progress.solves, progress.finds.fork], [2, 2]);
  assert.deepEqual([aRetry.status, aRetry.replayed, aRetry.award?.kind, progress.rev], ["saved", true, "fork", 2]);
});

test("a split write on A is settled before B is saved, so A's retry adds nothing more", async () => {
  const storage = failingStorage(legacyStore());
  storage.failures.set(PROGRESS_KEY, 1);
  const area = webStorageArea(storage);
  const { bSaved, aRetry, progress } = await aThenBThenRetryA({ area, storage });
  // B's save first settled A's missing progress, then added its own.
  assert.equal(bSaved.award.xp, 10);
  assert.deepEqual([progress.solves, progress.finds.fork], [2, 2]);
  assert.deepEqual([aRetry.replayed, aRetry.award?.kind, progress.rev], [true, "fork", 2]);
});

test("a fail in between, which adds no credit, doesn't make A's retry add credit again", async () => {
  for (const split of [false, true]) {
    const storage = failingStorage(legacyStore());
    if (split) storage.failures.set(PROGRESS_KEY, 1);
    else storage.failures.set("training:card:g1:9", 0);
    let area = webStorageArea(storage);
    if (!split) {
      // A lost confirmation: both keys land, then the call rejects once.
      const set = area.set.bind(area);
      let lose = 1;
      area = { ...area, set: async (entries) => {
        await set(entries);
        if (lose-- > 0) throw new Error("IO error");
      } };
    }
    const { bSaved, aRetry, progress } = await aThenBThenRetryA({ area, storage, bFails: true });
    assert.deepEqual([bSaved.award, bSaved.rating], [null, null], String(split));
    assert.deepEqual([progress.solves, progress.finds.fork, progress.rev], [1, 1, 1], String(split));
    assert.equal(aRetry.replayed, true, String(split));
  }
});

test("only credited results rotate the receipt IDs described in the privacy policy", async () => {
  const area = new MemoryArea(legacyStore());
  const pass = resultFor(area.data["training:card:g1:5"], OUTCOMES.pass);
  await saveResult(area, pass);
  for (let i = 0; i < MAX_RECEIPTS; i++) {
    await saveResult(area, resultFor(area.data["training:card:g1:9"], OUTCOMES.fail));
  }
  assert.deepEqual(area.data[PROGRESS_KEY].receipts, [pass.token]);
  const policy = await readFile(new URL("../PRIVACY.md", import.meta.url), "utf8");
  assert.ok(policy.includes(`up to the last ${MAX_RECEIPTS} credited results`));
});

test("a retry whose receipt can't be found adds nothing and says so", async () => {
  const storage = failingStorage(legacyStore());
  storage.failures.set(PROGRESS_KEY, 1);
  const area = webStorageArea(storage);
  const card = (await loadTraining(area)).puzzles.get("g1:5");
  const args = resultFor(card, OUTCOMES.pass);
  await assert.rejects(saveResult(area, args));
  // Something outside this build moved the record on without settling A.
  storage.backing.set(PROGRESS_KEY, JSON.stringify({ ...solved(), solves: 7, days: 1, rev: 9, receipts: ["elsewhere"] }));
  const retried = await saveResult(area, args);
  assert.deepEqual([retried.status, retried.ambiguous, retried.award], ["saved", true, null]);
  assert.equal(JSON.parse(storage.backing.get(PROGRESS_KEY)).solves, 7);
});

/** A storage area whose every read and write yields for a random moment, so concurrent callers really interleave. */
class SlowArea extends MemoryArea {
  async get(keys) {
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
    return super.get(keys);
  }

  async set(entries) {
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
    await super.set(entries);
  }
}

test("saves from two tabs interleave through slow storage without a double award", async () => {
  const area = new SlowArea(legacyStore());
  const five = area.data["training:card:g1:5"];
  const nine = area.data["training:card:g1:9"];
  const calls = [];
  for (let round = 0; round < 3; round++) calls.push(saveResult(area, resultFor(five, OUTCOMES.pass)));
  calls.push(saveResult(area, resultFor(nine, OUTCOMES.pass)));
  const statuses = (await Promise.all(calls)).map((result) => result.status);
  assert.deepEqual(statuses.filter((status) => status === "saved").length, 2);
  assert.deepEqual(statuses.filter((status) => status === "duplicate").length, 2);
  assert.equal(area.data[PROGRESS_KEY].solves, 2);
  assert.equal(area.data[PROGRESS_KEY].rev, 2);
});

/* The practice rating only rises (owner's decision) */

/** Play one due card through the page's attempt rules and save its first recorded result, as Practice does. */
async function playAndSave(area, id, events, { repeat = false } = {}) {
  let attempt = newAttempt();
  let saved = null;
  for (const event of events) {
    const priorOutcome = attempt.outcome;
    const step = attemptStep(attempt, event);
    attempt = step.attempt;
    if (!step.record || repeat || step.record === OUTCOMES.unverified) continue;
    const credit = qualifies({ outcome: step.record, verdict: event.verdict, priorOutcome, repeat, epoch: 1, currentEpoch: 1 })
      ? { kind: null } : null;
    saved = await saveResult(area, { ...resultFor(area.data[`training:card:${id}`], step.record, credit), puzzleRating: 1200 });
  }
  return saved;
}
const ratingOf = (area) => area.data[PROGRESS_KEY]?.rating ?? 1200;
const move = (verdict) => ({ type: "move", verdict });

test("a wrong move never lowers the practice rating", async () => {
  const area = new MemoryArea(legacyStore());
  const saved = await playAndSave(area, "g1:5", [move("rejected"), move("best")]);
  assert.deepEqual([saved.status, saved.rating, ratingOf(area)], ["saved", null, 1200]);
});

test("a hint never lowers the practice rating", async () => {
  const area = new MemoryArea({ ...legacyStore(), [PROGRESS_KEY]: { ...solved(), rating: 1250, rated: 3 } });
  const saved = await playAndSave(area, "g1:5", [{ type: "hint" }, move("best")]);
  assert.deepEqual([saved.rating, ratingOf(area)], [null, 1250]);
});

test("a reveal never lowers the practice rating", async () => {
  const area = new MemoryArea(legacyStore());
  const saved = await playAndSave(area, "g1:5", [{ type: "reveal" }]);
  assert.deepEqual([saved.rating, ratingOf(area)], [null, 1200]);
});

test("a retry after a fail, including the end-of-set repeat, never lowers the practice rating", async () => {
  const area = new MemoryArea(legacyStore());
  await playAndSave(area, "g1:5", [move("game-move")]);
  // The repeat at the end of the set: a correct move saves nothing.
  assert.equal(await playAndSave(area, "g1:5", [move("best")], { repeat: true }), null);
  assert.equal(ratingOf(area), 1200);
  assert.equal(area.data[PROGRESS_KEY], undefined);
});

test("an eligible first-try pass raises the practice rating, apart from the XP", async () => {
  const area = new MemoryArea(legacyStore());
  const saved = await playAndSave(area, "g1:9", [move("best")]);
  assert.deepEqual(saved.rating, { before: 1200, after: 1216 });
  assert.equal(saved.award.xp, 10);
  // Early practice never moves the rating.
  const early = await playAndSave(area, "g1:12", [move("best")]);
  assert.equal(early.rating, null);
  assert.equal(ratingOf(area), 1216);
});

test("a re-review keeps the schedule and write mark a Practice tab saved meanwhile, and pruning keeps progress", async () => {
  const area = new MemoryArea(legacyStore());
  const reviewTab = await loadTraining(area);
  const args = resultFor(area.data["training:card:g1:5"], OUTCOMES.pass);
  await saveResult(area, args);
  // The review page re-saves the game from the copy it loaded before the result.
  await saveReview(area, { game: gameRecord("g1", 1), puzzles: [{ ...reviewTab.puzzles.get("g1:5"), grade: "blunder" }], removedIds: ["g1:9"] });
  assert.equal(area.data["training:card:g1:5"].schedule.step, 2);
  assert.equal(area.data["training:card:g1:5"].practiceWrite.token, args.token);
  assert.equal(area.data["training:card:g1:5"].grade, "blunder");
  const progress = structuredClone(area.data[PROGRESS_KEY]);
  await pruneGames(area, 0, 0);
  assert.equal("training:game:g1" in area.data, false);
  assert.deepEqual(area.data[PROGRESS_KEY], progress);
  assert.deepEqual(area.data["practice:settings"], { dailyCap: 20 });
});

test("an oversized game is refused before any write and leaves saved practice unchanged", async () => {
  const area = new MemoryArea();
  for (let index = 1; index <= 5; index += 1) {
    await saveReview(area, { game: gameRecord(`g${index}`, index), puzzles: [savedPuzzle(`g${index}:1`, `g${index}`)] });
  }
  const before = structuredClone(area.data);
  const big = { gameKey: "big", reviewedAt: 6, pgn: `1. e4 {${"x".repeat(6_100_000)}} e5 *` };
  await assert.rejects(saveReview(area, { game: big, puzzles: [savedPuzzle("big:1", "big")] }),
    (error) => error instanceof TrainingTooLargeError && /too large to save for practice/.test(error.message));
  assert.deepEqual(area.data, before);
});

test("the size check counts UTF-8 bytes, so a multibyte comment over the limit is refused too", async () => {
  const area = new MemoryArea({ "training:game:old": gameRecord("old", 1) });
  const before = structuredClone(area.data);
  // 2.1 million three-byte characters: under the limit in string units, over it in bytes.
  const big = { gameKey: "big", reviewedAt: 2, pgn: `1. e4 {${"€".repeat(2_100_000)}} e5 *` };
  await assert.rejects(saveReview(area, { game: big, puzzles: [] }), TrainingTooLargeError);
  assert.deepEqual(area.data, before);
});

test("when the retry after making room still fails, the pruned games and puzzles come back", async () => {
  const bytes = (data) => Object.entries(data).reduce((sum, [key, value]) => sum + key.length + JSON.stringify(value).length, 0);
  class QuotaArea extends MemoryArea {
    constructor(initial, quota) {
      super(initial);
      this.quota = quota;
    }

    async set(entries) {
      if (bytes({ ...this.data, ...entries }) > this.quota) throw new Error("QUOTA_BYTES quota exceeded");
      await super.set(entries);
    }
  }
  const initial = { "training:version": TRAINING_VERSION };
  for (let index = 1; index <= 5; index += 1) {
    initial[`training:game:old${index}`] = gameRecord(`old${index}`, index);
    initial[`training:card:old${index}:1`] = savedPuzzle(`old${index}:1`, `old${index}`, index === 1);
  }
  // Far bigger than the room pruning frees, but well inside the practice byte budget.
  const fresh = { gameKey: "fresh", reviewedAt: 100, pgn: `1. e4 {${"x".repeat(5000)}} *` };
  const area = new QuotaArea(initial, bytes(initial) + 100);
  await assert.rejects(saveReview(area, { game: fresh, puzzles: [] }), /quota/);
  assert.deepEqual(area.data, initial);
});

test("pruning counts UTF-8 bytes, as storage does, so multibyte games are pruned to the limit", async () => {
  const euros = (gameKey, reviewedAt) => ({ gameKey, reviewedAt, pgn: `1. e4 {${"€".repeat(2500)}} *` });
  const area = new MemoryArea({ "training:game:g1": euros("g1", 1), "training:game:g2": euros("g2", 2) });
  // About 5,100 UTF-16 units but about 15,100 UTF-8 bytes in total.
  const dropped = await pruneGames(area, 300, 500, 10_000);
  assert.deepEqual(dropped, ["g1"]);
  assert.deepEqual(Object.keys(area.data), ["training:game:g2"]);
});

test("a re-review whose save fails partway leaves the saved game and its puzzles as they were", async () => {
  // Web Storage writes key by key, so a quota error can land after the game record was already replaced.
  const values = new Map([
    ["training:version", "1"],
    ["training:game:g1", JSON.stringify(gameRecord("g1", 1))],
    ["training:card:g1:1", JSON.stringify(savedPuzzle("g1:1", "g1"))],
  ]);
  const storage = {
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      if (key === "training:card:g1:2") throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
      values.set(key, value);
    },
    removeItem: (key) => values.delete(key),
  };
  const before = new Map(values);
  const review = { game: { ...gameRecord("g1", 2), depth: 20 }, puzzles: [savedPuzzle("g1:1", "g1"), savedPuzzle("g1:2", "g1")] };
  await assert.rejects(saveReview(webStorageArea(storage), review), /quota/);
  assert.deepEqual(new Map([...values].sort()), new Map([...before].sort()));
});

/** Web Storage with a character budget, like a nearly full localStorage. */
function quotaStorage(capacity, initial = {}) {
  const values = new Map(Object.entries(initial));
  const used = () => [...values].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  return {
    values,
    get length() { return values.size; },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      const growth = key.length + value.length - (values.has(key) ? key.length + values.get(key).length : 0);
      if (used() + growth > capacity) throw Object.assign(new Error("The quota has been exceeded."), { name: "QuotaExceededError" });
      values.set(key, value);
    },
    removeItem: (key) => values.delete(key),
  };
}

test("a quota retry that fails partway leaves the five original games byte-for-byte intact", async () => {
  // Final review B1: pruning made room by removing game a, the retry wrote the new game and then failed on its
  // puzzle, and restoring a failed because the new game still held the space, so a was lost for good.
  const initial = { "training:version": "1" };
  for (const [index, key] of ["a", "b", "c", "d", "e"].entries()) {
    initial[`training:game:${key}`] = JSON.stringify({ gameKey: key, reviewedAt: index, pgn: "x".repeat(300) });
  }
  const filler = (room) => Object.entries(initial).reduce((sum, [key, value]) => sum + key.length + value.length, 0) + room;
  const capacity = filler(0) + 2000;
  initial.unrelated = "u".repeat(capacity - filler(100) - "unrelated".length);
  const storage = quotaStorage(capacity, initial);
  const before = new Map(storage.values);
  const review = {
    game: { gameKey: "new", reviewedAt: 100, pgn: "n".repeat(200) },
    puzzles: [{ id: "new:1", gameKey: "new", note: "p".repeat(1500), schedule: { step: 0, due: "2026-12-14", mastered: false } }],
  };
  await assert.rejects(saveReview(webStorageArea(storage), review), /quota/i);
  assert.deepEqual(new Map([...storage.values].sort()), new Map([...before].sort()));
});

test("a mixed-size re-review whose retry fails leaves pruned and existing records intact", async () => {
  const initial = { "training:version": "1" };
  for (const [index, key] of ["a", "b", "c", "d", "e"].entries()) {
    initial[`training:game:${key}`] = JSON.stringify({
      gameKey: key, reviewedAt: index, pgn: "x".repeat(key === "e" ? 1500 : 300),
    });
  }
  initial["training:card:e:1"] = JSON.stringify({
    id: "e:1", gameKey: "e", note: "p".repeat(100), schedule: { step: 0, due: "2026-12-14", mastered: false },
  });
  const used = Object.entries(initial).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const capacity = used + 100 + "unrelated".length + 500;
  initial.unrelated = "u".repeat(500);
  const storage = quotaStorage(capacity, initial);
  const before = new Map(storage.values);
  const review = {
    game: { gameKey: "e", reviewedAt: 4, pgn: "x".repeat(300) },
    puzzles: [
      { id: "e:1", gameKey: "e", note: "p".repeat(1600), schedule: { step: 0, due: "2026-12-14", mastered: false } },
      { id: "e:2", gameKey: "e", note: "p".repeat(2000), schedule: { step: 0, due: "2026-12-14", mastered: false } },
    ],
  };
  await assert.rejects(saveReview(webStorageArea(storage), review), /quota/i);
  assert.deepEqual(new Map([...storage.values].sort()), new Map([...before].sort()));
});
