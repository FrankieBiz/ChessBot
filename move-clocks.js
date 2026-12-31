// Each player's clock at a move, from the PGN's clock comments. Pure functions; review.js shows them in the strips.

const SECONDS = { w: "whiteSeconds", b: "blackSeconds" };

/**
 * Both clocks as they stood at `ply`: { w, b } in seconds, null for a side whose clock isn't known yet.
 * Null when the game has no clocks at all. A move without a clock keeps that side's last known one.
 */
export function clocksAt(positions, ply) {
  const contexts = positions.map((position) => position?.practicalContext ?? null);
  if (!contexts.some((context) => context && (Number.isFinite(context.whiteSeconds) || Number.isFinite(context.blackSeconds)))) return null;
  const at = Math.max(0, Math.min(ply, positions.length - 1));
  // Before a side's first move its clock shows the time the game started with.
  const base = contexts.find((context) => context?.timeControl)?.timeControl.base ?? null;
  const read = (color) => {
    for (let index = at; index > 0; index--) {
      const seconds = contexts[index]?.[SECONDS[color]];
      if (Number.isFinite(seconds)) return seconds;
    }
    return base;
  };
  return { w: read("w"), b: read("b") };
}

/** 4:59, 1:02:05, or 0:08.4 in the last twenty seconds. Rounds down, as a chess clock does. */
export function clockText(seconds) {
  if (!Number.isFinite(seconds)) return "";
  const left = Math.max(0, seconds);
  if (left < 20) return `0:${(Math.floor(left * 10 + 1e-6) / 10).toFixed(1).padStart(4, "0")}`;
  const whole = Math.floor(left);
  const pad = (value) => String(value).padStart(2, "0");
  const minutes = Math.floor(whole / 60) % 60;
  const hours = Math.floor(whole / 3600);
  return hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
}
