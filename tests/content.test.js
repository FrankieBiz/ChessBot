import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const CONTENT_JS = readFileSync(new URL("../content.js", import.meta.url), "utf8");

function matchCompound(el, part) {
  if (!el || el.nodeType !== 1) return false;
  let rest = part.trim();
  const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  while (rest.length > 0) {
    if (rest.startsWith("#")) {
      const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith(".")) {
      const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.classList.contains(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("[")) {
      const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:(\*?=)['"]([^'"]*)['"])?\]/);
      if (!m) return false;
      const val = el.getAttribute(m[1]);
      if (m[2] === "=") {
        if (val !== m[3]) return false;
      } else if (m[2] === "*=") {
        if (!val || !val.includes(m[3])) return false;
      } else if (val === null) {
        return false;
      }
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchSingleSelector(el, selector) {
  const parts = selector.trim().split(/\s+/);
  if (parts.length === 0) return false;
  if (!matchCompound(el, parts[parts.length - 1])) return false;
  let cur = el.parentElement;
  for (let i = parts.length - 2; i >= 0; i--) {
    while (cur && !matchCompound(cur, parts[i])) cur = cur.parentElement;
    if (!cur) return false;
    cur = cur.parentElement;
  }
  return true;
}

function splitSelectorList(selectorList) {
  return selectorList.split(",").map((s) => s.trim()).filter(Boolean);
}

class FakeStyle {
  constructor() {
    this._props = new Map();
  }
  setProperty(name, value) {
    this._props.set(name, String(value));
  }
  getPropertyValue(name) {
    return this._props.get(name) ?? "";
  }
}

class FakeClassList {
  constructor(el) {
    this.el = el;
  }
  _set() {
    return new Set((this.el.getAttribute("class") || "").split(/\s+/).filter(Boolean));
  }
  _save(set) {
    this.el._attrs.set("class", [...set].join(" "));
  }
  add(...names) {
    const s = this._set();
    names.forEach((n) => s.add(n));
    this._save(s);
  }
  contains(name) {
    return this._set().has(name);
  }
}

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this._attrs = new Map();
    this.children = [];
    this.parentElement = null;
    this.style = new FakeStyle();
    this.classList = new FakeClassList(this);
    this._textContent = "";
    this._rect = { width: 368, height: 56 };
    this._computed = {
      display: "flex",
      visibility: "visible",
      opacity: "1",
      margin: "0px",
      borderRadius: "10px",
      fontSize: "16px",
      fontWeight: "700",
      fontFamily: "sans-serif",
      gridColumn: "auto",
    };
  }
  get id() {
    return this._attrs.get("id") || "";
  }
  set id(val) {
    this._attrs.set("id", String(val));
  }
  get className() {
    return this._attrs.get("class") || "";
  }
  set className(val) {
    this._attrs.set("class", String(val));
  }
  get textContent() {
    if (this.children.length === 0) return this._textContent;
    return this._textContent + this.children.map((c) => c.textContent).join("");
  }
  set textContent(val) {
    this.children = [];
    this._textContent = String(val);
  }
  setAttribute(name, value) {
    this._attrs.set(name, String(value));
  }
  getAttribute(name) {
    return this._attrs.has(name) ? this._attrs.get(name) : null;
  }
  appendChild(child) {
    if (child.parentElement) child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    for (const n of nodes) this.appendChild(n);
  }
  remove() {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx !== -1) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }
  insertAdjacentElement(pos, el) {
    if (pos === "afterend" && this.parentElement) {
      if (el.parentElement) el.remove();
      const idx = this.parentElement.children.indexOf(this);
      el.parentElement = this.parentElement;
      this.parentElement.children.splice(idx + 1, 0, el);
      return el;
    }
    throw new Error(`Unsupported position ${pos}`);
  }
  get nextElementSibling() {
    if (!this.parentElement) return null;
    const idx = this.parentElement.children.indexOf(this);
    return idx >= 0 && idx + 1 < this.parentElement.children.length
      ? this.parentElement.children[idx + 1]
      : null;
  }
  get previousElementSibling() {
    if (!this.parentElement) return null;
    const idx = this.parentElement.children.indexOf(this);
    return idx > 0 ? this.parentElement.children[idx - 1] : null;
  }
  matches(selectorList) {
    return splitSelectorList(selectorList).some((sel) => matchSingleSelector(this, sel));
  }
  closest(selectorList) {
    let cur = this;
    while (cur) {
      if (cur.matches(selectorList)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selectorList) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selectorList)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selectorList) {
    return this.querySelectorAll(selectorList)[0] || null;
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  /** Fire an event on this element only, as the script's own listeners see it. */
  dispatch(type, init = {}) {
    const event = { type, target: this, defaultPrevented: false, stopped: false, ...init,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const fn of this._listeners?.get(type) ?? []) fn(event);
    return event;
  }
  addEventListener(type, fn) {
    (this._listeners ??= new Map()).set(type, [...(this._listeners.get(type) ?? []), fn]);
  }
  /** A user click: like a browser, nothing happens on a disabled button. */
  click() {
    if (this.disabled) return;
    for (const fn of this._listeners?.get("click") ?? []) fn({ type: "click", target: this });
  }
  getBoundingClientRect() {
    let cur = this;
    while (cur) {
      if (cur._computed.display === "none") return { width: 0, height: 0 };
      cur = cur.parentElement;
    }
    return this._rect;
  }
  scrollIntoView() {}
}

