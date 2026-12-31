import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createBatchReview } from "../batch-review.js";
import { createBatchUi } from "../batch-ui.js";
import { ACCURACY_MODEL_VERSION } from "../engine.js";
import { batchOffer, trendSections } from "../trend-view.js";
import { LOSES_QUEEN, fakeReview, memoryArea, row } from "./fixtures/batch.js";
import { byText, fakeDocument } from "./fixtures/dom.js";

let document;
beforeEach(() => {
  document = globalThis.document = fakeDocument();
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { this.callback(); }
    disconnect() {}
  };
});
const settled = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await settled(5);
  }
  assert.fail("timed out");
}

/** The page around the feature: a list on screen, a queue on fake engines, and what the page was asked to do. */
function page({ rows = [1, 2, 3, 4].map((id) => row(5 - id, { opponent: `Rival${5 - id}`, moves: LOSES_QUEEN })), own = true, hasAccount = true, area = memoryArea(), taken = false, errors = () => [5] } = {}) {
  const asked = [];
  const list = { open: true, ready: true, player: { site: "chesscom", name: "me", label: "Me" }, rows, own, hasAccount };
  let ui = null;
  const batch = createBatchReview({
    area, engineId: "sf", review: fakeReview({ errors }), today: () => "2026-12-30",
    createPool: () => ({ closed: false, startError: null, abort() { this.closed = true; } }),
    reviewCache: { get: async () => null, put: async () => true },
    lock: { acquire: async () => (taken ? null : () => {}) },
    onChange: (snapshot) => ui.update(snapshot),
  });
  const dom = { gamesPanel: document.div(), gamesBody: document.div(), panel: document.div(), bar: document.div(), status: document.div() };
  ui = createBatchUi({
    batch, dom, getList: () => list,
    openGame: (item, ply) => { asked.push(["game", item.id, ply]); return ""; },
    openList: (player) => { asked.push(["list", player.name]); list.open = true; ui.sync(); },
    openSettings: () => asked.push(["settings"]), focusList: () => asked.push(["focus list"]),
  });
  ui.sync();
  return { ui, batch, dom, list, asked };
}
const input = (dom, value) => dom.panel.querySelectorAll("input").find((node) => node.getAttribute("value") === value);
const done = (dom) => until(() => dom.gamesPanel.classList.contains("has-batch-summary"));

test("from the button to the summary: form, status bar, recurring types, examples and practice", async () => {
  const { batch, dom, asked, ui } = page();
  await byText(dom.panel, "Review these games").click();
  assert.equal(document.activeElement, input(dom, "10"), "the form takes the focus");
  assert.match(dom.panel.textContent, /Fast pass\. Open any game for the full depth\./);
  assert.match(dom.panel.textContent, /Your mistakes are saved for practice/);
  assert.equal(dom.panel.querySelector("select").value, "12");
  assert.ok(byText(dom.panel, "Review 4 games"));

  await dom.panel.querySelector("form").fire("submit");
  assert.match(dom.panel.textContent, /Reviewing 4 games from this list/);
  assert.equal(document.activeElement, dom.panel.querySelector("[data-focus]"));
  assert.equal(dom.bar.classList.contains("hidden"), false);
  assert.ok(byText(dom.bar, "Pause"));
  assert.equal(dom.status.textContent, "Reviewing 4 games.");
  assert.equal(dom.gamesBody.getAttribute("aria-live"), "off");

  await done(dom);
  await settled();
  assert.equal(dom.gamesBody.getAttribute("aria-live"), "polite");
  assert.equal(dom.bar.classList.contains("hidden"), true, "the summary is already on screen");
  assert.match(dom.status.textContent, /4 games reviewed\. 4 Mistakes, Misses and Blunders/);
  const { recurring } = batch.snapshot().summary;
  assert.ok(recurring.length >= 1);
  assert.match(dom.panel.textContent, new RegExp(recurring[0].label));
  assert.match(dom.panel.textContent, /times in 4 of 4 games · /);
  const practice = byText(dom.panel, "Practice these");
  assert.equal(practice.getAttribute("href"), `./practice.html?theme=${recurring[0].id}`);
  assert.ok(practice.classList.contains("btn-primary"));

  const example = dom.panel.querySelectorAll(".batch-example")[1];
  await example.click();
  assert.equal(asked.at(-1)[0], "game");
  assert.equal(asked.at(-1)[2], 5);
  assert.equal(ui.focusSummary(), true);
  assert.equal(document.activeElement, example, "coming back lands on the example that was opened");
  await byText(dom.panel, "All games").click();
  assert.equal(dom.gamesPanel.classList.contains("has-batch-summary"), false);
  assert.ok(byText(dom.panel, "Review these games"));
  assert.deepEqual(asked.at(-1), ["focus list"]);
  assert.equal(ui.focusSummary(), false);
});

