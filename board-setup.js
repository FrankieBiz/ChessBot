// The chessboard both extension pages use: pieces, arrows, markers, and the promotion picker.
import { Chessboard, COLOR, FEN } from "./vendor/cm-chessboard/src/Chessboard.js";
import { Arrows } from "./vendor/cm-chessboard/src/extensions/arrows/Arrows.js";
import { Markers } from "./vendor/cm-chessboard/src/extensions/markers/Markers.js";
import {
  PromotionDialog,
  PROMOTION_DIALOG_RESULT_TYPE,
} from "./vendor/cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js";
import { promotionChoices } from "./variation.js";

/**
 * The piece sets a board can use. "staunton" is the default: the classic tournament design with a
 * weighted base, round-top king with a cross, a mitred bishop and a knight with a mane. It is the
 * Cburnett set from Wikimedia Commons, shipped with cm-chessboard as standard.svg (CC BY-SA 3.0).
 * "staunty" is the earlier cartoon set (CC BY-NC-SA 4.0), kept as an option.
 */
export const PIECE_SETS = {
  staunton: "pieces/standard.svg",
  staunty: "pieces/staunty.svg",
};
export const DEFAULT_PIECE_SET = "staunton";

/**
 * The played move: a faint amber wash on the square it left and amber corner marks on the square it reached.
 * Both sit under the pieces, so they never cover a piece or compete with a grade mark.
 */
export const PLAYED_FROM = { class: "marker-played-from", slice: "markerSquare" };
export const PLAYED_TO = { class: "marker-played-to", slice: "markerFrame" };

export function clearPlayedMove(board) {
  board.removeMarkers(PLAYED_FROM);
  board.removeMarkers(PLAYED_TO);
}

export function markPlayedMove(board, from, to) {
  clearPlayedMove(board);
  if (!from || !to) return;
  board.addMarker(PLAYED_FROM, from);
  board.addMarker(PLAYED_TO, to);
}

/**
 * Coordinates in the outer gutters: ranks down the left, files along the bottom, one label per square centre.
 * Outside the playing field, a label never competes with a corner piece or a grade mark.
 */
export function renderCoordinates(ranksEl, filesEl, orientation = "w") {
  if (!ranksEl || !filesEl) return;
  const files = "abcdefgh".split("");
  const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];
  const black = orientation === "b";
  const item = (text) => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  };
  ranksEl.replaceChildren(...(black ? ranks.toReversed() : ranks).map(item));
  filesEl.replaceChildren(...(black ? files.toReversed() : files).map(item));
}

/** A saved or unknown name falls back to the default set. */
export function normalizePieceSet(name) {
  return Object.hasOwn(PIECE_SETS, name) ? name : DEFAULT_PIECE_SET;
}

let activePieceSet = DEFAULT_PIECE_SET;
export function setPieceSet(name) {
  activePieceSet = normalizePieceSet(name);
  return activePieceSet;
}

/**
 * Keep the drawing the size of its mount. cm-chessboard draws in pixels measured when it last redrew, and
 * redraws on a deferred observer, so a board measured while the page was still laying out (or hidden) can
 * stay larger than its mount and lose files and ranks to the clip. A viewBox makes the drawing scale to the
 * mount whatever it was measured at, and an immediate observer redraws it at the real size.
 */
function keepFitted(board, element) {
  const view = board.view;
  const syncViewBox = () => {
    if (view.svg && view.width > 0) view.svg.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
  };
  const redraw = view.redrawBoard.bind(view);
  view.redrawBoard = () => {
    redraw();
    syncViewBox();
  };
  syncViewBox();
  if (typeof ResizeObserver === "undefined") return;
  const observer = new ResizeObserver(() => {
    if (!board.state) {
      observer.disconnect();
      return;
    }
    view.handleResize();
    syncViewBox();
  });
  observer.observe(element);
  const destroy = board.destroy.bind(board);
  board.destroy = () => {
    observer.disconnect();
    return destroy();
  };
}

/** A board with ChessBot's pieces, arrows, markers, and promotion picker. */
export function createBoard(element, { orientation = "w", position = FEN.start, coordinates = false, animationDuration = 160 } = {}) {
  const board = new Chessboard(element, {
    position,
    orientation: orientation === "b" ? COLOR.black : COLOR.white,
    assetsUrl: "./vendor/cm-chessboard/assets/",
    // Not cached, so the piece set can change while the page is open.
    assetsCache: false,
    style: {
      cssClass: "default",
      showCoordinates: coordinates,
      pieces: { file: PIECE_SETS[activePieceSet] },
      // Reduced motion: pieces arrive without sliding.
      animationDuration: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : animationDuration,
    },
    extensions: [{ class: Arrows }, { class: Markers }, { class: PromotionDialog }],
  });
  keepFitted(board, element);
  return board;
}

/**
 * Open the piece picker when a drag is a promotion. `onChoice` receives the move, or null when the
 * picker is closed. It is not called when `isCurrent` reports that the board has moved on.
 * Returns false when the drag is not a promotion, so the caller can commit it directly.
 */
export function requestPromotion(board, game, from, to, onChoice, isCurrent = () => true) {
  if (!promotionChoices(game, from, to).length) return false;
  const color = game.turn() === "w" ? COLOR.white : COLOR.black;
  board.showPromotionDialog(to, color, (result) => {
    if (!isCurrent()) return;
    onChoice(result.type === PROMOTION_DIALOG_RESULT_TYPE.pieceSelected
      ? { from, to, promotion: result.piece.charAt(1) }
      : null);
  });
  return true;
}
