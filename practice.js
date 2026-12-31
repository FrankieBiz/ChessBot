// The Practice page: today's spaced review of saved mistakes, theme practice, the weakness report, and the
// scoresheet on top: today's ring, XP and levels, five practice days and the tactic collection. Rewards are shown
// only after the result that earned them is saved.
import { COLOR, FEN, INPUT_EVENT_TYPE } from "./vendor/cm-chessboard/src/Chessboard.js";
import { MARKER_TYPE } from "./vendor/cm-chessboard/src/extensions/markers/Markers.js";
import { arrowParts, buildSvg } from "./board-shapes.js";
import {
  BOARD_PREF_DEFAULTS, BOARD_PREF_KEYS, BOARD_THEMES, applyBoardPrefsToRoot, boardPrefChanges, normalizeBoardPrefs,
} from "./board-prefs.js";
import {
  PIECE_SETS, clearPlayedMove, createBoard, markPlayedMove, renderCoordinates, requestPromotion, setPieceSet,
} from "./board-setup.js";
import { attachBoardKeyboard } from "./board-keyboard.js";
import { compareRootMoves } from "./analysis.js";
import { StockfishEngine } from "./engine.js";
import { drillHint, drillPrompt, drillRejection, drillSuccess, judgeDrillAttempt } from "./drills.js";
import { TACTIC_LABEL, describeTactic } from "./motifs.js";
import { answerCapture, captureQuestion } from "./capture-question.js";
import { lineSteps, lineText } from "./lines.js";
import { LINE_STEP_MS, REPLY_PAUSE_MS, StepTimer, describeWrongTry, solveReason } from "./retry-feedback.js";
import { moveToUci, parseUciMove, replayGame } from "./variation.js";
import {
  OUTCOMES, addDays, advanceQueue, applyResult, buildSession, currentId, dueCount, isDue, isRepeat,
  localDate, puzzlePosition, puzzleReview, startQueue,
} from "./deck.js";
import {
  MAX_DAILY_CAP, PROGRESS_KEY, ROW_DAYS, analysisFingerprint, attemptStep, collection, dailyCapFrom, dayMarks, evidenceLine,
  findsLabel, levelInfo, masteryFor, momentumOn, multiplierFor, newAttempt, puzzleRatingFor, qualifies, readProgress,
  recap, sessionRating, todayRing, verifiedFind, xpOf,
} from "./progress.js";
import { batchOffer, trendSections } from "./trend-view.js";
import { EASY_FIND_CHANCE, PHASES, THEMES, reportFilter, weaknessReport } from "./weakness.js";
import { earlyReport, hasPractised, hasSolved, newMistakes, newMistakesLead, newMistakesRecap } from "./practice-start.js";
import { PUZZLE_PREFIX, TrainingVersionError, loadTraining, saveResult, saveSettings, pageStorage, webStorageArea, withPracticeLock } from "./training-store.js";
import { StockfishSource } from "./engine-source.js";
import { STOCKFISH } from "./vendor/stockfish/engine-config.js";

const extension = globalThis.browser ?? globalThis.chrome;
const area = extension?.storage?.local ?? webStorageArea(pageStorage());
const PHASE_LABELS = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" };
const PIECE_MOTION_MS = 160;
const NEWER_DATA = "Your saved practice data comes from a newer version of ChessBot. You can practice, but progress won't be saved.";

// `?today=YYYY-MM-DD` runs a later day's session, for checking the schedule in a browser.
const requestedToday = new URLSearchParams(location.search).get("today");
const previewing = /^\d{4}-\d{2}-\d{2}$/.test(requestedToday ?? "") && addDays(requestedToday, 0) === requestedToday;
// The day results are recorded on. It changes at a safe boundary when the local date changes.
let today = previewing ? requestedToday : localDate();
const dayChanged = () => !previewing && localDate() !== today;

const byId = (id) => document.getElementById(id);
const dom = {
  subtitle: byId("practiceSubtitle"),
  notice: byId("practiceNotice"),
  status: byId("practiceStatus"),
  capInput: byId("dailyCapInput"),
  boardColumn: document.querySelector(".board-column"),
  themeWrap: byId("boardThemeWrap"),
  board: byId("board"),
  tabs: [byId("tabSessionBtn"), byId("tabReportBtn"), byId("tabCollectionBtn")],
  dueCount: byId("dueCount"),
  panels: { session: byId("panelSession"), report: byId("panelReport"), collection: byId("panelCollection") },
  boardStatus: byId("boardStatus"),
  boardStatusCount: byId("boardStatusCount"),
  sideToMove: byId("sideToMove"),
  momentumText: byId("momentumText"),
  ratingText: byId("ratingText"),
  newLead: byId("newLead"),
  newLeadTitle: byId("newLeadTitle"),
  newLeadNote: byId("newLeadNote"),
  ringRow: byId("ringRow"),
  ringFill: byId("ringFill"),
  ringText: byId("ringText"),
  ringLevel: byId("ringLevel"),
  sessionBadge: byId("sessionBadge"),
  sessionCounter: byId("sessionCounter"),
  puzzleContext: byId("puzzleContext"),
  puzzlePrompt: byId("puzzlePrompt"),
  retryDetail: byId("retryDetail"),
  tryAgainBtn: byId("tryAgainBtn"),
  takeBtn: byId("takeBtn"),
  takeText: byId("takeText"),
  rewardLine: byId("rewardLine"),
  saveError: byId("saveError"),
  saveRetryBtn: byId("saveRetryBtn"),
  promotionPicker: byId("promotionPicker"),
  promotionCancelBtn: byId("promotionCancelBtn"),
  controls: byId("puzzleControls"),
  hintBtn: byId("hintBtn"),
  revealBtn: byId("revealBtn"),
  showLineBtn: byId("showLineBtn"),
  openGameLink: byId("openGameLink"),
  nextBtn: byId("nextBtn"),
  done: byId("sessionDone"),
  doneTitle: byId("sessionDoneTitle"),
  doneText: byId("sessionDoneText"),
  recapStats: byId("recapStats"),
  recapNotes: byId("recapNotes"),
  recapMoment: byId("recapMoment"),
  recapMove: byId("recapMove"),
  recapSentence: byId("recapSentence"),
  backToDailyBtn: byId("backToDailyBtn"),
  retryLoadBtn: byId("retryLoadBtn"),
  reviewGameLink: byId("reviewGameLink"),
  openCollectionBtn: byId("openCollectionBtn"),
  scoresheet: byId("scoresheet"),
  levelText: byId("levelText"),
  levelNext: byId("levelNext"),
  ruleText: byId("ruleText"),
  dayMarks: byId("dayMarks"),
  daysText: byId("daysText"),
  progressNote: byId("progressNote"),
  reportBody: byId("reportBody"),
  collectionTitle: byId("collectionTitle"),
  collectionNote: byId("collectionNote"),
  collectionList: byId("collectionList"),
  backToPuzzleBtn: byId("backToPuzzleBtn"),
};
const TAB_NAMES = ["session", "report", "collection"];

const state = {
  data: { writable: true, games: new Map(), puzzles: new Map(), settings: {} },
  progress: { status: "loading", progress: null },
  loadFailed: false,
  queue: startQueue([]),
  // "daily" (what is due), "theme" (a report row) or "new" (new mistakes while nothing is due: nothing is recorded).
  mode: "daily",
  themeLabel: "",
  // First results in "new" mode by card ID, for its recap only.
  newResults: new Map(),
  tab: "session",
  puzzle: null,
  game: null,
  attempt: newAttempt(),
  finished: false,
  checking: false,
  // A wrong try is on the board, with or without its reply: Try again, or the next move, puts the puzzle back.
  refuted: false,
  // "What if they take?" for the move that ended the puzzle, and its line while it is stepped by hand.
  question: null,
  takeRun: 0,
  takeStep: null,
  epoch: 0,
  skipped: 0,
  // This session's first-pass results by card ID, for the recap. Counts come only from confirmed saves.
  results: new Map(),
  // Saves in flight and saves that failed, each by its result's own token; a failed one waits for Try again.
  inflight: new Map(),
  failedSaves: new Map(),
  saving: new Set(),
  dailyRefreshNeeded: false,
  // First-pass cards left out of this set because the saved daily limit was reached part-way through.
  deferred: 0,
  detailsOpen: true,
  unloadable: new Set(),
  lineTimer: null,
  lineStep: null,
  reducedMotion: false,
};

// The saved board settings, the same keys Review writes. The piece set has to be known before the board is drawn.
let boardPrefs = { ...BOARD_PREF_DEFAULTS };
try {
  boardPrefs = normalizeBoardPrefs(await area.get(BOARD_PREF_KEYS));
} catch {
  // Keep the default board.
}
setPieceSet(boardPrefs.pieceSet);
applyBoardPrefsToRoot(document.documentElement, boardPrefs);
// Empty until a puzzle loads: a starting position would read as a task to solve.
const board = createBoard(dom.board, { position: FEN.empty });
const showCoordinates = (orientation) => renderCoordinates(byId("rankCoords"), byId("fileCoords"), orientation);
showCoordinates("w");
const userColor = (puzzle) => (puzzle.color === "b" ? COLOR.black : COLOR.white);

/**
 * The one engine arrow on the board, drawn with the review's arrow component in the shape layer: the best move after
 * a puzzle ends, or with `kind` "reply" the opponent's answer to a wrong try.
 */
