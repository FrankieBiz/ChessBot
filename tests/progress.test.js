import assert from "node:assert/strict";
import { test } from "node:test";
import { OUTCOMES, addDays, applyResult, localDate } from "../deck.js";
import { judgeDrillAttempt } from "../drills.js";
import {
  PROGRESS_VERSION, TACTIC_KINDS, addSolve, attemptStep, baselineFor, collection, dayMarks, earnsCredit, emptyProgress,
  evidenceLine, findFor, findsLabel, levelInfo, newAttempt, qualifies, readProgress, recap, todayRing, verifiedFind, xpOf,
  MAX_MOMENTUM, analysisFingerprint, applyCredit, applyRating, dailyCapFrom, masteryFor, momentumOn, multiplierFor,
  puzzleRatingFor, sessionRating,
} from "../progress.js";
import { replayGame } from "../variation.js";
import { puzzle } from "./fixtures/training.js";

const TODAY = "2026-12-12";

/** A saved puzzle at the position after `history`, with the given engine lines. */
function tacticPuzzle({ initialFen, history, best, lines = [], color = "w" }) {
  const fen = replayGame(initialFen, history).fen();
  return {
    id: "g:1", gameKey: "g", ply: history.length, color, fen, initialFen, history,
    gameMove: { uci: "a1a1", san: "?" },
    best: { uci: best[0], san: "", pv: best },
    root: { lines: [{ pv: best }, ...lines.map((pv) => ({ pv }))] },
    schedule: { step: 0, due: TODAY, mastered: false, attempts: 0, lapses: 0, lastResult: null, lastReviewed: null },
  };
}

// The Ne7+ fork from tests/motifs.test.js, reached by a black king move.
const fork = tacticPuzzle({
  initialFen: "2q4k/8/8/3N4/8/8/8/6K1 b - - 0 1", history: ["h8g8"], best: ["d5e7", "g8f8", "e7c8"],
  lines: [["d5c3", "c8c3"]],
});

/* Levels and days */

test("levels start at 1 and add one every 100 XP", () => {
  const at = (solves) => levelInfo(xpOf({ ...emptyProgress(), solves }));
  assert.deepEqual(at(0), { xp: 0, level: 1, next: 2, toNext: 100 });
  assert.deepEqual(at(9), { xp: 90, level: 1, next: 2, toNext: 10 });
  assert.deepEqual(at(10), { xp: 100, level: 2, next: 3, toNext: 100 });
  assert.deepEqual(at(11), { xp: 110, level: 2, next: 3, toNext: 90 });
  assert.deepEqual(at(28), { xp: 280, level: 3, next: 4, toNext: 20 });
});

test("the tenth earning solve reaches level 2 and reports the level-up once", () => {
  let progress = emptyProgress();
  const levelUps = [];
  for (let solve = 1; solve <= 11; solve++) {
    const added = addSolve(progress, { today: TODAY });
    progress = added.progress;
    if (added.award.levelUp) levelUps.push([solve, added.award.level]);
  }
  assert.deepEqual(levelUps, [[10, 2]]);
  assert.equal(progress.solves, 11);
});

test("five earning days fill a row even with gaps, and the sixth starts the next row", () => {
  let progress = emptyProgress();
  const dates = ["2026-12-01", "2026-12-02", "2026-12-09", "2026-12-20", "2027-01-30", "2027-03-01"];
  const filled = [];
  for (const today of dates) {
    progress = addSolve(progress, { today }).progress;
    filled.push(dayMarks(progress.days).filled);
  }
  assert.deepEqual(filled, [1, 2, 3, 4, 5, 1]);
  assert.equal(progress.days, 6);
  assert.deepEqual(dayMarks(0), { days: 0, filled: 0 });
  assert.equal(dayMarks(10).filled, 5);
});

test("a second solve the same day adds XP but no day, and an earlier date never adds one", () => {
  let { progress, award } = addSolve(emptyProgress(), { today: TODAY });
  assert.equal(award.newDay, true);
  ({ progress, award } = addSolve(progress, { today: TODAY }));
  assert.equal(award.newDay, false);
  assert.deepEqual([progress.solves, progress.days, progress.lastDay], [2, 1, TODAY]);
  // The clock went back a day: keep the last mark.
  ({ progress, award } = addSolve(progress, { today: "2026-12-11" }));
  assert.equal(award.newDay, false);
  assert.deepEqual([progress.solves, progress.days, progress.lastDay], [3, 1, TODAY]);
});