test("another player's list says before it starts that nothing is saved for practice", async () => {
  const { dom, asked } = page({ own: false, hasAccount: false });
  await byText(dom.panel, "Review these games").click();
  assert.match(dom.panel.textContent, /add no practice puzzles or weaknesses/);
  await byText(dom.panel, "save your username").click();
  assert.deepEqual(asked, [["settings"]]);
  await dom.panel.querySelector("form").fire("submit");
  await done(dom);
  assert.equal(byText(dom.panel, "Practice these"), null);
  assert.match(dom.panel.textContent, /Nothing was added to your practice/);
});

test("bullet is off, and with nothing ticked there is nothing to start", async () => {
  const { batch, dom } = page({ rows: [row(2, { timeClass: "bullet" }), row(1)] });
  await byText(dom.panel, "Review these games").click();
  assert.equal(input(dom, "bullet").checked, false);
  assert.ok(byText(dom.panel, "Review 1 game"));
  input(dom, "blitz").checked = false;
  await input(dom, "blitz").fire("change");
  const submit = byText(dom.panel, "Choose a time control");
  assert.equal(submit.disabled, true);
  await dom.panel.querySelector("form").fire("submit");
  assert.equal(batch.snapshot().phase, "idle");
  dom.panel.querySelector("select").value = "16";
  await dom.panel.querySelector("select").fire("change");
  assert.match(dom.panel.textContent, /up to 4 times as many positions/);
});

test("Escape closes the form and goes no further", async () => {
  const { dom } = page();
  await byText(dom.panel, "Review these games").click();
  const event = await input(dom, "10").fire("keydown", { key: "Escape" });
  assert.equal(event.stopped, true);
  assert.equal(document.activeElement, byText(dom.panel, "Review these games"));
  assert.equal((await document.activeElement.fire("keydown", { key: "Escape" })).stopped, false);
});

test("a second tab is told why it can't start, and keeps its form", async () => {
  const { dom } = page({ taken: true });
  await byText(dom.panel, "Review these games").click();
  await dom.panel.querySelector("form").fire("submit");
  assert.match(dom.panel.textContent, /Another tab is already reviewing games/);
  assert.equal(byText(dom.panel, "Review 4 games").disabled, false);
});

test("redrawing the list keeps the open form's choices", async () => {
  const { dom, ui } = page();
  await byText(dom.panel, "Review these games").click();
  const form = dom.panel.querySelector("form");
  input(dom, "blitz").checked = false;
  ui.sync();
  assert.equal(dom.panel.querySelector("form"), form);
  assert.equal(input(dom, "blitz").checked, false);
});

test("finished while the list was closed: the bar offers the summary until it is seen or dismissed", async () => {
  const { batch, dom, list, asked, ui } = page();
  await batch.start({ player: list.player, own: true, rows: list.rows });
  list.open = false;
  await done(dom);
  await settled(200);
  assert.equal(dom.bar.classList.contains("hidden"), false);
  await byText(dom.bar, "See what keeps happening").click();
  assert.deepEqual(asked, [["list", "me"]]);
  assert.equal(dom.bar.classList.contains("hidden"), true);
  list.open = false;
  ui.sync();
  assert.equal(dom.bar.classList.contains("hidden"), true, "it doesn't come back");
  // The next set, even one that starts behind an open game's review, is announced again.
  const free = batch.hold();
  await batch.start({ player: list.player, own: false, rows: list.rows });
  free();
  await until(() => batch.snapshot().phase === "done");
  assert.equal(dom.bar.classList.contains("hidden"), false);
  await byText(dom.bar, "Dismiss").click();
  assert.equal(dom.bar.classList.contains("hidden"), true);
});