function createHarness(url = "https://www.chess.com/game/live/123456789", {
  sendMessage = async () => ({ ok: true }), stored = {}, lang = "", runtime = { id: "chessbot" }, storageGet = null,
} = {}) {
  const doc = {
    readyState: "complete",
    hidden: false,
    body: null,
    activeElement: null,
    documentElement: { lang },
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new FakeElement(tag, doc);
    },
    getElementById(id) {
      return doc.body.querySelector(`#${id}`);
    },
    querySelector(sel) {
      return doc.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return doc.body.querySelectorAll(sel);
    },
    addEventListener() {},
  };
  doc.body = new FakeElement("body", doc);

  const timers = [];
  const intervals = [];
  let mutationCb = null;

  class FakeMutationObserver {
    constructor(cb) {
      mutationCb = cb;
    }
    observe() {}
    disconnect() {
      mutationCb = null;
    }
  }

  const win = {
    location: { href: url, reloads: 0, reload() { this.reloads++; } },
    getComputedStyle(el) {
      return el._computed;
    },
    requestAnimationFrame(fn) {
      fn();
    },
    prompt() {
      throw new Error("the page must never open a browser prompt");
    },
  };

  const context = {
    window: win,
    console: { warn() {} },
    document: doc,
    URL,
    Set,
    MutationObserver: FakeMutationObserver,
    chrome: {
      storage: { local: { get: storageGet ?? (async () => ({ ...stored })), set: async (entries) => { Object.assign(stored, entries); } } },
      runtime: { ...runtime, sendMessage },
    },
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    setInterval(fn) {
      intervals.push(fn);
      return intervals.length;
    },
    clearInterval() {},
  };

  function el(tag, attrs = {}, text = "", children = []) {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "rect") node._rect = v;
      else if (k === "computed") Object.assign(node._computed, v);
      else node.setAttribute(k, v);
    }
    if (text) node.textContent = text;
    for (const child of children) node.appendChild(child);
    return node;
  }

  function run() {
    vm.runInNewContext(CONTENT_JS, context);
  }

  function tick() {
    while (timers.length > 0) {
      const fn = timers.shift();
      fn();
    }
    if (mutationCb) mutationCb();
    while (timers.length > 0) {
      const fn = timers.shift();
      fn();
    }
    for (const fn of intervals) fn();
  }

  return { doc, win, el, run, tick };
}

test("content.js stays free of innerHTML/outerHTML/eval for AMO linter compliance", () => {
  const withoutComments = CONTENT_JS.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.equal(/\b(innerHTML|outerHTML|insertAdjacentHTML|eval)\b/.test(withoutComments), false);
});

test("modal with an extra Game Review link and hidden duplicate injects exactly one ChessBot Review button", () => {
  const { doc, el, run, tick } = createHarness();

  const hiddenBtn = el("a", {
    href: "/analysis/game/live/123456789",
    computed: { display: "none" },
    rect: { width: 0, height: 0 },
  }, "Game Review");
  const primaryBtn = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const rematchBtn = el("button", {}, "Rematch");

  const modalButtons = el("div", { class: "game-over-modal-shell-buttons" }, "", [
    hiddenBtn,
    primaryBtn,
    rematchBtn,
  ]);
  const coachLink = el("a", { href: "/analysis/game/live/123456789", "aria-label": "Game Review" }, "Game Review");
  const modal = el("div", { class: "game-over-modal-shell-container" }, "", [
    el("div", { class: "game-over-modal-shell-content" }, "", [coachLink, modalButtons]),
  ]);
  doc.body.appendChild(el("div", { id: "board-layout-chessboard" }, "", [modal]));

  run();
  tick();

  const wrappers = doc.querySelectorAll(".clgr-btn-wrapper");
  assert.equal(wrappers.length, 1);
  assert.equal(wrappers[0].id, "clgr-modal-wrapper");
  assert.equal(primaryBtn.nextElementSibling, wrappers[0]);
});

