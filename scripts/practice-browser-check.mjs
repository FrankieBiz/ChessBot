// Page-level checks for Practice rewards through the real page and its storage adapter (localStorage outside the
// extension), with a controlled clock and a held practice lock. Needs `npm run build` and the agent-browser CLI.
// Run: npm run build && node scripts/practice-browser-check.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { replayGame } from "../variation.js";

const root = fileURLToPath(new URL("../dist/chrome/", import.meta.url));
const SESSION = "practice-check";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".json": "application/json" };

// A fixed local noon on 12 December 2026; every fixture date is relative to it.
const TODAY = "2026-12-12";
const NOON = new Date(2026, 11, 12, 12, 0, 0).getTime();

// Date reads the fake time from localStorage key `test:now` when it is set; everything else is the real Date.
const CLOCK = `(() => {
  const Real = Date;
  const fake = () => { try { const v = localStorage.getItem("test:now"); return v === null ? null : Number(v); } catch { return null; } };
  class FakeDate extends Real {
    constructor(...args) { if (args.length) super(...args); else { const now = fake(); super(now === null ? Real.now() : now); } }
    static now() { const now = fake(); return now === null ? Real.now() : now; }
  }
  globalThis.Date = FakeDate;
})();`;

function card(id, { initialFen, history = [], best, bestSan, gameMove, color = "w", schedule = {} }) {
  const fen = replayGame(initialFen, history).fen();
  const gameSan = replayGame(fen, [gameMove]).history().at(-1);
  const eval_ = { type: "cp", value: color === "w" ? 900 : -900 };
  return {
    id, gameKey: "chesscom:1", ply: 20, color, opponent: "Rival", gameDate: "2026-12-01", fen, initialFen, history,
    gameMove: { uci: gameMove, san: gameSan }, best: { uci: best[0], san: bestSan, pv: best, lineSan: "" },
    grade: "blunder", gradeLabel: "Blunder", winLoss: 40, missedMate: null, depth: 16,
    root: { eval: eval_, winWhite: 97, lines: [{ pv: best, eval: eval_, winWhite: 97 }] },
    theme: "fork", phase: "middlegame", lowClock: false, findChance: 50,
    schedule: { step: 1, due: TODAY, mastered: false, attempts: 1, lapses: 0, lastResult: "pass", lastReviewed: "2026-12-09", ...schedule },
    createdAt: "2026-12-01",
  };
}

const fork = card("chesscom:1:20", {
  initialFen: "2q4k/8/8/3N4/8/8/1P4P1/6K1 b - - 0 30", history: ["h8g8"], best: ["d5e7", "g8f8", "e7c8"], bestSan: "Ne7+", gameMove: "g1h2",
});
// Nd6+ forks king and bishop, but the stored line stops before Kxc8.
const shortExchange = card("chesscom:1:22", {
  initialFen: "2b1k3/8/8/8/2N5/8/P7/6K1 w - - 0 1", best: ["c4d6", "e8d8", "d6c8"], bestSan: "Nd6+", gameMove: "a2a3",
});
const reviewedToday = { ...fork, id: "chesscom:1:99", schedule: { ...fork.schedule, due: "2026-12-15", lastReviewed: TODAY } };
const base = { "training:version": 1, "training:game:chesscom:1": { gameKey: "chesscom:1", reviewedAt: 1, pgn: "*" } };
const cards = (...list) => Object.fromEntries(list.map((c) => [`training:card:${c.id}`, c]));
const progress = { v: 1, solves: 3, days: 1, lastDay: "2026-12-10", finds: {} };

// Keys: from a1 (White at the bottom) to d5 and on to e7, the Ne7+ fork.
const FORK_KEYS = ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "Enter", "ArrowRight", "ArrowUp", "ArrowUp", "Enter"];
// From a1 to c4 and on to d6, the Nd6+ fork.
const SHORT_KEYS = ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "Enter", "ArrowRight", "ArrowUp", "ArrowUp", "Enter"];

const ab = (...args) => execFileSync("agent-browser", ["--session", SESSION, ...args], { encoding: "utf8" }).trim();
/** Run `js` (a function body) in the page and return its JSON-safe result. */
function evaluate(js) {
  let out = JSON.parse(ab("eval", `JSON.stringify({ value: (() => { ${js} })() })`));
  if (typeof out === "string") out = JSON.parse(out);
  return out.value;
}
const keys = (list) => list.forEach((key) => ab("press", key));
const wait = (ms) => ab("wait", String(ms));
const stored = (key) => evaluate(`const v = localStorage.getItem(${JSON.stringify(key)}); return v === null ? undefined : JSON.parse(v);`);
const text = (id) => evaluate(`return document.getElementById(${JSON.stringify(id)}).textContent;`);

