// The Share dialog: a picture of one moment and a link to the whole game. share-moment.js decides what they hold,
// share-card.js draws the picture and share-link.js writes the link; this file only connects them to the page.
import { canvasMeasure, shareCardImage, shareCardSvg, shareFileName } from "./share-card.js";
import { gameToShare, shareLink } from "./share-link.js";
import { shareCard, shareCardText, shareChoices } from "./share-moment.js";

const byId = (id) => document.getElementById(id);
const sprites = new Map();

/** A piece set's drawing, read once. A failed read is not kept, so opening the dialog again tries again. */
function loadSprite(url) {
  if (!sprites.has(url)) {
    const loading = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    });
    loading.catch(() => sprites.delete(url));
    sprites.set(url, loading);
  }
  return sprites.get(url);
}

/**
 * Connect the dialog. `readReview()` returns what the page shows when the dialog opens:
 * { positions, headers, white, black, result, opening, timeControl, accuracy, invitation, currentPly, orientation,
 *   colors, spriteUrl, note, momentOf(ply) }. `onOpen` and `onClose` keep and restore the page's focus.
 */
export function createShareDialog({ readReview, onOpen = () => {}, onClose = () => {} }) {
  const dom = {
    backdrop: byId("shareBackdrop"), close: byId("closeShareBtn"), preview: byId("sharePreview"), previewNote: byId("sharePreviewNote"),
    choices: byId("shareChoices"), choiceList: byId("shareChoiceList"), hideNames: byId("shareHideNames"),
    copyImage: byId("copyShareImageBtn"), saveImage: byId("saveShareImageBtn"), system: byId("systemShareBtn"),
    link: byId("shareLinkInput"), linkNote: byId("shareLinkNote"), copyLink: byId("copyShareLinkBtn"), status: byId("shareStatus"),
  };
  const canCopyImages = typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function";
  let review = null;
  let choices = [];
  let choice = null;
  // Rises whenever what is shared changes or the dialog closes; work started before then is thrown away.
  let run = 0;
  let image = null;
  let imageUrl = "";
  let url = "";

  const say = (text) => { dom.status.textContent = text; };

  function setImage(blob) {
    // A download that has just started may still be reading the old one.
    const old = imageUrl;
    if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
    imageUrl = blob ? URL.createObjectURL(blob) : "";
    if (blob) dom.preview.src = imageUrl;
    else dom.preview.removeAttribute("src");
    dom.preview.classList.toggle("hidden", !blob);
  }

  function setImageReady(file) {
    image = file;
    for (const button of [dom.copyImage, dom.saveImage, dom.system]) button.disabled = !file;
    if (!file) return;
    const systemShare = Boolean(navigator.canShare?.({ files: [file] }));
    dom.system.classList.toggle("hidden", !systemShare);
    dom.copyImage.classList.toggle("hidden", !canCopyImages);
    // One primary action: the share sheet where there is one, else the clipboard, else a file.
    const primary = systemShare ? dom.system : canCopyImages ? dom.copyImage : dom.saveImage;
    for (const button of [dom.copyImage, dom.saveImage, dom.system]) {
      button.classList.toggle("btn-primary", button === primary);
      button.classList.toggle("btn-secondary", button !== primary);
    }
  }

  async function drawImage(current, hideNames) {
    setImageReady(null);
    // Read before the first wait: closing the dialog lets go of the review.
    const { colors, orientation, note, spriteUrl } = review;
    const card = shareCard({ ...review, choice, moment: review.momentOf(choice.ply), hideNames });
    try {
      const sprite = await loadSprite(spriteUrl);
      const blob = await shareCardImage(shareCardSvg({ ...card, sprite, colors, orientation, note, measure: canvasMeasure() }));
      if (current !== run) return;
      setImage(blob);
      dom.preview.alt = shareCardText(card);
      dom.previewNote.textContent = "";
      setImageReady(new File([blob], hideNames ? shareFileName() : shareFileName(card.white.name, card.black.name), { type: "image/png" }));
    } catch (error) {
      console.warn("ChessBot: could not draw the share image", error);
      if (current !== run) return;
      setImage(null);
      dom.previewNote.textContent = "The image couldn't be drawn. You can still copy the link.";
    }
  }

  async function makeLink(current, hideNames) {
    // Cleared at once: the old link can hold names the reader has just hidden.
    url = "";
    dom.link.value = "";
    dom.copyLink.disabled = true;
    try {
      const game = gameToShare({ ...review, ply: choice.linkPly, hideNames });
      const made = await shareLink(game);
      if (current !== run) return;
      url = made.url;
      dom.link.value = url;
      dom.linkNote.textContent = game.clocks && !made.clocks ? "The move times are left out, to keep the link short." : "";
      dom.copyLink.disabled = false;
    } catch (error) {
      console.warn("ChessBot: could not make a share link", error);
      if (current !== run) return;
      dom.linkNote.textContent = "This browser can't make a link. Share the image or the PGN instead.";
    }
  }

  function update() {
    const current = ++run;
    const hideNames = dom.hideNames.checked;
    say("");
    drawImage(current, hideNames);
    makeLink(current, hideNames);
  }

  function renderChoices() {
    dom.choiceList.replaceChildren(...choices.map(({ id, label }) => {
      const row = document.createElement("label");
      row.className = "share-choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "shareChoice";
      input.value = id;
      input.checked = id === choice.id;
      const text = document.createElement("span");
      text.textContent = label;
      row.append(input, text);
      return row;
    }));
    dom.choices.classList.toggle("hidden", choices.length < 2);
  }

  const isOpen = () => !dom.backdrop.classList.contains("hidden");

  function open() {
    if (isOpen()) return;
    onOpen();
    review = readReview();
    choices = shareChoices(review);
    [choice] = choices;
    renderChoices();
    dom.previewNote.textContent = "Drawing the image…";
    dom.linkNote.textContent = "";
    dom.backdrop.classList.remove("hidden");
    document.addEventListener("keydown", onKeydown, true);
    dom.close.focus();
    update();
  }

  function close() {
    if (!isOpen()) return;
    run++;
    dom.backdrop.classList.add("hidden");
    document.removeEventListener("keydown", onKeydown, true);
    setImage(null);
    review = null;
    image = null;
    onClose();
  }

  /** While the dialog is open it owns the keyboard: the page's shortcuts stay quiet and Tab stays inside. */
  function onKeydown(event) {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...dom.backdrop.querySelectorAll("button:not(:disabled), input")].filter((item) => item.offsetParent !== null);
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge && dom.backdrop.contains(document.activeElement)) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  }

  dom.close.addEventListener("click", close);
  dom.backdrop.addEventListener("click", (event) => {
    if (event.target === dom.backdrop) close();
  });
  dom.choiceList.addEventListener("change", (event) => {
    choice = choices.find(({ id }) => id === event.target.value) ?? choice;
    update();
  });
  dom.hideNames.addEventListener("change", update);

  dom.copyImage.addEventListener("click", async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
      say("Image copied.");
    } catch {
      say("The image couldn't be copied. Save it instead.");
      dom.saveImage.focus();
    }
  });
  dom.saveImage.addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = image.name;
    document.body.append(link);
    link.click();
    link.remove();
    say("Image saved.");
  });
  dom.system.addEventListener("click", async () => {
    const both = { files: [image], ...(url && { url }) };
    try {
      await navigator.share(navigator.canShare(both) ? both : { files: [image] });
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (error?.name !== "AbortError") say("Sharing didn't work. Save the image or copy the link instead.");
    }
  });
  dom.copyLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied.");
    } catch {
      dom.link.focus();
      dom.link.select();
      say("The link couldn't be copied for you. It is selected: copy it with your keyboard or the menu.");
    }
  });
  dom.link.addEventListener("focus", () => dom.link.select());

  return { open, close };
}