test("fallback running before modal container mounts does not create a duplicate modal button", () => {
  const { doc, el, run, tick } = createHarness();

  const reviewLink = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const dialog = el("div", { role: "dialog", "aria-modal": "true" }, "", [reviewLink]);
  doc.body.appendChild(dialog);

  run();
  assert.equal(doc.querySelectorAll(".clgr-btn-wrapper").length, 1);
  assert.equal(doc.querySelectorAll(".clgr-btn-wrapper")[0].id, "clgr-modal-wrapper");

  // Later Chess.com renders the known modal container with a second Game Review link.
  const modalBtn = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const modalButtons = el("div", { class: "game-over-modal-shell-buttons" }, "", [modalBtn]);
  dialog.classList.add("game-over-modal-shell-container");
  dialog.appendChild(modalButtons);

  tick();

  const wrappers = doc.querySelectorAll(".clgr-btn-wrapper");
  assert.equal(wrappers.length, 1);
  assert.equal(wrappers[0].id, "clgr-modal-wrapper");
  assert.equal(modalBtn.nextElementSibling, wrappers[0]);
});

test("modal and sidebar each get at most one ChessBot Review button and stray duplicates are pruned", () => {
  const { doc, win, el, run, tick } = createHarness();

  const modalReview = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const modalButtons = el("div", { class: "game-over-modal-shell-buttons" }, "", [modalReview]);
  const modal = el("div", { class: "game-over-modal-shell-container" }, "", [modalButtons]);

  // Inject a rogue duplicate wrapper inside the modal before running.
  const rogue = el("div", { class: "clgr-btn-wrapper" });
  modalButtons.appendChild(rogue);

  const sidebarReview1 = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const sidebarReview2 = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const sidebar = el("div", { class: "game-review-buttons-component" }, "", [
    sidebarReview1,
    sidebarReview2,
  ]);

  doc.body.appendChild(el("div", { id: "board-layout-chessboard" }, "", [modal]));
  doc.body.appendChild(el("div", { id: "board-layout-sidebar" }, "", [sidebar]));

  run();
  tick();

  const modalWrappers = modal.querySelectorAll(".clgr-btn-wrapper");
  const sidebarWrappers = sidebar.querySelectorAll(".clgr-btn-wrapper");
  assert.equal(modalWrappers.length, 1);
  assert.equal(modalWrappers[0].id, "clgr-modal-wrapper");
  assert.equal(sidebarWrappers.length, 1);
  assert.equal(sidebarWrappers[0].id, "clgr-sidebar-wrapper");
  assert.equal(doc.querySelectorAll(".clgr-btn-wrapper").length, 2);

  // Navigating away from the game URL removes all wrappers.
  win.location.href = "https://www.chess.com/home";
  tick();
  assert.equal(doc.querySelectorAll(".clgr-btn-wrapper").length, 0);
});

test("two quick clicks on ChessBot Review send one lookup", async () => {
  const sent = [];
  let answer;
  const { doc, el, run, tick } = createHarness(undefined, {
    stored: { fallbackUsername: "AliceTest" },
    sendMessage: (message) => { sent.push(message); return new Promise((resolve) => { answer = resolve; }); },
  });
  const primaryBtn = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const modal = el("div", { class: "game-over-modal-shell-container" }, "", [
    el("div", { class: "game-over-modal-shell-content" }, "", [el("div", { class: "game-over-modal-shell-buttons" }, "", [primaryBtn])]),
  ]);
  doc.body.appendChild(el("div", { id: "board-layout-chessboard" }, "", [modal]));
  run();
  tick();
  const button = doc.querySelector(".clgr-review-btn");
  button.click();
  button.click();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  answer({ ok: false, error: "x" });
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(button.disabled, false, "the button comes back after the answer");
});

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve)); };

/** A finished game's modal with these controls in its button row. */
function openModal({ doc, el }, controls, rowClass = "game-over-modal-shell-buttons") {
  const row = el("div", { class: rowClass }, "", controls);
  doc.body.appendChild(el("div", { id: "board-layout-chessboard" }, "", [el("div", { class: "game-over-modal-shell-container" }, "", [row])]));
  return row;
}

