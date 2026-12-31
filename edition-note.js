// What only the web version says: a quiet line under a finished review and a group in Settings, both naming the small
// network and linking to the extension. Builds nothing in the extension. The AI Coach settings are hidden by
// edition.css, because an API key must not be stored on an address other sites share.
import { EDITION, SOURCE_URL, STORE_LINKS } from "./edition.js";

const DISMISSED_KEY = "webNoteDismissed";

/** The reader's own browser first. */
export function storeLinks(userAgent = "") {
  const firefox = /Firefox\//.test(userAgent);
  return [...STORE_LINKS].sort((a, b) => Number((b.browser === "Firefox") === firefox) - Number((a.browser === "Firefox") === firefox));
}

function outsideLink(text, href, className = "") {
  const link = document.createElement("a");
  link.textContent = text;
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  if (className) link.className = className;
  return link;
}

function paragraph(className, ...content) {
  const element = document.createElement("p");
  element.className = className;
  element.append(...content);
  return element;
}

function settingsGroup(links, engineName) {
  const group = document.createElement("section");
  group.className = "drawer-group";
  group.setAttribute("aria-labelledby", "editionGroupTitle");
  const title = document.createElement("h3");
  title.id = "editionGroupTitle";
  title.className = "drawer-group-title";
  title.textContent = "Web version";
  const stores = document.createElement("div");
  stores.className = "edition-stores";
  stores.append(...links.map(({ browser, url }) => outsideLink(`Get it for ${browser}`, url, "btn btn-secondary")));
  group.append(
    title,
    paragraph("drawer-note", `This page runs ${engineName}, which has a smaller network than the full engine. The free extension runs the full `
      + "engine, works offline and adds a ChessBot Review button to finished games. AI Coach is in the extension only."),
    stores,
    paragraph("drawer-note", "Games, settings and practice puzzles stay in this browser. ",
      outsideLink("Privacy policy", `${SOURCE_URL}/blob/main/PRIVACY.md`), " · ", outsideLink("Source code (GPL-3.0)", SOURCE_URL)),
  );
  return group;
}

/**
 * Set up the web version's own parts. `reviewSection` is the block the line follows, `settingsAnchor` the element the
 * Settings group goes before, and `area` where a dismissal is kept. Returns { reviewStarted(), reviewFinished() }.
 */
export function setupEdition({ area, engineName, reviewSection, settingsAnchor, userAgent = "", edition = EDITION }) {
  if (edition !== "web") return { reviewStarted() {}, reviewFinished() {} };
  const links = storeLinks(userAgent);
  settingsAnchor.before(settingsGroup(links, engineName));

  let dismissed = false;
  let note = null;
  // Rises with every review, so a line that was waiting for storage never lands under a review that is still running.
  let run = 0;
  function dismiss() {
    dismissed = true;
    note.remove();
    // The button is gone, so the keyboard goes on from the section above it.
    reviewSection.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    area.set({ [DISMISSED_KEY]: true }).catch(() => {});
  }
  function build() {
    const element = document.createElement("div");
    element.className = "edition-note";
    const hide = document.createElement("button");
    hide.type = "button";
    hide.className = "btn btn-sm btn-quiet";
    hide.textContent = "Hide";
    hide.setAttribute("aria-label", "Hide this note");
    hide.addEventListener("click", dismiss);
    const [first, second] = links.map(({ browser, url }) => outsideLink(browser, url));
    element.append(
      paragraph("edition-note-text", `Accuracy and grades here come from ${engineName}, which has a smaller network, so some can differ from the `
        + "full engine's. The free extension runs the full engine: ", first, " or ", second, "."),
      hide,
    );
    return element;
  }

  return {
    reviewStarted() {
      run++;
      note?.remove();
    },
    async reviewFinished() {
      if (dismissed) return;
      const finished = run;
      try {
        dismissed ||= Boolean((await area.get(DISMISSED_KEY))[DISMISSED_KEY]);
      } catch {
        // Storage is blocked: the note can still be hidden until the page closes.
      }
      if (dismissed || finished !== run) return;
      note ??= build();
      reviewSection.after(note);
    },
  };
}
