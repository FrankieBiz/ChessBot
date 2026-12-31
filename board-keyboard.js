// Keyboard move entry for a board: one tab stop, arrow keys move a cursor in the board's displayed orientation,
// Enter or Space picks the piece and then its square, Escape cancels. Every move goes through the caller's own
// move check, so keyboard and pointer moves are judged the same way.
import { PIECE_NAME } from "./motifs.js";

const FILES = "abcdefgh";
const COLOR_NAME = { w: "white", b: "black" };

/** The square one step from `square` for an arrow key, as the board is displayed. Stays put at an edge. */
export function stepSquare(square, key, orientation = "w") {
  const flip = orientation === "b" ? -1 : 1;
  const delta = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key];
  if (!delta) return square;
  const file = FILES.indexOf(square[0]) + delta[0] * flip;
  const rank = Number(square[1]) + delta[1] * flip;
  return file >= 0 && file < 8 && rank >= 1 && rank <= 8 ? `${FILES[file]}${rank}` : square;
}

/** What a screen reader hears for a square: "e4, white knight" or "e4, empty". `view` is anything with `get(square)`. */
export function describeSquare(view, square) {
  const piece = view?.get(square);
  return piece ? `${square}, ${COLOR_NAME[piece.color]} ${PIECE_NAME[piece.type]}` : `${square}, empty`;
}

const CURSOR = { class: "marker-key-cursor", slice: "markerFrame" };
const SOURCE = { class: "marker-key-source", slice: "markerSquare" };
const TARGET = { class: "marker-dot", slice: "markerDot", position: "above" };

/**
 * Make `element` (the board mount) a keyboard-operable board.
 * - `context()` returns { game, view, orientation, color, enabled } for the current puzzle, or null. `game` decides
 *   which moves are legal; `view` (anything with `get(square)`, defaulting to `game`) is what the board shows, so
 *   the squares spoken after a solve or during a line match the drawing.
 * - `move({ from, to })` plays a non-promotion move and returns whether it was accepted.
 * - `promote(from, to)` asks for the promotion piece; the caller then plays the move.
 * - `announce(text)` speaks the cursor's square.
 */
export function attachBoardKeyboard({ element, board, context, move, promote, announce }) {
  let cursor = null;
  let source = null;

  element.tabIndex = 0;
  element.setAttribute("role", "application");
  element.setAttribute("aria-roledescription", "chessboard");
  element.setAttribute("aria-label", "Board. Use the arrow keys to choose a square, Enter to pick a piece and then its square, Escape to cancel.");

  const clearSource = () => {
    source = null;
    board.removeMarkers(SOURCE);
    board.removeMarkers(TARGET);
  };
  const drawCursor = () => {
    board.removeMarkers(CURSOR);
    if (cursor && document.activeElement === element) board.addMarker(CURSOR, cursor);
  };
  const start = (ctx) => {
    // Start in the bottom-left corner as displayed, or on the last square used.
    cursor ??= ctx.orientation === "b" ? "h8" : "a1";
    drawCursor();
  };

  element.addEventListener("focus", () => {
    const ctx = context();
    if (!ctx) return;
    start(ctx);
    announce(describeSquare(ctx.view ?? ctx.game, cursor));
  });
  element.addEventListener("blur", () => board.removeMarkers(CURSOR));

  element.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const ctx = context();
    if (!ctx) return;
    if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      start(ctx);
      cursor = stepSquare(cursor, event.key, ctx.orientation);
      drawCursor();
      announce(describeSquare(ctx.view ?? ctx.game, cursor));
      return;
    }
    if (event.key === "Escape" && source) {
      event.preventDefault();
      clearSource();
      announce("Selection cancelled.");
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    start(ctx);
    if (!ctx.enabled) {
      announce("The board is not taking moves right now.");
      return;
    }
    const piece = ctx.game.get(cursor);
    if (!source || (piece && piece.color === ctx.color)) {
      const moves = piece?.color === ctx.color ? ctx.game.moves({ square: cursor, verbose: true }) : [];
      clearSource();
      if (!moves.length) {
        announce(piece ? `${describeSquare(ctx.view ?? ctx.game, cursor)} has no legal moves.` : "Pick one of your pieces first.");
        return;
      }
      source = cursor;
      board.addMarker(SOURCE, source);
      for (const legal of moves) board.addMarker(TARGET, legal.to);
      announce(`${PIECE_NAME[piece.type]} on ${source} selected. Choose its square.`);
      return;
    }
    const legal = ctx.game.moves({ square: source, verbose: true }).filter((candidate) => candidate.to === cursor);
    if (!legal.length) {
      announce(`${cursor} is not a legal square for that piece.`);
      return;
    }
    const from = source;
    clearSource();
    if (legal.some((candidate) => candidate.promotion)) promote(from, cursor);
    else if (!move({ from, to: cursor })) announce("That move could not be played.");
  });

  return {
    reset() {
      clearSource();
      board.removeMarkers(CURSOR);
      cursor = null;
    },
    redraw: drawCursor,
    /** Drop a picked-up piece, keeping the cursor: the position under it has changed. */
    clear: clearSource,
  };
}
