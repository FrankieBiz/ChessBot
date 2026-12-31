// The progress line while Stockfish arrives. No DOM access.

/** Below this, a percentage would only flash by: the extension reads the engine from disk in about a second. */
export const SHOW_DOWNLOAD_AFTER_MS = 400;

/**
 * "Loading Stockfish 19 · 42%" once the download has taken a moment, and the engine count before that and after it.
 * `download` is StockfishSource's latest { loaded, total }, or null when nothing was downloaded for this review.
 */
export function engineLoadingLabel({ name, engines, download = null, waitedMs = 0 }) {
  const count = `${engines} ${engines === 1 ? "engine" : "engines"}`;
  if (!download || !(download.total > 0)) return `Loading ${name} · ${count}…`;
  if (download.loaded >= download.total) return `Starting ${name} · ${count}…`;
  if (waitedMs < SHOW_DOWNLOAD_AFTER_MS) return `Loading ${name} · ${count}…`;
  return `Loading ${name} · ${Math.floor(download.loaded / download.total * 100)}%`;
}
