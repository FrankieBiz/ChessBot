// The start panel: one box for a player, a game link or a PGN, an example, and the games opened before.
// It decides nothing about reviews. It reports what the player chose through `on`, and review.js does the rest.
import { SITES, normalizeSite, readGameInput } from "./game-sites.js";
import { FindError, findGame } from "./game-finder.js";
import { readTags } from "./analysis.js";
import { pastedTextError } from "./pgn-errors.js";
import { pgnSideFor } from "./weakness.js";

const byId = (id) => document.getElementById(id);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** What the finder is doing, in the player's words. */
export function findingText(status, site) {
  const { label } = SITES[normalizeSite(site)];
  switch (status?.step) {
    case "older": return { title: "Looking through older games", text: `${MONTHS[status.month - 1]} ${status.year}` };
    case "paused": return { title: `${label} asked ChessBot to slow down`, text: "Trying again in a minute." };
    case "waiting": return {
      title: "Waiting for Chess.com to publish this game",
      text: "New games can take a few minutes to appear. ChessBot keeps checking and opens the game when it does.",
    };
    default: return { title: "Finding your game", text: `Asking ${label}…` };
  }
}

/** The White and Black names in a PGN, for the question about sides. */
export function pgnNames(pgn) {
  const { tags } = readTags(pgn);
  const name = (wanted) => tags.find((tag) => tag.name.toLowerCase() === wanted)?.value.trim();
  const clean = (value, fallback) => (value && value !== "?" ? value : fallback);
  return { w: clean(name("white"), "White"), b: clean(name("black"), "Black") };
}

