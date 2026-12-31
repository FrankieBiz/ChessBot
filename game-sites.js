// The sites ChessBot reads finished games from, and what a pasted link, name or PGN refers to. No DOM access.
import { createLichessClient, lichessGameId, normalizeLichessName } from "./lichess-games.js";
import { createChessComClient, normalizeUsername } from "./player-games.js";

export const SITES = {
  chesscom: { id: "chesscom", label: "Chess.com", normalizeName: normalizeUsername },
  lichess: { id: "lichess", label: "Lichess", normalizeName: normalizeLichessName },
};
export const DEFAULT_SITE = "chesscom";

/** A saved or unknown site name falls back to Chess.com, the only site older versions knew. */
export const normalizeSite = (site) => (Object.hasOwn(SITES, site) ? site : DEFAULT_SITE);

/** The site a stored game came from, or null for a pasted PGN. */
export function siteOfGame(gameId) {
  const id = String(gameId ?? "");
  if (/^\d+$/.test(id)) return "chesscom";
  if (/^lichess:[a-zA-Z0-9]{8}$/.test(id)) return "lichess";
  return null;
}

/** The numeric ID in a Chess.com game link, or null. Review, analysis and share links all end in the same ID. */
export function chessComGameId(link) {
  let url;
  try {
    url = new URL(String(link ?? "").trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !(url.hostname === "chess.com" || url.hostname.endsWith(".chess.com"))) return null;
  return /^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(?:analysis\/)?(?:game|live\/game|daily\/game)\/(?:(?:live|daily)\/)?(\d{5,})(?:\/|$)/.exec(url.pathname)?.[1] ?? null;
}

/**
 * What someone typed or pasted: { kind: "empty" }, { kind: "game", site, id, daily }, { kind: "pgn", pgn },
 * { kind: "player", name } or { kind: "unknown" } for a link to something else.
 */
export function readGameInput(text) {
  const value = String(text ?? "").trim();
  if (!value) return { kind: "empty" };
  if (!/\s/.test(value)) {
    const link = /^(?:https?:\/\/)?((?:www\.)?(?:chess\.com|lichess\.org)\/.*)$/i.exec(value);
    if (link) {
      const url = `https://${link[1]}`;
      const lichess = lichessGameId(url);
      if (lichess) return { kind: "game", site: "lichess", id: lichess };
      const chesscom = chessComGameId(url);
      if (chesscom) return { kind: "game", site: "chesscom", id: chesscom, daily: /\/daily\//.test(url) };
      const player = /^\/(?:member|@)\/([\w-]+)\/?$/.exec(new URL(url).pathname)?.[1];
      if (player) return { kind: "player", name: player, site: /lichess/i.test(link[1].split("/")[0]) ? "lichess" : "chesscom" };
      return { kind: "unknown" };
    }
    if (/^https?:/i.test(value)) return { kind: "unknown" };
    if (normalizeLichessName(value)) return { kind: "player", name: value };
  }
  // A PGN has a tag pair or a numbered first move.
  if (/^\s*\[\w+\s+"/m.test(value) || /(?:^|\s)1\s*\.\s*\S/.test(value)) return { kind: "pgn", pgn: value };
  return { kind: "unknown" };
}

/** One client per site. Both offer recentGames(name, options) with the same rows. */
export function createSiteClients(options = {}) {
  return { chesscom: createChessComClient(options), lichess: createLichessClient(options) };
}
