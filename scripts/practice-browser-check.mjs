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

const failNextCardWrite = () => evaluate(`window.__realSet = Storage.prototype.setItem; let failures = 1;
  Storage.prototype.setItem = function (key, value) {
    if (key.startsWith("training:card:") && failures-- > 0) throw new Error("IO error");
    return window.__realSet.call(this, key, value);
  };
  return true;`);
const errorShown = () => !evaluate(`return document.getElementById("saveError").classList.contains("hidden");`);

check("minor 7: after Try again the recap shows the saved result", () => {
  load({ ...base, ...cards(fork), "practice:progress": progress });
  failNextCardWrite();
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(errorShown(), true);
  ab("click", "#nextBtn");
  wait(600);
  assert.match(text("recapNotes"), /couldn't be saved/);
  ab("click", "#saveRetryBtn");
  wait(1000);
  assert.equal(stored("practice:progress").solves, 4);
  assert.equal(errorShown(), false);
  assert.doesNotMatch(text("recapNotes"), /couldn't be saved/);
  assert.match(text("recapStats"), /1 reviewed · 1 first try · \+11 XP/);
  assert.equal(evaluate(`return document.activeElement.closest(".hidden") === null;`), true);
});

check("major 4: a failed save stays retryable and keeps its card out of a new set", () => {
  load({ ...base, ...cards(fork), "practice:progress": progress });
  failNextCardWrite();
  keys(FORK_KEYS);
  wait(1000);
  ab("click", "#nextBtn");
  wait(600);
  // A new set (here from a new daily limit) must not offer the card whose result is still unsaved.
  evaluate(`const input = document.getElementById("dailyCapInput"); input.value = "21"; input.dispatchEvent(new Event("change")); return true;`);
  wait(400);
  assert.equal(evaluate(`return document.getElementById("puzzleControls").classList.contains("hidden");`), true);
  assert.equal(text("sessionDoneTitle"), "Waiting to save");
  assert.equal(errorShown(), true);
  ab("click", "#saveRetryBtn");
  wait(1000);
  assert.equal(stored("practice:progress").solves, 4);
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 2);
  assert.equal(errorShown(), false);
});

check("major 5: a move entered after midnight is recorded on the new day, and a held lock never loses it", () => {
  const beforeMidnight = new Date(2026, 11, 12, 23, 59, 50).getTime();
  load({ ...base, ...cards(fork), "practice:progress": progress }, { now: beforeMidnight });
  // The clock passes midnight while the puzzle is open, and another tab holds the practice lock.
  const afterMidnight = new Date(2026, 11, 13, 0, 1, 0).getTime();
  evaluate(`localStorage.setItem("test:now", "${afterMidnight}");
    navigator.locks.request("chessbot-practice-data", () => new Promise((release) => { window.__release = release; }));
    return true;`);
  keys(FORK_KEYS);
  wait(600);
  ab("click", "#nextBtn");
  wait(400);
  assert.equal(text("sessionDoneTitle"), "Saving…");
  // Nothing has been written yet; releasing the lock lets the save finish without a reload.
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 1);
  evaluate(`window.__release(); return true;`);
  wait(1000);
  const saved = stored(`training:card:${fork.id}`);
  assert.equal(saved.schedule.lastReviewed, "2026-12-13");
  assert.equal(stored("practice:progress").lastDay, "2026-12-13");
  assert.equal(stored("practice:progress").solves, 4);
  assert.notEqual(text("sessionDoneTitle"), "Saving…");
});

check("major 6: a stored null progress record is left untouched while the schedule saves", () => {
  load({ ...base, ...cards(fork), "practice:progress": null });
  keys(FORK_KEYS);
  wait(1000);
  assert.equal(evaluate(`return localStorage.getItem("practice:progress");`), "null");
  assert.equal(stored(`training:card:${fork.id}`).schedule.step, 2);
  assert.doesNotMatch(text("rewardLine"), /XP/);
});

check("minors 10 and 11: the side to move is shown, and squares are spoken from the board as drawn", () => {
  load({ ...base, ...cards(fork), "practice:progress": progress });
  assert.equal(text("sideToMove"), "White to move");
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

check("minor 11: at 390 px the count and side sit above the board without horizontal scrolling", () => {
  ab("set", "viewport", "390", "844");
  load({ ...base, ...cards(fork, reviewedToday), "practice:progress": progress });
  const layout = evaluate(`const status = document.getElementById("boardStatus").getBoundingClientRect();
    const board = document.getElementById("board").getBoundingClientRect();
    return { above: status.bottom <= board.top, width: document.documentElement.scrollWidth, count: document.getElementById("boardStatusCount").textContent };`);
  assert.deepEqual(layout, { above: true, width: 390, count: "1 of 2 reviewed" });
  ab("set", "viewport", "1440", "900");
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
  for (const { name, fn } of checks) {
    try {
      fn();
      console.log(`ok - ${name}`);
    } catch (error) {
      failed++;
      console.log(`not ok - ${name}\n  ${String(error.message).split("\n").join("\n  ")}`);
    }
  }
  console.log(`${checks.length - failed} of ${checks.length} passed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  try {
    ab("close");
  } catch {
    // Already closed.
  }
  server.kill();
}