test("days follow the local calendar across midnight, daylight saving, a leap day and the new year", () => {
  const zone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const before = localDate(new Date(2026, 11, 12, 23, 59));
    const after = localDate(new Date(2026, 11, 13, 0, 1));
    assert.deepEqual([before, after], ["2026-12-12", "2026-12-13"]);
    // Clocks go back on 1 November 2026: both 01:30s are the same day.
    const fallBack = [localDate(new Date(Date.UTC(2026, 10, 1, 5, 30))), localDate(new Date(Date.UTC(2026, 10, 1, 6, 30)))];
    assert.deepEqual(fallBack, ["2026-11-01", "2026-11-01"]);
    // Clocks go forward on 14 March 2027: 03:30 is still that day.
    assert.equal(localDate(new Date(2027, 2, 14, 3, 30)), "2027-03-14");

    let progress = emptyProgress();
    for (const today of [...fallBack, before, after, "2027-03-14"]) progress = addSolve(progress, { today }).progress;
    assert.deepEqual([progress.solves, progress.days], [5, 4]);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  let progress = emptyProgress();
  for (const today of ["2028-02-28", "2028-02-29", "2028-03-01", "2028-12-31", "2029-01-01"]) {
    progress = addSolve(progress, { today }).progress;
  }
  assert.deepEqual([progress.days, progress.lastDay], [5, "2029-01-01"]);
});

/* Stored record */

test("missing progress starts at zero, and a valid record reads back unchanged", () => {
  assert.deepEqual(readProgress(undefined), { status: "absent", progress: emptyProgress() });
  const stored = { v: 1, solves: 28, days: 8, lastDay: "2026-12-12", finds: { fork: 3, "back-rank mate": 1 } };
  // A record from before momentum and the practice rating reads with their starting values.
  assert.deepEqual(readProgress(stored), {
    status: "ok", progress: { ...stored, bonus: 0, momentum: 0, rating: 1200, rated: 0, rev: 0, receipts: [] },
  });
  const full = { ...stored, bonus: 12, momentum: 3, rating: 1288, rated: 9, rev: 4, receipts: ["t-1", "t-2"] };
  assert.deepEqual(readProgress(full), { status: "ok", progress: full });
  assert.equal(readProgress({ ...stored, receipts: "t-1" }).status, "malformed");
  assert.equal(readProgress({ ...stored, receipts: Array.from({ length: 51 }, (_, index) => `t-${index}`) }).status, "malformed");
});

test("malformed or newer progress is reported, not repaired", () => {
  const good = { v: 1, solves: 3, days: 1, lastDay: TODAY, finds: {} };
  const bad = [
    "28", [], { ...good, v: "1" }, { ...good, solves: -1 }, { ...good, solves: 1.5 }, { ...good, days: 4 },
    { ...good, lastDay: "2026-02-30" }, { ...good, lastDay: null }, { ...good, days: 0 },
    { ...good, finds: { "made-up": 1 } }, { ...good, finds: { fork: 0 } }, { ...good, finds: { fork: 4 } },
    { ...good, finds: null }, { ...good, solves: Number.MAX_SAFE_INTEGER + 2 },
    // A stored null is present and unreadable, not missing.
    null, { unreadable: true }, { ...good, momentum: 6 }, { ...good, rating: 99 }, { ...good, bonus: -1 },
  ];
  for (const value of bad) assert.equal(readProgress(value).status, "malformed", JSON.stringify(value));
  assert.equal(readProgress({ ...good, v: PROGRESS_VERSION + 1 }).status, "newer");
});

/* What earns credit */

