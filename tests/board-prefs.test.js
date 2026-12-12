import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  BOARD_PREF_DEFAULTS, BOARD_PREF_KEYS, applyBoardPrefsToRoot, boardPrefChanges, normalizeBoardPref, normalizeBoardPrefs,
} from "../board-prefs.js";

test("the defaults are the board's original look", () => {
  assert.deepEqual(BOARD_PREF_DEFAULTS, {
    boardTheme: "tournament", pieceSet: "staunton", arrowWidth: "standard", arrowColors: "standard", showCoordinates: true,
  });
  assert.deepEqual(normalizeBoardPrefs(undefined), BOARD_PREF_DEFAULTS);
  assert.deepEqual(normalizeBoardPrefs(null), BOARD_PREF_DEFAULTS);
  assert.deepEqual(normalizeBoardPrefs("tournament"), BOARD_PREF_DEFAULTS);
});

test("saved values are kept, and anything unknown falls back to that setting's default", () => {
  const saved = { boardTheme: "walnut", pieceSet: "staunty", arrowWidth: "bold", arrowColors: "colorblind", showCoordinates: false };
  assert.deepEqual(normalizeBoardPrefs(saved), saved);
  const junk = { boardTheme: "neon", pieceSet: "__proto__", arrowWidth: 3, arrowColors: "high-contrast", showCoordinates: "false" };
  assert.deepEqual(normalizeBoardPrefs(junk), BOARD_PREF_DEFAULTS);
  // An unreadable stored value (Web Storage holding text that isn't JSON) is not a setting either.
  assert.equal(normalizeBoardPref("arrowWidth", { unreadable: true }), "standard");
  assert.equal(normalizeBoardPref("showCoordinates", 0), true);
  assert.equal(normalizeBoardPref("notASetting", "x"), undefined);
});

test("both kinds of storage change give the settings they carry", () => {
  assert.deepEqual(boardPrefChanges({ arrowWidth: { newValue: "bold" }, "training:card:x": { newValue: {} } }), { arrowWidth: "bold" });
  assert.deepEqual(boardPrefChanges({ showCoordinates: { oldValue: false } }), { showCoordinates: true });
  assert.equal(boardPrefChanges({ "practice:settings": { newValue: {} } }), null);
  assert.deepEqual(boardPrefChanges({ key: "arrowColors", newValue: JSON.stringify("colorblind") }), { arrowColors: "colorblind" });
  assert.deepEqual(boardPrefChanges({ key: "showCoordinates", newValue: "false" }), { showCoordinates: false });
  assert.deepEqual(boardPrefChanges({ key: "boardTheme", newValue: "{not json" }), { boardTheme: "tournament" });
  assert.deepEqual(boardPrefChanges({ key: "pieceSet", newValue: null }), { pieceSet: "staunton" });
  assert.equal(boardPrefChanges({ key: "training:card:x", newValue: "{}" }), null);
  assert.equal(boardPrefChanges({ key: null, newValue: null }), null);
  assert.equal(boardPrefChanges(undefined), null);
});

test("the root element carries only settings that differ from the default", () => {
  const attrs = new Map();
  const root = { setAttribute: (name, value) => attrs.set(name, value), removeAttribute: (name) => attrs.delete(name) };
  applyBoardPrefsToRoot(root, { ...BOARD_PREF_DEFAULTS, arrowWidth: "bold", arrowColors: "colorblind", showCoordinates: false });
  assert.deepEqual(Object.fromEntries(attrs), { "data-arrow-width": "bold", "data-arrow-colors": "colorblind", "data-coords": "hidden" });
  applyBoardPrefsToRoot(root, BOARD_PREF_DEFAULTS);
  assert.equal(attrs.size, 0);
});

test("each setting is a storage key both pages read", () => {
  for (const page of ["review.js", "practice.js"]) {
    const source = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    assert.match(source, /BOARD_PREF_KEYS/, page);
    assert.match(source, /boardPrefChanges/, page);
  }
  assert.deepEqual(BOARD_PREF_KEYS, ["boardTheme", "pieceSet", "arrowWidth", "arrowColors", "showCoordinates"]);
});