let bestArrowMove = null;
function showBestArrow(move, kind = move?.kind ?? "best") {
  bestArrowMove = move ? { from: move.from, to: move.to, kind } : null;
  const layer = byId("shapeLayer");
  if (!layer) return;
  const arrow = move ? arrowParts(bestArrowMove, board.getOrientation(), boardPrefs.arrowWidth) : null;
  layer.replaceChildren(...(arrow ? [buildSvg(arrow)] : []));
}
let engine = null;
let engineFailed = false;

// Reduced motion, followed live: pieces settle at once and no accent motion plays.
const motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
function applyMotionPreference() {
  state.reducedMotion = Boolean(motionQuery?.matches);
  board.props.style.animationDuration = state.reducedMotion ? 0 : PIECE_MOTION_MS;
}
applyMotionPreference();
motionQuery?.addEventListener?.("change", () => {
  applyMotionPreference();
  stopLine();
});

function showNotice(text) {
  dom.notice.textContent = text;
  dom.notice.classList.remove("hidden");
}

/** Say something once to assistive technology. */
function announce(text) {
  dom.status.textContent = "";
  requestAnimationFrame(() => {
    dom.status.textContent = text;
  });
}

/** Play one entrance class on `node`, unless motion is reduced. */
function playMotion(node, className) {
  node.classList.remove(className);
  if (state.reducedMotion) return;
  void node.offsetWidth;
  node.classList.add(className);
  node.addEventListener("animationend", () => node.classList.remove(className), { once: true });
}

function cancelMotion() {
  for (const node of document.querySelectorAll(".is-entering, .is-fading-in, .is-inked")) {
    node.classList.remove("is-entering", "is-fading-in", "is-inked");
  }
}

function setPrompt(text, tone = "") {
  dom.puzzlePrompt.className = tone ? `drill-prompt ${tone}` : "drill-prompt";
  dom.puzzlePrompt.textContent = text;
}

const allPuzzles = () => [...state.data.puzzles.values()];
const playable = () => allPuzzles().filter((p) => !state.unloadable.has(p.id));
/** Cards whose result is still saving or failed to save: kept out of new sets until that result resolves. */
const pendingIds = () => new Set([...state.inflight.values(), ...state.failedSaves.values()].map(({ result }) => result.id));
const offerable = () => {
  const pending = pendingIds();
  return playable().filter((p) => !pending.has(p.id));
};
const dailyCap = () => dailyCapFrom(state.data.settings);
// Pending cards stay out of new sets, but today's pending reviews still take up daily slots.
function dailySession() {
  const pending = pendingIds();
  const reserved = allPuzzles().filter((p) => pending.has(p.id) && p.schedule.lastReviewed === today).length;
  return buildSession(offerable(), { today, cap: dailyCap() - reserved });
}
/** New mistakes to try now, or none while anything is due or a result still waits to be saved. */
const newMistakesNow = () => (dueCount(playable(), today) || state.failedSaves.size ? [] : newMistakes(offerable(), today));
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const canSave = () => state.data.writable && !previewing;
const shortDate = (iso) => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};

/** Start Stockfish once and reuse it. Resolves to null when it can't load. */
async function readyEngine() {
  if (engineFailed) return null;
  try {
    engine ??= new StockfishEngine(new StockfishSource(STOCKFISH));
    await engine.init();
    return engine;
  } catch {
    engineFailed = true;
    return null;
  }
}

function updateCounts() {
  const puzzles = allPuzzles();
  const due = dueCount(puzzles, today);
  const mastered = puzzles.filter((puzzle) => puzzle.schedule.mastered).length;
  dom.dueCount.textContent = String(due);
  dom.subtitle.textContent = `${due} due today · ${plural(puzzles.length, "saved puzzle")} · ${mastered} mastered`;
}

/* The scoresheet */

const SVG_NS = "http://www.w3.org/2000/svg";
function checkIcon() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("check-icon");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M3.5 8.5l3 3 6-7");
  svg.append(path);
  return svg;
}

// Only the display follows another tab's schedule. The active attempt keeps its
// original puzzle so saveResult can detect a conflicting write.
function earlyThemePuzzle() {
  if (state.mode !== "theme" || !state.puzzle) return false;
  if (isRepeat(state.queue)) return true;
  const result = state.results.get(state.puzzle.id);
  if (result && !result.dropped) return !isDue({ schedule: result.before }, today);
  const saved = state.data.puzzles.get(state.puzzle.id);
  return !saved || !isDue(saved, today);
}

/** Today's ring, level, five practice days and the XP rule. `award` picks the one accent motion for a new solve. */
function renderScoresheet({ award = null } = {}) {
  const cap = dailyCap();
  const ring = todayRing(playable(), { today, cap });
  const atLimit = ring.reviewed >= cap;
  let ringText = "";
  let fraction = 0;
  if (ring.overLimit) {
    ringText = `Limit reached · ${ring.reviewed} reviewed`;
    fraction = 1;
  } else if (ring.remaining === 0 && ring.waiting > 0) {
    ringText = `${ring.reviewed} reviewed · ${ring.waiting} still due`;
    fraction = 1;
  } else if (ring.total > 0) {
    ringText = `${ring.reviewed} of ${ring.total} reviewed`;
    fraction = ring.reviewed / ring.total;
  }
  dom.ringRow.classList.toggle("hidden", !ringText);
  dom.ringText.textContent = ringText;
  dom.boardStatusCount.textContent = ringText;
  dom.ringFill.setAttribute("stroke-dashoffset", String(100 - Math.round(fraction * 100)));
  dom.ringFill.classList.toggle("is-empty", fraction === 0);

  const { status, progress } = state.progress;
  const known = status === "ok" || status === "absent";
  // A level and momentum say nothing until there is a first solve behind them.
  const info = known && hasSolved(progress) ? levelInfo(xpOf(progress)) : null;
  dom.ringLevel.textContent = info && !state.detailsOpen ? ` · Level ${info.level}` : "";
  dom.scoresheet.classList.toggle("hidden", !state.detailsOpen || status === "loading" || (state.mode === "new" && !info));
  dom.levelText.textContent = info ? `Level ${info.level}` : "Progress";
  dom.levelNext.textContent = info ? `${info.toNext} XP to level ${info.next}` : "";
  const early = earlyThemePuzzle();
  const extra = state.mode === "new" || (state.mode === "theme" && (early || atLimit));
  // A first-pass result can itself fill the limit. Keep its badge until Next.
  if (state.puzzle && (isRepeat(state.queue) || !state.results.has(state.puzzle.id))) {
    dom.sessionBadge.textContent = state.mode === "theme"
      ? `${extra ? "Extra practice" : "Practice"} · ${state.themeLabel}`
      : state.mode === "new" ? "Extra practice · New mistakes" : "Daily review";
  }
  dom.ruleText.textContent = state.mode === "new" ? "Extra practice · No XP."
    : atLimit ? "Extra practice · Daily limit reached."
    : early ? "Extra practice · This puzzle isn't due." : "Solve a due puzzle first try for 10 XP.";
  // An offer computed from cards another tab has since changed could be stale: say nothing until the refresh lands.
  dom.ruleText.classList.toggle("hidden", !known || !canSave() || state.dailyRefreshNeeded);

  // Momentum and the practice rating: labelled practice features, separate from the five-day scoresheet.
  dom.momentumText.classList.toggle("hidden", !info || extra);
  dom.ratingText.classList.toggle("hidden", !known || !progress.rated);
  if (known) {
    const momentum = momentumOn(progress, today);
    dom.momentumText.textContent = momentum
      ? `Momentum ×${multiplierFor(momentum).toFixed(1)}: +${momentum} XP a solve. A missed day takes off 0.1; earned XP never goes down.`
      : "Momentum ×1.0. Each practice day after your first adds 0.1, up to ×1.5.";
    dom.ratingText.textContent = `Practice rating ${progress.rating}. For ChessBot practice only, not a chess rating.`;
  }

  const marks = known ? dayMarks(progress.days) : { days: 0, filled: 0 };
  dom.dayMarks.replaceChildren(...Array.from({ length: ROW_DAYS }, (_, index) => {
    const item = document.createElement("li");
    item.className = index < marks.filled ? "day-mark is-filled" : "day-mark";
    const number = document.createElement("span");
    number.className = "day-number";
    number.textContent = String(index + 1);
    item.append(number);
    if (index < marks.filled) item.append(checkIcon());
    return item;
  }));
  dom.dayMarks.classList.toggle("hidden", !known);
  dom.daysText.classList.toggle("hidden", !known);
  if (known) {
    dom.daysText.textContent = `${marks.filled} of ${ROW_DAYS} practice days. Days can be apart.` +
      (marks.days > 0 ? ` ${plural(marks.days, "practice day")} in all.` : "");
  }

  let note = "";
  if (status === "malformed" || status === "newer") note = "Your saved progress couldn't be read, so no XP is added. Your puzzles still save.";
  else if (status === "unavailable") note = "Progress is unavailable right now. You can still practice.";
  else if (previewing) note = "Previewing: no XP is added.";
  else if (!state.data.writable) note = "Progress isn't saved while newer practice data is stored.";
  dom.progressNote.textContent = note;
  dom.progressNote.classList.toggle("hidden", !note);

  // One accent per solve: a new level first, otherwise a newly inked day.
  if (award?.levelUp) playMotion(dom.levelText, "is-fading-in");
  else if (award?.newDay && marks.filled > 0) playMotion(dom.dayMarks.children[marks.filled - 1], "is-inked");
}

/** Fold the scoresheet details away at the first move, leaving the one-line summary. */
function collapseDetails() {
  if (!state.detailsOpen || state.mode === "theme") return;
  state.detailsOpen = false;
  renderScoresheet();
}

/* Tabs */

