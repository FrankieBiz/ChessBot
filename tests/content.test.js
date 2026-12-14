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

function createHarness(url = "https://www.chess.com/game/live/123456789", { sendMessage = async () => ({ ok: true }), stored = {} } = {}) {
  const doc = {
    readyState: "complete",
    hidden: false,
    body: null,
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
    location: { href: url },
    getComputedStyle(el) {
      return el._computed;
    },
    requestAnimationFrame(fn) {
      fn();
    },
    prompt() {
      return null;
    },
  };

  const context = {
    window: win,
    document: doc,
    URL,
    Set,
    MutationObserver: FakeMutationObserver,
    chrome: {
      storage: { local: { get: async () => ({ ...stored }), set: async () => {} } },
      runtime: { sendMessage },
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
