// Which site's game a PGN is, read from its own tags, so one game has one identity however it was opened.
// Pure functions: no storage or DOM access.
import { chessComGameId } from "./game-sites.js";
import { lichessGameId, lichessKey } from "./lichess-games.js";

/** The host in a Site tag, which may be a whole address or only a name such as "Chess.com". */
function hostOf(site) {
  const text = String(site ?? "").trim();
  try {
    return new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** "chesscom", "lichess" or null: the site a PGN's Site tag names. */
export function siteOfHeaders(headers) {
  return { "chess.com": "chesscom", "lichess.org": "lichess" }[hostOf(headers?.Site)] ?? null;
}

/**
 * `chesscom:<id>` or `lichess:<id>` from a PGN's Link, Site or GameId tag, or null when no tag names one game.
 * Lichess gives the game's address as Site (".../game/ID" now, ".../ID" before); Chess.com gives it as Link.
 */
export function siteKeyFromHeaders(headers) {
  for (const address of [headers?.Link, headers?.Site]) {
    const lichess = lichessGameId(address);
    if (lichess) return lichessKey(lichess);
    const chesscom = chessComGameId(address);
    if (chesscom) return `chesscom:${chesscom}`;
  }
  // A bare ID means something only beside the site it belongs to.
  const id = String(headers?.GameId ?? "").trim();
  const site = siteOfHeaders(headers);
  if (site === "lichess") return lichessKey(id);
  if (site === "chesscom" && /^\d+$/.test(id)) return `chesscom:${id}`;
  return null;
}
