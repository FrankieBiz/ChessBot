// Board settings both pages share, kept in storage.local (Web Storage outside the extension). Every default is
// the board's original look, and a saved value this version doesn't know falls back to its default.
import { ARROW_WIDTHS, DEFAULT_ARROW_WIDTH, normalizeArrowWidth } from "./board-shapes.js";

export const BOARD_THEMES = ["tournament", "emerald", "slate", "walnut"];
export const PIECE_SET_NAMES = ["staunton", "staunty"];
export const ARROW_COLOR_SETS = ["standard", "colorblind"];
export { ARROW_WIDTHS };

export const BOARD_PREF_DEFAULTS = Object.freeze({
  boardTheme: "tournament",
  pieceSet: "staunton",
  arrowWidth: DEFAULT_ARROW_WIDTH,
  arrowColors: "standard",
  showCoordinates: true,
});

/** The storage keys, one per setting. */
export const BOARD_PREF_KEYS = Object.keys(BOARD_PREF_DEFAULTS);

const oneOf = (list, value, fallback) => (typeof value === "string" && list.includes(value) ? value : fallback);

/** One setting, checked: an unknown or missing value gives that setting's default. */
export function normalizeBoardPref(key, value) {
  switch (key) {
    case "boardTheme": return oneOf(BOARD_THEMES, value, BOARD_PREF_DEFAULTS.boardTheme);
    case "pieceSet": return oneOf(PIECE_SET_NAMES, value, BOARD_PREF_DEFAULTS.pieceSet);
    case "arrowWidth": return normalizeArrowWidth(value);
    case "arrowColors": return oneOf(ARROW_COLOR_SETS, value, BOARD_PREF_DEFAULTS.arrowColors);
    case "showCoordinates": return typeof value === "boolean" ? value : BOARD_PREF_DEFAULTS.showCoordinates;
    default: return undefined;
  }
}

/** Every setting from what storage returned (any shape), with defaults for the rest. */
export function normalizeBoardPrefs(stored) {
  const source = stored && typeof stored === "object" ? stored : {};
  return Object.fromEntries(BOARD_PREF_KEYS.map((key) => [key, normalizeBoardPref(key, source[key])]));
}

/**
 * The board settings a storage change carries, from `storage.onChanged` (`{ key: { newValue } }`) or a Web Storage
 * `storage` event (`{ key, newValue }` with JSON text). Null when the change touches none of them.
 */
export function boardPrefChanges(change) {
  const result = {};
  if (change && typeof change.key === "string") {
    if (!BOARD_PREF_KEYS.includes(change.key)) return null;
    let value;
    try {
      value = change.newValue === null ? undefined : JSON.parse(change.newValue);
    } catch {
      value = undefined;
    }
    result[change.key] = normalizeBoardPref(change.key, value);
    return result;
  }
  if (change && typeof change === "object" && !("key" in change)) {
    for (const key of BOARD_PREF_KEYS) {
      if (Object.hasOwn(change, key)) result[key] = normalizeBoardPref(key, change[key]?.newValue);
    }
  }
  return Object.keys(result).length ? result : null;
}

/**
 * Put the arrow and coordinate settings on the page's root element, where the board, the shape layer and the
 * legends in the text all read them. Defaults remove the attribute, so the page looks exactly as before.
 */
export function applyBoardPrefsToRoot(root, prefs) {
  if (!root) return;
  const set = (name, value, fallback) => {
    if (value === fallback) root.removeAttribute(name);
    else root.setAttribute(name, value);
  };
  set("data-arrow-width", prefs.arrowWidth, BOARD_PREF_DEFAULTS.arrowWidth);
  set("data-arrow-colors", prefs.arrowColors, BOARD_PREF_DEFAULTS.arrowColors);
  set("data-coords", prefs.showCoordinates ? "shown" : "hidden", "shown");
}