let url;
function load(entries, { now = NOON } = {}) {
  ab("open", `${url}/practice.html?setup`);
  evaluate(`localStorage.clear(); const d = ${JSON.stringify(entries)}; for (const [k, v] of Object.entries(d)) localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem("test:now", "${now}"); return true;`);
  ab("open", `${url}/practice.html`);
  wait(800);
  ab("focus", "#board");
}

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check("blocker 1: a lower limit saved after loading stops the award", () => {
  load({ ...base, ...cards(fork, reviewedToday), "practice:settings": { dailyCap: 20 }, "practice:progress": progress });
  // Another tab saves a limit of 1 after this page loaded; one card was already reviewed today.
  evaluate(`localStorage.setItem("practice:settings", JSON.stringify({ dailyCap: 1 })); return true;`);
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(stored("practice:progress").solves, 3);
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 2);
  assert.doesNotMatch(text("rewardLine"), /XP/);
  assert.equal(evaluate(`return document.getElementById("dailyCapInput").value;`), "1");
});

check("blocker 2: a fork whose line stops before the recapture earns XP but no mark", () => {
  load({ ...base, ...cards(shortExchange), "practice:progress": progress });
  keys(SHORT_KEYS);
  wait(1000);
  const saved = stored("practice:progress");
  assert.equal(saved.solves, 4);
  assert.deepEqual(saved.finds, {});
  assert.match(text("rewardLine"), /\+11 XP \(×1.1\)/);
  assert.doesNotMatch(text("rewardLine"), /Fork/);
});

check("major 3: a re-review after loading stops the award", () => {
  load({ ...base, ...cards(fork), "practice:progress": progress });
  // Another tab re-reviews the game: a different best move and evaluations for the same puzzle.
  const revised = { ...fork, best: { ...fork.best, uci: "b2b4", pv: ["b2b4"] }, root: { ...fork.root, lines: [{ pv: ["b2b4"], eval: { type: "cp", value: 900 } }] } };
  evaluate(`localStorage.setItem(${JSON.stringify(`training:card:${fork.id}`)}, ${JSON.stringify(JSON.stringify(revised))}); return true;`);
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(stored("practice:progress").solves, 3);
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 1);
  assert.match(text("practiceNotice"), /new review changed this puzzle/);
});

/** Make the next write to a key matching `prefix` fail: "before" it lands, or "after" it lands (a lost reply). */
const failNextWrite = (prefix, when = "before") => evaluate(`window.__realSet ??= Storage.prototype.setItem; let failures = 1;
  Storage.prototype.setItem = function (key, value) {
    if (key.startsWith(${JSON.stringify(prefix)}) && failures > 0) {
      failures--;
      if (${JSON.stringify(when)} === "after") window.__realSet.call(this, key, value);
      throw new Error("IO error");
    }
    return window.__realSet.call(this, key, value);
  };
  return true;`);
const failNextCardWrite = () => failNextWrite("training:card:");
const errorShown = () => !evaluate(`return document.getElementById("saveError").classList.contains("hidden");`);
const focusedId = () => evaluate(`return document.activeElement?.id || document.activeElement?.tagName;`);
const visible = (id) => evaluate(`const node = document.getElementById(${JSON.stringify(id)});
  const box = node.getBoundingClientRect();
  return !node.closest(".hidden") && box.width > 0 && box.height > 0;`);
// A second due fork on its own card.
const forkB = { ...fork, id: "chesscom:1:21", createdAt: "2026-12-02" };
const fiveGames = Object.fromEntries(Array.from({ length: 5 }, (_, index) => [`training:game:g${index}`,
  { gameKey: `g${index}`, reviewedAt: index + 1, pgn: "*", decisions: 10, mistakes: [] }]));
const press = (id) => {
  ab("focus", `#${id}`);
  keys(["Enter"]);
};

check("re-review blocker 1: A's lost reply, then B, then Try again on A adds A's credit once", () => {
  for (const when of ["after", "split"]) {
    load({ ...base, ...cards(fork, forkB), "practice:progress": progress });
    // "after": both keys land and the reply is lost. "split": the card lands and the progress write fails.
    if (when === "after") failNextWrite("practice:progress", "after");
    else failNextWrite("practice:progress", "before");
    keys(FORK_KEYS);
    wait(1000);
    assert.equal(errorShown(), true, when);
    press("nextBtn");
    wait(500);
    ab("focus", "#board");
    keys(FORK_KEYS);
    wait(1000);
    press("nextBtn");
    wait(600);
    press("saveRetryBtn");
    wait(1000);
    const saved = stored("practice:progress");
    assert.deepEqual([saved.solves, saved.finds.fork], [5, 2], when);
    assert.equal(errorShown(), false, when);
    assert.match(text("recapStats"), /2 reviewed · 2 first try/, when);
  }
});

check("re-review major 2: a limit lowered mid-set leaves the next card's schedule untouched", () => {
  load({ ...base, ...cards(fork, forkB), "practice:progress": progress });
  evaluate(`localStorage.setItem("practice:settings", JSON.stringify({ dailyCap: 1 })); return true;`);
  keys(FORK_KEYS);
  wait(1000);
  press("nextBtn");
  wait(600);
  // B is not served: the set ends with A's recap.
  assert.equal(evaluate(`return document.getElementById("puzzleControls").classList.contains("hidden");`), true);
  assert.equal(stored(`training:card:${forkB.id}`).schedule.step, 1);
  assert.equal(stored(`training:card:${forkB.id}`).schedule.due, TODAY);
  assert.match(text("recapNotes"), /1 puzzle left for another day/);
  assert.match(text("recapStats"), /1 reviewed · 1 first try/);
});

