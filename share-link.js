// A link that carries a whole game after "#", which browsers never send to a server. The web version opens it.
// The reader treats a link as hostile input: sizes are capped before and during decompression, every field is
// checked, and what comes out is a clean PGN for the normal parser. No DOM access.
import { annotatedPgn } from "./annotated-pgn.js";
import { MAX_REVIEW_PLIES } from "./analysis.js";
import { WEB_APP_URL } from "./edition.js";
import { DEFAULT_POSITION } from "./vendor/chess.js/chess.js";

export { WEB_APP_URL };

/** Links longer than this get cut by some chat apps and forums, so the clock times are left out to stay under it. */
export const MAX_LINK_LENGTH = 2000;
const VERSION = 1;
// The longest game ChessBot reviews (MAX_REVIEW_PLIES) stays well under both.
const MAX_ENCODED_LENGTH = 8000;
export const MAX_DECODED_BYTES = 32000;
const MAX_NAME = 60;

export const LINK_MESSAGES = {
  damaged: "This shared link is damaged or incomplete, so the game can't be opened. Copy the whole link again, or ask for the PGN.",
  newer: "This link was made by a newer version of ChessBot. Reload the page or update ChessBot, then open the link again.",
  unsupported: "This browser is too old to open shared games. Update it, then open the link again.",
};

/** A link that can't be opened. The message is written for the reader. */
export class SharedLinkError extends Error {
  constructor(reason, options) {
    super(LINK_MESSAGES[reason], options);
    this.reason = reason;
  }
}