test("after an extension update the button asks for a reload instead of showing a raw error", async () => {
  const cases = [
    { sendMessage: async () => { throw new Error("Extension context invalidated."); }, stored: { fallbackUsername: "AliceTest" } },
    { sendMessage: undefined, stored: { fallbackUsername: "AliceTest" } },
    // Storage goes first; without a username the player must not be asked for one that can't be used.
    { storageGet: async () => { throw new Error("Extension context invalidated."); } },
  ];
  for (const options of cases) {
    const page = createHarness(undefined, "sendMessage" in options && !options.sendMessage ? { ...options, sendMessage: null } : options);
    openModal(page, [page.el("a", { href: "/analysis/game/live/123456789" }, "Game Review")]);
    page.run();
    const button = page.doc.querySelector(".clgr-review-btn");
    button.click();
    await settle();
    const status = page.doc.querySelector(".clgr-status-text");
    assert.equal(status.textContent, "ChessBot was updated. Reload this page.");
    assert.equal(status.getAttribute("role"), "status");
    assert.equal(button.disabled, false);
    button.click();
    await settle();
    const reload = page.doc.querySelectorAll(".clgr-reload-btn");
    assert.equal(reload.length, 1, "a second click doesn't add a second Reload");
    assert.equal(reload[0].textContent, "Reload");
    reload[0].click();
    assert.equal(page.win.location.reloads, 1);
    assert.equal(page.doc.querySelector(".clgr-name-form"), null);
  }
});

test("any other failure to reach ChessBot is plain too", async () => {
  const page = createHarness(undefined, {
    stored: { fallbackUsername: "AliceTest" }, sendMessage: async () => { throw new Error("The message port closed before a response was received."); },
  });
  openModal(page, [page.el("a", { href: "/analysis/game/live/123456789" }, "Game Review")]);
  page.run();
  page.doc.querySelector(".clgr-review-btn").click();
  await settle();
  assert.equal(page.doc.querySelector(".clgr-status-text").textContent, "ChessBot didn't answer. Try again, or reload this page.");
});

test("the native review control is found in any language", () => {
  const found = (controls, options = {}) => {
    const page = createHarness(undefined, { lang: "de-DE", ...options });
    const made = controls.map(([tag, attrs, text]) => page.el(tag, attrs, text));
    openModal(page, made);
    page.run();
    page.tick();
    const wrappers = page.doc.querySelectorAll(".clgr-btn-wrapper");
    assert.ok(wrappers.length <= 1);
    return wrappers.length ? wrappers[0].previousElementSibling.textContent : null;
  };
  // By address.
  assert.equal(found([["button", {}, "Revancha"], ["a", { href: "/analysis/game/live/123456789?tab=review" }, "Revisión de la partida"]]), "Revisión de la partida");
  // By what the page calls it.
  assert.equal(found([["button", {}, "Neu 5 min"], ["button", { class: "cc-button-primary game-over-review-button" }, "Partiebewertung"]]), "Partiebewertung");
  assert.equal(found([["button", {}, "Neu 5 min"], ["button", { "data-cy": "game-review-button" }, "Partiebewertung"]]), "Partiebewertung");
  // A class that every button in the row shares names none of them.
  assert.equal(found([["button", { class: "game-review-buttons-button" }, "Rematch"], ["button", { class: "game-review-buttons-button" }, "Game Review"]], { lang: "en-US" }), "Game Review");
  // The self-analysis link is not the review while something better is there.
  assert.equal(found([["a", { href: "/analysis/game/live/123456789?tab=analysis" }, "Analyse"], ["button", { "data-cy": "game-review-button" }, "Partiebewertung"]]), "Partiebewertung");
  // By its place in the row, past an icon-only close button.
  assert.equal(found([["button", { "aria-label": "Schließen" }, ""], ["button", {}, "Partiebewertung"], ["button", {}, "Revanche"]]), "Partiebewertung");
  // By text, in English.
  assert.equal(found([["button", {}, "Rematch"], ["button", {}, "Review"]], { lang: "en-US" }), "Review");
  assert.equal(found([["button", {}, "Rematch"], ["button", {}, "Game Review"]], { lang: "en-US" }), "Game Review");
  // An English row without a review control has nothing to stand next to.
  assert.equal(found([["button", {}, "New 5 min"], ["button", {}, "Rematch"]], { lang: "en-US" }), null);
});

