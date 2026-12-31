// The real Lichess page script against a small stand-in for the parts of the page it reads.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../content-lichess.js', import.meta.url), 'utf8');

class Node {
  constructor(tag) { Object.assign(this, { tag, children: [], parentElement: null, attributes: {}, className: '', listeners: {}, dataset: {}, textContent: '', disabled: false }); }
  append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
  remove() { const from = this.parentElement?.children; if (from) from.splice(from.indexOf(this), 1); this.parentElement = null; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  find(test) { for (const child of this.children) { if (test(child)) return child; const deeper = child.find(test); if (deeper) return deeper; } return null; }
}

/** `parts` lists the selectors present inside the page's main element. */
function page({ path, main, parts = [], username = 'Someone', runtimeId = 'abc', answer = { ok: true }, leftover = null }) {
  const nodes = new Map(parts.map((selector) => [selector, Object.assign(new Node('div'), { textContent: '1-0' })]));
  const root = Object.assign(new Node('main'), { querySelector: (selector) => nodes.get(selector) ?? null });
  for (const node of nodes.values()) { root.append(node); node.querySelector = (selector) => nodes.get(selector) ?? null; }
  const body = new Node('body');
  if (username) body.dataset.username = username;
  const sent = [];
  const timers = [];
  let observer;
  const document = {
    body,
    createElement: (tag) => new Node(tag), createElementNS: (_ns, tag) => new Node(tag),
    getElementById: (id) => root.find((node) => node.id === id),
    querySelector: (selector) => (main === 'round' && selector === 'main.round' ? root
      : main === 'analyse' && selector.startsWith('main.analyse') ? nodes.get('.game__meta') ?? null : null),
  };
  if (leftover) nodes.get('.rcontrols .follow-up').append(leftover);
  const location = { pathname: path };
  vm.runInContext(SOURCE, vm.createContext({
    document, location, console, setTimeout: (fn) => timers.push(fn), MutationObserver: class { constructor(fn) { observer = fn; } observe() {} },
    chrome: { runtime: { id: runtimeId, sendMessage: async (message) => { sent.push({ ...message }); if (answer instanceof Error) throw answer; return answer; } } },
  }));
  const button = () => root.find((node) => node.className === 'clgr-review-btn');
  return { nodes, sent, location, button, status: () => root.find((node) => String(node.className).startsWith('clgr-status-text')), change: () => { observer(); observer(); while (timers.length) timers.shift()(); } };
}

const FINISHED_ROUND = ['.result-wrap .result', '.rcontrols .follow-up'];

test('a finished game page gets one button, and pressing it sends only the public ID and the signed-in name', async () => {
  for (const setup of [{ path: '/q7ZvsdUFabcd', main: 'round', parts: FINISHED_ROUND },
    { path: '/game/q7ZvsdUF/black', main: 'analyse', parts: ['.game__meta', 'section.status'] }]) {
    const view = page({ path: setup.path, ...setup });
    assert.ok(view.button());
    view.change();
    view.button().listeners.click();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(view.sent, [{ type: 'OPEN_GAME_REVIEW', site: 'lichess', gameId: 'q7ZvsdUF', account: 'Someone' }]);
    assert.equal(view.button().disabled, false);
  }
});

test('no button during a game, and it appears when the game ends', () => {
  const view = page({ path: '/q7ZvsdUFabcd', main: 'round', parts: ['.rcontrols .ricons', '.rcontrols .follow-up'] });
  assert.equal(view.button(), null);
  view.nodes.delete('.rcontrols .ricons');
  view.change();
  assert.equal(view.button(), null, 'the result must be on the page too');
  view.nodes.set('.result-wrap .result', new Node('div'));
  view.change();
  assert.equal(view.button(), null, 'an aborted game has an empty result');
  view.nodes.get('.result-wrap .result').textContent = '0-1';
  view.change();
  assert.ok(view.button());
  // A rematch on the same page takes the button away again.
  view.nodes.set('.rcontrols .ricons', new Node('div'));
  view.change();
  assert.equal(view.button(), null);
});

test("a button left by the script from before an update is replaced by one that works", () => {
  const leftover = Object.assign(new Node('div'), { id: 'chessbot-lichess-review' });
  const view = page({ path: '/q7ZvsdUFabcd', main: 'round', parts: FINISHED_ROUND, leftover });
  assert.equal(leftover.parentElement, null);
  assert.ok(view.button().listeners.click);
});

test('no button on other pages', () => {
  for (const path of ['/', '/@/someone', '/study/q7ZvsdUF', '/tv']) {
    assert.equal(page({ path, main: 'round', parts: FINISHED_ROUND }).button(), null, path);
  }
  // Addresses that look like a game's: the page itself has no finished game on it.
  assert.equal(page({ path: '/training', main: 'puzzle', parts: FINISHED_ROUND }).button(), null);
  assert.equal(page({ path: '/analysis', main: 'analyse', parts: ['.game__meta'] }).button(), null);
});

test('after an update the page asks for a reload; other failures say what went wrong', async () => {
  for (const [options, expected] of [
    [{ answer: new Error('Extension context invalidated.'), runtimeId: null }, /Reload this page/],
    [{ answer: { ok: false, error: "ChessBot couldn't open its review page. Try again." } }, /couldn't open/],
  ]) {
    const view = page({ path: '/q7ZvsdUF', main: 'round', parts: FINISHED_ROUND, ...options });
    view.button().listeners.click();
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(view.status().textContent, expected);
  }
});

test('the script stays free of innerHTML, outerHTML and eval for the Firefox linter', () => {
  assert.doesNotMatch(SOURCE, /innerHTML|outerHTML|insertAdjacentHTML|\beval\b/);
});
