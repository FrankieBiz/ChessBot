// The review queue on the page: "Review these games" and its form in a player's games list, the slim status bar while
// it runs, and "What keeps happening" when it is done. The queue itself is batch-review.js; this file only draws it.
import { BATCH_SIZES, FAST_DEPTH, selectRows, timeClassesIn } from "./batch-review.js";
import { depthNote, progressText, recurringMeta, summarySentence } from "./batch-summary.js";

const DEPTHS = [[12, "12 (Fast)"], [14, "14"], [16, "16 (Balanced)"], [18, "18 (Deep)"], [20, "20 (Maximum)"]];
const DRAW_EVERY_MS = 150;
const OTHER_TAB = "Another tab is already reviewing games. Wait for it to finish, or cancel it there.";
const ACTIVE = new Set(["running", "waiting", "paused", "stopping"]);

function el(tag, className = "", text = undefined, attributes = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function button(className, text, onClick) {
  const node = el("button", `btn ${className}`, text, { type: "button" });
  node.addEventListener("click", onClick);
  return node;
}

const samePlayer = (a, b) => Boolean(a && b) && a.site === b.site && a.name === b.name;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * @param {object} page
 * @param {object} page.batch the queue (createBatchReview)
 * @param {object} page.dom { gamesPanel, gamesBody, panel, bar, status }: the games list's section and rows, this
 *   feature's two empty containers, and a visually hidden live region
 * @param {() => object} page.getList the list on screen: { open, ready, player: { site, name, label }, rows, own, hasAccount }
 * @param {(item, ply) => string} page.openGame opens a queued game at a move; returns what went wrong, or ""
 * @param {(player) => void} page.openList opens a player's list
 * @param {() => void} page.openSettings
 * @param {() => void} page.focusList puts the focus back in the list
 */
export function createBatchUi({ batch, dom, getList, openGame, openList, openSettings, focusList }) {
  let snapshot = batch.snapshot();
  let formOpen = false;
  // The form to show as soon as the list arrives, for the link from Practice: { count }.
  let requested = null;
  // The summary was on screen, or was turned down: the status bar has nothing left to say.
  let seen = false;
  let barNote = "";
  let drawnKey = "";
  let drawTimer = null;
  let lastExample = null;

  /* The status bar. Its nodes stay, so the focus survives every update. */

  const barText = el("p", "batch-bar-text");
  const barProgress = el("progress", "batch-progress", undefined, { "aria-label": "Games reviewed" });
  const barMain = button("btn-secondary btn-sm", "", () => barActions().main?.());
  const barOther = button("btn-quiet btn-sm", "", () => barActions().other?.());
  const barButtons = el("div", "batch-bar-actions");
  barButtons.append(barMain, barOther);
  dom.bar.append(barText, barProgress, barButtons);

  function barActions() {
    switch (snapshot.phase) {
      case "offer": return {
        mainLabel: "Continue", main: continueStored,
        otherLabel: "Discard", other: () => batch.cancel(),
      };
      case "running":
      case "waiting": return { mainLabel: "Pause", main: () => batch.pause(), otherLabel: "Cancel", other: () => batch.cancel() };
      case "paused": return {
        mainLabel: snapshot.error ? "Try again" : "Resume", main: () => batch.resume(),
        otherLabel: "Cancel", other: () => batch.cancel(),
      };
      case "done": return {
        mainLabel: "See what keeps happening", main: () => openList(snapshot.player),
        otherLabel: "Dismiss", other: () => { seen = true; draw(); },
      };
      default: return {};
    }
  }

  async function continueStored() {
    const { ok, reason } = await batch.continueStored();
    barNote = ok || reason !== "other-tab" ? "" : OTHER_TAB;
    draw();
  }

  function drawBar() {
    const { phase, total, finished, moves } = snapshot;
    const shown = phase !== "idle" && !(phase === "done" && seen);
    const hadFocus = dom.bar.contains(document.activeElement);
    dom.bar.classList.toggle("hidden", !shown);
    // A bar that disappears under the focus hands it to the list, when that is what replaced it.
    if (!shown && hadFocus && getList().open) focusPanel();
    if (!shown) return;
    barText.textContent = [progressText(snapshot), phase === "offer" ? barNote : ""].filter(Boolean).join(" ");
    const active = ACTIVE.has(phase);
    barProgress.classList.toggle("hidden", !active);
    barProgress.max = Math.max(1, total);
    barProgress.value = finished + (moves ? moves.done / moves.total : 0);
    const { mainLabel, otherLabel } = barActions();
    for (const [node, label] of [[barMain, mainLabel], [barOther, otherLabel]]) {
      node.classList.toggle("hidden", !label);
      if (label && node.textContent !== label) node.textContent = label;
    }
  }

  /** Say what changed, once. Progress inside a game is left to the bar, which can be read at any time. */
  function announce(before) {
    const { phase, total } = snapshot;
    if (phase === before) return;
    const text = {
      offer: progressText(snapshot),
      running: before === "idle" || before === "offer" || before === "done" ? `Reviewing ${plural(total, "game")}.` : "Reviewing goes on.",
      paused: progressText(snapshot),
      done: `${progressText(snapshot)} ${summarySentence(snapshot.summary ?? { games: 0 })}`,
      idle: before === "stopping" ? "Reviewing stopped." : "",
    }[phase];
    if (text) dom.status.textContent = text;
  }

  /* The part of the games list this feature owns */

  function view(list) {
    if (snapshot.phase === "done" && samePlayer(snapshot.player, list.player)) return "summary";
    if (!list.ready || !list.rows.length) return "none";
    if (ACTIVE.has(snapshot.phase)) return "busy";
    return formOpen ? "form" : "button";
  }

  function drawPanel() {
    const list = getList();
    const rowsKey = list.rows.map(({ id }) => id).join(",");
    // A set that is already running answers the request; its form would only pop up later, unasked.
    if (ACTIVE.has(snapshot.phase)) requested = null;
    if (requested && list.ready && list.rows.length) formOpen = true;
    const now = view(list);
    // Rebuilt only when what it shows changes, so typing, focus and scroll survive a game finishing.
    const key = [now, list.player.site, list.player.name, now === "form" ? `${rowsKey}|${list.own}` : "",
      now === "busy" ? snapshot.total : ""].join("|");
    dom.gamesPanel.classList.toggle("has-batch-summary", now === "summary");
    // Finished rows are redrawn one after another; the queue announces what matters itself.
    dom.gamesBody.setAttribute("aria-live", ACTIVE.has(snapshot.phase) ? "off" : "polite");
    if (now === "summary" && list.open) seen = true;
    if (key === drawnKey) return;
    if (now !== "form") formOpen = false;
    drawnKey = key;
    lastExample = null;
    dom.panel.classList.toggle("hidden", now === "none");
    dom.panel.replaceChildren(...({ summary: summaryView, busy: busyView, form: formView, button: buttonView }[now]?.(list) ?? []));
    if (now === "form" && requested) {
      requested = null;
      focusPanel();
    }
  }

  function draw() {
    clearTimeout(drawTimer);
    drawTimer = null;
    drawPanel();
    drawBar();
  }

  /** The control to focus when the panel's view changes under the reader. */
  function focusPanel() {
    const target = (lastExample?.isConnected ? lastExample : null) ?? dom.panel.querySelector("[data-focus]");
    target?.focus({ preventScroll: false });
    return Boolean(target);
  }

  const buttonView = () => {
    const open = button("btn-secondary", "Review these games", () => {
      formOpen = true;
      draw();
      focusPanel();
    });
    open.setAttribute("data-focus", "");
    return [open];
  };

  const busyView = () => [el("p", "batch-note", samePlayer(snapshot.player, getList().player)
    ? `Reviewing ${plural(snapshot.total, "game")} from this list. Progress is at the top of the page.`
    : `Reviewing games by ${snapshot.player.label}. You can start another set when that is done.`, { tabindex: "-1", "data-focus": "" })];

  function choice(type, name, value, label, checked) {
    const wrap = el("label", "batch-choice");
    const input = el("input", "", undefined, { type, name, value: String(value) });
    input.checked = checked;
    wrap.append(input, el("span", "", label));
    return { wrap, input };
  }

  function choiceGroup(legend, choices) {
    const group = el("fieldset", "batch-group");
    const row = el("div", "batch-choices");
    row.append(...choices.map(({ wrap }) => wrap));
    group.append(el("legend", "batch-legend", legend), row);
    return group;
  }

  function formView(list) {
    const wantedCount = BATCH_SIZES.includes(requested?.count) ? requested.count : BATCH_SIZES[0];
    const sizes = BATCH_SIZES.map((size) => choice("radio", "batchCount", size, `Last ${size}`, size === wantedCount));
    const classes = timeClassesIn(list.rows).map(({ id, label, count, selected }) => ({
      id, ...choice("checkbox", "batchClass", id, `${label} (${count})`, selected),
    }));
    sizes.find(({ input }) => input.checked).input.setAttribute("data-focus", "");

    const depth = el("select", "", undefined, { id: "batchDepth", "aria-describedby": "batchDepthNote" });
    for (const [value, label] of DEPTHS) depth.append(el("option", "", label, { value: String(value) }));
    depth.value = String(FAST_DEPTH);
    const depthField = el("div", "batch-group");
    const depthPicker = el("div", "batch-depth");
    const depthText = el("p", "batch-note", depthNote(FAST_DEPTH, FAST_DEPTH), { id: "batchDepthNote" });
    depthPicker.append(depth);
    depthField.append(el("label", "batch-legend", "Depth", { for: "batchDepth" }), depthPicker, depthText);

    const saving = el("p", "batch-note");
    if (list.own) {
      saving.textContent = "Games already reviewed at this depth are skipped. Your mistakes are saved for practice.";
    } else {
      saving.textContent = `These reviews are kept, but they add no practice puzzles or weaknesses: ${list.hasAccount
        ? "this isn't your saved account." : "ChessBot doesn't know which account is yours. If it is this one, "}`;
      if (!list.hasAccount) {
        const settings = el("button", "link-btn", "save your username in Settings", { type: "button" });
        settings.addEventListener("click", openSettings);
        saving.append(settings, " first.");
      }
    }

    const problem = el("p", "batch-problem hidden", "", { role: "alert" });
    const submit = el("button", "btn btn-primary", "", { type: "submit" });
    const chosen = () => selectRows(list.rows, {
      count: Number(sizes.find(({ input }) => input.checked).input.value),
      timeClasses: classes.filter(({ input }) => input.checked).map(({ id }) => id),
    });
    const update = () => {
      const count = chosen().length;
      submit.disabled = count === 0;
      submit.textContent = count ? `Review ${plural(count, "game")}` : "Choose a time control";
      depthText.textContent = depthNote(Number(depth.value), FAST_DEPTH);
      problem.classList.add("hidden");
    };
    const cancel = button("btn-secondary", "Cancel", closeForm);
    const actions = el("div", "batch-actions");
    actions.append(submit, cancel);

    const form = el("form", "batch-form", undefined, { "aria-label": "Review these games" });
    form.append(choiceGroup("Games", sizes), choiceGroup("Time control", classes), depthField, saving, problem, actions);
    form.addEventListener("change", update);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const rows = chosen();
      if (!rows.length) return;
      submit.disabled = true;
      const { ok, reason } = await batch.start({ player: list.player, own: list.own, rows, depth: Number(depth.value) });
      if (ok) {
        // The list may have changed while another tab's lock was checked.
        draw();
        if (getList().open) focusPanel();
        return;
      }
      submit.disabled = false;
      problem.textContent = reason === "other-tab" ? OTHER_TAB : "A set of games is already being reviewed.";
      problem.classList.remove("hidden");
    });
    update();
    return [form];
  }

  function closeForm() {
    formOpen = false;
    draw();
    focusPanel();
  }

  dom.panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !formOpen) return;
    // Escape closes the form first; the next one closes the list.
    event.preventDefault();
    event.stopPropagation();
    closeForm();
  });

  function exampleView({ game, ply, text }) {
    const item = batch.itemAt(game);
    const entry = el("li");
    const open = el("button", "batch-example", undefined, { type: "button" });
    open.append(el("span", "batch-example-move", text), el("span", "batch-example-game", item?.opponent ? `vs ${item.opponent}` : "Open"));
    open.addEventListener("click", () => {
      lastExample = open;
      const problem = item ? openGame(item, ply) : "That game is no longer here.";
      if (problem) dom.status.textContent = problem;
    });
    entry.append(open);
    return entry;
  }

  function recurringView(row, index, summary) {
    const section = el("section", "batch-type", undefined, { "aria-labelledby": `batchType${index}` });
    const examples = el("ul", "batch-examples", undefined, { "aria-label": "Examples" });
    examples.append(...row.examples.map(exampleView));
    section.append(el("h4", "batch-type-title", row.label, { id: `batchType${index}` }), el("p", "batch-note", recurringMeta(row, summary.games)), examples);
    if (row.open > 0) {
      // One main action per view: the type that comes up most.
      const practice = el("a", `btn btn-sm ${index ? "btn-secondary" : "btn-primary"}`, "Practice these", {
        href: `./practice.html?theme=${encodeURIComponent(row.id)}`, target: "_blank", rel: "noopener", "aria-describedby": `batchType${index}`,
      });
      section.append(practice);
    }
    return section;
  }

  function problemList(title, problems) {
    const box = el("div", "batch-problems");
    const list = el("ul");
    list.append(...problems.map(({ opponent, error }) => el("li", "batch-note", `${opponent ? `vs ${opponent}: ` : ""}${error}`)));
    box.append(el("p", "batch-note", title), list);
    return box;
  }

  function summaryView() {
    const { summary, failed, unsaved, skipped, own, depth, player } = snapshot;
    const head = el("div", "batch-summary-head");
    head.append(el("h3", "batch-summary-title", "What keeps happening", { tabindex: "-1", "data-focus": "" }),
      button("btn-secondary btn-sm", "All games", () => {
        batch.dismiss();
        draw();
        focusList();
      }));
    const parts = [head, el("p", "batch-note", summarySentence(summary)), ...summary.recurring.map((row, index) => recurringView(row, index, summary))];
    if (skipped) parts.push(el("p", "batch-note", `${plural(skipped, "game")} ${skipped === 1 ? "was" : "were"} already reviewed and ${skipped === 1 ? "is" : "are"} counted here.`));
    if (failed.length) parts.push(problemList(`${plural(failed.length, "game")} couldn't be reviewed:`, failed));
    if (unsaved.length) parts.push(problemList(`${plural(unsaved.length, "game")} couldn't be saved for practice:`, unsaved));
    if (!own) parts.push(el("p", "batch-note", `Nothing was added to your practice, because ${player.label} isn't your saved account.`));
    parts.push(el("p", "batch-note", depth <= FAST_DEPTH ? "This was a fast pass. Open any game for the full depth." : `Reviewed at depth ${depth}.`));
    const card = el("section", "batch-summary", undefined, { "aria-label": "What keeps happening" });
    card.append(...parts);
    return [card];
  }

  return {
    /** The queue changed. A new phase is drawn at once, progress at most every DRAW_EVERY_MS. */
    update(next) {
      const before = snapshot.phase;
      snapshot = next;
      if (next.phase !== before) {
        // Each queue gets its own turn to say what it found.
        if (next.phase !== "done") seen = false;
        draw();
        announce(before);
      } else {
        drawTimer ??= setTimeout(draw, DRAW_EVERY_MS);
      }
    },

    /** The games list changed: opened, loaded, filtered or switched to another player. */
    sync: draw,

    /** Show the form as soon as the list on its way is loaded. */
    requestForm(count) {
      requested = { count };
    },

    /** Focus the summary, or the example last opened from it. False when the list itself should take the focus. */
    focusSummary: () => dom.gamesPanel.classList.contains("has-batch-summary") && focusPanel(),
  };
}