test("nothing is offered while a game is being played", () => {
  const live = createHarness(undefined, { lang: "es-ES" });
  live.doc.body.appendChild(live.el("div", { class: "board-layout-sidebar" }, "", [
    live.el("button", { class: "resign-button-component" }, "Abandonar"), live.el("button", {}, "Tablas"),
    live.el("a", { href: "/analysis/game/live/987654321" }, "Partida anterior"),
  ]));
  // An empty or guessed row changes nothing while the player can still resign.
  live.doc.body.appendChild(live.el("div", { class: "game-over-buttons-component" }, "", [live.el("button", {}, "Nueva partida")]));
  live.run();
  live.tick();
  assert.equal(live.doc.querySelectorAll(".clgr-btn-wrapper").length, 0);
});

test("an unknown modal needs this game's own review address when the text isn't English", () => {
  for (const [id, expected] of [["123456789", 1], ["555555555", 0]]) {
    const page = createHarness(undefined, { lang: "fr-FR" });
    page.doc.body.appendChild(page.el("div", { role: "dialog" }, "", [page.el("a", { href: `/analysis/game/live/${id}` }, "Bilan de la partie")]));
    page.run();
    assert.equal(page.doc.querySelectorAll(".clgr-btn-wrapper").length, expected, id);
  }
});

test("without a detected player, a labelled field under the button asks for the username", async () => {
  const sent = [];
  const stored = {};
  const page = createHarness(undefined, { stored, sendMessage: async (message) => { sent.push(message); return { ok: true }; } });
  openModal(page, [page.el("a", { href: "/analysis/game/live/123456789" }, "Game Review")]);
  page.run();
  const button = page.doc.querySelector(".clgr-review-btn");
  button.click();
  await settle();
  const form = page.doc.querySelector(".clgr-name-form");
  const [input] = form.querySelectorAll("input");
  const [label] = form.querySelectorAll("label");
  assert.equal(label.textContent, "Your Chess.com username");
  assert.equal(label.getAttribute("for"), input.id);
  assert.ok(input.id);
  assert.equal(page.doc.activeElement, input);
  assert.equal(button.disabled, false);
  // Asking again moves to the same field.
  button.click();
  await settle();
  assert.equal(page.doc.querySelectorAll(".clgr-name-form").length, 1);
  // Typing never reaches the site's own shortcuts.
  assert.equal(input.dispatch("keydown", { key: "f" }).stopped || form.dispatch("keydown", { key: "f" }).stopped, true);

  input.value = "no spaces allowed";
  assert.equal(form.dispatch("submit").defaultPrevented, true);
  await settle();
  assert.equal(sent.length, 0);
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.match(page.doc.querySelector(".clgr-status-text").textContent, /3 to 30 letters, numbers, - or _/);

  input.value = " Alice_1 ";
  form.dispatch("submit");
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].username, "Alice_1");
  assert.deepEqual([...sent[0].candidateUsernames], ["Alice_1"]);
  assert.equal(stored.fallbackUsername, "Alice_1");
  assert.equal(page.doc.querySelector(".clgr-name-form"), null);
});

test("Escape closes the username field and returns to the button", async () => {
  const page = createHarness();
  openModal(page, [page.el("a", { href: "/analysis/game/live/123456789" }, "Game Review")]);
  page.run();
  const button = page.doc.querySelector(".clgr-review-btn");
  button.click();
  await settle();
  page.doc.querySelector(".clgr-name-form").dispatch("keydown", { key: "Escape" });
  assert.equal(page.doc.querySelector(".clgr-name-form"), null);
  assert.equal(page.doc.activeElement, button);
});

test("a button left by the script from before an update is replaced by one that works", async () => {
  // Firefox runs the updated script in pages that are already open, where the old script's listeners are dead.
  const { doc, el, run, tick } = createHarness();
  const native = el("a", { href: "/analysis/game/live/123456789" }, "Game Review");
  const buttons = el("div", { class: "game-over-modal-shell-buttons" }, "", [native]);
  const modal = el("div", { class: "game-over-modal-shell-container" }, "", [el("div", { class: "game-over-modal-shell-content" }, "", [buttons])]);
  doc.body.appendChild(el("div", { id: "board-layout-chessboard" }, "", [modal]));
  run();
  tick();
  const [before] = doc.querySelectorAll(".clgr-btn-wrapper");
  assert.ok(before);
  run();
  tick();
  const after = doc.querySelectorAll(".clgr-btn-wrapper");
  assert.equal(after.length, 1);
  assert.notEqual(after[0], before);
  assert.equal(native.nextElementSibling, after[0]);
});