const SAN = /^(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|(?:[a-h]x)?[a-h][1-8](?:=[QRBN])?)[+#]?$/;
const FEN = /^[KQRBNPkqrbnp1-8/]{15,71} [wb] (?:-|[KQkq]{1,4}) (?:-|[a-h][36]) \d{1,3} \d{1,4}$/;
const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
const TIME_CONTROL = /^(?:-|\d{1,7}(?:\+\d{1,5})?|\d{1,3}\/\d{1,8}(?:\+\d{1,5})?)$/;
const DATE = /^(?:\d{4}|\?{4})\.(?:\d{2}|\?{2})\.(?:\d{2}|\?{2})$/;

/** A player's name as one plain line, or "" when there isn't one. */
function cleanName(value) {
  if (typeof value !== "string") return "";
  const line = value.toWellFormed().replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  return [...line].slice(0, MAX_NAME).join("").trim();
}

const cleanRating = (value) => (Number.isInteger(value) && value > 0 && value < 10000 ? value : null);
const matching = (pattern, value) => (typeof value === "string" && pattern.test(value) ? value : "");

/**
 * What a link holds, from a loaded game. `positions` and `headers` are parseReviewGame's; `white` and `black` are
 * { username, rating }. Names are left out with `hideNames`.
 */
export function gameToShare({
  positions, headers = {}, white = {}, black = {}, result = "*", timeControl = "", ply = 0, orientation = "w", hideNames = false,
}) {
  const played = positions.slice(1);
  const { fen, searchOptions } = positions[0];
  const clocks = played.map(({ move, practicalContext }) => {
    const seconds = practicalContext?.[move.color === "w" ? "whiteSeconds" : "blackSeconds"];
    return Number.isFinite(seconds) ? seconds : null;
  });
  return {
    moves: played.map(({ move }) => move.san),
    fen: searchOptions.initialFen === DEFAULT_POSITION ? "" : fen,
    white: hideNames ? "" : cleanName(white.username),
    black: hideNames ? "" : cleanName(black.username),
    whiteRating: cleanRating(white.rating),
    blackRating: cleanRating(black.rating),
    result: RESULTS.has(result) ? result : "*",
    timeControl: matching(TIME_CONTROL, headers.TimeControl) || matching(TIME_CONTROL, String(timeControl ?? "")),
    date: [headers.Date, headers.UTCDate].map((date) => matching(DATE, date)).find((date) => date && !date.includes("?")) ?? "",
    clocks: clocks.some((seconds) => seconds !== null) ? clocks : null,
    ply,
    orientation: orientation === "b" ? "b" : "w",
  };
}

/**
 * Clock times as the tenths of a second each side used since its previous move, in base 36: the same few short
 * values come up again and again, so they compress to about half the size of the times themselves.
 */
function packClocks(clocks) {
  const last = [null, null];
  return clocks.map((seconds, index) => {
    if (seconds === null) return "";
    const tenths = Math.round(seconds * 10);
    const used = last[index % 2] === null ? tenths : last[index % 2] - tenths;
    last[index % 2] = tenths;
    return used.toString(36);
  }).join(",");
}

function unpackClocks(text, count) {
  if (typeof text !== "string") return null;
  const values = text.split(",");
  if (values.length !== count) return null;
  const last = [null, null];
  return values.map((value, index) => {
    if (!/^-?[0-9a-z]{1,7}$/.test(value)) return null;
    const read = Number.parseInt(value, 36);
    const tenths = last[index % 2] === null ? read : last[index % 2] - read;
    // A clock no game could show means the times are wrong; the moves are still good.
    if (!(tenths >= 0 && tenths <= 36_000_000)) return null;
    last[index % 2] = tenths;
    return tenths / 10;
  });
}

const toBase64Url = (bytes) => {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

const fromBase64Url = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

async function deflate(text) {
  // "deflate" (zlib) rather than "deflate-raw": its checksum catches a link that lost or changed a few characters.
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Decompress at most MAX_DECODED_BYTES. A small link can unpack to gigabytes, so reading stops at the limit. */
async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_DECODED_BYTES) {
      reader.cancel().catch(() => {});
      throw new Error("The link unpacks to more than a game.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** The text after "#g=" for one game. */
export async function encodeGame(game) {
  const fields = {
    m: game.moves.join(" "),
    f: game.fen || undefined,
    w: game.white || undefined,
    b: game.black || undefined,
    x: game.whiteRating ?? undefined,
    y: game.blackRating ?? undefined,
    r: game.result === "*" ? undefined : game.result,
    t: game.timeControl || undefined,
    d: game.date || undefined,
    c: game.clocks ? packClocks(game.clocks) : undefined,
    p: game.ply || undefined,
    o: game.orientation === "b" ? "b" : undefined,
  };
  return `${VERSION}.${toBase64Url(await deflate(JSON.stringify(fields)))}`;
}

/** A link to the game in the web version: { url, clocks } where `clocks` says whether the move times fitted. */
export async function shareLink(game) {
  const link = async (value) => `${WEB_APP_URL}#g=${await encodeGame(value)}`;
  const url = await link(game);
  if (!game.clocks || url.length <= MAX_LINK_LENGTH) return { url, clocks: Boolean(game.clocks) };
  return { url: await link({ ...game, clocks: null }), clocks: false };
}

/** The game part of an address's hash, or null when the hash is something else. */
export function sharedGameCode(hash) {
  const match = /^#g=([^&]*)/.exec(String(hash ?? ""));
  return match ? match[1] : null;
}

/** Read a link's game part. Rejects with SharedLinkError when it can't be opened. */
export async function decodeGame(code) {
  if (code.length > MAX_ENCODED_LENGTH) throw new SharedLinkError("damaged");
  const [, version, data] = /^(\d{1,4})\.([A-Za-z0-9_-]+)$/.exec(code) ?? [];
  if (!data) throw new SharedLinkError("damaged");
  if (Number(version) !== VERSION) throw new SharedLinkError(Number(version) > VERSION ? "newer" : "damaged");
  if (typeof DecompressionStream !== "function") throw new SharedLinkError("unsupported");
  let fields;
  try {
    fields = JSON.parse(await inflate(fromBase64Url(data)));
  } catch (error) {
    throw new SharedLinkError("damaged", { cause: error });
  }

  const moves = typeof fields?.m === "string" ? fields.m.split(" ") : [];
  if (!moves.length || moves.length > MAX_REVIEW_PLIES || !moves.every((san) => SAN.test(san))) throw new SharedLinkError("damaged");
  if (fields.f !== undefined && !matching(FEN, fields.f)) throw new SharedLinkError("damaged");
  // The rest describes the game; a value that isn't one of ours is left out and the moves still open.
  return {
    moves,
    fen: fields.f ?? "",
    white: cleanName(fields.w),
    black: cleanName(fields.b),
    whiteRating: cleanRating(fields.x),
    blackRating: cleanRating(fields.y),
    result: RESULTS.has(fields.r) ? fields.r : "*",
    timeControl: matching(TIME_CONTROL, fields.t),
    date: matching(DATE, fields.d),
    clocks: unpackClocks(fields.c, moves.length),
    ply: Number.isInteger(fields.p) ? Math.max(0, Math.min(moves.length, fields.p)) : 0,
    orientation: fields.o === "b" ? "b" : "w",
  };
}

/** The decoded game as PGN, written by the same code as the PGN export. */
export function sharedGamePgn(game) {
  const [, turn = "w", , , , first = "1"] = game.fen.split(" ");
  const blackStarts = turn === "b" ? 1 : 0;
  const headers = {
    Event: "Shared game",
    Date: game.date || "????.??.??",
    White: game.white || "White",
    Black: game.black || "Black",
    Result: game.result,
  };
  if (game.whiteRating) headers.WhiteElo = String(game.whiteRating);
  if (game.blackRating) headers.BlackElo = String(game.blackRating);
  if (game.timeControl) headers.TimeControl = game.timeControl;
  if (game.fen) headers.FEN = game.fen;
  return annotatedPgn({
    headers,
    moves: game.moves.map((san, index) => ({
      san,
      color: (index + blackStarts) % 2 ? "b" : "w",
      number: (Number(first) || 1) + Math.floor((index + blackStarts) / 2),
      clock: game.clocks?.[index] ?? undefined,
    })),
  });
}

/**
 * What the review page loads for a shared game. The reader's side is unknown even when a player has the reader's
 * username: `colorConfirmed: false` keeps the game out of Practice, and the page names White and Black.
 */
export function sharedGamePayload(game) {
  return {
    pgn: sharedGamePgn(game),
    source: "shared-link",
    timeClass: "Shared game",
    playedColor: game.orientation,
    viewColor: game.orientation,
    colorConfirmed: false,
  };
}