const forkC = { ...fork, id: "chesscom:1:23", createdAt: "2026-12-03", phase: "endgame" };
function openWeaknesses() {
  if (!visible("panelReport")) ab("click", "#tabReportBtn");
  ab("wait", "#reportBody .report-row button");
}

function practicePhase(phase) {
  openWeaknesses();
  evaluate(`[...document.querySelectorAll("#reportBody .report-row")]
    .find((row) => row.textContent.startsWith("${phase}")).querySelector("button").click();`);
  ab("wait", "#hintBtn");
  ab("focus", "#board");
}

function solveEndgameInAnotherTab({ lowerLimit = false, expectedStep = 2 } = {}) {
  ab("tab", "new", `${url}/practice.html`);
  try {
    ab("wait", "#hintBtn");
    practicePhase("Endgame");
    keys(FORK_KEYS);
    ab("wait", "--fn", 'document.getElementById("rewardLine").textContent.includes("XP")');
    if (lowerLimit) {
      ab("fill", "#dailyCapInput", "2");
      ab("press", "Tab");
      ab("wait", "--fn", 'JSON.parse(localStorage.getItem("practice:settings"))?.dailyCap === 2');
    }
    assert.equal(stored(`training:card:${forkC.id}`).schedule.step, expectedStep);
  } finally {
    ab("tab", "close");
  }
  if (lowerLimit) ab("wait", "--fn", 'document.getElementById("dailyCapInput").value === "2"');
}

function expectRecapWithoutReviewing(card) {
  press("nextBtn");
  ab("wait", "--fn", 'document.getElementById("nextBtn").offsetWidth === 0');
  // If a stale queue served the card, reproduce the schedule damage before checking storage.
  if (visible("revealBtn")) {
    press("revealBtn");
    ab("eval", 'navigator.locks.request("chessbot-practice-data", () => true)');
  }
  assert.deepEqual(stored(`training:card:${card.id}`), card);
  assert.equal(visible("puzzleControls"), false);
  assert.match(text("recapStats"), /1 reviewed · 1 first try/);
}

for (const dailyCap of [20, 2]) {
  const change = dailyCap === 2 ? "unchanged" : "lowered";
  check(`daily review counts another Practice tab's endgame with the limit ${change}`, () => {
    const b = { ...forkB, phase: "opening" };
    load({ ...base, ...fiveGames, ...cards(fork, b, forkC), "practice:settings": { dailyCap }, "practice:progress": progress });
    keys(FORK_KEYS);
    ab("wait", "--text", "New find");
    solveEndgameInAnotherTab({ lowerLimit: dailyCap !== 2 });
    const credited = stored("practice:progress");
    assert.deepEqual([credited.solves, credited.finds.fork, credited.receipts.length], [5, 2, 2]);
    expectRecapWithoutReviewing(b);
    assert.deepEqual(stored("practice:progress"), credited);
    assert.equal(text("ringText"), "2 reviewed · 1 still due");
    assert.match(text("recapNotes"), /1 puzzle left for another day/);
    if (dailyCap === 2) assert.doesNotMatch(text("recapNotes"), /lowered/);
    practicePhase("Opening");
    assert.equal(text("sessionBadge"), "Extra practice · Opening");
  });
}

check("direct Weaknesses practice refreshes another tab's credit before offering XP", () => {
  const b = { ...forkB, phase: "opening" };
  const schedules = () => [fork, b, forkC].map((card) => stored(`training:card:${card.id}`).schedule);
  // B is due but the limit is full. C has already earned credit even with a slot left.
  for (const [initialCap, dailyCap, phase] of [[2, 2, "Opening"], [20, 2, "Opening"], [3, 3, "Endgame"]]) {
    load({ ...base, ...fiveGames, ...cards(fork, b, forkC), "practice:settings": { dailyCap: initialCap }, "practice:progress": progress });
    keys(FORK_KEYS);
    ab("wait", "--text", "New find");
    // Also cover credit arriving while Weaknesses is already open.
    if (dailyCap === 3) openWeaknesses();
    solveEndgameInAnotherTab({ lowerLimit: initialCap !== dailyCap });
    const before = schedules();
    const credited = stored("practice:progress");
    assert.deepEqual([credited.rating, credited.finds.fork, credited.receipts.length], [1231, 2, 2]);
    if (dailyCap === 2) {
      openWeaknesses(); // Check the report before starting a set can refresh it again.
      assert.equal(text("dueCount"), "1");
      assert.match(text("practiceSubtitle"), /^1 due today · 3 saved puzzles · 0 mastered/);
      assert.equal(evaluate('return document.getElementById("dailyCapInput").valueAsNumber;'), dailyCap);
    }
    practicePhase(phase); // Skip Next in the first tab.
    assert.deepEqual({
      badge: text("sessionBadge"), ring: text("ringText"), due: text("dueCount"),
      rating: text("ratingText").split(".")[0], cap: evaluate('return document.getElementById("dailyCapInput").valueAsNumber;'),
    }, {
      badge: `Extra practice · ${phase}`, ring: dailyCap === 2 ? "2 reviewed · 1 still due" : "2 of 3 reviewed",
      due: "1", rating: "Practice rating 1231", cap: dailyCap,
    });
    assert.doesNotMatch(evaluate('return document.getElementById("panelSession").innerText;'), /10 XP|XP a solve|New find/);
    if (dailyCap === 2) assert.match(text("ruleText"), /Daily limit reached/);
    assert.deepEqual(schedules(), before);
    assert.deepEqual(stored("practice:progress"), credited);
  }
});