test("only the first verified pass records a pass", () => {
  const run = (...events) => {
    let attempt = newAttempt();
    const records = [];
    for (const event of events) {
      const step = attemptStep(attempt, event);
      attempt = step.attempt;
      if (step.record) records.push(step.record);
    }
    return records;
  };
  const move = (verdict) => ({ type: "move", verdict });
  assert.deepEqual(run(move("best")), [OUTCOMES.pass]);
  assert.deepEqual(run(move("alternative")), [OUTCOMES.pass]);
  assert.deepEqual(run(move("rejected"), move("best")), [OUTCOMES.fail]);
  assert.deepEqual(run(move("game-move"), move("alternative")), [OUTCOMES.fail]);
  assert.deepEqual(run({ type: "hint" }, move("best")), [OUTCOMES.fail]);
  assert.deepEqual(run({ type: "reveal" }), [OUTCOMES.fail]);
  assert.deepEqual(run(move("unknown"), move("best")), [OUTCOMES.pass]);
  assert.deepEqual(run(move("unknown"), { type: "reveal" }), [OUTCOMES.unverified]);
  assert.deepEqual(run(move("unknown"), move("rejected"), { type: "reveal" }), [OUTCOMES.fail]);
});

test("credit needs a current, first, verified pass outside a repeat", () => {
  const pass = { outcome: OUTCOMES.pass, verdict: "best", epoch: 4, currentEpoch: 4 };
  assert.equal(qualifies(pass), true);
  assert.equal(qualifies({ ...pass, verdict: "alternative" }), true);
  assert.equal(qualifies({ ...pass, priorOutcome: OUTCOMES.fail }), false);
  assert.equal(qualifies({ ...pass, repeat: true }), false);
  assert.equal(qualifies({ ...pass, currentEpoch: 5 }), false);
  assert.equal(qualifies({ ...pass, outcome: OUTCOMES.fail, verdict: "rejected" }), false);
  assert.equal(qualifies({ ...pass, outcome: OUTCOMES.unverified, verdict: "unknown" }), false);
});

test("a mate longer than the missed one is rejected, so it never earns", () => {
  const review = { bestMoveUci: "b7b8r", bestSan: "b8=R", winLoss: 50, classification: { label: "Blunder" },
    missedMate: { available: 2, drill: true } };
  const comparison = { root: { winWhite: 100 }, played: { winWhite: 100, eval: { type: "mate", value: 4 } } };
  const { verdict } = judgeDrillAttempt({ attemptUci: "f2f3", gameUci: "b7b8q", review, color: "w", comparison });
  assert.equal(verdict, "rejected");
  assert.equal(attemptStep(newAttempt(), { type: "move", verdict }).record, OUTCOMES.fail);
});

test("credit goes only to due cards with room under today's limit", () => {
  const due = { step: 1, due: TODAY, mastered: false, lastReviewed: null };
  assert.equal(earnsCredit({ before: due, today: TODAY, reviewedToday: 0, cap: 20 }), true);
  assert.equal(earnsCredit({ before: due, today: TODAY, reviewedToday: 19, cap: 20 }), true);
  // Over the limit: extra theme practice.
  assert.equal(earnsCredit({ before: due, today: TODAY, reviewedToday: 20, cap: 20 }), false);
  // Early theme practice on a card that isn't due yet.
  assert.equal(earnsCredit({ before: { ...due, due: addDays(TODAY, 2) }, today: TODAY, reviewedToday: 0, cap: 20 }), false);
  assert.equal(earnsCredit({ before: { ...due, mastered: true, due: null }, today: TODAY, reviewedToday: 0, cap: 20 }), false);
  // An early pass keeps the date and doesn't mark a review today.
  const early = applyResult({ schedule: { ...due, due: addDays(TODAY, 2), attempts: 0, lapses: 0 } }, OUTCOMES.pass, TODAY);
  assert.equal(early.schedule.lastReviewed, null);
});

/* Today's ring */

test("the ring counts today's reviews against what the deck offers, and repeats change neither", () => {
  const cards = Array.from({ length: 24 }, (_, index) => puzzle(`c${String(index).padStart(2, "0")}`, { due: TODAY }));
  assert.deepEqual(todayRing(cards, { today: TODAY, cap: 20 }),
    { reviewed: 0, remaining: 20, total: 20, due: 24, waiting: 4, overLimit: false });
  // Three due reviews: one pass, two fails.
  const reviewed = cards.map((card, index) => (index < 3
    ? applyResult({ ...card, schedule: { ...card.schedule } }, index === 0 ? OUTCOMES.pass : OUTCOMES.fail, TODAY) : card));
  const ring = todayRing(reviewed, { today: TODAY, cap: 20 });
  assert.deepEqual([ring.reviewed, ring.remaining, ring.total], [3, 17, 20]);
  // Lowering the limit below today's reviews.
  const lowered = todayRing(reviewed, { today: TODAY, cap: 2 });
  assert.deepEqual([lowered.reviewed, lowered.remaining, lowered.overLimit], [3, 0, true]);
});

