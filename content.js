/**
 * ChessBot — Content Script (v1.4 — AMO Linter Clean)
 * Loads on Chess.com and activates only on a game URL, including client-side
 * navigation, so the game-over button does not need a page refresh.
 *
 * Uses pure DOM APIs (zero innerHTML/outerHTML) to pass Mozilla addons-linter cleanly.
 * Only targets Chess.com's game-over review controls, so a live game does not
 * get a "ChessBot Review" button.
 */
(() => {
  "use strict";

  const extension = globalThis.browser ?? globalThis.chrome;

  const MODAL_WRAPPER_ID = "clgr-modal-wrapper";
  const SIDEBAR_WRAPPER_ID = "clgr-sidebar-wrapper";
  const SVG_NS = "http://www.w3.org/2000/svg";

  const RESERVED_USERNAMES = new Set([
    "profile",
    "settings",
    "friends",
    "clubs",
    "home",
    "play",
    "messages",
    "login",
    "register",
    "upgrade",
    "membership",
    "notifications",
    "puzzles",
    "learn",
    "watch",
    "news",
    "social",
    "more",
    "stats",
    "games",
    "archive",
    "member",
    "members",
    "undefined",
    "null",
  ]);

  let lastUrl = window.location.href;
  let observer = null;

  function isValidUsername(name) {
    if (!name || typeof name !== "string") return false;
    const trimmed = name.trim();
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(trimmed)) return false;
    return !RESERVED_USERNAMES.has(trimmed.toLowerCase());
  }

  function parseGameUrl(urlStr) {
    try {
      const url = new URL(urlStr);
      const match = url.pathname.match(/\/game\/(?:(live|daily)\/)?(\d+)/i);
      if (!match) return null;
      return {
        gameType: (match[1] || "live").toLowerCase(),
        gameId: match[2],
      };
    } catch {
      return null;
    }
  }

  function extractUsernameFromElement(el) {
    if (!el) return null;

    const attrs = [
      el.getAttribute("data-username"),
      el.getAttribute("data-user-activity-key"),
    ];
    for (const val of attrs) {
      if (isValidUsername(val)) return val.trim();
    }

    const href = el.getAttribute("href");
    if (href) {
      const m = href.match(/\/member\/([a-zA-Z0-9_-]+)/i);
      if (m && isValidUsername(m[1])) return m[1].trim();
    }

    const text = (el.textContent || "").trim();
    if (isValidUsername(text)) return text;

    return null;
  }

  const NAV_USERNAME_SELECTORS = [
    "#notifications-request[data-username]",
    "[data-user-activity-key]",
    ".nav-user-menu-button[href*='/member/']",
  ];

  /** The signed-in account's name, from the site navigation only (never the board's player tags). */
  function detectAccountUsername() {
    const boardArea = "#board-layout-player-top, #board-layout-player-bottom, .board-layout-top, .board-layout-bottom, .player-top, .player-bottom";
    for (const sel of NAV_USERNAME_SELECTORS) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.closest(boardArea)) continue;
        const name = extractUsernameFromElement(el);
        if (isValidUsername(name)) return name.trim();
      }
    }
    return null;
  }

  function detectGameUsernames() {
    const candidates = [];
    const addCandidate = (name) => {
      if (!isValidUsername(name)) return;
      const clean = name.trim();
      if (!candidates.some((c) => c.toLowerCase() === clean.toLowerCase())) {
        candidates.push(clean);
      }
    };

    const bottomSelectors = [
      "#board-layout-player-bottom [data-test-element='user-tagline-username']",
      "#board-layout-player-bottom .user-username-component",
      "#board-layout-player-bottom a[href*='/member/']",
      ".board-layout-bottom [data-test-element='user-tagline-username']",
      ".board-layout-bottom .user-username-component",
      ".player-bottom [data-test-element='user-tagline-username']",
      ".player-bottom .user-username-component",
    ];
    for (const sel of bottomSelectors) {
      addCandidate(extractUsernameFromElement(document.querySelector(sel)));
    }

    for (const sel of NAV_USERNAME_SELECTORS) {
      addCandidate(extractUsernameFromElement(document.querySelector(sel)));
    }

    const topSelectors = [
      "#board-layout-player-top [data-test-element='user-tagline-username']",
      "#board-layout-player-top .user-username-component",
      "#board-layout-player-top a[href*='/member/']",
      ".board-layout-top [data-test-element='user-tagline-username']",
      ".board-layout-top .user-username-component",
      ".player-top [data-test-element='user-tagline-username']",
      ".player-top .user-username-component",
    ];
    for (const sel of topSelectors) {
      addCandidate(extractUsernameFromElement(document.querySelector(sel)));
    }

    document
      .querySelectorAll("[data-test-element='user-tagline-username'], .user-username-component")
      .forEach((el) => addCandidate(extractUsernameFromElement(el)));

    return {
      primaryUsername: candidates[0] || null,
      candidateUsernames: candidates,
    };
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function createSparkleIcon() {
    const span = document.createElement("span");
    span.className = "clgr-icon";
    span.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");

    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "10");
    circle.setAttribute("fill", "#81b64c");
    circle.setAttribute("fill-opacity", "0.18");
    circle.setAttribute("stroke", "#81b64c");
    circle.setAttribute("stroke-width", "1.8");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M12 6.5l1.6 3.7 3.9 1.3-3.9 1.3L12 16.5l-1.6-3.7-3.9-1.3 3.9-1.3L12 6.5z");
    path.setAttribute("fill", "#81b64c");

    svg.appendChild(circle);
    svg.appendChild(path);
    span.appendChild(svg);
    return span;
  }

  function createSpinner() {
    const spinner = document.createElement("span");
    spinner.className = "clgr-spinner";
    spinner.setAttribute("aria-hidden", "true");
    return spinner;
  }

  function createReviewButtonBlock(wrapperId) {
    const wrapper = document.createElement("div");
    if (wrapperId) wrapper.id = wrapperId;
    wrapper.className = "clgr-btn-wrapper";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "clgr-review-btn";

    const iconSlot = document.createElement("span");
    iconSlot.className = "clgr-icon-slot";
    iconSlot.appendChild(createSparkleIcon());

    const labelSpan = document.createElement("span");
    labelSpan.className = "clgr-label";
    labelSpan.textContent = "ChessBot Review";

    btn.appendChild(iconSlot);
    btn.appendChild(labelSpan);

    const statusEl = document.createElement("div");
    statusEl.className = "clgr-status-text";
    statusEl.setAttribute("role", "status");

    btn.addEventListener("click", () => handleReviewClick(btn, iconSlot, labelSpan, statusEl));

    wrapper.appendChild(btn);
    wrapper.appendChild(statusEl);
    return wrapper;
  }

  function showError(statusEl, text) {
    statusEl.className = "clgr-status-text clgr-error";
    statusEl.textContent = text;
  }

  /**
   * True when this page's copy of the script outlived the extension. An update or a removal cuts it off for good:
   * only a reload brings the new version in.
   */
  function isCutOff(err) {
    const runtime = extension?.runtime;
    return !runtime?.id || typeof runtime.sendMessage !== "function" || /context invalidated/i.test(String(err?.message ?? err));
  }

  function showReload(statusEl) {
    showError(statusEl, "ChessBot was updated. Reload this page.");
    const wrapper = statusEl.parentElement;
    if (!wrapper || wrapper.querySelector(".clgr-reload-btn")) return;
    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "clgr-small-btn clgr-reload-btn";
    reload.textContent = "Reload";
    reload.addEventListener("click", () => window.location.reload());
    wrapper.appendChild(reload);
  }

  /** A labelled field under the button, for the rare page where no player can be read. `onName` gets a valid name. */
  function askUsername(btn, statusEl, onName) {
    const wrapper = statusEl.parentElement;
    const open = wrapper.querySelector(".clgr-name-form");
    if (open) {
      open.querySelector("input").focus();
      return;
    }
    statusEl.className = "clgr-status-text";
    statusEl.textContent = "ChessBot needs a player's name to find this game.";

    const form = document.createElement("form");
    form.className = "clgr-name-form";
    form.setAttribute("novalidate", "");
    const label = document.createElement("label");
    label.className = "clgr-name-label";
    label.textContent = "Your Chess.com username";
    const input = document.createElement("input");
    input.id = `${wrapper.id || "clgr"}-username`;
    input.type = "text";
    input.className = "clgr-name-input";
    input.setAttribute("autocomplete", "off");
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("spellcheck", "false");
    label.setAttribute("for", input.id);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "clgr-small-btn";
    submit.textContent = "Continue";

    // Chess.com has its own keyboard shortcuts; typing a name must not trigger them.
    for (const type of ["keydown", "keypress", "keyup"]) {
      form.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type !== "keydown" || event.key !== "Escape") return;
        form.remove();
        statusEl.textContent = "";
        btn.focus();
      });
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const name = (input.value || "").trim();
      if (!isValidUsername(name)) {
        input.setAttribute("aria-invalid", "true");
        showError(statusEl, "A Chess.com username has 3 to 30 letters, numbers, - or _.");
        input.focus();
        return;
      }
      form.remove();
      btn.focus();
      onName(name);
    });

    form.appendChild(label);
    form.appendChild(input);
    form.appendChild(submit);
    wrapper.appendChild(form);
    input.focus();
  }

  async function handleReviewClick(btn, iconSlot, labelSpan, statusEl, typedName = null) {
    // Disable before the first await, so a quick second click can't start a second lookup.
    if (btn.disabled) return;
    btn.disabled = true;
    const parsed = parseGameUrl(window.location.href);
    if (!parsed) {
      statusEl.textContent = "Could not detect game ID from URL.";
      statusEl.className = "clgr-status-text clgr-error";
      btn.disabled = false;
      return;
    }

    const detected = detectGameUsernames();
    let username = typedName || detected.primaryUsername;
    const candidateUsernames = [...detected.candidateUsernames];
    if (typedName) candidateUsernames.unshift(typedName);

    try {
      const stored = await extension.storage.local.get("fallbackUsername");
      if (stored && isValidUsername(stored.fallbackUsername)) {
        const saved = stored.fallbackUsername.trim();
        if (!username) username = saved;
        if (!candidateUsernames.some((c) => c.toLowerCase() === saved.toLowerCase())) {
          candidateUsernames.push(saved);
        }
      }
    } catch (err) {
      if (isCutOff(err)) {
        showReload(statusEl);
        btn.disabled = false;
        return;
      }
      // Any other storage failure only loses the saved name.
    }

    if (!username) {
      btn.disabled = false;
      askUsername(btn, statusEl, async (name) => {
        try {
          await extension.storage.local.set({ fallbackUsername: name });
        } catch {
          // The name still works for this game.
        }
        handleReviewClick(btn, iconSlot, labelSpan, statusEl, name);
      });
      return;
    }

    iconSlot.replaceChildren(createSpinner());
    labelSpan.textContent = "Fetching Game...";
    statusEl.className = "clgr-status-text";
    statusEl.textContent = `Loading PGN for ${username}...`;

    try {
      const response = await extension.runtime.sendMessage({
        type: "OPEN_GAME_REVIEW",
        gameId: parsed.gameId,
        gameType: parsed.gameType,
        username,
        candidateUsernames,
        accountUsername: detectAccountUsername(),
        pageUrl: window.location.href,
      });

      if (response && response.ok) {
        statusEl.className = "clgr-status-text clgr-success";
        statusEl.textContent = "Opened ChessBot Review!";
        setTimeout(() => {
          resetButton(btn, iconSlot, labelSpan, statusEl);
        }, 2000);
      } else {
        const errMsg =
          (response && response.error) ||
          "Game not indexed by Chess.com yet. Wait a few seconds and click again.";
        statusEl.className = "clgr-status-text clgr-error";
        statusEl.textContent = errMsg;
        resetButton(btn, iconSlot, labelSpan, null);
      }
    } catch (err) {
      if (isCutOff(err)) {
        showReload(statusEl);
      } else {
        console.warn("ChessBot: could not reach the extension", err);
        showError(statusEl, "ChessBot didn't answer. Try again, or reload this page.");
      }
      resetButton(btn, iconSlot, labelSpan, null);
    }
  }

  function resetButton(btn, iconSlot, labelSpan, statusEl) {
    btn.disabled = false;
    iconSlot.replaceChildren(createSparkleIcon());
    labelSpan.textContent = "ChessBot Review";
    if (statusEl) {
      statusEl.textContent = "";
      statusEl.className = "clgr-status-text";
    }
  }

  // Current Chess.com game-over markup, with the older class names kept as fallbacks.
  const MODAL_CONTAINER_SELECTORS = [
    ".game-over-modal-shell-buttons",
    ".game-over-modal-buttons",
    ".game-over-buttons-component",
    ".game-over-modal-content",
    "[data-cy='game-over-modal']",
    ".game-over-modal-component",
  ];

  const SIDEBAR_CONTAINER_SELECTORS = [
    ".game-review-buttons-component",
    ".game-over-buttons-component",
  ];

  const MODAL_ANCESTOR_SELECTOR = [
    ".board-modal-component",
    ".board-modal-container",
    ".game-over-modal-content",
    ".game-over-modal-component",
    "[data-cy='game-over-modal']",
    ".game-over-modal-shell-buttons",
    ".game-over-modal-shell-content",
    ".game-over-modal-shell-container",
    ".game-over-modal-buttons",
    "[class*='game-over-modal']",
    "#board-layout-chessboard",
    ".board-layout-chessboard",
    "[role='dialog']",
    "[aria-modal='true']",
  ].join(", ");

  const REVIEW_LINK_SELECTORS = [
    "a[href*='/analysis/game/']",
    "[aria-label='Game Review']",
  ];

  // Rows that hold only the buttons shown once a game is over.
  const BUTTON_ROW_SELECTOR = [
    ".game-over-modal-shell-buttons",
    ".game-over-modal-buttons",
    ".game-over-buttons-component",
    ".game-review-buttons-component",
  ].join(", ");

  // A visible way to resign means the game is still being played.
  const RESIGN_SELECTOR = "button[class*='resign'], [data-cy*='resign']";

  function normalizeText(value) {
    return (value || "").replace(/\s+/g, " ").trim();
  }

  function isNativeControl(el) {
    return Boolean(el) && el.matches("a, button") && !el.closest(".clgr-btn-wrapper") && isElementVisible(el);
  }

  /** The address of Chess.com's own review. The same path with tab=analysis is the empty analysis board. */
  function hasReviewAddress(el) {
    const href = el.getAttribute("href") || "";
    return /\/analysis\/game\//i.test(href) && !/[?&]tab=analysis\b/i.test(href);
  }

  /** What the page's own markup calls the control. "game-review-buttons-…" names the whole row, not one button. */
  function hasReviewName(el) {
    return ["class", "id", "data-cy", "data-test-element", "data-testid"]
      .some((name) => /(?:^|[\s_-])(?:game-?)?review(?!-buttons)(?:$|[\s_-])/i.test(el.getAttribute(name) || ""));
  }

  function hasReviewText(el) {
    return [el.textContent, el.getAttribute("aria-label")].some((text) => /^(?:game )?review$/i.test(normalizeText(text)));
  }

  function isGameInProgress() {
    return [...document.querySelectorAll(RESIGN_SELECTOR)].some(isElementVisible);
  }

  /**
   * Chess.com's own review control, found by where it leads, then by its name in the markup, then by its English
   * text. In another language, a game-over row without any of these is trusted to start with it.
   */
  function findReviewReference(container) {
    if (!container) return null;
    const controls = [...container.querySelectorAll("a, button")].filter(isNativeControl);
    const known = controls.find(hasReviewAddress) || controls.find(hasReviewName) || controls.find(hasReviewText) ||
      controls.find((el) => /\/analysis\/game\//i.test(el.getAttribute("href") || ""));
    if (known) return known;
    const isEnglish = /^en\b/i.test(document.documentElement?.lang || "");
    if (isEnglish || !container.matches(BUTTON_ROW_SELECTOR) || isGameInProgress()) return null;
    return controls.find((el) => normalizeText(el.textContent)) || null;
  }

  /** Outside the known game-over containers: the English text, or in a dialog the address of this very game's review. */
  function isStrayReviewControl(el) {
    if (!isNativeControl(el)) return false;
    if (hasReviewText(el)) return true;
    if (!hasReviewAddress(el) || !isInModal(el) || isGameInProgress()) return false;
    const target = parseGameUrl(new URL(el.getAttribute("href"), window.location.href).href);
    return target?.gameId === parseGameUrl(window.location.href)?.gameId;
  }

  function isInModal(el) {
    return Boolean(el && el.closest(MODAL_ANCESTOR_SELECTOR));
  }

  /**
   * Make the injected control exactly the same footprint as the native button
   * it sits next to. Chess.com renders it at 368x56 in the modal and 268x64 in
   * the sidebar, and those sizes change with the viewport.
   */
  function setStyleIfChanged(el, property, value) {
    if (value && el.style[property] !== value) el.style[property] = value;
  }

  function matchReferenceSize(wrapper, ref) {
    if (!wrapper || !ref) return;
    const cs = window.getComputedStyle(ref);
    const rect = ref.getBoundingClientRect();

    if (cs.margin) {
      setStyleIfChanged(wrapper, "margin", cs.margin);
    } else {
      setStyleIfChanged(wrapper, "marginTop", cs.marginTop);
      setStyleIfChanged(wrapper, "marginRight", cs.marginRight);
      setStyleIfChanged(wrapper, "marginBottom", cs.marginBottom);
      setStyleIfChanged(wrapper, "marginLeft", cs.marginLeft);
    }
    if (cs.gridColumn && cs.gridColumn !== "auto" && cs.gridColumn !== "auto / auto") {
      setStyleIfChanged(wrapper, "gridColumn", cs.gridColumn);
    }
    if (rect.width > 0) setStyleIfChanged(wrapper, "width", `${Math.round(rect.width)}px`);

    const btn = wrapper.querySelector(".clgr-review-btn");
    if (!btn) return;
    if (rect.height > 0) setStyleIfChanged(btn, "height", `${Math.round(rect.height)}px`);
    setStyleIfChanged(btn, "borderRadius", cs.borderRadius);
    setStyleIfChanged(btn, "fontSize", cs.fontSize);
    setStyleIfChanged(btn, "fontWeight", cs.fontWeight);
    setStyleIfChanged(btn, "fontFamily", cs.fontFamily);

    const iconSize = `${Math.max(18, Math.round((rect.height || 44) * 0.42))}px`;
    if (wrapper.style.getPropertyValue("--clgr-icon-size") !== iconSize) {
      wrapper.style.setProperty("--clgr-icon-size", iconSize);
    }
  }

  function ensureWrapperAfter(ref, wrapperId) {
    if (!ref || !ref.parentElement) return null;

    const sibling = ref.nextElementSibling;
    if (sibling && sibling.classList.contains("clgr-btn-wrapper")) {
      if (wrapperId && sibling.id !== wrapperId) {
        const existingById = document.getElementById(wrapperId);
        if (existingById && existingById !== sibling) existingById.remove();
        sibling.id = wrapperId;
      }
      matchReferenceSize(sibling, ref);
      return sibling;
    }

    let wrapper = wrapperId ? document.getElementById(wrapperId) : null;
    const isNew = !wrapper;
    if (!wrapper) wrapper = createReviewButtonBlock(wrapperId);

    ref.insertAdjacentElement("afterend", wrapper);
    matchReferenceSize(wrapper, ref);

    // Keep the sidebar button visible without scrolling the whole page.
    if (isNew && wrapper.closest(".game-review-buttons-component, .game-over-buttons-component")) {
      window.requestAnimationFrame(() => {
        try {
          wrapper.scrollIntoView({ block: "nearest", inline: "nearest" });
        } catch {
          // Older browsers may not support the options object.
        }
      });
    }
    return wrapper;
  }

  function injectIntoContainer(container, wrapperId) {
    const ref = findReviewReference(container);
    if (!ref) return null;
    return ensureWrapperAfter(ref, wrapperId);
  }

  function tryInjectModalButton() {
    for (const selector of MODAL_CONTAINER_SELECTORS) {
      for (const container of document.querySelectorAll(selector)) {
        if (!isElementVisible(container)) continue;
        if (!isInModal(container)) continue;
        const wrapper = injectIntoContainer(container, MODAL_WRAPPER_ID);
        if (wrapper) return wrapper;
      }
    }
    return null;
  }

  function tryInjectSidebarButton() {
    for (const selector of SIDEBAR_CONTAINER_SELECTORS) {
      for (const container of document.querySelectorAll(selector)) {
        if (!isElementVisible(container)) continue;
        if (isInModal(container)) continue;
        const wrapper = injectIntoContainer(container, SIDEBAR_WRAPPER_ID);
        if (wrapper) return wrapper;
      }
    }
    return null;
  }

  /**
   * Last-resort path for a future Chess.com layout: place at most one button
   * in a modal or sidebar region that did not match the known containers.
   */
  function tryInjectFallbackButton(targets) {
    const candidates = new Set();
    for (const selector of REVIEW_LINK_SELECTORS) {
      for (const el of document.querySelectorAll(selector)) candidates.add(el);
    }

    for (const ref of candidates) {
      if (!isStrayReviewControl(ref)) continue;

      const inModal = isInModal(ref);
      if (inModal && targets.modal) continue;
      if (!inModal && targets.sidebar) continue;

      const wrapperId = inModal ? MODAL_WRAPPER_ID : SIDEBAR_WRAPPER_ID;
      const wrapper = ensureWrapperAfter(ref, wrapperId);
      if (!wrapper) continue;

      if (inModal) targets.modal = wrapper;
      else targets.sidebar = wrapper;

      if (targets.modal && targets.sidebar) break;
    }
  }

  function removeAllWrappers() {
    document.querySelectorAll(".clgr-btn-wrapper").forEach((el) => el.remove());
  }

  function removeOrphanWrappers() {
    document.querySelectorAll(".clgr-btn-wrapper").forEach((wrapper) => {
      const prev = wrapper.previousElementSibling;
      if (!prev || !prev.matches("a, button")) wrapper.remove();
    });
  }

  function pruneDuplicateWrappers(targets) {
    document.querySelectorAll(".clgr-btn-wrapper").forEach((wrapper) => {
      if (wrapper !== targets.modal && wrapper !== targets.sidebar) {
        wrapper.remove();
      }
    });
  }

  function tryInjectAll() {
    if (!parseGameUrl(window.location.href)) {
      removeAllWrappers();
      return;
    }

    removeOrphanWrappers();
    const targets = {
      modal: tryInjectModalButton(),
      sidebar: tryInjectSidebarButton(),
    };
    if (!targets.modal || !targets.sidebar) tryInjectFallbackButton(targets);
    pruneDuplicateWrappers(targets);
  }

  let pollTimer = null;

  function startObserver() {
    // After an update Firefox runs the new script in pages that are already open. The old script's button is still
    // there and does nothing any more.
    removeAllWrappers();
    tryInjectAll();

    let injectScheduled = false;
    function scheduleInject() {
      if (injectScheduled) return;
      injectScheduled = true;
      setTimeout(() => {
        injectScheduled = false;
        tryInjectAll();
      }, 150);
    }

    observer = new MutationObserver(() => {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        removeAllWrappers();
      }
      scheduleInject();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "aria-hidden"],
    });

    // Safety net for class/style-only reveals, re-renders, and SPA navigation.
    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if (document.hidden) return;
        if (window.location.href !== lastUrl) {
          lastUrl = window.location.href;
          removeAllWrappers();
        }
        tryInjectAll();
      }, 1000);
    }
  }

  let active = false;

  function deactivateGameWatchers() {
    if (!active && !observer && !pollTimer) return;
    active = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    removeAllWrappers();
  }

  function activateGameWatchers() {
    if (active) return;
    active = true;
    lastUrl = window.location.href;
    startObserver();
  }

  function syncGamePage() {
    if (parseGameUrl(window.location.href)) {
      activateGameWatchers();
    } else {
      deactivateGameWatchers();
    }
  }

  function watchForGameNavigation() {
    syncGamePage();
    // Covers client-side navigation between Chess.com pages.
    setInterval(syncGamePage, 1000);
  }

  // The toolbar button works on any game page. It asks this page who is playing, because Chess.com's public API can
  // only look a game up through one of its players.
  extension.runtime.onMessage?.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "WHO_IS_PLAYING") return false;
    const { primaryUsername, candidateUsernames } = detectGameUsernames();
    sendResponse({ username: primaryUsername, candidateUsernames, accountUsername: detectAccountUsername() });
    return false;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", watchForGameNavigation, { once: true });
  } else {
    watchForGameNavigation();
  }
})();