function startEndgame(...list) {
  load({ ...base, ...fiveGames, ...cards(...list), "practice:settings": { dailyCap: 3 }, "practice:progress": progress });
  practicePhase("Endgame");
}

function expectExtraEndgame() {
  assert.equal(visible("ruleText"), true);
  assert.deepEqual([text("sessionBadge"), text("ruleText")],
    ["Extra practice · Endgame", "Extra practice · This puzzle isn't due."]);
  assert.doesNotMatch(evaluate('return document.getElementById("panelSession").innerText;'), /10 XP|XP a solve|New find/);
}

check("Endgame Next leaves a card mastered in another tab out of the first pass", () => {
  startEndgame({ ...fork, phase: "endgame" }, { ...forkC, schedule: { ...forkC.schedule, step: 4 } });
  assert.equal(text("sessionCounter"), "Puzzle 1 of 2");
  keys(FORK_KEYS);
  ab("wait", "--text", "New find");
  solveEndgameInAnotherTab({ expectedStep: 4 });
  const mastered = stored(`training:card:${forkC.id}`);
  const { step, mastered: done, due, lapses } = mastered.schedule;
  assert.deepEqual([step, done, due, lapses], [4, true, null, 0]);
  const credited = stored("practice:progress");
  expectRecapWithoutReviewing(mastered);
  assert.equal(text("sessionDoneTitle"), "Practice complete");
  assert.deepEqual(stored("practice:progress"), credited);
});

check("Endgame resumed through Today reflects another tab's credit and keeps the original save check", () => {
  startEndgame(fork, forkC);
  assert.equal(text("sessionBadge"), "Practice · Endgame");
  solveEndgameInAnotherTab();
  const saved = stored(`training:card:${forkC.id}`);
  const credited = stored("practice:progress");
  openWeaknesses();
  assert.equal(text("dueCount"), "1");
  ab("click", "#tabSessionBtn");
  assert.equal(text("ringText"), "1 of 2 reviewed");
  assert.match(text("ratingText"), /Practice rating 1216/);
  expectExtraEndgame();
  press("revealBtn");
  ab("eval", 'navigator.locks.request("chessbot-practice-data", () => true)');
  assert.deepEqual(stored(`training:card:${forkC.id}`), saved);
  assert.deepEqual(stored("practice:progress"), credited);
});

check("Endgame repeat is extra practice even when the first attempt was due", () => {
  startEndgame(forkC);
  press("revealBtn");
  press("nextBtn");
  ab("wait", "#hintBtn");
  assert.equal(text("sessionCounter"), "One more try");
  expectExtraEndgame();
  const failed = stored(`training:card:${forkC.id}`);
  keys(FORK_KEYS);
  ab("wait", "#nextBtn");
  assert.deepEqual(stored(`training:card:${forkC.id}`), failed);
  assert.deepEqual(stored("practice:progress"), progress);
});

check("Endgame drops a removed card but keeps early practice and the queued repeat", () => {
  const early = { ...forkC, schedule: { ...forkC.schedule, due: "2026-12-13" } };
  startEndgame({ ...fork, phase: "endgame" }, { ...forkB, phase: "endgame" }, early);
  press("revealBtn");
  ab("tab", "new", `${url}/practice.html`);
  try {
    evaluate(`localStorage.removeItem("training:card:${forkB.id}");`);
  } finally {
    ab("tab", "close");
  }
  press("nextBtn");
  ab("wait", "#hintBtn");
  assert.equal(text("sessionCounter"), "Puzzle 2 of 2");
  expectExtraEndgame();
  keys(FORK_KEYS);
  ab("wait", "#nextBtn");
  press("nextBtn");
  ab("wait", "#hintBtn");
  assert.equal(text("sessionCounter"), "One more try");
  expectExtraEndgame();
  assert.equal(stored(`training:card:${forkC.id}`).schedule.due, early.schedule.due);
  assert.equal(stored(`training:card:${forkB.id}`), undefined);
  assert.deepEqual(stored("practice:progress"), progress);
});

