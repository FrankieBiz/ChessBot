// Keeps the move list in step with review results. Rebuilding the whole list costs work for every ply, and the
// review flushes results every 100 ms, so a long game spent most of its main thread redrawing unchanged rows.
// During a review only the touched moves are patched; the list is rebuilt when it shows another game.

export class MoveListSync {
  /**
   * @param {object} hooks
   * @param {() => void} hooks.rebuild draws the whole list.
   * @param {(ply: number) => boolean} hooks.patch redraws one move; false when its cell is not on screen.
   * @param {(ply: number, active: boolean) => void} [hooks.mark] shows or clears one move's selection.
   */
  constructor({ rebuild, patch, mark = () => {} }) {
    this.rebuild = rebuild;
    this.patch = patch;
    this.mark = mark;
    this.shown = null;
    this.active = null;
  }

  /**
   * Select `ply`: only the previous and the new move change. Restyling every cell on each step made the next
   * layout read cost about 24 ms a step on a 500-move game.
   */
  select(ply) {
    if (ply === this.active) return;
    if (this.active !== null) this.mark(this.active, false);
    this.active = ply;
    this.mark(ply, true);
  }

  /** Draw the whole list for `game`, the positions array (one more entry than the game has plies). */
  full(game) {
    // A rebuilt list has no move marked.
    this.active = null;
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