function switchTab(name, { focus = false } = {}) {
  const leaving = state.tab;
  state.tab = name;
  dom.tabs.forEach((tab, index) => {
    const active = TAB_NAMES[index] === name;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active && focus) tab.focus();
  });
  for (const [key, panel] of Object.entries(dom.panels)) panel.classList.toggle("hidden", key !== name);
  document.body.classList.toggle("is-browsing", name !== "session");
  if (name === "collection") renderCollection();
  if (name !== "session") {
    // Browsing pauses the puzzle: no board input, no playback.
    stopLine();
    tryAgain({ animate: false });
    board.disableMoveInput();
    hidePromotionPicker();
  } else if (leaving !== "session" && state.puzzle && !state.finished) {
    board.disableMoveInput();
    board.enableMoveInput(handleBoardInput, userColor(state.puzzle));
  }
}

dom.tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => {
    if (TAB_NAMES[index] === "report") renderReport();
    switchTab(TAB_NAMES[index]);
  });
  tab.addEventListener("keydown", (event) => {
    const last = dom.tabs.length - 1;
    const target = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    if (TAB_NAMES[target] === "report") renderReport();
    switchTab(TAB_NAMES[target], { focus: true });
  });
});

/* Sessions and puzzles */

function stopLine() {
  clearInterval(state.lineTimer);
  state.lineTimer = null;
  state.lineStep = null;
  dom.showLineBtn.textContent = "Show best line";
  stopTake();
}

// Another tab can review cards without changing the limit. Read both from one snapshot
// before dealing again. Pending local writes still reserve their places in today's count.
async function refreshDaily() {
  const epoch = state.epoch;
  try {
    // Queue behind any local limit edit still being saved.
    const data = await withPracticeLock(() => loadTraining(area));
    if (epoch !== state.epoch) return false;
    for (const { result } of [...state.inflight.values(), ...state.failedSaves.values()]) {
      data.puzzles.set(result.id, result.puzzle);
    }
    state.data = data;
    state.progress = data.progress;
    state.dailyRefreshNeeded = false;
    dom.capInput.value = String(dailyCap());
    if (!data.writable) showNotice(NEWER_DATA);
    updateCounts();
    return true;
  } catch {
    showNotice("Couldn't check the daily limit. Try again.");
    return false;
  }
}

/**
 * Another tab (or a save) changed the cards or the limit: check today's limit again soon. A burst of card writes
 * merges into one refresh. The active attempt keeps its original puzzle; refreshDaily leaves state.puzzle alone.
 */
const DAILY_REFRESH_MS = 150;
let dailyRefreshTimer = null;
function needDailyRefresh() {
  state.dailyRefreshNeeded = true;
  if (dailyRefreshTimer !== null || state.loadFailed) return;
  dailyRefreshTimer = setTimeout(async () => {
    dailyRefreshTimer = null;
    if (!state.dailyRefreshNeeded || state.loadFailed) return;
    if (await refreshDaily()) renderScoresheet();
  }, DAILY_REFRESH_MS);
}

function updateDay() {
  if (dayChanged()) {
    today = localDate();
    updateCounts();
  }
}

async function startSession({ filter = null, label = "" } = {}) {
  if (state.dailyRefreshNeeded && !(await refreshDaily())) return;
  stopLine();
  updateDay();
  state.deferred = 0;
  state.mode = filter ? "theme" : "daily";
  state.themeLabel = label;
  let set = filter ? buildSession(offerable(), { today, cap: dailyCap(), filter }) : dailySession();
  if (!filter && !set.length) {
    // Nothing is due. The mistakes a review has just saved are still worth trying, with the first one on the board.
    const fresh = newMistakesNow();
    set = fresh.slice(0, dailyCap());
    if (set.length) {
      state.mode = "new";
      const nextDue = shortDate(fresh.map((puzzle) => puzzle.schedule.due).sort()[0]);
      const lead = newMistakesLead({ shown: set.length, total: fresh.length, nextDue });
      dom.newLeadTitle.textContent = lead.title;
      dom.newLeadNote.textContent = lead.note;
    }
  }
  state.queue = startQueue(set);
  state.newResults = new Map();
  state.skipped = 0;
  state.results = new Map();
  state.detailsOpen = true;
  switchTab("session");
  loadCurrentPuzzle();
}

/** Whether Next on the current puzzle ends the session. */
function isLastPuzzle() {
  return currentId(advanceQueue(state.queue, state.attempt.outcome ?? OUTCOMES.unverified)) === null;
}

// Only trim the original first pass. Newly due cards are offered after the recap, and repeats
// belong to this set even if the date, limit or saved schedules changed.
function reconcileQueue() {
  const { queue } = state;
  if (isRepeat(queue) || !currentId(queue)) return;
  // Theme practice allows early cards, but never a missing or mastered one.
  const eligible = queue.ids.slice(queue.index, queue.firstPass).filter((id) => {
    const card = state.data.puzzles.get(id);
    // A new mistake that became due since belongs to today's review, where solving it counts.
    if (state.mode === "new") return card && newMistakes([card], today).length > 0;
    return card && (state.mode === "theme" ? !card.schedule.mastered : isDue(card, today));
  });
  let remaining = eligible;
  if (state.mode === "daily") {
    const reviewed = allPuzzles().filter((card) => card.schedule.lastReviewed === today).length;
    remaining = eligible.slice(0, Math.max(0, dailyCap() - reviewed));
    state.deferred += eligible.length - remaining.length;
  }
  if (remaining.length === queue.firstPass - queue.index) return;
  state.queue = {
    ...queue, firstPass: queue.index + remaining.length,
    ids: [...queue.ids.slice(0, queue.index), ...remaining, ...queue.ids.slice(queue.firstPass)],
  };
}

function loadCurrentPuzzle() {
  // A fresh attempt is dated on the day it starts; the set already under way keeps its results and repeats.
  updateDay();
  reconcileQueue();
  stopLine();
  cancelMotion();
  clearWrongTry();
  setDetail("");
  state.epoch++;
  hidePromotionPicker();
  keyboard.reset();
  const id = currentId(state.queue);
  if (!id) {
    finishSession();
    return;
  }
  const puzzle = (isRepeat(state.queue) ? state.results.get(id)?.puzzle : null) ?? state.data.puzzles.get(id);
  let game;
  try {
    game = replayGame(puzzle.initialFen, puzzle.history);
    if (game.fen() !== puzzle.fen) throw new Error("The saved moves don't reach the saved position.");
  } catch {
    state.unloadable.add(id);
    state.skipped++;
    state.queue = advanceQueue(state.queue, OUTCOMES.unverified);
    loadCurrentPuzzle();
    return;
  }
  Object.assign(state, { puzzle, game, attempt: newAttempt(), finished: false, checking: false, question: null });
  dom.themeWrap.classList.remove("is-idle");
  document.body.classList.remove("board-idle");

  board.setOrientation(userColor(puzzle), false);
  showCoordinates(puzzle.color === "b" ? "b" : "w");
  board.setPosition(puzzle.fen, false);
  showSideToMove(game.turn());
  showBestArrow(null);
  board.removeMarkers(MARKER_TYPE.circle);
  const last = parseUciMove(puzzle.history.at(-1));
  if (last) markPlayedMove(board, last.from, last.to);
  else clearPlayedMove(board);
  board.disableMoveInput();
  if (state.tab === "session") board.enableMoveInput(handleBoardInput, userColor(puzzle));

  const { firstPass, index } = state.queue;
  dom.newLead.classList.toggle("hidden", state.mode !== "new");
  // The invitation has done its work after the first puzzle; the line about the schedule stays.
  dom.newLeadTitle.classList.toggle("hidden", index > 0);
  dom.sessionCounter.textContent = isRepeat(state.queue) ? "One more try" : `Puzzle ${index + 1} of ${firstPass}`;
  const moveNumber = puzzle.fen.split(" ")[5];
  const side = game.turn() === "b" ? "Black" : "White";
  dom.puzzleContext.textContent = `${side} to move · Move ${moveNumber} vs ${puzzle.opponent || "your opponent"} · ${puzzle.gameDate}`;
  setPrompt(drillPrompt({ playedSan: puzzle.gameMove.san, review: puzzleReview(puzzle) }));
  dom.controls.classList.remove("hidden");
  dom.hintBtn.classList.remove("hidden");
  dom.revealBtn.classList.remove("hidden");
  for (const node of [dom.takeBtn, dom.showLineBtn, dom.openGameLink, dom.nextBtn, dom.done, dom.rewardLine]) node.classList.add("hidden");
  renderScoresheet();
  readyEngine();
}

function handleBoardInput(event) {
  if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
    if (!state.puzzle || state.finished || state.checking) return false;
    // The press itself puts the puzzle back, so the next drag starts from it.
    tryAgain({ animate: false });
    collapseDetails();
    const moves = state.game.moves({ square: event.squareFrom, verbose: true });
    board.removeMarkers(MARKER_TYPE.dot);
    for (const move of moves) board.addMarker(MARKER_TYPE.dot, move.to);
    return moves.length > 0;
  }
  if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
    board.removeMarkers(MARKER_TYPE.dot);
    const { squareFrom: from, squareTo: to } = event;
    const epoch = state.epoch;
    const promoting = requestPromotion(board, state.game, from, to, (chosen) => {
      if (!chosen || !commitMove(chosen)) board.setPosition(state.puzzle.fen, true);
    }, () => epoch === state.epoch);
    return promoting || commitMove({ from, to });
  }
  if (event.type === INPUT_EVENT_TYPE.moveInputCanceled) board.removeMarkers(MARKER_TYPE.dot);
  return true;
}