check("a cross-tab limit change preserves the local pending review and its repeat", () => {
  load({ ...base, ...fiveGames, ...cards(fork, forkB, forkC), "practice:progress": progress });
  failNextCardWrite();
  press("revealBtn");
  ab("wait", "#saveRetryBtn");
  solveEndgameInAnotherTab({ lowerLimit: true });
  press("nextBtn");
  ab("wait", "#hintBtn");
  assert.equal(text("sessionCounter"), "One more try");
  keys(FORK_KEYS);
  ab("wait", "#nextBtn");
  press("nextBtn");
  assert.equal(visible("backToDailyBtn"), false);
  assert.equal(errorShown(), true);
  press("saveRetryBtn");
  ab("wait", "--fn", 'document.activeElement.id === "sessionDoneTitle"');
  assert.deepEqual(stored(`training:card:${forkB.id}`).schedule, forkB.schedule);
  assert.equal(stored(`training:card:${fork.id}`).schedule.lapses, 1);
  assert.match(text("recapNotes"), /You found 1 more on retry/);
});

check("rolling back the local date skips tomorrow's card without a lapse", () => {
  load({ ...base, ...cards(fork, forkB), "practice:progress": progress });
  keys(FORK_KEYS);
  ab("wait", "--text", "New find");
  evaluate(`localStorage.setItem("test:now", "${new Date(2026, 11, 11, 23, 30).getTime()}");`);
  expectRecapWithoutReviewing(forkB);
  assert.match(text("sessionDoneText"), /Next review on Dec 12/);
  assert.doesNotMatch(text("recapNotes"), /limit/);
});

check("crossing midnight keeps the original set and offers newly due work after the recap", () => {
  const tomorrow = { ...forkC, schedule: { ...forkC.schedule, due: "2026-12-13" } };
  load({ ...base, ...cards(fork, forkB, tomorrow), "practice:progress": progress });
  keys(FORK_KEYS);
  ab("wait", "--text", "New find");
  evaluate(`localStorage.setItem("test:now", "${new Date(2026, 11, 13, 0, 1).getTime()}");`);
  press("nextBtn");
  assert.equal(text("sessionCounter"), "Puzzle 2 of 2");
  assert.equal(text("dueCount"), "2");
  keys(FORK_KEYS);
  ab("wait", "#nextBtn");
  press("nextBtn");
  ab("wait", "#backToDailyBtn");
  assert.match(text("recapStats"), /2 reviewed · 2 first try/);
  assert.equal(text("backToDailyBtn"), "Keep going (1)");
  assert.deepEqual(stored(`training:card:${tomorrow.id}`).schedule, tomorrow.schedule);
});

check("major 4: a failed save keeps its card out of Weaknesses practice and stays retryable", () => {
  load({ ...base, ...fiveGames, ...cards(fork), "practice:progress": progress });
  failNextCardWrite();
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(errorShown(), true);
  ab("click", "#tabReportBtn");
  wait(300);
  const middlegame = evaluate(`return [...document.querySelectorAll("#reportBody .report-row")]
    .find((row) => row.textContent.startsWith("Middlegame"))?.querySelector("button")?.textContent;`);
  assert.equal(middlegame, "No open puzzles");
  ab("click", "#tabSessionBtn");
  press("saveRetryBtn");
  wait(1000);
  assert.equal(stored("practice:progress").solves, 4);
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 2);
  assert.equal(errorShown(), false);
  assert.equal(focusedId(), "nextBtn");
});

check("minor 3 and major 5: across midnight with the lock held, the repeat and the recap survive", () => {
  const beforeMidnight = new Date(2026, 11, 12, 23, 59, 50).getTime();
  load({ ...base, ...cards(fork), "practice:progress": progress }, { now: beforeMidnight });
  const afterMidnight = new Date(2026, 11, 13, 0, 1, 0).getTime();
  evaluate(`localStorage.setItem("test:now", "${afterMidnight}");
    navigator.locks.request("chessbot-practice-data", () => new Promise((release) => { window.__release = release; }));
    return true;`);
  ab("click", "#revealBtn");
  wait(300);
  press("nextBtn");
  wait(400);
  assert.equal(text("sessionCounter"), "One more try");
  ab("focus", "#board");
  keys(FORK_KEYS);
  wait(800);
  press("nextBtn");
  wait(400);
  assert.equal(text("sessionDoneTitle"), "Saving…");
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 1);
  evaluate(`window.__release(); return true;`);
  wait(1000);
  const saved = stored(`training:card:${fork.id}`);
  assert.deepEqual([saved.schedule.lastReviewed, saved.schedule.lastResult], ["2026-12-13", "fail"]);
  assert.equal(text("sessionDoneTitle"), "Done for today");
  assert.match(text("recapStats"), /1 reviewed · 0 first try/);
  assert.match(text("recapNotes"), /You found 1 more on retry\./);
  assert.equal(focusedId(), "sessionDoneTitle");
});