test("today's earlier reviews fill the ring without any XP", () => {
  const legacy = [puzzle("a", { due: "2026-12-15", lastReviewed: TODAY }), puzzle("b", { due: TODAY })];
  assert.deepEqual([todayRing(legacy, { today: TODAY, cap: 20 }).reviewed, todayRing(legacy, { today: TODAY, cap: 20 }).total], [1, 2]);
  assert.equal(readProgress(undefined).progress.solves, 0);
});

/* The collection */

test("the collection lists every tactic in a stable order", () => {
  const { rows, found, total } = collection({ fork: 3, pin: 1 });
  assert.deepEqual(rows.map((row) => row.kind), TACTIC_KINDS);
  assert.equal(total, 9);
  assert.equal(found, 2);
  assert.deepEqual(rows.find((row) => row.kind === "fork"), { kind: "fork", label: "Fork", count: 3 });
  assert.deepEqual([findsLabel(3), findsLabel(1), findsLabel(0)], ["3 finds", "1 find", "Yet to find"]);
});

test("a first find is celebrated once, then the count grows", () => {
  let added = addSolve(emptyProgress(), { today: TODAY, kind: "fork" });
  assert.deepEqual([added.award.kind, added.award.firstFind], ["fork", true]);
  added = addSolve(added.progress, { today: TODAY, kind: "fork" });
  assert.deepEqual([added.award.firstFind, added.progress.finds.fork], [false, 2]);
  assert.equal(addSolve(emptyProgress(), { today: TODAY, kind: "made-up" }).award.kind, null);
});

/* Evidence for a find */

test("a verified first-move fork is a find", () => {
  assert.equal(findFor({ puzzle: fork, uci: "d5e7", verdict: "best" }), "fork");
  assert.equal(verifiedFind(fork, ["d5e7", "g8f8", "e7c8"]).san, "Ne7+");
});

test("a fork by Black counts the same way", () => {
  const black = tacticPuzzle({
    initialFen: "6k1/8/8/8/3n4/8/8/2Q4K w - - 0 1", history: ["h1g1"], best: ["d4e2", "g1h1", "e2c1"], color: "b",
  });
  assert.equal(findFor({ puzzle: black, uci: "d4e2", verdict: "best" }), "fork");
});

test("a quiet alternative to the fork, a reveal or an unaccepted move earn no find", () => {
  assert.equal(findFor({ puzzle: fork, uci: "d5c3", verdict: "alternative" }), null);
  assert.equal(findFor({ puzzle: fork, uci: "d5e7", verdict: "rejected" }), null);
  assert.equal(findFor({ puzzle: fork, uci: "d5e7", verdict: "unknown" }), null);
});

test("an accepted alternative is proved only by its own line", () => {
  // The fork is the second stored line; the best move is something else.
  const alternative = tacticPuzzle({
    initialFen: "2q4k/8/8/3N4/8/8/8/6K1 b - - 0 1", history: ["h8g8"], best: ["g1g2", "c8c2"],
    lines: [["d5e7", "g8f8", "e7c8"]],
  });
  assert.deepEqual(evidenceLine({ puzzle: alternative, uci: "d5e7", verdict: "alternative" }), ["d5e7", "g8f8", "e7c8"]);
  assert.equal(findFor({ puzzle: alternative, uci: "d5e7", verdict: "alternative" }), "fork");
  // Not in the stored lines: Stockfish's comparison line for the same move.
  const searched = { ...alternative, root: { lines: [{ pv: ["g1g2", "c8c2"] }] } };
  assert.equal(findFor({ puzzle: searched, uci: "d5e7", verdict: "alternative" }), null);
  const comparison = { played: { pv: ["d5e7", "g8f8", "e7c8"] } };
  assert.equal(findFor({ puzzle: searched, uci: "d5e7", verdict: "alternative", comparison }), "fork");
  // Never the line of a different move.
  assert.equal(evidenceLine({ puzzle: searched, uci: "d5e7", verdict: "alternative", comparison: { played: { pv: ["g1g2"] } } }), null);
});