/** Every move, from the pointer or the keyboard, is played and judged here. */
function commitMove(move) {
  if (!state.puzzle || state.finished || state.checking) return false;
  let played;
  try {
    played = state.game.move(move);
  } catch {
    return false;
  }
  if (!played) return false;
  clearWrongTry();
  setDetail("");
  collapseDetails();
  const deliversMate = state.game.isCheckmate();
  board.setPosition(state.game.fen(), true);
  state.game.undo();
  state.checking = true;
  const epoch = state.epoch;
  setTimeout(() => judgeAttempt(played.san, moveToUci(played), deliversMate, epoch), 40);
  return true;
}

/* Keyboard move entry */

const PIECE_FROM_BOARD = { p: "p", n: "n", b: "b", r: "r", q: "q", k: "k" };
/** The position as drawn on the board, in the shape describeSquare reads. */
const displayedBoard = {
  get(square) {
    const piece = board.getPiece(square);
    return piece ? { color: piece[0], type: PIECE_FROM_BOARD[piece[1]] } : null;
  },
};

/** "White to move", from the position on the board. */
function showSideToMove(turn) {
  dom.sideToMove.textContent = turn ? `${turn === "b" ? "Black" : "White"} to move` : "";
}

// Before the board's own keys: picking a piece after a wrong try puts the puzzle back first. The arrow keys still read
// the position with the reply on it.
dom.board.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") tryAgain({ animate: false });
});
const keyboard = attachBoardKeyboard({
  element: dom.board,
  board,
  context: () => (state.puzzle && state.tab === "session"
    ? {
      game: state.game,
      // Spoken squares follow the board as drawn: after a solve or during a line it no longer matches the puzzle.
      view: displayedBoard,
      orientation: state.puzzle.color === "b" ? "b" : "w",
      color: state.puzzle.color === "b" ? "b" : "w",
      enabled: !state.finished && !state.checking && dom.promotionPicker.classList.contains("hidden"),
    }
    : null),
  move: (move) => commitMove(move),
  promote: (from, to) => showPromotionPicker(from, to),
  announce,
});

let pendingPromotion = null;
function showPromotionPicker(from, to) {
  pendingPromotion = { from, to, epoch: state.epoch };
  dom.promotionPicker.classList.remove("hidden");
  dom.promotionPicker.querySelector("[data-piece='q']").focus();
  announce("Choose a piece to promote to.");
}

function hidePromotionPicker() {
  pendingPromotion = null;
  dom.promotionPicker.classList.add("hidden");
}

dom.promotionPicker.addEventListener("click", (event) => {
  const piece = event.target.closest("[data-piece]")?.dataset.piece;
  if (!piece || !pendingPromotion) return;
  const { from, to, epoch } = pendingPromotion;
  hidePromotionPicker();
  dom.board.focus();
  if (epoch === state.epoch) commitMove({ from, to, promotion: piece });
});
dom.promotionCancelBtn.addEventListener("click", () => {
  hidePromotionPicker();
  dom.board.focus();
});
dom.promotionPicker.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  hidePromotionPicker();
  dom.board.focus();
});

/* Judging and recording */

async function judgeAttempt(san, uci, deliversMate, epoch) {
  const puzzle = state.puzzle;
  const review = puzzleReview(puzzle);
  const attempt = { attemptUci: uci, gameUci: puzzle.gameMove.uci, review, color: puzzle.color, deliversMate };
  let judgement = judgeDrillAttempt(attempt);
  let comparison = null;
  // The game move needs no verdict, but its line shows what goes wrong.
  if (judgement.verdict === "unknown" || judgement.verdict === "game-move") {
    // Moves in the saved lines are compared without a search, so they never wait for Stockfish.
    const stored = puzzle.root.lines.some((line) => line.pv[0] === uci);
    if (!stored) setPrompt(`Checking ${san}…`);
    try {
      comparison = await compareRootMoves(stored ? null : await readyEngine(), puzzlePosition(puzzle), uci, puzzle.depth, puzzle.root);
      if (judgement.verdict === "unknown") judgement = judgeDrillAttempt({ ...attempt, comparison });
    } catch {
      // Still unknown: Stockfish is unavailable or the comparison didn't finish.
    }
  }
  if (epoch !== state.epoch) return;
  state.checking = false;

  const { verdict } = judgement;
  const priorOutcome = state.attempt.outcome;
  const step = attemptStep(state.attempt, { type: "move", verdict });
  state.attempt = step.attempt;

  if (verdict === "best" || verdict === "alternative") {
    const before = puzzle.schedule;
    const credit = step.record !== null && qualifies({
      outcome: step.record, verdict, priorOutcome, repeat: isRepeat(state.queue), epoch, currentEpoch: state.epoch,
    });
    // The tactic is read only from the engine line that starts with this exact move.
    const tactic = credit ? verifiedFind(puzzle, evidenceLine({ puzzle, uci, verdict, comparison })) : null;
    const solved = verdict === "best"
      ? { uci, pv: puzzle.best.pv, evaluation: puzzle.root.eval }
      : { uci, pv: comparison?.played.pv ?? [], evaluation: comparison?.played.eval };
    let message = withReason(drillSuccess({ attemptSan: san, judgement, review, deliversMate }), puzzle, solved);
    if (step.record && !isRepeat(state.queue)) {
      if (before.lastResult === OUTCOMES.fail) message = `You found it this time. ${message}`;
      recordOutcome(step.record, { credit: credit ? { kind: tactic?.kind ?? null } : null, san, uci, tactic });
    } else {
      markRecovered(puzzle.id);
      message = `${message} You found it. Try it again tomorrow.`;
    }
    finishPuzzle(message, "success", solved);
    playMotion(dom.puzzlePrompt, "is-entering");
    return;
  }
  if (verdict !== "unknown") {
    if (step.record) recordOutcome(step.record);
    const wrong = describeWrongTry({
      fenEarlier: lastMove()?.before, fenBefore: puzzle.fen, uci, comparison, best: puzzle.best, color: puzzle.color,
      phase: puzzle.phase, loss: judgement.loss ?? puzzle.winLoss, gameMove: verdict === "game-move",
      target: review.missedMate?.drill ? review.missedMate.available : null,
    });
    if (wrong) {
      showWrongTry(wrong, epoch);
      return;
    }
  }
  setPrompt(verdict === "unknown" ? `Couldn't check ${san}. Try another move or show the answer.`
    : drillRejection({ attemptSan: san, judgement, review }), "error");
  announce(dom.puzzlePrompt.textContent);
  retrySteps.start([{ wait: 420, run: () => board.setPosition(puzzle.fen, !state.reducedMotion) }], {
    isCurrent: () => epoch === state.epoch && !state.finished && !state.checking, instant: state.reducedMotion,
  });
}

/** The opponent's last move before the puzzle, or undefined at the start of a game. */
const lastMove = () => state.game.history({ verbose: true }).at(-1);

/** The message with one verified sentence on why the solving move works, when there is one. */
function withReason(message, puzzle, { uci, pv, evaluation }) {
  const previous = lastMove();
  const gameLine = puzzle.root.lines.find((line) => line.pv[0] === puzzle.gameMove.uci);
  const reason = solveReason({
    fenEarlier: previous?.before, fenBefore: puzzle.fen, uci, pv, evaluation,
    previousUci: previous && moveToUci(previous), previousCaptured: previous?.captured,
    game: gameLine ? { san: puzzle.gameMove.san, line: gameLine.pv, evaluation: gameLine.eval } : null,
    color: puzzle.color, phase: puzzle.phase,
  });
  return reason ? `${message} ${reason}` : message;
}

/* A wrong try: the reply that refutes it, on the board and in words */

const retrySteps = new StepTimer();

function setDetail(text) {
  dom.retryDetail.textContent = text;
  dom.retryDetail.classList.toggle("hidden", !text);
}

/** Leave the wrong try on the board, play the reply that refutes it, and wait for Try again or the next move. */
function showWrongTry({ text, detail, reply }, epoch) {
  state.refuted = true;
  setPrompt(text, "error");
  setDetail(detail);
  announce(`${text} Press Enter on the board, or Try again, to put the position back.`);
  dom.tryAgainBtn.classList.remove("hidden");
  if (!reply) return;
  retrySteps.start([{
    wait: REPLY_PAUSE_MS,
    run: () => {
      board.setPosition(reply.fen, !state.reducedMotion);
      showBestArrow(reply, "reply");
    },
  }], { isCurrent: () => state.refuted && epoch === state.epoch, instant: state.reducedMotion });
}

/** Stop showing a wrong try. The board itself is the caller's to set. */
function clearWrongTry() {
  retrySteps.cancel();
  if (!state.refuted) return;
  state.refuted = false;
  dom.tryAgainBtn.classList.add("hidden");
  showBestArrow(null);
}

/** Put the puzzle back after a wrong try. The explanation stays until the next one. */
function tryAgain({ animate = true } = {}) {
  if (!state.refuted) return;
  const hadFocus = document.activeElement === dom.tryAgainBtn;
  clearWrongTry();
  board.setPosition(state.puzzle.fen, animate && !state.reducedMotion);
  if (hadFocus) dom.board.focus();
}

dom.tryAgainBtn.addEventListener("click", () => tryAgain());
globalThis.addEventListener("pagehide", () => {
  retrySteps.cancel();
  stopLine();
});

/* "What if they take?": the capture the solving move seems to allow, played out */

const TAKE_DEPTH = 16;
const takeSteps = new StepTimer();

/** The capture's result, with its line in small print. */
function setTakeText(text, line = "") {
  dom.takeText.replaceChildren(text, ...(line ? [element("span", "retry-detail take-line", line)] : []));
  dom.takeText.classList.toggle("hidden", !text);
}

