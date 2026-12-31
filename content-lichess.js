/**
 * ChessBot on Lichess: one button on a finished game. Registered only after the player turns it on (see background.js).
 *
 * It never appears while a game is being played. It reads the game's address and the signed-in name, and only when the
 * button is pressed. Uses pure DOM APIs, as content.js does.
 */
(() => {
  "use strict";

  const extension = globalThis.browser ?? globalThis.chrome;
  const WRAPPER_ID = "chessbot-lichess-review";
  const SVG_NS = "http://www.w3.org/2000/svg";

  /** The public 8-character game ID. A player's own address has 4 more characters, a secret that stays on the page. */
  function gameId() {
    return /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?\/?$/.exec(location.pathname)?.[1] ?? null;
  }

  /** Where the button goes on a finished game, or null while a game is being played or on any other page. */
  function findHost() {
    if (!gameId()) return null;
    const round = document.querySelector("main.round");
    if (round) {
      // Resign and draw controls mean the game is still going, whatever else is on the page.
      if (round.querySelector(".rcontrols .ricons")) return null;
      // An aborted game has an empty result.
      return round.querySelector(".result-wrap .result")?.textContent.trim() ? round.querySelector(".rcontrols .follow-up") : null;
    }
    const meta = document.querySelector("main.analyse .analyse__side .game__meta");
    return meta?.querySelector("section.status") ? meta : null;
  }

  function knightIcon() {
    const span = document.createElement("span");
    span.className = "clgr-icon";
    span.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "30 22 68 80");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M35 99h58v-9H35v9zm5-14h48c0-15-4-27-12-35 4-4 7-9 7-15 0-4-3-7-7-7-4 0-8 2-11 6-4-3-9-4-15-3-9 2-17 9-21 18-2 4 0 8 4 9l8 3c3 1 6-1 8-4l4-5c3 3 4 7 3 11-3 7-11 11-16 22z");
    path.setAttribute("fill", "#81b64c");
    svg.append(path);
    span.append(svg);
    return span;
  }

  function createButton() {
    const wrapper = document.createElement("div");
    wrapper.id = WRAPPER_ID;
    wrapper.className = "clgr-btn-wrapper clgr-on-lichess";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "clgr-review-btn";
    const label = document.createElement("span");
    label.className = "clgr-label";
    label.textContent = "ChessBot Review";
    button.append(knightIcon(), label);
    const status = document.createElement("div");
    status.className = "clgr-status-text";
    status.setAttribute("role", "status");
    button.addEventListener("click", () => review(button, status));
    wrapper.append(button, status);
    return wrapper;
  }

  async function review(button, status) {
    const id = gameId();
    if (!id || button.disabled) return;
    button.disabled = true;
    status.className = "clgr-status-text";
    status.textContent = "";
    try {
      const answer = await extension.runtime.sendMessage({
        type: "OPEN_GAME_REVIEW", site: "lichess", gameId: id, account: document.body.dataset.username ?? "",
      });
      if (!answer?.ok) throw new Error(answer?.error || "ChessBot didn't answer.");
    } catch (error) {
      status.className = "clgr-status-text clgr-error";
      // After an update the old script on an open page can no longer reach the extension.
      status.textContent = extension.runtime?.id ? error.message : "ChessBot was updated. Reload this page to use it.";
    } finally {
      button.disabled = false;
    }
  }

  function place() {
    const host = findHost();
    const existing = document.getElementById(WRAPPER_ID);
    if (!host) {
      existing?.remove();
      return;
    }
    if (existing?.parentElement === host) return;
    existing?.remove();
    host.append(createButton());
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      place();
    }, 200);
  }

  // After an update Firefox can run this again on an open page, where the old script's button no longer works.
  document.getElementById(WRAPPER_ID)?.remove();
  place();
  // Lichess redraws its controls when a game ends, and changes games without loading a new page.
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
})();