test("promotion must match exactly, including underpromotion", () => {
  const promotion = tacticPuzzle({
    initialFen: "8/1q1P2k1/8/8/8/8/8/3K4 b - - 0 1", history: ["g7f7"], best: ["d7d8n", "f7g6", "d8b7"],
  });
  assert.equal(findFor({ puzzle: promotion, uci: "d7d8n", verdict: "best" }), "fork");
  assert.equal(evidenceLine({ puzzle: promotion, uci: "d7d8q", verdict: "alternative" }), null);
});

test("an opponent's tactic in the line, a later fork and a wrong-side line are not the player's find", () => {
  // White's quiet king move allows Black's knight fork.
  const allowed = tacticPuzzle({
    initialFen: "6k1/8/8/8/3n4/2Q5/8/7K b - - 0 1", history: ["g8h8"], best: ["h1g1", "d4e2", "g1h1", "e2c3"],
  });
  assert.equal(findFor({ puzzle: allowed, uci: "h1g1", verdict: "best" }), null);
  // Bxf7+ Kxf7 Ng5+ forks two plies later: the fork belongs to the line, not the move played.
  const later = tacticPuzzle({
    initialFen: "4k3/5p2/7q/8/2B5/5N2/8/6K1 b - - 0 1", history: ["h6h7"],
    best: ["c4f7", "e8f7", "f3g5", "f7g8", "g5h7", "g8h7"],
  });
  assert.equal(findFor({ puzzle: later, uci: "c4f7", verdict: "best" }), null);
  assert.equal(verifiedFind(fork, ["g8f8", "d5e7"]), null);
});

test("winning back a piece just lost is a recapture, not a find", () => {
  const recapture = tacticPuzzle({
    initialFen: "r1bqkb1r/pppp1ppp/5n2/4p3/3nP3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 0 1", history: ["d4f3"],
    best: ["g2f3", "d7d6"],
  });
  assert.equal(baselineFor(recapture), recapture.initialFen);
  assert.equal(findFor({ puzzle: recapture, uci: "g2f3", verdict: "best" }), null);
});

test("a short line that stops before a recapture proves nothing", () => {
  // Nd6+ forks king and bishop, and Nxc8 ends the stored line, but Kxc8 takes the knight straight back.
  const open = tacticPuzzle({ initialFen: "2b1k3/8/8/8/2N5/8/8/6K1 w - - 0 1", history: [], best: ["c4d6", "e8d8", "d6c8"] });
  assert.equal(findFor({ puzzle: open, uci: "c4d6", verdict: "best" }), null);
  // With the recapture in the line the material is even, so it is no tactic either.
  const traded = { ...open, best: { ...open.best, pv: ["c4d6", "e8d8", "d6c8", "d8c8"] }, root: { lines: [] } };
  assert.equal(findFor({ puzzle: traded, uci: "c4d6", verdict: "best" }), null);
  // The same eligible solve still earns its XP; only the mark is left out.
  assert.equal(qualifies({ outcome: OUTCOMES.pass, verdict: "best", epoch: 1, currentEpoch: 1 }), true);
});

test("a short capture nothing can take back is a find", () => {
  // Nxc8 at the end of the line: the king on f8 can't reach c8.
  assert.equal(findFor({ puzzle: fork, uci: "d5e7", verdict: "best" }), "fork");
  const settledShort = tacticPuzzle({
    initialFen: "2b1k3/8/8/8/2N5/8/8/6K1 w - - 0 1", history: [], best: ["c4d6", "e8f8", "d6c8"],
  });
  assert.equal(findFor({ puzzle: settledShort, uci: "c4d6", verdict: "best" }), "fork");
});

test("a long line whose exchange settles inside it is a find", () => {
  // Ne7+ forks king and queen; the rooks trade on d6 and cxd6 ends it with White still 4 points up.
  const line = ["d5e7", "g8h8", "e7c8", "a8c8", "d2d6", "d8d6", "d1d6", "c7d6"];
  const long = tacticPuzzle({ initialFen: "r1qr3k/2p5/3n4/3N4/8/8/3R4/3R2K1 b - - 0 1", history: ["h8g8"], best: line });
  assert.equal(findFor({ puzzle: long, uci: "d5e7", verdict: "best" }), "fork");
  // The same fork with a line that settles is a find.
  const settled = tacticPuzzle({
    initialFen: "r1qr3k/2p5/3n4/3N4/8/8/3R4/3R2K1 b - - 0 1", history: ["h8g8"], best: ["d5e7", "g8h8", "e7c8", "a8c8"],
  });
  assert.equal(findFor({ puzzle: settled, uci: "d5e7", verdict: "best" }), "fork");
});

