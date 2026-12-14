// Keeps the move list in step with review results. Rebuilding the whole list costs work for every ply, and the
// review flushes results every 100 ms, so a long game spent most of its main thread redrawing unchanged rows.
// During a review only the touched moves are patched; the list is rebuilt when it shows another game.

export class MoveListSync {
  /**
   * @param {object} hooks
   * @param {() => void} hooks.rebuild draws the whole list.
   * @param {(ply: number) => boolean} hooks.patch redraws one move; false when its cell is not on screen.
   */
  constructor({ rebuild, patch }) {
    this.rebuild = rebuild;
    this.patch = patch;
    this.shown = null;
  }

  /** Draw the whole list for `game`, the positions array (one more entry than the game has plies). */
  full(game) {
    this.rebuild();
    this.shown = game;
  }

  /** Redraw the moves in `plies`, or the whole list when the list on screen is not this game's. */
  update(game, plies) {
    if (this.shown !== game) return this.full(game);
    const last = game.length - 1;
    for (const ply of plies) {
      if (!Number.isInteger(ply) || ply < 1 || ply > last) continue;
      if (!this.patch(ply)) return this.full(game);
    }
  }
}