/** End the capture's search or line, wherever it is. */
function stopTake() {
  state.takeRun++;
  takeSteps.cancel();
  state.takeStep = null;
  setTakeText("");
  dom.takeBtn.textContent = state.question?.question ?? "";
}

/** Search the capture, play what follows on the board, and say how it ends once the captures have stopped. */
async function whatIfTheyTake() {
  const { puzzle, question } = state;
  if (!puzzle || !question || !state.finished) return;
  if (state.takeStep) {
    state.takeStep();
    return;
  }
  stopLine();
  const run = state.takeRun;
  setTakeText("Stockfish is checking that capture…");
  announce(dom.takeText.textContent);
  let answer = null;
  try {
    const searchEngine = await readyEngine();
    if (searchEngine && run === state.takeRun) {
      answer = await answerCapture(searchEngine, {
        question, fen: puzzle.fen, searchOptions: puzzlePosition(puzzle).searchOptions, depth: TAKE_DEPTH,
      });
    }
  } catch {
    // Said below, unless the page has moved on.
  }
  if (run !== state.takeRun) return;
  if (!answer) {
    setTakeText("Couldn't check that capture with Stockfish. Try again.");
    announce(dom.takeText.textContent);
    return;
  }
  const steps = lineSteps(puzzle.fen, answer.line, answer.line.length);
  setTakeText("");
  const show = (index) => {
    board.setPosition(steps[index].fen, !state.reducedMotion);
    showBestArrow(steps[index], index % 2 ? "reply" : "best");
  };
  const finish = () => {
    setTakeText(answer.text, lineText(steps));
    announce(answer.text);
  };
  show(0);
  if (!state.reducedMotion) {
    takeSteps.start([
      ...steps.slice(1).map((_, index) => ({ wait: LINE_STEP_MS, run: () => show(index + 1) })),
      { wait: LINE_STEP_MS, run: finish },
    ], { isCurrent: () => run === state.takeRun });
    return;
  }
  // Reduced motion: one move per press, as with the best line.
  let index = 0;
  const label = () => { dom.takeBtn.textContent = `Next move (${index + 1} of ${steps.length})`; };
  state.takeStep = () => {
    show(++index);
    announce(steps[index].label);
    if (index < steps.length - 1) {
      label();
      return;
    }
    state.takeStep = null;
    dom.takeBtn.textContent = question.question;
    finish();
  };
  label();
}

dom.takeBtn.addEventListener("click", whatIfTheyTake);

/** A card that failed earlier this session and is now solved: counted once in the recap. */
function markRecovered(id) {
  const result = state.results.get(id);
  if (result && result.outcome === OUTCOMES.fail) result.recovered = true;
}

/**
 * Record the first result for this puzzle in this session. Repeats never change the schedule. The schedule
 * changes in memory at once; credit is shown only once the save confirms it.
 */
function recordOutcome(outcome, { credit = null, san = null, uci = null, tactic = null } = {}) {
  if (isRepeat(state.queue)) return;
  if (state.mode === "new") {
    // Unscheduled: remembered for this set's recap and nowhere else.
    state.newResults.set(state.puzzle.id, outcome);
    return;
  }
  // A result entered after midnight belongs to the new day.
  if (dayChanged()) today = localDate();
  const puzzle = state.puzzle;
  const before = puzzle.schedule;
  const updated = applyResult(puzzle, outcome, today);
  state.puzzle = updated;
  state.data.puzzles.set(updated.id, updated);
  const result = {
    id: puzzle.id, token: newToken(), outcome, saved: false, award: null, rating: null, recovered: false, dropped: false,
    san, uci, tactic, before, puzzle: updated,
  };
  state.results.set(puzzle.id, result);
  updateCounts();
  renderScoresheet();
  if (outcome === OUTCOMES.unverified || !canSave()) return;
  persist(result, {
    id: puzzle.id, before, after: updated.schedule, today, outcome, credit, token: result.token,
    puzzleRating: puzzleRatingFor(puzzle), fingerprint: analysisFingerprint(puzzle),
  });
}

const newToken = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const droppedNotices = {
  revised: "A new review changed this puzzle, so that result wasn't counted.",
  removed: "A new review removed this puzzle, so that result wasn't counted.",
  duplicate: "Another tab already saved this result. It wasn't counted twice.",
  stale: "A newer result replaced this one, so it wasn't counted.",
};