test("a game that no longer replays to the puzzle earns no find", () => {
  assert.equal(findFor({ puzzle: { ...fork, history: ["h8h7"] }, uci: "d5e7", verdict: "best" }), null);
  assert.equal(findFor({ puzzle: { ...fork, best: { ...fork.best, pv: [] }, root: { lines: [] } }, uci: "d5e7", verdict: "best" }), null);
});

/* Recap */

test("the recap counts confirmed results only, and a recovered card once", () => {
  const award = (kind = null, extra = {}) => ({ xp: 10, kind, firstFind: Boolean(kind), levelUp: false, level: 1, ...extra });
  const summary = recap([
    { id: "a", outcome: OUTCOMES.pass, saved: true, award: award("fork") },
    { id: "b", outcome: OUTCOMES.pass, saved: true, award: award(null, { levelUp: true, level: 2 }) },
    { id: "c", outcome: OUTCOMES.fail, saved: true, award: null, recovered: true },
    { id: "d", outcome: OUTCOMES.fail, saved: true, award: null },
    { id: "e", outcome: OUTCOMES.pass, saved: false, award: null },
    { id: "f", outcome: OUTCOMES.unverified, saved: false, award: null },
  ]);
  assert.deepEqual(summary, {
    reviewed: 4, firstTry: 2, recovered: 1, xp: 20, bonus: 0, newFinds: ["fork"], levelReached: 2, unsaved: 1, unverified: 1,
  });
});

test("three due cards, one best, one alternative and one hint then a correct retry, earn 20 XP and one day", () => {
  let progress = emptyProgress();
  const results = [];
  for (const [id, events] of [["a", ["best"]], ["b", ["alternative"]], ["c", ["hint", "best"]]]) {
    let attempt = newAttempt();
    for (const name of events) {
      const priorOutcome = attempt.outcome;
      const step = attemptStep(attempt, name === "hint" ? { type: "hint" } : { type: "move", verdict: name });
      attempt = step.attempt;
      if (!step.record) continue;
      const credit = qualifies({ outcome: step.record, verdict: name, priorOutcome, epoch: 1, currentEpoch: 1 });
      let awarded = null;
      if (credit) ({ progress, award: awarded } = addSolve(progress, { today: TODAY }));
      results.push({ id, outcome: step.record, saved: true, award: awarded, recovered: name === "hint" });
    }
  }
  const summary = recap(results);
  assert.deepEqual([summary.reviewed, summary.firstTry, summary.xp, progress.days], [3, 2, 20, 1]);
});

/* Sprint features: momentum, mastery marks, practice rating */

test("momentum builds one step per earning day and decays one step per missed day, never touching XP", () => {
  let progress = emptyProgress();
  const xpAfter = [];
  for (const today of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) {
    progress = addSolve(progress, { today }).progress;
    xpAfter.push(xpOf(progress));
  }
  // The first day starts at x1.0, then +1 XP a solve for each later earning day.
  assert.deepEqual(xpAfter, [10, 21, 33, 46]);
  assert.equal(progress.momentum, 3);
  assert.equal(multiplierFor(progress.momentum), 1.3);
  // Two missed days take two steps off the next solve's bonus; earned XP stays.
  assert.equal(momentumOn(progress, "2026-12-07"), 1);
  const later = addSolve(progress, { today: "2026-12-07" });
  assert.deepEqual([later.progress.momentum, later.award.bonus, xpOf(later.progress)], [2, 2, 58]);
  // A long break floors it at zero; nothing earned is lost and the five-day scoresheet keeps its days.
  assert.equal(momentumOn(later.progress, "2027-06-01"), 0);
  assert.equal(later.progress.days, 5);
  // It never goes past the cap.
  let capped = emptyProgress();
  for (let day = 1; day <= 12; day++) capped = addSolve(capped, { today: `2026-12-${String(day).padStart(2, "0")}` }).progress;
  assert.equal(capped.momentum, MAX_MOMENTUM);
});