check("minors 4 and 7: after Try again the recap shows the award, and focus lands on its heading", () => {
  for (const when of ["before", "after"]) {
    load({ ...base, ...cards(fork), "practice:progress": progress });
    // "before": the card write fails. "after": everything lands but the reply is lost.
    failNextWrite(when === "before" ? "training:card:" : "practice:progress", when);
    keys(FORK_KEYS);
    wait(1000);
    press("nextBtn");
    wait(600);
    assert.match(text("recapNotes"), /couldn't be saved/, when);
    press("saveRetryBtn");
    wait(1000);
    assert.equal(stored("practice:progress").solves, 4, when);
    assert.equal(errorShown(), false, when);
    assert.match(text("recapStats"), /1 reviewed · 1 first try · \+11 XP/, when);
    assert.match(text("recapNotes"), /New find: Fork\./, when);
    assert.doesNotMatch(text("recapNotes"), /couldn't be saved/, when);
    assert.equal(visible("recapMoment"), true, when);
    assert.equal(focusedId(), "sessionDoneTitle", when);
    assert.match(text("practiceStatus"), /Progress saved\. \+11 XP\./, when);
  }
});

for (const failure of ["rejected card", "lost reply", "split write"]) {
  check(`retry after a re-review reports the original result accurately: ${failure}`, () => {
    load({ ...base, ...cards(fork), "practice:progress": progress });
    if (failure === "rejected card") failNextCardWrite();
    else failNextWrite("practice:progress", failure === "lost reply" ? "after" : "before");
    keys(FORK_KEYS);
    ab("wait", "#saveRetryBtn");
    press("nextBtn");
    ab("wait", "#sessionDoneTitle");
    const beforeRetry = stored("practice:progress");
    assert.equal(beforeRetry.solves, failure === "lost reply" ? 4 : 3);
    // Re-review the original game, retaining any schedule and write mark that reached storage.
    const review = {
      game: base["training:game:chesscom:1"],
      puzzles: [{ ...fork, best: { uci: "b2b4", san: "b4", pv: ["b2b4"] } }],
    };
    ab("eval", `import("./training-store.js").then(({ saveReview, webStorageArea }) =>
      saveReview(webStorageArea(localStorage), ${JSON.stringify(review)}))`);
    const revised = stored(`training:card:${fork.id}`);
    assert.equal(revised.best.uci, "b2b4");
    press("saveRetryBtn");
    ab("wait", "--fn", 'document.activeElement.id === "sessionDoneTitle" && document.getElementById("practiceStatus").textContent');
    assert.equal(errorShown(), false);
    assert.deepEqual(stored(`training:card:${fork.id}`), revised);
    if (failure === "rejected card") {
      assert.deepEqual(stored("practice:progress"), progress);
      assert.deepEqual(revised.schedule, fork.schedule);
      assert.doesNotMatch(text("practiceStatus"), /Progress saved|XP/);
      assert.match(text("practiceStatus"), /changed this puzzle/);
      assert.equal(visible("recapStats"), false);
      return;
    }
    const saved = stored("practice:progress");
    if (failure === "lost reply") assert.deepEqual(saved, beforeRetry);
    assert.deepEqual([saved.solves, saved.finds.fork, saved.rated, saved.rating, saved.rev], [4, 1, 1, 1216, 1]);
    assert.deepEqual(saved.receipts, [revised.practiceWrite.token]);
    assert.equal(revised.practiceWrite.award.xp, 11);
    assert.deepEqual(revised.practiceWrite.rating, { before: 1200, after: 1216 });
    assert.equal(revised.schedule.step, 2);
    assert.equal(text("practiceStatus"), "Progress saved. +11 XP.");
    assert.doesNotMatch(text("practiceNotice"), /wasn't counted/);
    assert.match(text("recapStats"), /1 reviewed · 1 first try · \+11 XP/);
    assert.match(text("recapNotes"), /Practice rating 1216 \(\+16 this session\)\./);
    assert.match(text("recapNotes"), /New find: Fork\./);
    assert.equal(visible("recapMoment"), true);
    assert.equal(text("recapMove"), "Ne7+");
  });
}

check("mixed retry announces only confirmed credit and explains removed and superseded results", () => {
  load({ ...base, ...cards(fork, forkB, forkC), "practice:progress": progress });
  for (const message of ["progress.", "2 puzzles", "3 puzzles"]) {
    failNextCardWrite();
    keys(FORK_KEYS);
    ab("wait", "#saveRetryBtn");
    ab("wait", "--fn", `document.getElementById("saveError").textContent.includes("${message}")`);
    press("nextBtn");
  }
  evaluate(`localStorage.removeItem("training:card:${fork.id}");
    const key = "training:card:${forkB.id}";
    const newer = JSON.parse(localStorage.getItem(key));
    newer.schedule.due = "2026-12-14";
    localStorage.setItem(key, JSON.stringify(newer));`);
  press("saveRetryBtn");
  // announce() writes the live region in the next animation frame, after focus moves: wait for the message itself.
  ab("wait", "--fn", 'document.activeElement.id === "sessionDoneTitle" && document.getElementById("practiceStatus").textContent.includes("result saved")');
  assert.equal(errorShown(), false);
  assert.equal(stored("practice:progress").solves, 4);
  assert.match(text("practiceStatus"), /1 result saved\. \+11 XP\./);
  assert.match(text("practiceStatus"), /removed/);
  assert.match(text("practiceStatus"), /newer result/);
});

check("minor 5: the recap's practice rating follows the save order, not the attempt order", () => {
  load({ ...base, ...cards(fork, forkB), "practice:progress": progress });
  failNextCardWrite();
  keys(FORK_KEYS);
  wait(1000);
  press("nextBtn");
  wait(500);
  ab("focus", "#board");
  keys(FORK_KEYS);
  wait(1000);
  press("nextBtn");
  wait(600);
  press("saveRetryBtn");
  wait(1000);
  const rating = stored("practice:progress").rating;
  assert.equal(rating, 1231);
  assert.match(text("recapNotes"), /Practice rating 1231 \(\+31 this session\)\./);
});

check("owner decision: a hint, then the right move, leaves the practice rating where it was", () => {
  load({ ...base, ...cards(fork), "practice:progress": { ...progress, rating: 1250, rated: 2 } });
  ab("click", "#hintBtn");
  wait(300);
  ab("focus", "#board");
  keys(FORK_KEYS);
  wait(1000);
  const saved = stored("practice:progress");
  assert.deepEqual([saved.rating, saved.rated, saved.solves], [1250, 2, 3]);
  assert.equal(stored(`training:card:${fork.id}`).schedule.lastResult, "fail");
  assert.doesNotMatch(text("rewardLine"), /Practice rating/);
});

check("re-review minor 6: mastery bars carry no style attribute", () => {
  load({ ...base, ...cards(fork), "practice:progress": { ...progress, solves: 5, finds: { fork: 2 } } });
  keys(FORK_KEYS);
  wait(1000);
  ab("click", "#tabCollectionBtn");
  wait(300);
  const bars = evaluate(`return { styled: document.querySelectorAll(".mastery-fill[style], #panelCollection [style]").length,
    fills: [...document.querySelectorAll(".mastery-fill")].map((node) => node.dataset.fill),
    transform: getComputedStyle(document.querySelector(".mastery-fill")).transform };`);
  assert.equal(bars.styled, 0);
  // Three Fork finds of the 6 the next mark needs: half a bar.
  assert.deepEqual(bars.fills, ["5"]);
  assert.match(bars.transform, /^matrix\(0\.5, 0, 0, 1/);
});

check("re-review minor 7: at 768 px focusing See results keeps the board clear of the header", () => {
  ab("set", "viewport", "768", "1024");
  load({ ...base, ...cards(fork), "practice:progress": progress });
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(focusedId(), "nextBtn");
  const layout = evaluate(`const header = document.querySelector(".topbar").getBoundingClientRect();
    const board = document.getElementById("board").getBoundingClientRect();
    const next = document.getElementById("nextBtn").getBoundingClientRect();
    return { position: getComputedStyle(document.querySelector(".topbar")).position,
      clear: header.bottom <= board.top || header.bottom <= 0,
      nextVisible: next.top >= 0 && next.bottom <= innerHeight };`);
  ab("set", "viewport", "1440", "900");
  assert.deepEqual(layout, { position: "static", clear: true, nextVisible: true });
});

check("the focused See results button stays in view after a first award wraps", () => {
  for (const [width, height] of [[768, 1024], [390, 844]]) {
    ab("set", "viewport", String(width), String(height));
    load({ ...base, ...cards(fork), "practice:progress": progress });
    keys(FORK_KEYS);
    ab("wait", "--text", "See collection");
    assert.equal(focusedId(), "nextBtn");
    const box = evaluate('return document.activeElement.getBoundingClientRect();');
    assert.ok(box.top >= 0 && box.bottom <= height, `${width}px: See results at ${box.top}–${box.bottom}`);
  }
  ab("set", "viewport", "1440", "900");
});

check("minors 10 and 11: the side to move is shown, and squares are spoken from the board as drawn", () => {
  load({ ...base, ...cards(fork), "practice:progress": progress });
  assert.match(text("puzzleContext"), /^White to move · Move 31/);
  assert.equal(visible("puzzleContext"), true);
  keys(FORK_KEYS);
  wait(1000);
  ab("focus", "#board");
  // The cursor is back at a1 after the solve; d5 is empty now that the knight stands on e7.
  keys(["ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"]);
  wait(200);
  assert.equal(text("practiceStatus"), "d5, empty");
  keys(["ArrowRight", "ArrowUp", "ArrowUp"]);
  wait(200);
  assert.equal(text("practiceStatus"), "e7, white knight");
});

check("minor 11: at 390 px the count and side sit visibly above the board without horizontal scrolling", () => {
  ab("set", "viewport", "390", "844");
  load({ ...base, ...cards(fork, reviewedToday), "practice:progress": progress });
  const layout = evaluate(`const status = document.getElementById("boardStatus").getBoundingClientRect();
    const count = document.getElementById("boardStatusCount").getBoundingClientRect();
    const side = document.getElementById("sideToMove").getBoundingClientRect();
    const board = document.getElementById("board").getBoundingClientRect();
    return { above: status.height > 0 && status.bottom <= board.top, countShown: count.width > 0, sideShown: side.width > 0,
      width: document.documentElement.scrollWidth, count: document.getElementById("boardStatusCount").textContent,
      side: document.getElementById("sideToMove").textContent };`);
  ab("set", "viewport", "1440", "900");
  assert.deepEqual(layout, {
    above: true, countShown: true, sideShown: true, width: 390, count: "1 of 2 reviewed", side: "White to move",
  });
});

check("desktop: the board sits centred in its frame and the page fits a laptop window", () => {
  // The frame's left edge to the rail (or the rank gutter on Practice), and the board's right edge to the frame's.
  const measure = `const frame = document.querySelector(".board-frame").getBoundingClientRect();
    const board = document.getElementById("boardThemeWrap").getBoundingClientRect();
    const first = document.querySelector(".board-grid > :not(:empty)").getBoundingClientRect();
    return { left: Math.round(first.left - frame.left), right: Math.round(frame.right - board.right),
      board: Math.round(board.width), scrolls: document.documentElement.scrollHeight > innerHeight };`;
  const results = {};
  for (const [width, height] of [[1440, 900], [1280, 800]]) {
    ab("set", "viewport", String(width), String(height));
    load({ ...base, ...cards(fork), "practice:progress": progress });
    results[`practice ${width}`] = evaluate(measure);
    // No game is needed: the review lays out its empty board the same way. Its board size follows the window height.
    ab("open", `${url}/review.html`);
    wait(800);
    results[`review ${width}`] = evaluate(measure);
    delete results[`review ${width}`].board;
  }
  ab("set", "viewport", "1440", "900");
  const centred = { left: 17, right: 17, scrolls: false };
  assert.deepEqual(results, {
    "practice 1440": { ...centred, board: 576 }, "review 1440": centred,
    "practice 1280": { ...centred, board: 576 }, "review 1280": centred,
  });
});

check("Today minor: a limit filled in another tab removes the 10 XP offer without a click", () => {
  load({ ...base, ...cards(fork, reviewedToday), "practice:settings": { dailyCap: 2 }, "practice:progress": progress });
  assert.match(text("ruleText"), /10 XP/);
  // A same-document write fires no storage event, so the other tab's write comes from a real second tab.
  const doneElsewhere = { ...fork, id: "chesscom:1:98", schedule: { ...fork.schedule, due: "2026-12-15", lastReviewed: TODAY } };
  const tabs = () => JSON.parse(ab("tab", "list", "--json"));
  const listed = tabs();
  const first = (listed.data?.tabs ?? listed.tabs ?? listed).find((tab) => tab.active)?.tabId;
  ab("tab", "new", "--label", "writer", `${url}/icons/brand-mark.svg`);
  evaluate(`localStorage.setItem(${JSON.stringify(`training:card:${doneElsewhere.id}`)}, ${JSON.stringify(JSON.stringify(doneElsewhere))}); return true;`);
  ab("tab", "close", "writer");
  if (first) ab("tab", first);
  wait(1500);
  const rule = evaluate(`const node = document.getElementById("ruleText"); return { text: node.textContent, hidden: node.classList.contains("hidden") };`);
  assert.equal(rule.hidden, false);
  assert.doesNotMatch(rule.text, /10 XP/);
  assert.match(rule.text, /Daily limit reached/);
});

// The pages are served from a child process: the agent-browser calls below block this one.
const SERVER = String.raw`import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const [root, types] = [process.argv[2], JSON.parse(process.argv[3])];
const server = createServer(async (request, response) => {
  try {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)).replace(/^[/]+/, "");
    const body = await readFile(join(root, path));
    response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));`;
const scriptDir = await mkdtemp(join(tmpdir(), "practice-check-"));
const clockScript = join(scriptDir, "clock.js");
await writeFile(clockScript, CLOCK);
const serverScript = join(scriptDir, "server.mjs");
await writeFile(serverScript, SERVER);
const server = spawn(process.execPath, [serverScript, root, JSON.stringify(TYPES)], { stdio: ["ignore", "pipe", "inherit"] });
const port = await new Promise((resolve) => server.stdout.once("data", (data) => resolve(String(data).trim())));
url = `http://127.0.0.1:${port}`;
try {
  try {
    ab("close");
  } catch {
    // No session yet.
  }
  execFileSync("agent-browser", ["--session", SESSION, "--init-script", clockScript, "open", "about:blank"], { encoding: "utf8" });
  ab("set", "viewport", "1440", "900");
  let failed = 0;
  // CHECK_ONLY=<text> runs only the checks whose name contains it.
  const only = process.env.CHECK_ONLY;
  const selected = only ? checks.filter(({ name }) => name.includes(only)) : checks;
  for (const { name, fn } of selected) {
    try {
      fn();
      console.log(`ok - ${name}`);
    } catch (error) {
      failed++;
      console.log(`not ok - ${name}\n  ${String(error.message).split("\n").join("\n  ")}`);
    }
  }
  console.log(`${selected.length - failed} of ${selected.length} passed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  try {
    ab("close");
  } catch {
    // Already closed.
  }
  server.kill();
}