/** Save one result. The reward appears only after the write is confirmed. */
function persist(result, args) {
  const epoch = state.epoch;
  const showing = () => state.puzzle?.id === result.id && epoch === state.epoch;
  if (args.credit && showing()) setReward("Saving…");
  state.inflight.set(result.token, { result, args });
  const save = saveResult(area, args).then((saved) => {
    // Only this result's own entries are cleared; another attempt's pending save is left alone.
    state.inflight.delete(result.token);
    state.failedSaves.delete(result.token);
    state.progress = saved.progress;
    // The saved daily limit wins over this page's copy from now on.
    adoptSettings({ dailyCap: saved.cap });
    if (saved.status === "saved") {
      result.saved = true;
      // Keep the latest analysis for future practice, and the original award for the recap.
      if (saved.replayed) state.data.puzzles.set(result.id, saved.card);
      result.award = saved.award;
      result.rating = saved.rating;
      if (saved.ambiguous) {
        result.ambiguous = true;
        showNotice("This result is saved, but its XP couldn't be confirmed, so none was added.");
      }
    } else {
      // Another tab saved this result first, a re-review changed or removed the puzzle, or its schedule moved on:
      // keep what storage holds and leave this result out of the recap.
      result.dropped = true;
      result.dropReason = saved.status;
      if (saved.card) state.data.puzzles.set(result.id, { ...saved.card });
      else state.data.puzzles.delete(result.id);
      showNotice(droppedNotices[saved.status]);
    }
    if (showing()) showReward(result);
    updateSaveError();
    updateCounts();
    renderScoresheet({ award: result.award });
    if (state.tab === "collection") renderCollection();
    refreshSummary();
    // A wrapped award can push the focused action below the viewport after the save.
    if (showing() && document.activeElement === dom.nextBtn) {
      dom.nextBtn.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }, (error) => {
    state.inflight.delete(result.token);
    if (error instanceof TrainingVersionError) {
      state.data.writable = false;
      showNotice(NEWER_DATA);
      if (showing()) setReward("");
      renderScoresheet();
      refreshSummary();
      return;
    }
    state.failedSaves.set(result.token, { result, args });
    if (showing()) setReward("");
    updateSaveError();
    refreshSummary();
  });
  state.saving.add(save);
  save.finally(() => state.saving.delete(save));
  return save;
}

/** Redraw a recap that is already on screen once late saves settle, keeping focus on something visible. */
function refreshSummary() {
  if (state.puzzle || dom.done.classList.contains("hidden") || state.saving.size > 1) return;
  const focused = document.activeElement;
  renderSummary();
  if (focused && focused !== document.body && (focused.closest(".hidden") || !focused.isConnected)) dom.doneTitle.focus();
}

function updateSaveError() {
  const failed = state.failedSaves.size > 0;
  const wasHidden = dom.saveError.classList.contains("hidden");
  dom.saveError.classList.toggle("hidden", !failed);
  dom.saveError.firstElementChild.textContent = state.failedSaves.size > 1
    ? `Couldn't save progress on ${state.failedSaves.size} puzzles.`
    : "Couldn't save progress.";
  if (failed && wasHidden) announce("Couldn't save progress. Try again.");
}

dom.saveRetryBtn.addEventListener("click", () => {
  const failed = [...state.failedSaves.values()];
  // Remember focus before the button is disabled, which would drop it to the page.
  const hadFocus = document.activeElement === dom.saveRetryBtn;
  // saveResult re-reads the card first, so a write that did land is never applied twice. Each failure stays
  // listed until its own retry resolves.
  const retries = failed.map(({ result, args }) => persist(result, args));
  dom.saveRetryBtn.disabled = true;
  Promise.allSettled(retries).then(() => {
    dom.saveRetryBtn.disabled = false;
    const results = failed.map(({ result }) => result);
    const saved = results.filter((result) => result.saved);
    const messages = [];
    if (saved.length) {
      const xp = saved.reduce((sum, result) => sum + (result.award?.xp ?? 0), 0);
      messages.push(saved.length === results.length ? "Progress saved." : `${plural(saved.length, "result")} saved.`);
      if (xp) messages.push(`+${xp} XP.`);
    }
    for (const result of results) {
      if (result.dropped) messages.push(droppedNotices[result.dropReason]);
    }
    const unsaved = results.filter((result) => !result.saved && !result.dropped).length;
    if (unsaved) messages.push(`${plural(unsaved, "result")} couldn't be saved.`);
    announce(messages.join(" "));
    if (state.failedSaves.size) {
      if (hadFocus) dom.saveRetryBtn.focus();
      return;
    }
    if (!hadFocus && document.activeElement !== document.body) return;
    const target = [dom.doneTitle, dom.nextBtn].find((node) => !node.closest(".hidden"));
    (target ?? dom.board).focus();
  });
});

function setReward(text) {
  dom.rewardLine.replaceChildren(text);
  dom.rewardLine.classList.toggle("hidden", !text);
}

const ratingChange = ({ before, after }) => `Practice rating ${after} (${after >= before ? "+" : ""}${after - before})`;

/** "+10 XP", a new find and a new level, after the save. */
function showReward(result) {
  const { award } = result;
  if (!award) {
    setReward(result.rating ? ratingChange(result.rating) : "");
    return;
  }
  const parts = [award.bonus ? `+${award.xp} XP (×${multiplierFor(award.bonus).toFixed(1)})` : `+${award.xp} XP`];
  if (award.levelUp) parts.push(`Level ${award.level} reached`);
  if (award.kind) parts.push(award.firstFind ? `New find · ${TACTIC_LABEL[award.kind]}` : `${TACTIC_LABEL[award.kind]} · ${findsLabel(state.progress.progress?.finds?.[award.kind] ?? 1)}`);
  const text = parts.join(" · ");
  dom.rewardLine.replaceChildren(element("span", "reward-text", text));
  // The practice rating is shown on its own, outside the XP arithmetic.
  if (result.rating) dom.rewardLine.append(element("span", "reward-rating", ratingChange(result.rating)));
  if (award.firstFind) {
    const view = element("button", "btn btn-secondary btn-sm", "See collection");
    view.type = "button";
    view.addEventListener("click", () => openCollection({ focusKind: award.kind, returnTo: dom.nextBtn }));
    dom.rewardLine.append(view);
  }
  dom.rewardLine.classList.remove("hidden");
  playMotion(dom.rewardLine, "is-entering");
  announce(text);
}

/** End the puzzle. `solved` is the move on the board, with Stockfish's line for it: { uci, pv }. */
function finishPuzzle(message, tone, solved) {
  const { puzzle } = state;
  state.finished = true;
  clearWrongTry();
  setDetail("");
  state.question = captureQuestion({ fen: puzzle.fen, uci: solved.uci, pv: solved.pv });
  dom.takeBtn.textContent = state.question?.question ?? "";
  dom.takeBtn.classList.toggle("hidden", !state.question);
  board.disableMoveInput();
  hidePromotionPicker();
  keyboard.reset();
  setPrompt(message, tone);
  announce(message);
  const best = parseUciMove(puzzle.best.uci);
  showBestArrow(best);
  dom.hintBtn.classList.add("hidden");
  dom.revealBtn.classList.add("hidden");
  dom.showLineBtn.classList.toggle("hidden", puzzle.best.pv.length < 2);
  const hasGame = state.data.games.has(puzzle.gameKey);
  dom.openGameLink.classList.toggle("hidden", !hasGame);
  if (hasGame) dom.openGameLink.href = `./review.html?game=${encodeURIComponent(puzzle.gameKey)}&ply=${puzzle.ply}`;
  dom.nextBtn.textContent = isLastPuzzle() ? "See results" : "Next";
  dom.nextBtn.classList.remove("hidden");
  if (state.tab === "session") dom.nextBtn.focus();
}

/* The session recap and home states */

/** The single moment worth remembering: a new find first, then a move missed before and solved today. */
function recapExample() {
  const saved = [...state.results.values()].filter((result) => result.saved && result.outcome === OUTCOMES.pass && result.uci);
  const find = saved.find((result) => result.award?.firstFind && result.tactic);
  const missed = saved.find((result) => result.before.lastResult === OUTCOMES.fail);
  const pick = find ?? missed;
  if (!pick) return null;
  const { puzzle, san, uci, tactic } = pick;
  const again = pick.before.lastResult === OUTCOMES.fail ? " this time" : "";
  const sentence = pick === find
    ? `You found ${san}${again}. ${describeTactic(tactic, { owner: "player", color: puzzle.color })}`
    : `You found ${san} this time. In the game you played ${puzzle.gameMove.san}.`;
  let fen;
  try {
    const game = replayGame(puzzle.fen, [uci]);
    fen = game.fen();
  } catch {
    return null;
  }
  return { puzzle, san, uci, sentence, fen };
}

function showExampleOnBoard(example) {
  if (!example) {
    board.setPosition(FEN.empty, false);
    clearPlayedMove(board);
    dom.themeWrap.classList.add("is-idle");
    document.body.classList.add("board-idle");
    return;
  }
  board.setOrientation(userColor(example.puzzle), false);
  showCoordinates(example.puzzle.color === "b" ? "b" : "w");
  board.setPosition(example.fen, false);
  const move = parseUciMove(example.uci);
  markPlayedMove(board, move.from, move.to);
  dom.themeWrap.classList.remove("is-idle");
  document.body.classList.remove("board-idle");
}

async function finishSession() {
  const epoch = state.epoch;
  const played = state.results.size > 0 || state.newResults.size > 0;
  state.puzzle = null;
  dom.newLead.classList.add("hidden");
  state.question = null;
  board.disableMoveInput();
  showBestArrow(null);
  board.removeMarkers(MARKER_TYPE.circle);
  clearPlayedMove(board);
  dom.controls.classList.add("hidden");
  dom.puzzlePrompt.classList.add("hidden");
  dom.rewardLine.classList.add("hidden");
  dom.puzzleContext.textContent = "";
  dom.sessionCounter.textContent = "";
  showSideToMove(null);
  dom.sessionBadge.textContent = state.mode === "theme" ? `Practice · ${state.themeLabel}`
    : state.mode === "new" ? "Extra practice · New mistakes" : "Daily review";
  dom.done.classList.remove("hidden");
  state.detailsOpen = true;
  if (state.saving.size) {
    // No totals until every result is saved or has failed.
    dom.doneTitle.textContent = "Saving…";
    for (const node of [dom.doneText, dom.recapStats, dom.recapNotes, dom.recapMoment]) node.classList.add("hidden");
    await Promise.allSettled([...state.saving]);
    if (epoch !== state.epoch) return;
  }
  renderSummary();
  if (played) dom.doneTitle.focus();
}

function renderSummary() {
  const puzzles = allPuzzles();
  const open = playable();
  const due = dueCount(open, today);
  const upcoming = puzzles.map((p) => p.schedule.due).filter((date) => date && date > today).sort()[0];
  const more = state.mode === "daily" && due > 0 ? dailySession().length : 0;
  const summary = recap([...state.results.values()]);
  const attempted = summary.reviewed + summary.unsaved + summary.unverified > 0 || state.results.size > 0;
  const example = attempted ? recapExample() : null;
  const next = upcoming ? `Next review on ${shortDate(upcoming)}.` : "";
  const fresh = state.mode === "theme" ? [] : newMistakesNow();
  let title;
  let text = "";
  const notes = [];

  dom.backToDailyBtn.classList.add("hidden");
  dom.retryLoadBtn.classList.add("hidden");
  if (state.loadFailed) {
    title = "Couldn't load puzzles";
    text = "Your saved puzzles couldn't be read.";
    dom.retryLoadBtn.classList.remove("hidden");
  } else if (!puzzles.length) {
    title = "No puzzles yet";
    text = "Review a game to start tomorrow. Your Mistakes, Misses and Blunders come back here as puzzles.";
  } else if (state.mode === "new" && (state.newResults.size || due > 0)) {
    // At midnight the rest of the set can become today's review before anything was tried.
    title = state.newResults.size ? "Practice complete" : "Today's puzzles are ready";
    text = newMistakesRecap(state.newResults, { nextDue: due > 0 ? "today" : shortDate(upcoming ?? today) });
  } else if (state.skipped > 0 && !attempted) {
    title = "Couldn't load these puzzles";
    text = "Their saved positions couldn't be rebuilt. Reviewing the game again rebuilds them.";
  } else if (attempted) {
    title = state.mode === "daily" ? "Done for today" : "Practice complete";
    if (summary.recovered) notes.push(`You found ${summary.recovered} more on retry.`);
    if (summary.bonus) notes.push(`Includes ${summary.bonus} momentum XP.`);
    if (summary.levelReached) notes.push(`Level ${summary.levelReached} reached.`);
    // The practice rating sits outside the XP totals.
    const rating = sessionRating([...state.results.values()], state.progress.progress?.rating);
    if (rating && Number.isFinite(rating.current)) {
      notes.push(`Practice rating ${rating.current} (${rating.change >= 0 ? "+" : ""}${rating.change} this session).`);
    }
    for (const kind of summary.newFinds) notes.push(`New find: ${TACTIC_LABEL[kind]}.`);
    const allTomorrow = summary.reviewed > 0 && summary.firstTry === 0
      && [...state.results.values()].every((result) => result.puzzle.schedule.due === addDays(today, 1));
    if (allTomorrow) notes.push("They'll return tomorrow.");
    if (summary.unsaved) notes.push(`${plural(summary.unsaved, "result")} couldn't be saved.`);
    if (state.deferred) notes.push(`Daily limit reached. ${plural(state.deferred, "puzzle")} left for another day.`);
    if (summary.unverified) notes.push(`${summary.unverified} couldn't be checked and keep their schedule.`);
    if (state.mode === "daily") {
      if (more > 0) text = `${plural(more, "more puzzle")} ${more === 1 ? "is" : "are"} due.`;
      else if (due > 0) text = `${plural(due, "more puzzle")} ${due === 1 ? "is" : "are"} due. Raise the daily limit to keep going.`;
      else text = next;
    }
  } else if (state.mode === "theme") {
    title = "Nothing to practice";
    text = "Every puzzle of this kind is mastered.";
  } else if (state.failedSaves.size && more === 0) {
    title = "Waiting to save";
    text = "Try again to save your last result. Its puzzle stays out of new sets until it is saved.";
  } else if (due > 0) {
    title = "Daily limit reached";
    text = "Raise the daily limit to keep going.";
  } else if (puzzles.every((puzzle) => puzzle.schedule.mastered)) {
    title = "All saved puzzles mastered";
    text = "Review another game to add new puzzles.";
  } else {
    title = hasPractised(puzzles, state.progress.progress) ? "All caught up" : "Nothing due yet";
    text = next;
  }

  if (state.mode === "daily" && more > 0) {
    dom.backToDailyBtn.textContent = `Keep going (${more})`;
    dom.backToDailyBtn.classList.remove("hidden");
  } else if (state.mode === "theme" || (state.mode === "new" && due > 0)) {
    dom.backToDailyBtn.textContent = "Back to today";
    dom.backToDailyBtn.classList.remove("hidden");
  } else if (fresh.length) {
    dom.backToDailyBtn.textContent = state.mode === "new" ? "Practice them again" : `Practice ${plural(fresh.length, "new mistake")}`;
    dom.backToDailyBtn.classList.remove("hidden");
  }
  dom.doneTitle.textContent = title;
  dom.doneText.textContent = text;
  dom.doneText.classList.toggle("hidden", !text);
  if (attempted && summary.reviewed > 0) {
    dom.recapStats.textContent = `${summary.reviewed} reviewed · ${summary.firstTry} first try` + (summary.xp ? ` · +${summary.xp} XP` : "");
  }
  dom.recapStats.classList.toggle("hidden", !(attempted && summary.reviewed > 0));
  dom.recapNotes.textContent = notes.join(" ");
  dom.recapNotes.classList.toggle("hidden", !notes.length);
  dom.recapMoment.classList.toggle("hidden", !example);
  if (example) {
    dom.recapMove.textContent = example.san;
    dom.recapSentence.textContent = example.sentence;
  }
  showExampleOnBoard(example);
  // On a narrow screen the results lead; the example stays as notation.
  document.body.classList.add("board-idle");
  // With nothing saved yet, reviewing a game is the one thing to do here.
  dom.reviewGameLink.className = `btn ${puzzles.length || state.loadFailed ? "btn-secondary" : "btn-primary"}`;
  dom.openCollectionBtn.classList.toggle("hidden", !attempted);
  if (state.skipped) {
    showNotice(`${plural(state.skipped, "saved puzzle")} couldn't be rebuilt and ${state.skipped === 1 ? "was" : "were"} skipped.`);
  }
  updateCounts();
  renderScoresheet();
}

/* The collection */

let collectionReturn = null;

function renderCollection({ focusKind = null } = {}) {
  const { status, progress } = state.progress;
  dom.backToPuzzleBtn.classList.toggle("hidden", !(state.puzzle && !state.finished) && !collectionReturn);
  dom.backToPuzzleBtn.textContent = state.puzzle && !state.finished ? "Back to puzzle" : "Back to the result";
  if (status === "loading") {
    dom.collectionTitle.textContent = "Loading collection…";
    dom.collectionNote.textContent = "";
    dom.collectionList.replaceChildren();
    return;
  }
  if (status !== "ok" && status !== "absent") {
    dom.collectionTitle.textContent = "Collection unavailable";
    dom.collectionNote.textContent = "Collection unavailable. You can still practice.";
    const retry = element("button", "btn btn-secondary btn-sm", "Retry");
    retry.type = "button";
    retry.addEventListener("click", reloadProgress);
    dom.collectionList.replaceChildren(retry);
    return;
  }
  const { rows, found, total } = collection(progress.finds);
  dom.collectionTitle.textContent = found === total ? `All ${total} found` : `${found} of ${total} tactics found`;
  dom.collectionNote.textContent = found === 0
    ? "New finds appear here as you solve. Find a tactic in a due puzzle to add it here."
    : "Finds count each first-try solve, including puzzles that come back.";
  const examples = new Map([...state.results.values()]
    .filter((result) => result.saved && result.award?.kind)
    .map((result) => [result.award.kind, result.san]));
  dom.collectionList.replaceChildren(...rows.map((row) => {
    const item = element("li", row.count ? "collection-row is-found" : "collection-row");
    item.dataset.kind = row.kind;
    item.tabIndex = -1;
    const mark = element("span", "collection-mark");
    if (row.count) mark.append(checkIcon(), element("span", "sr-only", "Found: "));
    const name = element("span", "collection-name", row.label);
    const count = element("span", "collection-count", findsLabel(row.count));
    // Mastery marks count finds, never unique positions.
    const mastery = masteryFor(row.count);
    const bar = element("span", "mastery-bar");
    bar.setAttribute("aria-hidden", "true");
    const fill = element("span", "mastery-fill");
    // Eleven fixed widths in CSS, from 0 to 10 tenths: no style attribute.
    fill.dataset.fill = String(Math.round(mastery.fraction * 10));
    bar.append(fill);
    const marks = element("span", "mastery-text", mastery.next === null
      ? `All ${mastery.total} marks`
      : `Mark ${mastery.reached} of ${mastery.total} · next at ${findsLabel(mastery.next)}`);
    item.append(mark, name, count);
    if (row.count) item.append(bar, marks);
    if (examples.has(row.kind)) item.append(element("span", "collection-example", `This session: ${examples.get(row.kind)}`));
    return item;
  }));
  if (focusKind) dom.collectionList.querySelector(`[data-kind="${CSS.escape(focusKind)}"]`)?.focus();
}

async function reloadProgress() {
  try {
    state.progress = readProgress((await area.get(PROGRESS_KEY))[PROGRESS_KEY]);
  } catch {
    state.progress = { status: "unavailable", progress: null };
  }
  renderCollection();
  renderScoresheet();
}

function openCollection({ focusKind = null, returnTo = null } = {}) {
  collectionReturn = returnTo;
  switchTab("collection");
  if (focusKind) renderCollection({ focusKind });
  else dom.collectionTitle.focus();
}

dom.openCollectionBtn.addEventListener("click", () => openCollection({ returnTo: dom.doneTitle }));
dom.backToPuzzleBtn.addEventListener("click", () => {
  const target = collectionReturn;
  collectionReturn = null;
  switchTab("session");
  if (state.puzzle && !state.finished) dom.board.focus();
  else (target && !target.classList.contains("hidden") ? target : dom.doneTitle).focus();
});

/* Puzzle controls */

dom.hintBtn.addEventListener("click", () => {
  if (!state.puzzle || state.finished || state.checking) return;
  collapseDetails();
  const step = attemptStep(state.attempt, { type: "hint" });
  state.attempt = step.attempt;
  if (step.record) recordOutcome(step.record);
  const best = parseUciMove(state.puzzle.best.uci);
  if (!best) return;
  tryAgain();
  setDetail("");
  board.removeMarkers(MARKER_TYPE.circle);
  board.addMarker(MARKER_TYPE.circle, best.from);
  setPrompt(drillHint({ review: puzzleReview(state.puzzle), fromSquare: best.from }));
  announce(dom.puzzlePrompt.textContent);
});

dom.revealBtn.addEventListener("click", () => {
  if (!state.puzzle || state.finished) return;
  collapseDetails();
  const step = attemptStep(state.attempt, { type: "reveal" });
  state.attempt = step.attempt;
  if (step.record) recordOutcome(step.record);
  state.epoch++;
  state.checking = false;
  const best = parseUciMove(state.puzzle.best.uci);
  if (best) {
    try {
      state.game.move(best);
      board.setPosition(state.game.fen(), !state.reducedMotion);
      state.game.undo();
    } catch {
      // Keep the puzzle position.
    }
  }
  const { puzzle } = state;
  const solved = { uci: puzzle.best.uci, pv: puzzle.best.pv, evaluation: puzzle.root.eval };
  finishPuzzle(withReason(`Best move was ${puzzle.best.san}.`, puzzle, solved), "", solved);
});

dom.showLineBtn.addEventListener("click", () => {
  if (!state.puzzle) return;
  const line = state.puzzle.best.pv.map(parseUciMove).filter(Boolean);
  const playTo = (count) => {
    const game = replayGame(state.puzzle.initialFen, state.puzzle.history);
    for (const move of line.slice(0, count)) game.move(move);
    return game.fen();
  };
  // Reduced motion: step through the line one move per press instead of playing it.
  if (state.reducedMotion) {
    clearInterval(state.lineTimer);
    state.lineTimer = null;
    const nextStep = state.lineStep === null || state.lineStep >= line.length ? 1 : state.lineStep + 1;
    try {
      showBestArrow(null);
      board.setPosition(playTo(nextStep), false);
    } catch {
      stopLine();
      return;
    }
    state.lineStep = nextStep;
    dom.showLineBtn.textContent = nextStep >= line.length ? "Show best line again" : `Next move in line (${nextStep} of ${line.length})`;
    return;
  }
  stopLine();
  showBestArrow(null);
  board.setPosition(playTo(0), false);
  let index = 0;
  state.lineTimer = setInterval(() => {
    if (index >= line.length) {
      stopLine();
      return;
    }
    try {
      board.setPosition(playTo(++index), true);
    } catch {
      stopLine();
    }
  }, 650);
});

dom.nextBtn.addEventListener("click", async () => {
  if (state.dailyRefreshNeeded && !(await refreshDaily())) return;
  // Nothing reloads at a new local day: this set finishes with its repeats and recap, saves in flight finish and
  // failed ones keep their Try again. loadCurrentPuzzle dates the next attempt and applies the saved limit.
  const wasLast = isLastPuzzle();
  state.queue = advanceQueue(state.queue, state.attempt.outcome ?? OUTCOMES.unverified);
  loadCurrentPuzzle();
  if (!wasLast && state.puzzle) dom.board.focus();
});

dom.backToDailyBtn.addEventListener("click", async () => {
  await startSession();
  if (state.puzzle) dom.board.focus();
});
dom.retryLoadBtn.addEventListener("click", () => loadAndStart());

dom.capInput.addEventListener("change", () => {
  const raw = dom.capInput.value.trim();
  const value = Math.round(Number(raw));
  const cap = raw !== "" && Number.isFinite(value) && value >= 1 ? Math.min(MAX_DAILY_CAP, value) : dailyCap();
  dom.capInput.value = String(cap);
  state.data.settings = { ...state.data.settings, dailyCap: cap };
  if (canSave()) {
    needDailyRefresh();
    saveSettings(area, state.data.settings).catch(() => showNotice("Couldn't save the daily limit."));
  }
  if (state.mode === "daily" && !state.puzzle) startSession();
  else renderScoresheet();
});

function element(tag, className = "", text = undefined) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const percent = (value) => (Number.isFinite(value) ? `${Math.round(value)}%` : "—");
const rate = (value) => (Number.isFinite(value) ? value.toFixed(1) : "—");

function practiceButton(filter, label) {
  const count = offerable().filter((p) => !p.schedule.mastered && filter(p)).length;
  const button = element("button", "btn btn-secondary btn-sm", count ? `Practice these (${count})` : "No open puzzles");
  button.type = "button";
  button.disabled = count === 0;
  button.addEventListener("click", () => startSession({ filter, label }));
  return button;
}

function reportRow(title, meta, action, focus = false) {
  const row = element("div", focus ? "report-row focus" : "report-row");
  const text = element("div", "report-row-text");
  const heading = element("div", "report-row-title", title);
  if (focus) heading.append(element("span", "focus-badge", "Your main focus"));
  text.append(heading, element("div", "report-row-meta", meta));
  row.append(text);
  if (action) row.append(action);
  return row;
}

function reportSection(title, ...children) {
  const section = element("section", "report-section");
  const header = element("div", "section-header");
  header.append(element("h3", "", title));
  section.append(header, ...children);
  return section;
}

async function renderReport() {
  if (state.dailyRefreshNeeded) {
    dom.reportBody.replaceChildren(element("p", "report-empty", "Loading weaknesses…"));
    if (!(await refreshDaily())) {
      dom.reportBody.replaceChildren(element("p", "report-empty", "Reopen Weaknesses to try again."));
      return;
    }
    renderScoresheet();
  }
  try {
    const report = weaknessReport([...state.data.games.values()]);
    if (!report.ready) {
      const early = earlyReport([...state.data.games.values()]);
      dom.reportBody.replaceChildren(batchOffer(report), ...(early
        ? [element("p", "report-early", early.note), reportSection("Mistakes so far", ...early.rows.map((row) => reportRow(row.label,
          `${plural(row.count, "time")} in ${plural(row.games, "game")}`, practiceButton(reportFilter("theme", row.id), row.label))))]
        : []));
      return;
    }
    const parts = [element("p", "report-summary", `Based on ${report.games} games and ${report.moves} of your moves.`)];
    if (report.legacyAccuracyGames) {
      parts.push(element("p", "report-empty",
        `Accuracy uses ${report.accuracyGames} ${report.accuracyGames === 1 ? "game" : "games"} on the current model. ` +
        `${report.legacyAccuracyGames} older ${report.legacyAccuracyGames === 1 ? "game uses" : "games use"} the previous Lichess-style scale and ${report.legacyAccuracyGames === 1 ? "is" : "are"} excluded from accuracy averages.`));
    }

    const { common, lessCommon, focus } = report.themes;
    const themeRows = common.map((row) => reportRow(row.label,
      `${row.count} times in ${plural(row.games, "game")} · ${rate(row.per100)} per 100 moves`,
      practiceButton(reportFilter("theme", row.id), row.label), row.id === focus));
    parts.push(reportSection("Mistakes by type", ...(themeRows.length
      ? themeRows
      : [element("p", "report-empty", "No mistake type has come up 3 or more times yet.")])));
    if (lessCommon.length) {
      parts.push(reportSection("Less common", ...lessCommon.map((row) => reportRow(row.label,
        plural(row.count, "time"), practiceButton(reportFilter("theme", row.id), row.label)))));
    }

    parts.push(...trendSections([...state.data.games.values()]));

    const { easy, rated, unrated } = report.easy;
    const easyMeta = rated
      ? `${easy} of ${rated} mistakes came where at least ${EASY_FIND_CHANCE}% of players find a sound move.` +
        (unrated ? ` ${unrated} more had no estimate.` : "")
      : "No estimate is available for these mistakes yet.";
    parts.push(reportSection("Easy or hard",
      reportRow("Mistakes in easy positions", easyMeta, practiceButton(reportFilter("easy"), "Easy positions"))));

    parts.push(reportSection("Game phase", ...PHASES.map((phase) => {
      const { games, accuracy } = report.phases[phase];
      const meta = games
        ? `${percent(accuracy)} vs ${percent(report.overall)} overall · ${plural(games, "game")} reached it`
        : "Not reached yet";
      return reportRow(PHASE_LABELS[phase], meta, practiceButton(reportFilter("phase", phase), PHASE_LABELS[phase]));
    })));

    const { clock } = report;
    parts.push(reportSection("Low on time", clock
      ? reportRow("Mistakes per 100 moves",
        `${rate(clock.lowRate)} when low on time vs ${rate(clock.otherRate)} otherwise · ` +
          `${plural(clock.games, "game")} with clocks, ${plural(clock.lowMoves, "low-clock move")}`,
        practiceButton(reportFilter("lowClock"), "Low on time"))
      : element("p", "report-empty", "None of these games recorded clock times.")));

    const { conversion } = report;
    parts.push(reportSection("Converting wins", conversion.winning
      ? reportRow(`${conversion.unconverted} of ${plural(conversion.winning, "game")}`, "You were winning but drew or lost.",
        practiceButton(reportFilter("unconverted", conversion.gameKeys), "Unconverted games"))
      : element("p", "report-empty", "You haven't reached a winning position in these games yet.")));

    dom.reportBody.replaceChildren(...parts);
  } catch {
    dom.reportBody.replaceChildren(element("p", "report-empty", "Couldn't build the report from your saved games."));
  }
}


function applyBoardTheme(name) {
  dom.themeWrap.classList.remove(...BOARD_THEMES.map((theme) => `theme-${theme}`));
  dom.themeWrap.classList.add(`theme-${name}`);
}

/** A board setting changed on Review (or another Practice tab) shows here at once, mid-puzzle included. */
function adoptBoardPrefs(changes) {
  const before = boardPrefs;
  boardPrefs = normalizeBoardPrefs({ ...boardPrefs, ...changes });
  if (boardPrefs.boardTheme !== before.boardTheme) applyBoardTheme(boardPrefs.boardTheme);
  if (boardPrefs.pieceSet !== before.pieceSet) {
    // The sprite isn't cached, so redrawing the pieces picks up the new set without rebuilding the board.
    board.props.style.pieces.file = PIECE_SETS[setPieceSet(boardPrefs.pieceSet)];
    board.view.redrawPieces();
  }
  applyBoardPrefsToRoot(document.documentElement, boardPrefs);
  showBestArrow(bestArrowMove);
}
function followBoardPrefs(change) {
  const changes = boardPrefChanges(change);
  if (changes) adoptBoardPrefs(changes);
}
extension?.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName === "local") followBoardPrefs(changes);
});
globalThis.addEventListener?.("storage", (event) => followBoardPrefs(event));

