/**
 * ChessBot background script, for Chrome (service worker) and Firefox (event page).
 *
 * It never fetches a game. A click stores what to open under its own key and opens the review page, which finds the
 * game where the player can see it happening. A key per click means two clicks never open the same game twice.
 */
"use strict";

const api = globalThis.browser ?? globalThis.chrome;

const OPEN_PREFIX = "open:";
const LICHESS_ORIGIN = "https://lichess.org/*";
const LICHESS_BUTTON = {
  id: "chessbot-lichess", matches: [LICHESS_ORIGIN], js: ["content-lichess.js"], css: ["content.css"], runAt: "document_idle",
};

// Lichess pages whose address looks like a game's: eight letters.
const LICHESS_PAGES = new Set(["analysis", "practice", "training", "streamer", "timeline", "variants", "features", "insights"]);

const text = (value, limit = 200) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

/** Store a request for the review page and open it. The page removes the key once its search has ended. */
async function openReview(request, { site = "" } = {}) {
  if (!request) {
    await api.tabs.create({ url: api.runtime.getURL(`review.html${site ? `?site=${site}` : ""}`) });
    return;
  }
  const id = crypto.randomUUID();
  await api.storage.local.set({ [`${OPEN_PREFIX}${id}`]: { ...request, at: Date.now() } });
  await api.tabs.create({ url: api.runtime.getURL(`review.html?open=${id}`) });
}

/** What the page needs to find a game: which site, which game and, for Chess.com, whose archives to look in. */
function gameRequest(message) {
  const gameId = text(String(message?.gameId ?? ""), 20);
  if (message?.site === "lichess") return /^[a-zA-Z0-9]{8}$/.test(gameId) ? { site: "lichess", gameId, account: text(message.account) } : null;
  if (!/^\d+$/.test(gameId)) return null;
  const players = [message.username, ...(Array.isArray(message.candidateUsernames) ? message.candidateUsernames : [])]
    .map((name) => text(name)).filter(Boolean);
  return {
    site: "chesscom", gameId, daily: message.gameType === "daily", players: [...new Set(players)].slice(0, 6), account: text(message.accountUsername),
  };
}

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "OPEN_GAME_REVIEW") return false;
  const request = gameRequest(message);
  if (!request) {
    sendResponse({ ok: false, error: "ChessBot couldn't tell which game this is." });
    return false;
  }
  openReview(request).then(
    () => sendResponse({ ok: true }),
    (error) => {
      console.warn("ChessBot: could not open the review page", error);
      sendResponse({ ok: false, error: "ChessBot couldn't open its review page. Try again." });
    },
  );
  // Both browsers keep the channel open for a later answer when the listener returns true.
  return true;
});

/** The game on the page the toolbar button was clicked over, or null when it isn't a game page. */
async function gameOnTab(tab) {
  let url;
  try {
    url = new URL(tab?.url ?? "");
  } catch {
    return null;
  }
  if (url.hostname === "lichess.org") {
    const id = /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?\/?$/.exec(url.pathname)?.[1];
    return id && !LICHESS_PAGES.has(id) ? { site: "lichess", gameId: id, account: "" } : null;
  }
  if (url.hostname !== "chess.com" && !url.hostname.endsWith(".chess.com")) return null;
  const [, gameType, id] = /\/game\/(?:(live|daily)\/)?(\d+)/.exec(url.pathname) ?? [];
  if (!id) return null;
  try {
    // The page's own script knows who is playing. A tab opened before ChessBot was installed has no script.
    const answer = await api.tabs.sendMessage(tab.id, { type: "WHO_IS_PLAYING" });
    return gameRequest({ ...answer, gameType, gameId: id });
  } catch {
    return gameRequest({ gameType, gameId: id });
  }
}

api.action.onClicked.addListener(async (tab) => {
  try {
    // On another Lichess page the start panel opens with Lichess chosen.
    await openReview(await gameOnTab(tab), { site: /^https:\/\/lichess\.org\//.test(tab?.url ?? "") ? "lichess" : "" });
  } catch (error) {
    console.warn("ChessBot: could not open the game on this page", error);
    await openReview(null);
  }
});

// ── The optional button on Lichess ───────────────────────────────────────────────────────────────
// The player turns it on in ChessBot, which asks for the permission. Adding lichess.org to the manifest instead
// would switch the extension off for everyone who already has it until they accept a new warning.
let syncing = Promise.resolve();
function syncLichessButton() {
  // One at a time: registering the same script twice is an error.
  syncing = syncing.then(async () => {
    const allowed = await api.permissions.contains({ origins: [LICHESS_ORIGIN] });
    const registered = (await api.scripting.getRegisteredContentScripts({ ids: [LICHESS_BUTTON.id] })).length > 0;
    if (allowed && !registered) await api.scripting.registerContentScripts([{ ...LICHESS_BUTTON, persistAcrossSessions: true }]);
    if (!allowed && registered) await api.scripting.unregisterContentScripts({ ids: [LICHESS_BUTTON.id] });
  }).catch((error) => console.warn("ChessBot: could not update the Lichess button", error));
  return syncing;
}
api.permissions.onAdded.addListener(syncLichessButton);
api.permissions.onRemoved.addListener(syncLichessButton);
api.runtime.onStartup.addListener(syncLichessButton);
api.runtime.onInstalled.addListener(async ({ reason }) => {
  await syncLichessButton();
  // Only the first install opens a page. An update never interrupts.
  if (reason === "install") await openReview(null);
});
