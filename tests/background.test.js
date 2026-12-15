// Regression tests for the Chess.com lookup behind the ChessBot Review button. The real Chrome and Firefox
// background scripts run in a vm with fake extension APIs, a fake fetch and a virtual clock: no network, no waiting.
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const GAME_ID = "123456789";
const FIREFOX_TEXT = "NetworkError when attempting to fetch resource.";
const CHROME_TEXT = "Failed to fetch";
// Header names a page may send cross-origin without a CORS preflight (Fetch spec "CORS-safelisted request-header").
const SAFELISTED = new Set(["accept", "accept-language", "content-language", "content-type", "range"]);
// Firefox stops an idle MV3 event page after 30 s, even with a fetch in flight.
const EVENT_PAGE_LIMIT_MS = 30000;

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: new Map() });
const game = { url: `https://www.chess.com/game/live/${GAME_ID}`, pgn: "1. e4 e5 *", white: { username: "AliceTest" }, black: { username: "BobTest" } };

// Timers fire in due order once the microtask queue drains, and Date.now() jumps to each timer's due time.
function virtualClock() {
  const start = Date.UTC(2026, 11, 14, 12);
  let now = start;
  let seq = 0;
  let pending = false;
  const timers = [];
  const pump = () => {
    if (pending) return;
    pending = true;
    setImmediate(() => {
      pending = false;
      if (!timers.length) return;
      timers.sort((a, b) => a.due - b.due || a.id - b.id);
      const next = timers.shift();
      now = Math.max(now, next.due);
      next.fn();
      if (timers.length) pump();
    });
  };
  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  return {
    Date: FakeDate,
    elapsed: () => now - start,
    setTimeout(fn, ms = 0) {
      const id = ++seq;
      timers.push({ id, due: now + Math.max(0, Number(ms) || 0), fn });
      pump();
      return id;
    },
    clearTimeout(id) {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
  };
}

// A fetch that never answers, like a stalled connection; it only settles when its signal aborts.
function stalledFetch(_url, opts = {}) {
  return new Promise((_resolve, reject) => {
    opts.signal?.addEventListener("abort", () => reject(opts.signal.reason ?? new DOMException("aborted", "AbortError")));
  });
}

const pick = (data, keys) => structuredClone(keys == null ? data
  : Object.fromEntries([].concat(keys).filter((key) => key in data).map((key) => [key, data[key]])));

function loadBackground(variant, fetchImpl, stored = {}) {
  const file = new URL(variant === "firefox" ? "browsers/firefox/background.js" : "background.js", ROOT);
  const clock = virtualClock();
  const listeners = {};
  const calls = [];
  const warnings = [];
  const tabs = [];
  const api = {
    runtime: { onMessage: { addListener: (fn) => { listeners.message = fn; } }, getURL: (p) => p },
    storage: { local: { get: async (keys) => pick(stored, keys), set: async (entries) => { Object.assign(stored, structuredClone(entries)); } } },
    tabs: { create: async (options) => { tabs.push(options); } },
    action: { onClicked: { addListener() {} } },
  };
  const context = vm.createContext({
    console: { ...console, warn: (...args) => warnings.push(args), error: (...args) => warnings.push(args) },
    URL, Math, JSON, Promise, Array, Set, Map, String, Number, Error, TypeError, SyntaxError, Boolean, Object, DOMException,
    encodeURIComponent, AbortController,
    // AbortSignal.timeout on the virtual clock, so a request timeout costs no real time.
    AbortSignal: {
      timeout(ms) {
        const controller = new AbortController();
        clock.setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
        return controller.signal;
      },
    },
    Date: clock.Date,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetch: (url, opts = {}) => {
      calls.push({ url: String(url), opts, at: clock.elapsed() });
      return fetchImpl(url, opts, calls.length, (ms) => new Promise((resolve) => clock.setTimeout(resolve, ms)));
    },
    chrome: variant === "chrome" ? api : undefined,
    browser: variant === "firefox" ? api : undefined,
  });
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file.pathname });
  const open = (users = ["AliceTest"]) => new Promise((resolve) => {
    const out = listeners.message({ type: "OPEN_GAME_REVIEW", gameId: GAME_ID, username: users[0], candidateUsernames: users }, {}, resolve);
    if (out && typeof out.then === "function") out.then(resolve);
  });
  return { open, calls, warnings, tabs, stored, elapsed: clock.elapsed };
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: lookup requests carry only CORS-safelisted headers, so they work without the api.chess.com host permission`, async () => {
    const bg = loadBackground(variant, async () => json(200, { games: [game] }));
    const response = await bg.open();
    assert.equal(response.ok, true);
    assert.ok(bg.calls.length > 0);
    for (const { opts } of bg.calls) {
      for (const name of Object.keys(opts.headers ?? {})) {
        assert.ok(SAFELISTED.has(name.toLowerCase()), `header "${name}" forces a preflight that api.chess.com rejects`);
      }
    }
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: one transient failure among clean lookups still reports "not found yet"`, async () => {
    const bg = loadBackground(variant, async (_url, _opts, n) => {
      if (n === 1) throw new TypeError(FIREFOX_TEXT);
      return json(200, { games: [], archives: [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.match(response.error, /not found yet/);
  });

  test(`${variant}: a stalled request times out with a readable message before the 30 s event-page limit`, { timeout: 3000 }, async () => {
    const bg = loadBackground(variant, stalledFetch);
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.match(response.error, /Chess\.com/);
    assert.doesNotMatch(response.error, /abort/i);
    assert.ok(bg.elapsed() < EVENT_PAGE_LIMIT_MS, `lookup took ${bg.elapsed()} ms`);
    for (const { opts } of bg.calls) assert.ok(opts.signal, "fetch called without an AbortSignal");
  });

  test(`${variant}: a slow "not found" lookup for three players ends before the 30 s event-page limit`, async () => {
    const bg = loadBackground(variant, (_url, _opts, _n, wait) => wait(1500).then(() => json(200, { games: [], archives: [] })));
    const response = await bg.open(["AliceTest", "AccountTest", "BobTest"]);
    assert.equal(response.ok, false);
    assert.match(response.error, /not found yet/);
    assert.ok(bg.elapsed() < EVENT_PAGE_LIMIT_MS, `lookup took ${bg.elapsed()} ms`);
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: the first lookup request goes out without the 3 s fallback delay`, async () => {
    const bg = loadBackground(variant, async () => json(200, { games: [game] }));
    const response = await bg.open();
    assert.equal(response.ok, true);
    assert.equal(bg.calls[0].at, 0, `waited ${bg.calls[0].at} ms before the first request`);
    assert.equal(bg.elapsed(), 0);
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: a network failure shows ChessBot's own message and keeps the browser's text in the console`, async () => {
    const raw = variant === "firefox" ? FIREFOX_TEXT : CHROME_TEXT;
    const bg = loadBackground(variant, async () => { throw new TypeError(raw); });
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.equal(response.error, "Couldn't reach Chess.com. Check your connection, then click again.");
    assert.ok(bg.warnings.some((args) => args.some((a) => String(a?.message ?? a).includes(raw))), "raw error not logged");
  });

  test(`${variant}: a malformed JSON body gets a readable message`, async () => {
    const bg = loadBackground(variant, async () => ({ ok: true, status: 200, json: async () => JSON.parse('{"games": [ {"url": ') }));
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.match(response.error, /Chess\.com/);
    assert.doesNotMatch(response.error, /JSON|unexpected|token/i);
    assert.ok(bg.warnings.length > 0, "parse error not logged");
  });

  test(`${variant}: a JSON null body is an unreadable answer, not a property-access error`, async () => {
    const bg = loadBackground(variant, async () => json(200, null));
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.equal(response.error, "Chess.com sent a response ChessBot couldn't read. Click again in a moment.");
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: a game in the previous month is still found when the first request is dropped`, async () => {
    const bg = loadBackground(variant, async (url, _opts, n) => {
      if (n === 1) throw new TypeError(FIREFOX_TEXT);
      // Only the previous month's archive holds the game.
      const prev = new Date(Date.UTC(2026, 10, 1));
      const prevPath = `/games/${prev.getUTCFullYear()}/${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
      return json(200, { games: url.endsWith(prevPath) ? [game] : [], archives: [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, true, response.error);
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: HTTP 500 on every request reports the server error, not "not found yet"`, async () => {
    const bg = loadBackground(variant, async () => json(500, null));
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.equal(response.error, "Chess.com returned HTTP 500. Click again in a moment.");
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: lookups for the same game at the same time share one set of requests and open one tab`, async () => {
    const bg = loadBackground(variant, (_url, _opts, _n, wait) => wait(500).then(() => json(200, { games: [game] })));
    const responses = await Promise.all([bg.open(), bg.open(), bg.open()]);
    assert.deepEqual(responses.map((r) => r.ok), [true, true, true]);
    assert.equal(bg.calls.length, 1);
    assert.equal(bg.tabs.length, 1);
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: an HTTP 429 waits for Retry-After before asking again`, async () => {
    const bg = loadBackground(variant, async (_url, _opts, n) => {
      if (n === 1) return { ok: false, status: 429, json: async () => null, headers: new Map([["retry-after", "2"]]) };
      return json(200, { games: [game] });
    });
    const response = await bg.open();
    assert.equal(response.ok, true, response.error);
    assert.equal(bg.calls.length, 2);
    assert.equal(bg.calls[1].at, 2000, `asked again after ${bg.calls[1].at} ms`);
  });

  test(`${variant}: a Retry-After past the lookup budget is not waited for`, async () => {
    const bg = loadBackground(variant, async () => ({ ok: false, status: 429, json: async () => null, headers: new Map([["retry-after", "120"]]) }));
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.match(response.error, /busy|429/);
    assert.ok(bg.elapsed() < EVENT_PAGE_LIMIT_MS);
  });
}

// Malformed rows from the adversarial report's N3 table. Each sits next to a valid row, which must still be found,
// and alone, which must end in a readable message.
const MALFORMED_ROWS = {
  "url is a number": { ...game, url: 12 },
  "white username is a number": { ...game, white: { username: 12 } },
  "no players": { url: game.url, pgn: game.pgn },
  "another host with the same ID": { ...game, url: `https://example.invalid/${GAME_ID}` },
};

for (const variant of ["chrome", "firefox"]) {
  for (const [label, row] of Object.entries(MALFORMED_ROWS)) {
    test(`${variant}: a malformed row (${label}) is skipped and its valid sibling still opens`, async () => {
      const bg = loadBackground(variant, async () => json(200, { games: [row, game], archives: [] }));
      const response = await bg.open();
      assert.equal(response.ok, true, response.error);
    });

    test(`${variant}: a malformed row (${label}) alone ends in a readable message`, async () => {
      const bg = loadBackground(variant, async () => json(200, { games: [row], archives: [] }));
      const response = await bg.open();
      assert.equal(response.ok, false);
      assert.match(response.error, /^(Game #\d+ was not found yet|Chess\.com sent a response)/);
    });
  }

  test(`${variant}: a chess960 game is refused with a readable message`, async () => {
    const bg = loadBackground(variant, async () => json(200, { games: [{ ...game, rules: "chess960" }] }));
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.equal(response.error, "ChessBot reviews standard chess games only, and this game was played as chess960.");
  });

  test(`${variant}: a null archive entry is skipped and the valid month after it is still read`, async () => {
    const older = "https://api.chess.com/pub/player/alicetest/games/2026/06";
    const bg = loadBackground(variant, async (url) => {
      if (url.endsWith("/games/archives")) return json(200, { archives: [null, older] });
      return json(200, { games: url === older ? [game] : [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, true, response.error);
  });
}

for (const variant of ["chrome", "firefox"]) {
  test(`${variant}: an opened game becomes the active game but leaves the recent list for the review page to update`, async () => {
    const recentGames = Array.from({ length: 15 }, (_, i) => ({ gameId: String(i + 1), pgn: "1. e4 *" }));
    const bg = loadBackground(variant, async () => json(200, { games: [{ ...game, pgn: "1. e5 *" }] }), { recentGames });
    const response = await bg.open();
    assert.equal(response.ok, true);
    assert.equal(bg.stored.activeGame.gameId, GAME_ID);
    assert.deepEqual(bg.stored.recentGames, recentGames, "an unparsed game must not evict a recent one");
  });
}

// Review finding: a clean answer for one month used to hide a server error on another month that could hold the game.
for (const variant of ["chrome", "firefox"]) {
  const prevPath = "/games/2026/11";
  for (const [status, expected] of [[500, /^Chess\.com returned HTTP 500/], [429, /^Chess\.com is busy/]]) {
    test(`${variant}: an HTTP ${status} on the previous month is reported even though the current month answered`, async () => {
      const bg = loadBackground(variant, async (url) => {
        if (url.endsWith(prevPath) || url.endsWith("/archives")) return { ok: false, status, json: async () => null, headers: new Map() };
        return json(200, { games: [] });
      });
      const response = await bg.open();
      assert.equal(response.ok, false);
      assert.match(response.error, expected);
    });
  }

  test(`${variant}: a stale username that 404s does not hide an HTTP 500 for the real player`, async () => {
    const bg = loadBackground(variant, async (url) => {
      if (url.includes("/oldname/")) return { ok: false, status: 404, json: async () => null, headers: new Map() };
      return { ok: false, status: 500, json: async () => null, headers: new Map() };
    });
    const response = await bg.open(["OldName", "AliceTest"]);
    assert.equal(response.ok, false);
    assert.match(response.error, /^Chess\.com returned HTTP 500/);
  });
}

// Final review M4: the lookup kept asking on its own schedule during the cooldown Chess.com asked for.
for (const variant of ["chrome", "firefox"]) {
  const busy = (seconds) => async () => ({ ok: false, status: 429, json: async () => null, headers: new Map(seconds ? [["retry-after", String(seconds)]] : []) });

  test(`${variant}: a persistent 429 with a cooldown longer than the lookup stops after the first request`, async () => {
    const bg = loadBackground(variant, busy(120));
    const response = await bg.open();
    assert.match(response.error, /^Chess\.com is busy/);
    assert.deepEqual(bg.calls.map((call) => call.at), [0]);
  });

  test(`${variant}: a persistent 429 with a short cooldown is waited out once, then the lookup stops`, async () => {
    const bg = loadBackground(variant, busy(5));
    const response = await bg.open(["AliceTest", "BobTest"]);
    assert.match(response.error, /^Chess\.com is busy/);
    assert.deepEqual(bg.calls.map((call) => call.at), [0, 5000]);
  });

  test(`${variant}: a 429 without Retry-After stops the lookup at once`, async () => {
    const bg = loadBackground(variant, busy(0));
    const response = await bg.open();
    assert.match(response.error, /^Chess\.com is busy/);
    assert.equal(bg.calls.length, 1);
  });

  // Final review N4: an earlier matching row with blank PGN masked a ready copy in the same month.
  test(`${variant}: an empty matching row does not mask a later row with a ready PGN`, async () => {
    const empty = { ...game, pgn: "   " };
    const bg = loadBackground(variant, async (url) => {
      if (url.endsWith("/games/archives")) return json(200, { archives: [] });
      const games = url.includes("/2026/12") ? [empty, game] : [];
      return json(200, { games });
    });
    const response = await bg.open(["AliceTest"]);
    assert.equal(response.ok, true);
    assert.equal(bg.stored.activeGame.pgn, "1. e4 e5 *");
  });
}

// Audit 2026-12-15: one try wrapped the whole older-month search, so one failed month ended it, and only the first
// player's archive list was read.
for (const variant of ["chrome", "firefox"]) {
  const archiveList = (user, months) => months.map((m) => `https://api.chess.com/pub/player/${user}/games/${m}`);
  const failed = (status) => ({ ok: false, status, json: async () => null, headers: new Map() });

  test(`${variant}: an HTTP 500 for one older month does not stop the search, and a later month's game still opens`, async () => {
    const bg = loadBackground(variant, async (url) => {
      if (url.endsWith("/games/archives")) return json(200, { archives: archiveList("alicetest", ["2026/06", "2026/07", "2026/08"]) });
      if (url.endsWith("/2026/08")) return failed(500);
      return json(200, { games: url.endsWith("/2026/06") ? [game] : [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, true, response.error);
    const urls = bg.calls.map((call) => call.url);
    assert.ok(urls.findIndex((u) => u.endsWith("/2026/06")) > urls.findIndex((u) => u.endsWith("/2026/08")));
  });

  test(`${variant}: an HTTP 500 for one older month among clean ones reports "not found yet"`, async () => {
    const bg = loadBackground(variant, async (url) => {
      if (url.endsWith("/games/archives")) return json(200, { archives: archiveList("alicetest", ["2026/06", "2026/07", "2026/08"]) });
      if (url.endsWith("/2026/07")) return failed(500);
      return json(200, { games: [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.match(response.error, /not found yet/);
    assert.ok(bg.calls.some((call) => call.url.endsWith("/2026/06")), "the month after the failed one was not read");
  });

  test(`${variant}: an HTTP 500 for every older month is still reported when nothing older could be read`, async () => {
    const bg = loadBackground(variant, async (url) => {
      if (url.endsWith("/games/archives")) return json(200, { archives: archiveList("alicetest", ["2026/06", "2026/07"]) });
      if (url.endsWith("/2026/06") || url.endsWith("/2026/07")) return failed(500);
      return json(200, { games: [] });
    });
    const response = await bg.open();
    assert.equal(response.ok, false);
    assert.equal(response.error, "Chess.com returned HTTP 500. Click again in a moment.");
  });

  test(`${variant}: a failed archive list for the first player does not stop the second player's older months`, async () => {
    const bg = loadBackground(variant, async (url) => {
      if (url.includes("/alicetest/games/archives")) return failed(500);
      if (url.includes("/bobtest/games/archives")) return json(200, { archives: archiveList("bobtest", ["2026/05"]) });
      return json(200, { games: url.includes("/bobtest/games/2026/05") ? [game] : [] });
    });
    const response = await bg.open(["AliceTest", "BobTest"]);
    assert.equal(response.ok, true, response.error);
    assert.equal(bg.stored.activeGame.username, "BobTest");
  });
}