test("mastery marks count finds toward 1, 3, 6 and 10", () => {
  assert.deepEqual(masteryFor(0), { reached: 0, total: 4, next: 1, fraction: 0 });
  assert.deepEqual(masteryFor(2), { reached: 1, total: 4, next: 3, fraction: 2 / 3 });
  assert.deepEqual(masteryFor(6), { reached: 3, total: 4, next: 10, fraction: 0.6 });
  assert.deepEqual(masteryFor(14), { reached: 4, total: 4, next: null, fraction: 1 });
});

test("the practice rating rises like Elo against the puzzle's own rating and never falls", () => {
  assert.equal(puzzleRatingFor({ findChance: 50 }), 1200);
  assert.equal(puzzleRatingFor({ findChance: 10 }), 1600);
  assert.equal(puzzleRatingFor({ findChance: null }), 1200);
  const start = emptyProgress();
  assert.deepEqual(applyRating(start, { puzzleRating: 1200, score: 1 }).rating, { before: 1200, after: 1216 });
  // Harder puzzles give more.
  assert.deepEqual(applyRating(start, { puzzleRating: 1600 }).rating, { before: 1200, after: 1229 });
  const settled = { ...start, rated: 10 };
  assert.equal(applyRating(settled, { puzzleRating: 1200, score: 1 }).rating.after, 1208);
  // A miss never lowers it, even against a much easier puzzle.
  assert.deepEqual(applyRating(start, { puzzleRating: 1200, score: 0 }).rating, { before: 1200, after: 1200 });
  assert.equal(applyRating({ ...start, rating: 1800 }, { puzzleRating: 600, score: 0 }).rating.after, 1800);
  // And a pass far above the puzzle still never goes down.
  assert.equal(applyRating({ ...start, rating: 2900 }, { puzzleRating: 600 }).rating.after, 2900);
});

test("the analysis fingerprint changes with the judged analysis only", () => {
  const base = analysisFingerprint(fork);
  assert.equal(analysisFingerprint({ ...fork, opponent: "Someone", theme: "pin", schedule: {} }), base);
  assert.notEqual(analysisFingerprint({ ...fork, best: { ...fork.best, uci: "b2b4" } }), base);
  assert.notEqual(analysisFingerprint({ ...fork, root: { lines: [{ pv: ["d5e7"], eval: { type: "cp", value: 1 } }] } }), base);
});

test("the daily limit from saved settings stays within bounds", () => {
  assert.equal(dailyCapFrom({ dailyCap: 7 }), 7);
  for (const settings of [{}, null, { dailyCap: 0 }, { dailyCap: 201 }, { dailyCap: "7" }, { dailyCap: 1.5 }]) {
    assert.equal(dailyCapFrom(settings), 20);
  }
});

test("the recap's practice rating is the latest one plus this session's own changes, in any save order", () => {
  // B saved first (1200 to 1216), then A's retry (1216 to 1231): attempt order is A, B.
  const results = [
    { id: "a", saved: true, rating: { before: 1216, after: 1231 } },
    { id: "b", saved: true, rating: { before: 1200, after: 1216 } },
  ];
  assert.deepEqual(sessionRating(results, 1231), { current: 1231, change: 31 });
  // Another tab moved the rating from 1216 to 1300 between them: only this session's changes are summed.
  const interleaved = [
    { id: "b", saved: true, rating: { before: 1200, after: 1216 } },
    { id: "a", saved: true, rating: { before: 1300, after: 1312 } },
    { id: "c", saved: false, rating: { before: 1312, after: 1330 } },
    { id: "d", saved: true, dropped: true, rating: { before: 1312, after: 1330 } },
  ];
  assert.deepEqual(sessionRating(interleaved, 1312), { current: 1312, change: 28 });
  assert.equal(sessionRating([{ id: "e", saved: true, rating: null }], 1200), null);
});

test("each credited write bumps the revision and keeps a bounded list of receipts", () => {
  let progress = emptyProgress();
  for (let index = 0; index < 55; index++) {
    progress = applyCredit(progress, { today: TODAY, earns: true, token: `t-${index}` }).progress;
  }
  assert.equal(progress.rev, 55);
  assert.equal(progress.receipts.length, 50);
  assert.deepEqual([progress.receipts[0], progress.receipts.at(-1)], ["t-5", "t-54"]);
  assert.equal(readProgress(progress).status, "ok");
});