export function createStartPanel({ clients, on }) {
  const dom = {
    panel: byId("startPanel"), title: byId("startTitle"), close: byId("startCloseBtn"), form: byId("startForm"), input: byId("startInput"),
    sites: byId("startSites"), submit: byId("startSubmit"), known: byId("startKnownSide"), side: byId("startSide"),
    sideButtons: [...document.querySelectorAll("#startSide [data-side]")], playerField: byId("startPlayerField"), player: byId("startPlayerInput"),
    error: byId("startError"), more: byId("startMore"), finding: byId("startFinding"), findingTitle: byId("startFindingTitle"),
    findingText: byId("startFindingText"), cancel: byId("startCancelBtn"), paste: byId("startPasteBtn"), accounts: byId("startAccounts"),
    example: byId("startExampleBtn"), recent: byId("startRecent"), recentList: byId("startRecentList"), lichess: byId("startLichess"),
    lichessButton: byId("startLichessBtn"),
  };
  let accounts = {};
  let search = 0;
  let opener = null;

  const site = () => normalizeSite(dom.sites.querySelector("input:checked")?.value);
  const showError = (text) => {
    dom.error.textContent = text;
    dom.error.classList.toggle("hidden", !text);
    dom.input.setAttribute("aria-invalid", String(Boolean(text)));
  };

  /** Fit the form to what is in the box: a name needs a site, a PGN needs a side, a link needs neither. */
  function readInput() {
    const read = readGameInput(dom.input.value);
    dom.input.classList.toggle("is-pgn", read.kind === "pgn" || dom.input.value.includes("\n"));
    dom.sites.classList.toggle("hidden", !(read.kind === "player" || read.kind === "empty" || read.kind === "unknown") || Boolean(read.site));
    const names = read.kind === "pgn" ? pgnNames(read.pgn) : null;
    const side = read.kind === "pgn" ? pgnSideFor(read.pgn, Object.values(accounts)) : null;
    dom.side.classList.toggle("hidden", read.kind !== "pgn" || Boolean(side));
    dom.submit.classList.toggle("hidden", read.kind === "pgn" && !side);
    dom.known.classList.toggle("hidden", !side);
    dom.known.textContent = side ? `You played ${side === "w" ? "White" : "Black"} as ${names[side]}.` : "";
    if (names) for (const button of dom.sideButtons) if (names[button.dataset.side]) button.querySelector("strong").textContent = names[button.dataset.side];
    dom.submit.textContent = read.kind === "game" || read.kind === "pgn" ? "Review game" : "Show games";
    if (read.kind !== "game" || read.site !== "chesscom") dom.playerField.classList.add("hidden");
    return { ...read, side };
  }

  function openPgn(pgn, side) {
    const error = on.pgn({ pgn, side });
    if (error) showError(error);
  }

  function submit() {
    showError("");
    const read = readInput();
    if (read.kind === "player") on.player({ name: read.name, site: read.site ?? site() });
    else if (read.kind === "pgn") openPgn(read.pgn, read.side);
    else if (read.kind === "game") {
      const players = [dom.player.value.trim(), accounts[read.site]].filter(Boolean);
      find({ site: read.site, gameId: read.id, players, account: accounts[read.site] ?? "" });
    } else {
      showError(read.kind === "empty" ? "Enter a player name, a game link or a PGN." : pastedTextError(dom.input.value)?.message ??
        "ChessBot can't read that. It takes a Chess.com or Lichess name, a link to a game, or a PGN.");
      dom.input.focus();
    }
  }

  function setFinding(finding) {
    dom.finding.classList.toggle("hidden", !finding);
    dom.form.classList.toggle("hidden", finding);
    dom.more.classList.toggle("hidden", finding);
    dom.accounts.classList.toggle("hidden", finding || !Object.keys(accounts).length);
  }

  function stopFinding() {
    search++;
    setFinding(false);
  }

  /** Find one game and open it, showing each step. A newer request, Cancel or another game ends it. */
  async function find(request) {
    const id = ++search;
    const current = () => id === search;
    open();
    showError("");
    setFinding(true);
    const show = (status) => {
      if (!current()) return;
      const { title, text } = findingText(status, request.site);
      if (dom.findingTitle.textContent !== title) dom.findingTitle.textContent = title;
      if (dom.findingText.textContent !== text) dom.findingText.textContent = text;
      dom.paste.classList.toggle("hidden", status.step !== "waiting");
    };
    show({ step: "looking" });
    dom.cancel.focus({ preventScroll: true });
    try {
      const payload = await findGame(request, { clients, onStatus: show, isCancelled: () => !current() });
      if (!current()) return;
      stopFinding();
      const error = on.game(payload);
      if (error) showError(error);
    } catch (error) {
      if (!current() || error?.kind === "cancelled") return;
      stopFinding();
      const link = request.site === "lichess" ? `https://lichess.org/${request.gameId}` : `https://www.chess.com/game/live/${request.gameId}`;
      if (!dom.input.value.trim()) dom.input.value = link;
      readInput();
      if (error instanceof FindError && ["need-player", "not-found"].includes(error.kind)) {
        dom.playerField.classList.remove("hidden");
        dom.player.focus();
      } else {
        dom.input.focus();
      }
      if (!error?.kind) console.warn("ChessBot: could not find the game", error);
      showError(error?.kind ? error.message : "ChessBot couldn't open that game. Try again.");
    }
  }

  function open({ focus = false, error = "", canClose = null } = {}) {
    if (canClose !== null) dom.close.classList.toggle("hidden", !canClose);
    if (dom.panel.classList.contains("hidden")) opener = document.activeElement;
    dom.panel.classList.remove("hidden");
    on.toggle(true);
    if (error) showError(error);
    if (focus) dom.input.focus({ preventScroll: true });
  }

  function close({ restoreFocus = false } = {}) {
    if (dom.panel.classList.contains("hidden")) return;
    stopFinding();
    showError("");
    dom.panel.classList.add("hidden");
    on.toggle(false);
    if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  /** Saved accounts, one button each, and the names a pasted PGN is matched against. */
  function setAccounts(next) {
    accounts = Object.fromEntries(Object.entries(next).filter(([, name]) => name));
    dom.accounts.replaceChildren(...Object.entries(accounts).map(([id, name]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-primary start-account";
      const label = document.createElement("span");
      label.textContent = "Your recent games";
      const who = document.createElement("small");
      who.textContent = `${name} on ${SITES[id].label}`;
      button.append(label, who);
      button.addEventListener("click", () => on.player({ name, site: id }));
      return button;
    }));
    dom.accounts.classList.toggle("hidden", !Object.keys(accounts).length || !dom.finding.classList.contains("hidden"));
    // One primary action: with an account, its games come first and the box is the other way in.
    dom.submit.classList.toggle("btn-primary", !Object.keys(accounts).length);
    dom.submit.classList.toggle("btn-secondary", Boolean(Object.keys(accounts).length));
    readInput();
  }

  /** Rows are { id, title, meta, accuracy }. */
  function setRecent(rows) {
    dom.recent.classList.toggle("hidden", !rows.length);
    dom.example.classList.toggle("hidden", rows.length > 2);
    dom.recentList.replaceChildren(...rows.map((row) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "start-recent-row";
      const title = document.createElement("span");
      title.className = "start-recent-title";
      title.textContent = row.title;
      const meta = document.createElement("span");
      meta.className = "start-recent-meta";
      meta.textContent = row.meta;
      button.append(title, meta);
      if (row.accuracy) {
        const accuracy = document.createElement("span");
        accuracy.className = "start-recent-accuracy";
        accuracy.textContent = row.accuracy;
        accuracy.title = "Your game accuracy";
        button.append(accuracy);
      }
      button.addEventListener("click", () => {
        const error = on.recent(row.id);
        if (error) showError(error);
      });
      item.append(button);
      return item;
    }));
  }

  const setLichessOffer = (visible) => dom.lichess.classList.toggle("hidden", !visible);

  dom.form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });
  dom.input.addEventListener("input", () => {
    showError("");
    readInput();
  });
  // Enter sends a name or a link. In a PGN it is a new line, and Ctrl or Cmd with Enter sends it.
  dom.input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
    if (readGameInput(dom.input.value).kind === "pgn" && !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    dom.form.requestSubmit();
  });
  // The page leaves keys alone while a field has focus, so Escape is handled here.
  dom.panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (!dom.finding.classList.contains("hidden")) dom.cancel.click();
    else if (!dom.close.classList.contains("hidden")) close({ restoreFocus: true });
  });
  for (const button of dom.sideButtons) {
    button.addEventListener("click", () => {
      showError("");
      const read = readGameInput(dom.input.value);
      if (read.kind === "pgn") openPgn(read.pgn, button.dataset.side === "none" ? null : button.dataset.side);
    });
  }
  dom.cancel.addEventListener("click", () => {
    stopFinding();
    dom.input.focus({ preventScroll: true });
  });
  dom.paste.addEventListener("click", () => {
    stopFinding();
    dom.input.value = "";
    readInput();
    dom.input.focus({ preventScroll: true });
  });
  dom.example.addEventListener("click", () => on.example());
  dom.close.addEventListener("click", () => close({ restoreFocus: true }));
  dom.lichessButton.addEventListener("click", () => on.lichess());

  return {
    open, close, find, setAccounts, setRecent, setLichessOffer, showError,
    get isOpen() { return !dom.panel.classList.contains("hidden"); },
    contains: (node) => dom.panel.contains(node),
    reset() { dom.input.value = ""; dom.player.value = ""; showError(""); readInput(); },
  };
}