test("pause, resume and cancel from the bar", async () => {
  const { batch, dom, list } = page();
  await batch.start({ player: list.player, own: true, rows: list.rows });
  await byText(dom.bar, "Pause").click();
  assert.match(dom.bar.textContent, /^Paused · 0 of 4 done/);
  await byText(dom.bar, "Resume").click();
  assert.equal(dom.status.textContent, "Reviewing goes on.");
  await byText(dom.bar, "Cancel").click();
  await settled();
  assert.equal(batch.snapshot().phase, "idle");
  assert.equal(dom.bar.classList.contains("hidden"), true);
  assert.equal(dom.status.textContent, "Reviewing stopped.");
});

test("a queue from before a reload is offered in the bar, and can be turned down", async () => {
  const items = [row(1), row(2)].map((item) => ({ id: item.id, color: "w", opponent: "Rival", payload: item.payload, status: "waiting" }));
  const stored = () => memoryArea({ batchReview: { version: 1, player: { site: "chesscom", name: "me", label: "Me" }, own: true, depth: 12, updatedAt: Date.now(), items } });
  const first = page({ area: stored() });
  await first.batch.offerStored();
  assert.match(first.dom.bar.textContent, /2 of 2 games by Me still to review\./);
  await byText(first.dom.bar, "Discard").click();
  assert.equal(first.dom.bar.classList.contains("hidden"), true);
  const second = page({ area: stored() });
  await second.batch.offerStored();
  await byText(second.dom.bar, "Continue").click();
  await done(second.dom);
});

test("the link from Practice opens the form once the list has loaded", async () => {
  const { ui, dom, list } = page();
  list.ready = false;
  ui.sync();
  assert.equal(dom.panel.classList.contains("hidden"), true);
  ui.requestForm(20);
  ui.sync();
  assert.equal(dom.panel.querySelector("form"), null);
  list.ready = true;
  ui.sync();
  assert.equal(input(dom, "20").checked, true);
  assert.equal(document.activeElement, input(dom, "20"));
  await byText(dom.panel, "Cancel").click();
  ui.sync();
  assert.equal(dom.panel.querySelector("form"), null, "it opens once");
});

test("the report's trend sections draw a dot per game with a table beside them", () => {
  const games = Array.from({ length: 6 }, (_, i) => ({
    gameKey: `chesscom:${i}`, date: `2026-11-0${i + 1}`, color: "w", result: 1, opponent: `R${i}`, accuracy: 60 + i, accuracyVersion: ACCURACY_MODEL_VERSION, opening: "Ruy Lopez",
  }));
  const [accuracy, openings] = trendSections(games);
  document.body.append(accuracy, openings);
  // Drawn when it has a size: the observer fires again once the chart is on the page.
  const again = trendSections(games)[0];
  assert.equal(accuracy.querySelectorAll("tr").length, 7);
  assert.match(accuracy.querySelector("svg").getAttribute("aria-label"), /Average 62\.5% over 6 games/);
  assert.equal(accuracy.querySelector("a").href, "./review.html?game=chesscom%3A5");
  assert.match(openings.textContent, /As WhiteOpeningGamesScoreAccuracyRuy Lopez6100%62\.5%/);
  assert.ok(again);
  const [none, noOpenings] = trendSections([]);
  assert.equal(none.querySelector("svg"), null);
  assert.match(noOpenings.textContent, /No saved game has an opening name yet/);
});

test("too few reviews: the report offers to review several at once", () => {
  const box = batchOffer({ needed: 5, games: 2 });
  assert.match(box.textContent, /after 5 reviewed games\. You've reviewed 2 so far/);
  assert.equal(byText(box, "Review your last 10 games").href, "./review.html?batch=10");
});