/** A daily limit saved in another tab applies here from the next puzzle on. */
function adoptSettings(settings) {
  const cap = dailyCapFrom(settings);
  if (cap === dailyCap()) return;
  needDailyRefresh();
  state.data.settings = { ...state.data.settings, dailyCap: cap };
  dom.capInput.value = String(cap);
  renderScoresheet();
}
extension?.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (Object.keys(changes).some((key) => key.startsWith(PUZZLE_PREFIX))) needDailyRefresh();
  if (changes["practice:settings"]) adoptSettings(changes["practice:settings"].newValue);
});
globalThis.addEventListener?.("storage", (event) => {
  if (event.key === null || event.key.startsWith(PUZZLE_PREFIX)) needDailyRefresh();
  if (event.key !== "practice:settings") return;
  try {
    adoptSettings(JSON.parse(event.newValue));
  } catch {
    // Unreadable settings keep the current limit.
  }
});

// A summary of several reviews links here with ?theme=<id> to practise one type of mistake.
const requestedTheme = THEMES.find(({ id }) => id === new URLSearchParams(location.search).get("theme"));

async function loadAndStart() {
  state.loadFailed = false;
  try {
    state.data = await loadTraining(area);
    state.progress = state.data.progress;
  } catch {
    state.loadFailed = true;
    state.progress = { status: "unavailable", progress: null };
  }
  if (!state.data.writable) showNotice(NEWER_DATA);
  dom.capInput.value = String(dailyCap());
  updateCounts();
  startSession(requestedTheme ? { filter: reportFilter("theme", requestedTheme.id), label: requestedTheme.label } : {});
  renderReport();
}

async function init() {
  applyBoardTheme(boardPrefs.boardTheme);
  if (previewing) showNotice(`Previewing ${today}: progress isn't saved.`);
  else {
    document.addEventListener("visibilitychange", () => {
      // Back on this tab: a change made elsewhere while it was hidden is checked now.
      if (document.visibilityState === "visible" && state.dailyRefreshNeeded) needDailyRefresh();
      // Only between puzzles, so a puzzle in progress is never lost; the page is never reloaded.
      if (document.visibilityState !== "visible" || !dayChanged() || state.puzzle || state.mode === "theme") return;
      // A recap on screen stays, redrawn for the new day; an empty home starts the new day's set.
      if (state.results.size) {
        today = localDate();
        renderSummary();
      } else {
        startSession();
      }
    });
  }
  await loadAndStart();
}

init();
