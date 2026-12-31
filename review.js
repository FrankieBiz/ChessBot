import { gradeIcon } from "./grade-icons.js";
import { Chess, DEFAULT_POSITION } from "./vendor/chess.js/chess.js";
import { COLOR, INPUT_EVENT_TYPE } from "./vendor/cm-chessboard/src/Chessboard.js";
import { MARKER_TYPE } from "./vendor/cm-chessboard/src/extensions/markers/Markers.js";
import {
  PIECE_SETS, clearPlayedMove, createBoard, markPlayedMove, normalizePieceSet, renderCoordinates, requestPromotion, setPieceSet,
} from "./board-setup.js";
import {
  accuracyState, checkPriority, comfortScroll, evalScale, firstSentence, gradeTone, invitationHeadline, invitationLine, invitationStep,
  moveActions, openingInvitation,
} from "./review-guide.js";
import {
  keyMoments, nextMoment, previousMoment, puzzleLine, resultHeadline, savedPuzzles, walkButton, walkProgress,
} from "./key-moments.js";
import { boardTakesKeys, escapeTarget, reviewKeyCommand, tabKeyTarget, trapTarget } from "./review-keys.js";
import { clockText, clocksAt } from "./move-clocks.js";
import { attachBoardKeyboard } from "./board-keyboard.js";
import {
  CLASSIFICATIONS,
  StockfishEngine,
  computeACPL,
  computeGameAccuracy,
  computeProGameAccuracy,
  formatEval,
  evalToWinForColor,
  evalToWinWhite,
} from "./engine.js";
import {
  computeCapturedAndMaterial,
  computeGameInsights,
  generateLocalCoachInsight,
} from "./coach.js";

import {
  analyzeGamePosition, compareRootMoves, deepCheckDecision, parseReviewGame, scoreDecision, terminalPosition,
} from "./analysis.js";
import { EnginePool, enginePoolSize } from "./engine-pool.js";
import { runReview } from "./review-run.js";
import { parseUci, pvToSan, scoreMove } from "./review-scoring.js";
import { createBatchReview, isOwnList } from "./batch-review.js";
import { createBatchUi } from "./batch-ui.js";
import { REVIEW_INDEX_KEY, describeGame, savePracticeReview, saveReviewIndex } from "./review-record.js";
import { createReviewCache, snapshotFits, snapshotReview, unpackSnapshot } from "./review-cache.js";
import { AI_PRESETS, CoachError, CoachRequests, coachEndpoint, coachErrorMessage, coachFetchError, coachReplyText, coachRequestBody, migrateCoachSettings } from "./coach-api.js";
import { findTactic } from "./motifs.js";
import { captureGain, describeThreat, lineSteps, threatFen } from "./lines.js";
import {
  BOARD_PREF_DEFAULTS, BOARD_PREF_KEYS, BOARD_THEMES, applyBoardPrefsToRoot, boardPrefChanges, normalizeBoardPref,
  normalizeBoardPrefs,
} from "./board-prefs.js";
import {
  arrowLine, arrowParts, buildSvg, legendParts, lineArrowKind, makeShape, shapeColor, squareAt, squareCenter, toggleShape,
} from "./board-shapes.js";
import { annotatedPgn, annotatorTag, commentReason, GRADE_NAG, mistakeComment, pgnFileName, swingText } from "./annotated-pgn.js";
import { answerCapture, captureQuestion } from "./capture-question.js";
import { guardedInsight, hidesAnswer } from "./retry-guard.js";
import { scoreAfter, swingSentence } from "./swing-text.js";
import { REPLY_PAUSE_MS, StepTimer, describeWrongTry, solveReason } from "./retry-feedback.js";
import { problemReportUrl } from "./report.js";
import {
  advantagePoints, areaPath, formatSeconds, linePath, moveLabel, moveTimes, phaseDivisions, plyAt,
} from "./eval-chart.js";
import { BOOK_MAX_PLY } from "./opening-book-data.js";
import { OPENING_EXPLORER_SAMPLE, openingChoices } from "./opening-explorer.js";
import { comparePersonalPerformance, peerPerformance } from "./performance.js";
import { trainingPriority } from "./practical-model.js";
import { computeDecisionQuality } from "./decision-quality.js";
import { drillHint, drillPrompt, drillRejection, drillSuccess, judgeDrillAttempt } from "./drills.js";
import { addDays, dueCount, localDate } from "./deck.js";
import { confirmedSide } from "./weakness.js";
import { gameKeyFor, loadTraining, movedGame, pageStorage, webStorageArea } from "./training-store.js";
import { describeVariation, moveToUci, parseUciMove, replayVariation } from "./variation.js";
import {
  HUMAN_MOVE_SEARCH_DEPTH, candidateCpScores, candidateScores, forecastHumanMoves, humanContext, moveFeatureRows,
} from "./human-move-model.js";
import { HUMAN_MOVE_MODEL } from "./human-move-data.js";
import { StockfishSource } from "./engine-source.js";
import { STOCKFISH } from "./vendor/stockfish/engine-config.js";
import { MoveListSync } from "./move-list-sync.js";
import { pgnErrorText } from "./pgn-errors.js";
import {
  REVIEW_DEPTH_KEY, endOpenRequest, openStartupGame, pastedGame, practiceSaveNotice, recordedRating, rememberRecentGame, reviewDepthFrom, stoppedReviewCard,
} from "./review-start.js";
import { DEFAULT_SITE, SITES, createSiteClients, siteOfGame } from "./game-sites.js";
import { ANONYMOUS, LichessError } from "./lichess-games.js";
import { createStartPanel } from "./start-panel.js";
import { EXAMPLE_REVIEW } from "./example-review.js";
import {
  ChessComError, flaggedMoveText, initialsFor, tally,
} from "./player-games.js";
import { EDITION, WEB_VERSION } from "./edition.js";
import { setupEdition } from "./edition-note.js";
import { engineLoadingLabel } from "./engine-progress.js";
import { createShareDialog } from "./share-dialog.js";
import { LINK_MESSAGES, SharedLinkError, decodeGame, sharedGameCode, sharedGamePayload } from "./share-link.js";

const extension = globalThis.browser ?? globalThis.chrome;
// Everything ChessBot keeps on this computer. Outside the extension (the web version) it is Web Storage.
const trainingArea = extension?.storage?.local ?? webStorageArea(pageStorage());
// "Stockfish 19", or "Stockfish 19 lite" in the web version: named wherever the page describes the engine or its depth.
const ENGINE_NAME = STOCKFISH.name;
const depthText = (depth, engine = state.reviewEngine) => (EDITION === "web" ? `${engine}, depth ${depth}` : `Depth ${depth}`);
const APP_VERSION = extension?.runtime?.getManifest?.().version ?? (WEB_VERSION ? `${WEB_VERSION} (web)` : undefined);
const SVG_NS = "http://www.w3.org/2000/svg";
// Arrow kinds for a line played on the board or a variation's best move. Every engine arrow uses the shape layer.
const ARROW_BEST = "best";
const ARROW_COACH_REPLY = "reply";
const BOOK_CLASSIFICATION = { key: "book", label: "Book", symbol: "📖", color: "#a88865" };
const REVIEW_CLASSIFICATIONS = { ...CLASSIFICATIONS, book: BOOK_CLASSIFICATION };

const CLASSIFICATION_ORDER = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

function displayClassification(review) {
  return review.book ? BOOK_CLASSIFICATION : review.classification;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

let audioCtx = null;
function playSound(kind = "move") {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (kind === "capture") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (kind === "check") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.12);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.07);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (kind === "error") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.13);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.055);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

// The move list is rebuilt for a new game or a finished review, and patched move by move while results arrive.
const moveListSync = new MoveListSync({
  rebuild: () => rebuildMoveList(),
  patch: (ply) => patchMoveCell(ply),
  mark: (ply, active) => markMoveCell(ply, active),
});

const state = {
  // The message when Stockfish stopped mid-review, shown with a way to try again.
  engineError: "",
  gameMeta: null,
  gameHeaders: null,
  positions: [],
  bookMoves: [],
  openingDeparturePly: -1,
  openingReentryPly: -1,
  evals: [],
  moveReviews: [],
  // Per ply: the engine comparison behind moveReviews, and the first root search used for peer predictions.
  comparisons: [],
  initialRoots: [],
  // Plies with a quick grade that a deeper check may still change.
  pendingPlies: new Set(),
  currentPly: 0,
  orientation: "w",
  activeTab: "review",
  // The review chart: "advantage" or "times", and the drawn points for hover.
  chartMode: "advantage",
  chartPoints: null,
  boardTheme: "tournament",
  pieceSet: "staunton",
  // Arrow width, arrow colours and coordinates (board-prefs.js); theme and piece set keep their own fields.
  boardPrefs: { ...BOARD_PREF_DEFAULTS },
  isAnalyzing: false,
  analysisRunId: 0,
  soundEnabled: true,

  autoplayTimer: null,
  bestLineTimer: null,
  coachReplyPly: null,
  deepCheck: null,
  deepChecks: new Map(),

  exploring: false,
  variationBasePly: 0,
  variationUci: [],
  variationMoves: [],
  // Names a position shown without moves, such as the position before a mistake under "Show better move".
  variationLabel: "",
  variationEvalRunId: 0,
  // The one engine arrow that answers a question ("Show reply", "Show better move"), on the position it belongs to.
  answerArrow: null,
  // The engine arrow of a line playing on the board or a variation's best move, on the position it belongs to.
  lineArrow: null,
  // Where the review opens (openingInvitation), once every move has a grade.
  invitation: { kind: "pending" },
  // Every move has a grade. Deeper checks may still change some of them.
  graded: false,
  // The depth of the review on the page. The picker can change without a new review, and a cached one can be deeper.
  reviewDepth: null,
  // The engine behind it: the example's isn't always this page's own.
  reviewEngine: ENGINE_NAME,
  // The reader has pressed, stepped or picked something since the review began, so nothing moves by itself any more.
  readerActed: false,
  // `shown`: the move last opened or offered. `changed`: a deeper check replaced an earlier answer. `watch`: the leading candidates still being checked. `fixed`: they settled.
  // `open`: the invitation the board is on, while the reader stays there. `offer`: a changed answer, waiting in the footer.
  lead: { shown: null, changed: false, watch: [], fixed: false, open: null, offer: null },
  // The guided walk (key-moments.js), and its end.
  moments: [],
  recap: false,
  savedPuzzles: null,
  // The latest evaluation of the variation position, so a threat can be judged against it.
  variationEval: null,
  boardEpoch: 0,
  // The position on the board, and the arrows and circles drawn on each position (keyed by placement and turn).
  shownFen: null,
  shapes: new Map(),
  showThreat: false,

  drillActive: false,
  drillPlies: [],
  drillIndex: 0,
  drillSolvedSet: new Set(),
  drillSolved: false,
  drillChecking: false,
  // A wrong try is on the board, with or without its reply: Try again, or the next press, puts the puzzle back.
  drillRefuted: false,
  // The move that solved the drill, with Stockfish's line for it: { uci, pv }.
  drillMove: null,
  // Plies whose better move the player has found or asked to see. Until then the text keeps it back.
  answerShown: new Set(),
  // The answer to "What if they take?", for the position `base` it starts from. `run` outdates a search in flight.
  take: { run: 0, base: -1, text: "", busy: false },
  // The move the reader was on when the retry began.
  drillReturnPly: null,

  // The player's own usernames by site, and the way back to a games list row (see backToGames).
  accounts: { chesscom: "", lichess: "" },
  gamesReturn: null,
  // Each side's game accuracy for the loaded game, as the scoreboard shows it.
  gameAccuracy: { w: null, b: null },

  coachCache: new Map(),
  // AI Coach requests in flight and errors per review run and move.
  coachRequests: new CoachRequests(),
  humanForecasts: new Map(),
  humanForecastTried: new Set(),
  humanForecastBusy: false,
  humanForecastNext: null,
  aiSettings: {
    preset: "openai",
    endpoint: AI_PRESETS.openai.endpoint,
    model: AI_PRESETS.openai.model,
    apiKey: "",
  },
};

const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
/** Reduced motion settles every change immediately, in script as in CSS. */
function reducedMotion() {
  return Boolean(reducedMotionQuery?.matches);
}

let board = null;
// Every engine on this page runs one shared copy of Stockfish.
const stockfish = new StockfishSource(STOCKFISH);
const reviewCache = createReviewCache();
let engine = null;
let enginePool = null;

/** Dark text on a grade color, or white where dark text would fall below 4.5:1 contrast (WCAG AA). */
function badgeTextColor(hex) {
  const channel = (offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // #11100e, the page's darkest text, has a relative luminance of about 0.0055.
  return (luminance + 0.05) / (0.0055 + 0.05) >= 4.5 ? "#11100e" : "#ffffff";
}

/** A bug-report link with the version, browser and engine count. It contains no game data. */
function reportUrl(error = "", engines = null) {
  return problemReportUrl({
    version: APP_VERSION, userAgent: navigator.userAgent, engines, error, edition: EDITION,
  });
}

function stopReviewEngines() {
  enginePool?.abort();
  enginePool = null;
  engine?.abort();
}

const dom = {
  openingTag: document.getElementById("openingTag"),
  gameMetaSubtitle: document.getElementById("gameMetaSubtitle"),
  depthSelect: document.getElementById("depthSelect"),
  reanalyzeBtn: document.getElementById("reanalyzeBtn"),
  depthMenuLabel: document.getElementById("depthMenuLabel"),
  pastePgnBtn: document.getElementById("pastePgnBtn"),
  soundToggleBtn: document.getElementById("soundToggleBtn"),
  soundOnIcon: document.getElementById("soundOnIcon"),
  soundOffIcon: document.getElementById("soundOffIcon"),
  settingsBtn: document.getElementById("settingsBtn"),
  practiceDueBadge: document.getElementById("practiceDueBadge"),
  trainingNotice: document.getElementById("trainingNotice"),

  progressBarWrap: document.getElementById("progressBarWrap"),
  progressFill: document.getElementById("progressFill"),
  progressLabel: document.getElementById("progressLabel"),

  topPlayerSlot: document.getElementById("topPlayerSlot"),
  topCapturedPieces: document.getElementById("topCapturedPieces"),
  topMaterialLead: document.getElementById("topMaterialLead"),
  topClock: document.getElementById("topClock"),

  bottomPlayerSlot: document.getElementById("bottomPlayerSlot"),
  bottomCapturedPieces: document.getElementById("bottomCapturedPieces"),
  bottomMaterialLead: document.getElementById("bottomMaterialLead"),
  bottomClock: document.getElementById("bottomClock"),

  evalBar: document.getElementById("evalBar"),
  evalFillWhite: document.getElementById("evalFillWhite"),
  evalScoreLabel: document.getElementById("evalScoreLabel"),
  rankCoords: document.getElementById("rankCoords"),
  fileCoords: document.getElementById("fileCoords"),
  boardThemeWrap: document.getElementById("boardThemeWrap"),
  boardEl: document.getElementById("board"),
  squareBadgeOverlay: document.getElementById("squareBadgeOverlay"),
  shapeLayer: document.getElementById("shapeLayer"),
  variationLegend: document.getElementById("variationLegend"),
  threatBtn: document.getElementById("threatBtn"),
  threatBanner: document.getElementById("threatBanner"),
  threatText: document.getElementById("threatText"),
  threatLine: document.getElementById("threatLine"),
  threatEval: document.getElementById("threatEval"),
  shortcutsBtn: document.getElementById("shortcutsBtn"),
  shortcutsBackdrop: document.getElementById("shortcutsBackdrop"),
  closeShortcutsBtn: document.getElementById("closeShortcutsBtn"),
  linePreview: document.getElementById("linePreview"),
  linePreviewBoard: document.getElementById("linePreviewBoard"),
  linePreviewLabel: document.getElementById("linePreviewLabel"),
  copyPgnBtn: document.getElementById("copyPgnBtn"),
  downloadPgnBtn: document.getElementById("downloadPgnBtn"),
  exportStatus: document.getElementById("exportStatus"),

  variationBanner: document.getElementById("variationBanner"),
  variationMovesText: document.getElementById("variationMovesText"),
  variationPill: document.getElementById("variationPill"),
  variationEvalTag: document.getElementById("variationEvalTag"),
  snapBackBtn: document.getElementById("snapBackBtn"),

  navFirstBtn: document.getElementById("navFirstBtn"),
  navPrevBtn: document.getElementById("navPrevBtn"),
  navPlayBtn: document.getElementById("navPlayBtn"),
  playIcon: document.getElementById("playIcon"),
  pauseIcon: document.getElementById("pauseIcon"),
  navNextBtn: document.getElementById("navNextBtn"),
  navLastBtn: document.getElementById("navLastBtn"),
  flipBoardBtn: document.getElementById("flipBoardBtn"),

  tabReviewBtn: document.getElementById("tabReviewBtn"),
  tabMovesBtn: document.getElementById("tabMovesBtn"),
  tabDrillsBtn: document.getElementById("tabDrillsBtn"),
  plyCounter: document.getElementById("plyCounter"),
  drillCountBadge: document.getElementById("drillCountBadge"),
  panelReview: document.getElementById("panelReview"),
  panelMoves: document.getElementById("panelMoves"),
  panelDrills: document.getElementById("panelDrills"),
  inspector: document.getElementById("inspector"),
  notationColumn: document.getElementById("notationColumn"),
  movesEmpty: document.getElementById("movesEmpty"),

  gamesPanel: document.getElementById("gamesPanel"),
  gamesAvatar: document.getElementById("gamesAvatar"),
  gamesTitle: document.getElementById("gamesTitle"),
  gamesHandle: document.getElementById("gamesHandle"),
  gamesSummary: document.getElementById("gamesSummary"),
  gamesCloseBtn: document.getElementById("gamesCloseBtn"),
  gamesFilter: document.getElementById("gamesFilter"),
  gamesBody: document.getElementById("gamesBody"),
  gamesClaim: document.getElementById("gamesClaim"),
  gamesClaimBtn: document.getElementById("gamesClaimBtn"),
  gamesBackBar: document.getElementById("gamesBackBar"),
  gamesBackBtn: document.getElementById("gamesBackBtn"),
  gamesBackLabel: document.getElementById("gamesBackLabel"),

  coachCard: document.getElementById("coachCard"),
  moveBadge: document.getElementById("moveBadge"),
  moveHeadline: document.getElementById("moveHeadline"),
  coachMotifTag: document.getElementById("coachMotifTag"),
  moveSubline: document.getElementById("moveSubline"),
  moveCost: document.getElementById("moveCost"),
  evalDeltaStrip: document.getElementById("evalDeltaStrip"),
  evalDeltaText: document.getElementById("evalDeltaText"),
  practicalImpactText: document.getElementById("practicalImpactText"),
  moveDifficultyText: document.getElementById("moveDifficultyText"),
  temptingMoveText: document.getElementById("temptingMoveText"),
  gradeConfidenceText: document.getElementById("gradeConfidenceText"),
  engineLossText: document.getElementById("engineLossText"),
  moveAccuracyPill: document.getElementById("moveAccuracyPill"),
  pvLinesBox: document.getElementById("pvLinesBox"),
  pvLineWrap: document.getElementById("pvLineWrap"),
  pvEval1: document.getElementById("pvEval1"),
  pvLineText: document.getElementById("pvLineText"),
  pvLine2Wrap: document.getElementById("pvLine2Wrap"),
  pvEval2: document.getElementById("pvEval2"),
  pvLine2Text: document.getElementById("pvLine2Text"),
  coachActionsRow: document.getElementById("coachActionsRow"),
  moveGradeLabel: document.getElementById("moveGradeLabel"),
  checkingLabel: document.getElementById("checkingLabel"),
  analysisDetails: document.getElementById("analysisDetails"),
  coachMoreText: document.getElementById("coachMoreText"),
  moveAnnouncer: document.getElementById("moveAnnouncer"),
  reviewAnnouncer: document.getElementById("reviewAnnouncer"),
  cardContext: document.getElementById("cardContext"),
  moveTimeText: document.getElementById("moveTimeText"),
  showBestLineBtn: document.getElementById("showBestLineBtn"),
  coachReply: document.getElementById("coachReply"),
  coachReplyText: document.getElementById("coachReplyText"),
  playReplyBtn: document.getElementById("playReplyBtn"),
  deepCheckBtn: document.getElementById("deepCheckBtn"),
  deepCheckResult: document.getElementById("deepCheckResult"),
  deepCheckStatus: document.getElementById("deepCheckStatus"),
  deepCheckLine: document.getElementById("deepCheckLine"),
  playDeepLineBtn: document.getElementById("playDeepLineBtn"),
  explainMistakeBtn: document.getElementById("explainMistakeBtn"),
  aiCoachOutput: document.getElementById("aiCoachOutput"),
  aiCoachText: document.getElementById("aiCoachText"),
  guidedPrevBtn: document.getElementById("guidedPrevBtn"),
  guidedNextBtn: document.getElementById("guidedNextBtn"),
  guidedMomentBtn: document.getElementById("guidedMomentBtn"),
  walkLabel: document.getElementById("walkLabel"),
  walkProgress: document.getElementById("walkProgress"),
  leadOffer: document.getElementById("leadOffer"),
  leadOfferText: document.getElementById("leadOfferText"),
  leadOfferBtn: document.getElementById("leadOfferBtn"),

  recapCard: document.getElementById("recapCard"),
  recapTitle: document.getElementById("recapTitle"),
  recapDetail: document.getElementById("recapDetail"),
  recapAccuracy: document.getElementById("recapAccuracy"),
  recapMomentsWrap: document.getElementById("recapMomentsWrap"),
  recapMoments: document.getElementById("recapMoments"),
  recapPuzzles: document.getElementById("recapPuzzles"),
  recapRetryBtn: document.getElementById("recapRetryBtn"),
  recapPracticeLink: document.getElementById("recapPracticeLink"),

  evalGraphSvg: document.getElementById("evalGraphSvg"),
  evalGraphWrap: document.getElementById("evalGraphWrap"),
  evalTooltip: document.getElementById("evalTooltip"),
  chartTabs: document.getElementById("chartTabs"),
  chartTitle: document.getElementById("chartTitle"),
  keyMomentsWrap: document.getElementById("keyMomentsWrap"),
  keyMomentsList: document.getElementById("keyMomentsList"),
  openingStudy: document.getElementById("openingStudy"),
  openingStudyName: document.getElementById("openingStudyName"),
  openingDeparture: document.getElementById("openingDeparture"),
  openingDepartureBtn: document.getElementById("openingDepartureBtn"),
  openingChoices: document.getElementById("openingChoices"),
  openingSample: document.getElementById("openingSample"),

  gameResultTag: document.getElementById("gameResultTag"),
  accWhiteName: document.getElementById("accWhiteName"),
  accWhiteVal: document.getElementById("accWhiteVal"),
  accWhiteYou: document.getElementById("accWhiteYou"),
  accWhiteState: document.getElementById("accWhiteState"),
  accuracyRefWhite: document.getElementById("accuracyRefWhite"),
  acplWhiteVal: document.getElementById("acplWhiteVal"),
  qualityWhiteVal: document.getElementById("qualityWhiteVal"),
  worstWhiteVal: document.getElementById("worstWhiteVal"),
  accBlackName: document.getElementById("accBlackName"),
  accBlackVal: document.getElementById("accBlackVal"),
  accBlackYou: document.getElementById("accBlackYou"),
  accBlackState: document.getElementById("accBlackState"),
  allGradesBtn: document.getElementById("allGradesBtn"),
  accuracyRefBlack: document.getElementById("accuracyRefBlack"),
  acplBlackVal: document.getElementById("acplBlackVal"),
  qualityBlackVal: document.getElementById("qualityBlackVal"),
  worstBlackVal: document.getElementById("worstBlackVal"),
  phaseStrip: document.getElementById("phaseStrip"),
  phaseOpeningVal: document.getElementById("phaseOpeningVal"),
  phaseMiddleVal: document.getElementById("phaseMiddleVal"),
  phaseEndVal: document.getElementById("phaseEndVal"),
  scoredWhiteMoves: document.getElementById("scoredWhiteMoves"),
  scoredBlackMoves: document.getElementById("scoredBlackMoves"),
  performanceContext: document.getElementById("performanceContext"),
  peerWhiteContext: document.getElementById("peerWhiteContext"),
  peerBlackContext: document.getElementById("peerBlackContext"),
  personalContext: document.getElementById("personalContext"),
  breakdownBody: document.getElementById("breakdownBody"),
  moveList: document.getElementById("moveList"),

  drillCounter: document.getElementById("drillCounter"),
  drillDots: document.getElementById("drillDots"),
  drillPromptText: document.getElementById("drillPromptText"),
  drillDetail: document.getElementById("drillDetail"),
  drillTryAgainBtn: document.getElementById("drillTryAgainBtn"),
  drillTakeBtn: document.getElementById("drillTakeBtn"),
  drillTakeText: document.getElementById("drillTakeText"),
  takeText: document.getElementById("takeText"),
  drillControls: document.getElementById("drillControls"),
  drillHintBtn: document.getElementById("drillHintBtn"),
  drillRevealBtn: document.getElementById("drillRevealBtn"),
  drillNextBtn: document.getElementById("drillNextBtn"),
  drillDoneCard: document.getElementById("drillDoneCard"),
  drillDoneSummary: document.getElementById("drillDoneSummary"),
  drillRestartBtn: document.getElementById("drillRestartBtn"),
  drillExitBtn: document.getElementById("drillExitBtn"),

  settingsBackdrop: document.getElementById("settingsBackdrop"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  reportProblemLink: document.getElementById("reportProblemLink"),
  reportErrorLink: document.getElementById("reportErrorLink"),
  retryAnalysisBtn: document.getElementById("retryAnalysisBtn"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  themeChips: Array.from(document.querySelectorAll(".theme-chip")),
  pieceChips: Array.from(document.querySelectorAll(".piece-chip[data-pieces]")),
  prefChips: Array.from(document.querySelectorAll(".pref-chip")),
  boardSavedMsg: document.getElementById("boardSavedMsg"),
  aiPresetSelect: document.getElementById("aiPresetSelect"),
  aiEndpointInput: document.getElementById("aiEndpointInput"),
  aiModelInput: document.getElementById("aiModelInput"),
  aiApiKeyInput: document.getElementById("aiApiKeyInput"),
  fallbackUsernameInput: document.getElementById("fallbackUsernameInput"),
  lichessUsernameInput: document.getElementById("lichessUsernameInput"),
  accountsSavedMsg: document.getElementById("accountsSavedMsg"),
  lichessButtonField: document.getElementById("lichessButtonField"),
  lichessOnBtn: document.getElementById("lichessOnBtn"),
  lichessOffBtn: document.getElementById("lichessOffBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  settingsSavedMsg: document.getElementById("settingsSavedMsg"),

};

function applyBoardTheme(themeName) {
  const valid = normalizeBoardPref("boardTheme", themeName);
  state.boardTheme = valid;
  for (const element of [dom.boardThemeWrap, dom.linePreview]) {
    element.classList.remove(...BOARD_THEMES.map((name) => `theme-${name}`));
    element.classList.add(`theme-${valid}`);
  }
  dom.themeChips.forEach((chip) => {
    const on = chip.dataset.theme === valid;
    chip.classList.toggle("active", on);
    chip.setAttribute("aria-pressed", String(on));
  });
}

/** Switch the piece set. The board is rebuilt in place, so the current position and arrows are kept. */
function applyPieceSet(name) {
  const next = normalizePieceSet(name);
  const changed = next !== state.pieceSet;
  state.pieceSet = setPieceSet(next);
  dom.pieceChips.forEach((chip) => {
    const on = chip.dataset.pieces === state.pieceSet;
    chip.classList.toggle("active", on);
    chip.setAttribute("aria-pressed", String(on));
  });
  if (!board || !changed) return;
  initBoard(state.orientation);
  if (state.positions.length) goToPly(state.currentPly, false);
  else showPosition(state.shownFen || DEFAULT_POSITION, false);
}

/** Arrow width, arrow colours and coordinates: attributes on the root, read by the board, its arrows and legends. */
function applyBoardPrefs(changes) {
  state.boardPrefs = normalizeBoardPrefs({ ...state.boardPrefs, ...changes });
  applyBoardPrefsToRoot(document.documentElement, state.boardPrefs);
  dom.prefChips.forEach((chip) => {
    const on = chip.dataset.value === String(state.boardPrefs[chip.dataset.pref]);
    chip.classList.toggle("active", on);
    chip.setAttribute("aria-pressed", String(on));
  });
  renderShapeLayer();
}

/** Apply any board settings, from storage, a chip or another tab. Unchanged values do nothing. */
function adoptBoardPrefs(changes) {
  if (Object.hasOwn(changes, "boardTheme") && changes.boardTheme !== state.boardTheme) applyBoardTheme(changes.boardTheme);
  if (Object.hasOwn(changes, "pieceSet")) applyPieceSet(changes.pieceSet);
  const rest = Object.fromEntries(Object.entries(changes).filter(([key]) => key !== "boardTheme" && key !== "pieceSet"));
  if (Object.keys(rest).length) applyBoardPrefs(rest);
}

/** Board choices save at once, each to its own key. The status line says where, and appears without a fade. */
async function saveBoardPref(key, value) {
  try {
    await trainingArea.set({ [key]: value });
    dom.boardSavedMsg.textContent = "Saved on this computer.";
  } catch {
    dom.boardSavedMsg.textContent = "Couldn't save. This change lasts until you close the page.";
  }
}

dom.themeChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    applyBoardTheme(chip.dataset.theme);
    saveBoardPref("boardTheme", state.boardTheme);
  });
});

dom.pieceChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    applyPieceSet(chip.dataset.pieces);
    saveBoardPref("pieceSet", state.pieceSet);
  });
});

dom.prefChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const key = chip.dataset.pref;
    const value = key === "showCoordinates" ? chip.dataset.value === "true" : chip.dataset.value;
    applyBoardPrefs({ [key]: value });
    saveBoardPref(key, state.boardPrefs[key]);
  });
});

/** A board setting changed in another tab (Review or Practice) shows here too. */
function followBoardPrefs(change) {
  const changes = boardPrefChanges(change);
  if (changes) adoptBoardPrefs(changes);
}
extension?.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName === "local") followBoardPrefs(changes);
});
globalThis.addEventListener?.("storage", (event) => followBoardPrefs(event));

function updateSoundIcon() {
  dom.soundOnIcon.classList.toggle("hidden", !state.soundEnabled);
  dom.soundOffIcon.classList.toggle("hidden", state.soundEnabled);
  dom.soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
  const item = document.getElementById("moreSoundItem");
  if (item) item.textContent = `Move sounds: ${state.soundEnabled ? "on" : "off"}`;
}

function updatePlayIcon(isPlaying) {
  dom.playIcon.classList.toggle("hidden", isPlaying);
  dom.pauseIcon.classList.toggle("hidden", !isPlaying);
  dom.navPlayBtn.classList.toggle("playing", isPlaying);
}

/** One game accuracy, to one decimal; a dash keeps its place while there is no score. */
function setAccuracyValue(valEl, value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    valEl.textContent = "—";
    valEl.classList.add("is-empty");
    return;
  }
  valEl.textContent = Math.max(0, Math.min(100, value)).toFixed(1);
  valEl.classList.remove("is-empty");
}

const ACCURACY_STATE_LABEL = { reviewing: "Reviewing", settling: "Checking", stopped: "Not finished" };
const ACCURACY_STATE_TITLE = {
  reviewing: "The score appears once every move by this player has a grade",
  settling: "Deeper checks can still change this score",
  stopped: "The review stopped before every move had a grade",
};

/** One side's score and how far to trust it. No number is printed until every move of that side has a grade. */
function setAccuracyState(valEl, stateEl, value, trust) {
  const known = trust === "settling" || trust === "final";
  setAccuracyValue(valEl, known ? value : null);
  valEl.classList.toggle("is-settling", trust === "settling");
  stateEl.textContent = ACCURACY_STATE_LABEL[trust] ?? "";
  stateEl.title = ACCURACY_STATE_TITLE[trust] ?? "";
  stateEl.classList.toggle("hidden", !stateEl.textContent);
  return known;
}

/** The Lichess-style number and, when supplied by the Chess.com API, Chess.com's own score. */
function setAccuracyDetails(element, lichess, chesscom) {
  const parts = [];
  if (Number.isFinite(lichess)) parts.push(`Lichess-style ${lichess.toFixed(1)}`);
  if (Number.isFinite(chesscom)) parts.push(`Chess.com ${chesscom.toFixed(1)}`);
  element.textContent = parts.length ? parts.join(" · ") : "—";
  element.title = "Lichess-style game accuracy uses Lichess's volatility/harmonic blend. Chess.com is the Game Review score stored by Chess.com, when available.";
}

/** Moves has no tab while it has its own column. */
function availableTab(tabName) {
  return tabName === "moves" && wideQuery.matches ? "review" : tabName;
}

function switchTab(tabName) {
  tabName = availableTab(tabName);
  // A retry goes back to where it began, not to the puzzle's position.
  if (tabName === "drills" && state.activeTab !== "drills") state.drillReturnPly = state.currentPly;
  if (tabName !== "review" && state.recap) closeRecap();
  state.activeTab = tabName;
  if (tabName !== "review") cancelDeepCheck();
  const map = {
    review: [dom.tabReviewBtn, dom.panelReview],
    moves: [dom.tabMovesBtn, dom.panelMoves],
    drills: [dom.tabDrillsBtn, dom.panelDrills],
  };

  for (const [key, [btn, panel]] of Object.entries(map)) {
    const active = key === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    panel.classList.toggle("hidden", !active && !(key === "moves" && wideQuery.matches));
  }

  if (tabName === "drills") {
    startDrillModeIfAvailable();
  } else if (state.drillActive) {
    exitDrillMode();
  }
  renderDeepCheck(state.currentPly);
  if (tabName === "moves" && state.positions.length) highlightActiveMoveInList(state.currentPly);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshPracticeBadge();
});
dom.tabReviewBtn.addEventListener("click", () => switchTab("review"));
dom.tabMovesBtn.addEventListener("click", () => switchTab("moves"));
dom.tabDrillsBtn.addEventListener("click", () => switchTab("drills"));

// The last thing the reader used. Focus that a click moved is not keyboard focus, whatever is pressed next.
let lastInput = "pointer";
window.addEventListener("pointerdown", () => { lastInput = "pointer"; }, true);
window.addEventListener("keydown", () => { lastInput = "key"; }, true);

/** Tells whether focus inside `element` came from the keyboard. A press there means it didn't, until focus comes back. */
function keyboardFocus(element) {
  let fromKeyboard = false;
  element.addEventListener("pointerdown", () => { fromKeyboard = false; }, true);
  element.addEventListener("focus", () => { fromKeyboard = lastInput === "key"; }, true);
  return () => fromKeyboard;
}

// Reached from the keyboard, the tabs take the arrow keys, Home and End, as in any tab list. After a click on a tab
// those keys keep stepping through the game.
const tabList = dom.tabReviewBtn.parentElement;
const tabsFromKeyboard = keyboardFocus(tabList);
tabList.addEventListener("keydown", (event) => {
  const tabs = [[dom.tabReviewBtn, "review"], [dom.tabMovesBtn, "moves"], [dom.tabDrillsBtn, "drills"]]
    .filter(([, name]) => availableTab(name) === name);
  const next = tabKeyTarget({
    key: event.key, fromKeyboard: tabsFromKeyboard(), index: tabs.findIndex(([button]) => button === document.activeElement), count: tabs.length,
  });
  if (next === null) return;
  event.preventDefault();
  event.stopPropagation();
  const [button, name] = tabs[next];
  noteReader();
  switchTab(name);
  button.focus();
});

// ── Desktop: notation on the left, the board in the centre, coaching and history on the right ─────
// From 1200px the move list leaves the inspector for its own column; narrower layouts keep the Moves tab.
const wideQuery = window.matchMedia("(min-width: 1200px)");

function applyWideLayout() {
  const wide = wideQuery.matches;
  if (wide && dom.panelMoves.parentElement !== dom.notationColumn) dom.notationColumn.append(dom.panelMoves);
  if (!wide && dom.panelMoves.parentElement !== dom.inspector) dom.inspector.insertBefore(dom.panelMoves, dom.panelDrills);
  dom.tabMovesBtn.classList.toggle("hidden", wide);
  if (wide) {
    dom.panelMoves.setAttribute("role", "region");
    dom.panelMoves.setAttribute("aria-label", "Moves");
    dom.panelMoves.removeAttribute("aria-labelledby");
  } else {
    dom.panelMoves.setAttribute("role", "tabpanel");
    dom.panelMoves.setAttribute("aria-labelledby", "tabMovesBtn");
    dom.panelMoves.removeAttribute("aria-label");
  }
  switchTab(state.activeTab);
  if (state.positions.length) highlightActiveMoveInList(state.currentPly);
}
wideQuery.addEventListener?.("change", applyWideLayout);

// ── Disclosure menus: More in the phone header, Board options under the phone board ────────────────
// Each item stands in for a control the phone layout hides. Escape, an outside press or a choice closes the
// menu and returns focus to its button; a dialog opened from it returns focus there when it closes.
const menuClosers = [];
let dialogReturn = null;

function rememberFocus() {
  const active = document.activeElement;
  dialogReturn = active && active !== document.body ? active : null;
}

function restoreFocus() {
  const target = dialogReturn;
  dialogReturn = null;
  if (target?.isConnected && target.offsetParent !== null) target.focus({ preventScroll: true });
}

function setupMenu(button, panel, onOpen = () => {}) {
  if (!button || !panel) return;
  const items = () => [...panel.querySelectorAll("select, button:not(:disabled)")];
  const close = (restore = true) => {
    if (panel.classList.contains("hidden")) return;
    panel.classList.add("hidden");
    button.setAttribute("aria-expanded", "false");
    if (restore) button.focus({ preventScroll: true });
  };
  const open = () => {
    for (const closer of menuClosers) closer(false);
    onOpen();
    for (const item of panel.querySelectorAll("[data-proxy]")) {
      item.disabled = Boolean(document.getElementById(item.dataset.proxy)?.disabled);
    }
    panel.classList.remove("hidden");
    button.setAttribute("aria-expanded", "true");
    items()[0]?.focus({ preventScroll: true });
  };
  menuClosers.push(close);
  button.addEventListener("click", () => (panel.classList.contains("hidden") ? open() : close()));
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (event.target.tagName === "SELECT") return;
    event.preventDefault();
    event.stopPropagation();
    const list = items();
    const index = list.indexOf(document.activeElement);
    list[(index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  });
  panel.addEventListener("click", (event) => {
    const item = event.target.closest(".menu-item");
    if (!item) return;
    close(false);
    button.focus({ preventScroll: true });
    // An item without a proxy is the control itself, and has already done its work.
    if (item.dataset.proxy) document.getElementById(item.dataset.proxy)?.click();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!panel.contains(event.target) && !button.contains(event.target)) close(false);
  });
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Keep Tab inside an open dialog. A press on its plain text focuses the dialog itself, so Tab still starts from there. */
function trapFocus(dialog) {
  dialog.tabIndex = -1;
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll(FOCUSABLE)].filter((control) => control.offsetParent !== null);
    const target = trapTarget({ index: controls.indexOf(document.activeElement), count: controls.length, shift: event.shiftKey });
    if (target === null) return;
    event.preventDefault();
    controls[target].focus();
  });
}
trapFocus(dom.settingsDrawer);
trapFocus(dom.shortcutsBackdrop.querySelector(".modal"));

/** The header's button says how deep the review on the page went; its menu says what a new one would use. */
function renderDepthMenu() {
  const wanted = Number(dom.depthSelect.value);
  dom.depthMenuLabel.textContent = `Depth ${state.reviewDepth ?? wanted}`;
  const label = state.reviewDepth && state.reviewDepth !== wanted ? `Re-analyze at depth ${wanted}` : "Re-analyze this game";
  dom.reanalyzeBtn.textContent = label;
  document.querySelector('[data-proxy="reanalyzeBtn"]').textContent = label;
}
setupMenu(document.getElementById("depthMenuBtn"), document.getElementById("depthMenu"));
dom.depthSelect.addEventListener("change", renderDepthMenu);

const moreDepthSelect = document.getElementById("moreDepthSelect");
setupMenu(document.getElementById("moreBtn"), document.getElementById("moreMenu"), () => {
  moreDepthSelect.value = dom.depthSelect.value;
  moreDepthSelect.disabled = dom.depthSelect.disabled;
});
moreDepthSelect?.addEventListener("change", () => {
  dom.depthSelect.value = moreDepthSelect.value;
  dom.depthSelect.dispatchEvent(new Event("change"));
});
// The choice applies to the next review, here and after a reload.
dom.depthSelect.addEventListener("change", () => {
  trainingArea.set({ [REVIEW_DEPTH_KEY]: Number(dom.depthSelect.value) }).catch(() => {});
});
setupMenu(document.getElementById("boardMenuBtn"), document.getElementById("boardMenu"));

function applyUciToFen(fen, uci) {
  const parsed = parseUci(uci);
  if (!parsed) return null;
  try {
    const sim = new Chess(fen);
    const m = sim.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion || "q",
    });
    return m ? sim.fen() : null;
  } catch {
    return null;
  }
}

/** Put a position on the board. Every position change goes through here so drawings and the threat follow it. */
function showPosition(fen, animated = true) {
  state.shownFen = fen;
  board.setPosition(fen, animated && !reducedMotion());
  renderShapeLayer();
  if (state.showThreat) refreshThreat();
}

function initBoard(orientation = "w") {
  if (board) {
    board.destroy();
  }

  state.orientation = orientation;
  board = createBoard(dom.boardEl, { orientation });
  renderCoordinates(dom.rankCoords, dom.fileCoords, orientation);
  enableBoardInput();
}

function enableBoardInput() {
  if (!board) return;
  board.disableMoveInput();

  if (state.drillActive) {
    const allowedColor = state.gameMeta?.playedColor === "b" ? COLOR.black : COLOR.white;
    board.enableMoveInput(handleBoardInput, allowedColor);
  } else {
    board.enableMoveInput(handleBoardInput);
  }
}

function updateSquareBadgeOverlay(ply) {
  const el = dom.squareBadgeOverlay;
  if (state.exploring || (state.drillActive && !state.drillSolved) || ply <= 0) {
    el.classList.add("hidden");
    return;
  }

  const pos = state.positions[ply];
  const rev = state.moveReviews[ply];
  if (!pos?.move || !rev) {
    el.classList.add("hidden");
    return;
  }

  const sq = pos.move.to;
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) {
    el.classList.add("hidden");
    return;
  }

  const col = state.orientation === "w" ? file : 7 - file;
  const row = state.orientation === "w" ? 7 - rank : rank;

  const cls = displayClassification(rev);
  // The same mark on the same square is already there. Redrawing it would pop it in again.
  const mark = `${ply} ${cls.key} ${state.orientation}`;
  if (el.dataset.mark === mark && !el.classList.contains("hidden")) return;
  el.dataset.mark = mark;
  el.replaceChildren(gradeIcon(cls.key));
  el.title = cls.label;
  el.style.background = cls.color;
  el.style.color = badgeTextColor(cls.color);
  el.style.left = `${(col + 1) * 12.5}%`;
  el.style.top = `${row * 12.5}%`;
  el.classList.remove("hidden");
  el.style.animation = "none";
  void el.offsetWidth;
  el.style.animation = "";
}

function updateCapturedPieces(fen) {
  const { capturedByWhite, capturedByBlack, whiteLead } = computeCapturedAndMaterial(fen);
  const whiteAtBottom = state.orientation === "w";

  const topCaptured = whiteAtBottom ? capturedByBlack : capturedByWhite;
  const bottomCaptured = whiteAtBottom ? capturedByWhite : capturedByBlack;
  const topLead = whiteAtBottom ? (whiteLead < 0 ? `+${-whiteLead}` : "") : (whiteLead > 0 ? `+${whiteLead}` : "");
  const bottomLead = whiteAtBottom ? (whiteLead > 0 ? `+${whiteLead}` : "") : (whiteLead < 0 ? `+${-whiteLead}` : "");

  dom.topCapturedPieces.textContent = topCaptured.join("");
  dom.topMaterialLead.textContent = topLead;
  dom.bottomCapturedPieces.textContent = bottomCaptured.join("");
  dom.bottomMaterialLead.textContent = bottomLead;
}

function handleBoardInput(event) {
  if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
    if (!boardAcceptsMoves()) return false;
    // The press itself puts the puzzle back, so the next drag starts from it.
    if (state.drillRefuted) tryAgain({ animate: false });
    stopAutoplay();
    stopBestLineAnimation();
    // Legal moves depend only on the FEN; the full history is replayed when the move is committed.
    const activeChess = new Chess(getActiveFen());
    const moves = activeChess.moves({ square: event.squareFrom, verbose: true });
    board.removeMarkers(MARKER_TYPE.dot);
    for (const m of moves) {
      board.addMarker(MARKER_TYPE.dot, m.to);
    }
    return moves.length > 0;
  }

  if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
    board.removeMarkers(MARKER_TYPE.dot);
    const activeChess = getActiveChessInstance();
    const { squareFrom: from, squareTo: to } = event;
    // Let the player choose the piece. Underpromotion can be the only winning move.
    const epoch = state.boardEpoch;
    const promoting = requestPromotion(board, activeChess, from, to, (chosen) => {
      if (!chosen || !commitBoardMove(activeChess, chosen)) showPosition(activeChess.fen(), true);
    }, () => epoch === state.boardEpoch);
    return promoting || commitBoardMove(activeChess, { from, to });
  }

  if (event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
    board.removeMarkers(MARKER_TYPE.dot);
  }
  return true;
}

function commitBoardMove(activeChess, move) {
  let moveObj = null;
  try {
    moveObj = activeChess.move(move);
  } catch {
    return false;
  }
  if (!moveObj) return false;

  playSound(moveObj.san.includes("+") ? "check" : moveObj.captured ? "capture" : "move");
  const uci = moveToUci(moveObj);
  // Castling, en passant, and promotion change more than the dragged piece.
  showPosition(activeChess.fen(), true);

  if (state.drillActive) {
    const epoch = state.boardEpoch;
    const stillCurrent = () => state.drillActive && !state.drillSolved && state.boardEpoch === epoch;
    state.drillChecking = true;
    setTimeout(() => {
      if (stillCurrent()) evaluateDrillAttempt(moveObj, uci, activeChess.isCheckmate(), stillCurrent);
    }, 40);
    return true;
  }

  if (!state.exploring) {
    state.exploring = true;
    state.variationBasePly = state.currentPly;
    state.variationUci = [];
    state.variationMoves = [];
  }
  state.variationUci.push(uci);
  state.variationMoves.push(moveObj.san);
  state.coachReplyPly = null;
  setLineArrow(null);
  clearPlayedMove(board);
  dom.squareBadgeOverlay.classList.add("hidden");
  updateCapturedPieces(activeChess.fen());
  renderVariationBanner();
  evaluateVariationPosition();
  return true;
}

/** Whether the board is waiting for a move. A solved puzzle, or one being checked, is not. */
const boardAcceptsMoves = () => !(state.drillActive && (state.drillSolved || state.drillChecking));

function promoteFromKeyboard(from, to) {
  const game = getActiveChessInstance();
  const epoch = state.boardEpoch;
  requestPromotion(board, game, from, to, (chosen) => {
    if (!chosen || !commitBoardMove(game, chosen)) showPosition(game.fen(), true);
  }, () => epoch === state.boardEpoch);
}

// Retries and variations from the keyboard, as on Practice. The board is rebuilt for a new game or piece set, so the
// markers go through whichever one is there.
const boardFromKeyboard = keyboardFocus(dom.boardEl);
// Before the board's own keys: picking a piece after a wrong try puts the puzzle back first, as a press does. The arrow
// keys still read the position with the reply on it.
dom.boardEl.addEventListener("keydown", (event) => {
  if (state.drillRefuted && (event.key === "Enter" || event.key === " ")) tryAgain({ animate: false });
});
const boardKeys = attachBoardKeyboard({
  element: dom.boardEl,
  board: { addMarker: (...args) => board?.addMarker(...args), removeMarkers: (...args) => board?.removeMarkers(...args) },
  context: () => {
    if (!board || !state.positions.length) return null;
    if (!boardTakesKeys({ fromKeyboard: boardFromKeyboard(), drilling: state.drillActive })) return null;
    const game = getActiveChessInstance();
    return {
      game,
      // Spoken squares follow the board as drawn: after a solve or during a line it is no longer the position to move from.
      view: new Chess(state.shownFen),
      orientation: state.orientation,
      color: game.turn(),
      enabled: boardAcceptsMoves(),
    };
  },
  move: (move) => {
    noteReader();
    stopAutoplay();
    stopBestLineAnimation();
    const game = getActiveChessInstance();
    if (!commitBoardMove(game, move)) return false;
    dom.moveAnnouncer.textContent = `${game.history().at(-1)} played.`;
    return true;
  },
  promote: (from, to) => {
    noteReader();
    stopAutoplay();
    stopBestLineAnimation();
    promoteFromKeyboard(from, to);
  },
  announce: (text) => { dom.moveAnnouncer.textContent = text; },
});

async function evaluateVariationPosition() {
  if (!state.exploring) return;
  const runId = ++state.variationEvalRunId;
  let position;
  try {
    position = describeVariation(state.positions[state.variationBasePly], state.variationUci);
  } catch {
    return;
  }
  // A repeated position is a claimable draw, not a finished game. Stockfish receives the same history.
  const drawRule = position.repetition ? "threefold" : position.fiftyMoves ? "50-move" : "";
  dom.variationEvalTag.title = drawRule ? `A draw can be claimed under the ${drawRule} rule` : "";
  const withRule = (text) => drawRule ? `${text} · ${drawRule}` : text;
  if (position.terminal) {
    dom.variationEvalTag.textContent = position.terminal.checkmate ? "#" : "½–½";
    updateEvalBarFromData(position.terminal);
    setLineArrow(null);
    return;
  }
  if (!engine) {
    dom.variationEvalTag.textContent = withRule("");
    return;
  }
  dom.variationEvalTag.textContent = withRule("Eval…");
  try {
    // During a review this runs on the next free engine, ahead of the review's queue.
    const res = await interactiveSearch((searchEngine) => (
      runId === state.variationEvalRunId ? analyzeGamePosition(searchEngine, position, 12) : null));
    if (!res || runId !== state.variationEvalRunId || !state.exploring) return;
    state.variationEval = { fen: position.fen, eval: res.eval };
    if (state.showThreat && state.shownFen === position.fen) refreshThreat();
    dom.variationEvalTag.textContent = withRule(formatEval(res.eval));
    updateEvalBarFromData(res);
    const best = parseUci(res.bestMove);
    setLineArrow(best ? { fen: position.fen, from: best.from, to: best.to, kind: ARROW_BEST } : null);
  } catch {
    // Ignore interrupted variation eval
  }
}

function getActiveFen() {
  if (state.exploring) return getActiveChessInstance().fen();
  return state.positions[state.currentPly]?.fen ?? new Chess().fen();
}

/** The board position with its full game history, including any explored moves. */
function getActiveChessInstance() {
  const base = state.positions[state.exploring ? state.variationBasePly : state.currentPly];
  if (!base) return new Chess();
  return replayVariation(base, state.exploring ? state.variationUci : []);
}

function renderVariationBanner() {
  if (state.exploring) {
    dom.variationBanner.classList.remove("hidden");
    // A labelled position (the board before a mistake) names itself until a move is played from it.
    const labelled = state.variationLabel && !state.variationMoves.length;
    dom.variationPill.textContent = labelled ? "Position" : "Variation";
    dom.variationMovesText.textContent = labelled ? state.variationLabel : state.variationMoves.join(" ");
  } else {
    dom.variationBanner.classList.add("hidden");
    dom.variationMovesText.textContent = "";
    dom.variationEvalTag.textContent = "";
    dom.variationEvalTag.title = "";
  }
  renderOpeningStudy();
  renderCoachReply(state.currentPly);
}

function gameMoveLabel(ply) {
  const move = state.positions[ply].move;
  return `${move.number}${move.color === "w" ? "." : "..."} ${move.san}`;
}

function renderOpeningStudy() {
  if (!dom.openingStudy.open || dom.openingStudy.classList.contains("hidden")) return;
  const departure = state.openingDeparturePly;
  const reentry = state.openingReentryPly;
  dom.openingDeparture.textContent = departure < 0 ? "The game follows the bundled book through its coverage." :
    `First move outside the book: ${gameMoveLabel(departure)}.${reentry > departure ? ` Back in book at ${gameMoveLabel(reentry)}.` : ""}`;
  dom.openingDepartureBtn.classList.toggle("hidden", departure < 0);

  const ply = state.exploring ? state.variationBasePly + state.variationUci.length : state.currentPly;
  const choices = ply < OPENING_EXPLORER_SAMPLE.maxPly ? openingChoices(getActiveFen(), ply + 1) : [];
  dom.openingChoices.replaceChildren(...choices.slice(0, 6).map(openingChoiceButton));
  const { games, minRating } = OPENING_EXPLORER_SAMPLE;
  dom.openingSample.textContent = choices.length
    ? `From ${games.toLocaleString()} rated Lichess games, both players ${minRating}+. Results are for White, draws, then Black.`
    : "This position has no sampled opening continuations.";
}

function openingChoiceButton(choice) {
  const { uci, san, games, whiteWins, draws, blackWins, exampleMoves, exampleUrl } = choice;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "opening-choice";
  const move = document.createElement("strong");
  move.textContent = san;
  const count = document.createElement("span");
  count.textContent = `${games.toLocaleString()} ${games === 1 ? "game" : "games"}`;

  const outcomes = document.createElement("span");
  outcomes.className = "opening-outcomes";
  const percentages = [whiteWins, draws, blackWins].map((result) => result * 100 / games);
  const bar = document.createElement("span");
  bar.className = "opening-outcome-bar";
  bar.setAttribute("aria-hidden", "true");
  for (const share of percentages) {
    const segment = document.createElement("span");
    segment.style.width = `${share}%`;
    bar.appendChild(segment);
  }
  const resultText = document.createElement("span");
  resultText.textContent = percentages.map((share, index) => `${share.toFixed(0)}% ${["W", "D", "B"][index]}`).join(" · ");
  outcomes.append(bar, resultText);
  button.append(move, count, outcomes);
  button.addEventListener("click", () => {
    stopAutoplay();
    stopBestLineAnimation();
    const parsed = parseUciMove(uci);
    if (parsed && commitBoardMove(getActiveChessInstance(), parsed)) dom.snapBackBtn.focus({ preventScroll: true });
  });
  if (!exampleMoves?.length) return button;

  const entry = document.createElement("div");
  entry.className = "opening-choice-entry";
  const tools = document.createElement("div");
  tools.className = "opening-example-links";
  const preview = document.createElement("button");
  preview.type = "button";
  preview.className = "btn btn-sm btn-secondary";
  preview.textContent = `Play ${san} example`;
  preview.addEventListener("click", () => {
    const base = state.exploring ? state.variationBasePly : state.currentPly;
    playVariationOnBoard(base, exampleMoves, ARROW_BEST, state.variationUci);
    dom.snapBackBtn.focus({ preventScroll: true });
  });
  tools.appendChild(preview);
  if (typeof exampleUrl === "string" && /^https:\/\/lichess\.org\/[A-Za-z0-9]{8}$/.test(exampleUrl)) {
    const link = document.createElement("a");
    link.textContent = "Source game";
    link.href = exampleUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    tools.appendChild(link);
  }
  entry.append(button, tools);
  return entry;
}

dom.openingStudy.addEventListener("toggle", renderOpeningStudy);
dom.openingDepartureBtn.addEventListener("click", () => {
  if (state.openingDeparturePly < 1) return;
  stopAutoplay();
  goToPly(state.openingDeparturePly - 1);
});

function clearVariationState() {
  state.exploring = false;
  state.variationBasePly = 0;
  state.variationUci = [];
  state.variationMoves = [];
  state.variationLabel = "";
}

function exitVariation() {
  stopBestLineAnimation();
  if (!state.exploring) return;
  clearVariationState();
  state.variationEvalRunId++;
  renderVariationBanner();
  goToPly(state.currentPly, true);
}

function stopBestLineAnimation() {
  if (state.bestLineTimer) {
    clearTimeout(state.bestLineTimer);
    state.bestLineTimer = null;
  }
  // Whatever stops a line also outdates a capture still being searched.
  state.take.run++;
  if (state.take.busy) setTake(state.take.base, "");
}

function playVariationOnBoard(basePly, pvMoves, arrow, prefix = [], onEnd = null) {
  const base = state.positions[basePly];
  if (!base || !pvMoves.length) return;
  stopAutoplay();
  stopBestLineAnimation();

  const sim = replayVariation(base, prefix);
  // In a reply line, the side to move here is the one replying; only its moves get the reply's origin dot.
  const replier = sim.turn();
  state.boardEpoch++;
  state.variationEvalRunId++;
  state.coachReplyPly = null;
  state.exploring = true;
  state.variationBasePly = basePly;
  state.variationUci = prefix.slice();
  state.variationMoves = prefix.length ? sim.history().slice(-prefix.length) : [];
  setLineArrow(null);
  clearPlayedMove(board);
  dom.squareBadgeOverlay.classList.add("hidden");
  showPosition(sim.fen(), true);
  updateCapturedPieces(sim.fen());
  renderVariationBanner();

  let step = 0;
  const playNext = () => {
    state.bestLineTimer = null;
    if (!state.exploring) return;
    if (step >= pvMoves.length) {
      evaluateVariationPosition();
      onEnd?.();
      return;
    }
    const parsed = parseUciMove(pvMoves[step]);
    if (!parsed) return;
    try {
      const m = sim.move(parsed);
      if (!m) return;
      state.variationUci.push(moveToUci(m));
      state.variationMoves.push(m.san);
      showPosition(sim.fen(), true);
      setLineArrow({ fen: sim.fen(), from: m.from, to: m.to, kind: lineArrowKind(arrow, m.color, replier) });
      updateCapturedPieces(sim.fen());
      playSound(m.san.includes("+") ? "check" : m.captured ? "capture" : "move");
      renderVariationBanner();
      step++;
      state.bestLineTimer = setTimeout(playNext, 700);
    } catch {
      // Keep the legal part of the variation on the board.
    }
  };

  state.bestLineTimer = setTimeout(playNext, 280);
}

dom.showBestLineBtn.addEventListener("click", () => {
  const before = state.currentPly - 1;
  playVariationOnBoard(before, state.evals[before]?.pv.slice(0, 6) ?? [], ARROW_BEST);
});

function loadGameFromPayload(payload) {
  if (!payload || !payload.pgn) return { ok: false, error: "Empty PGN." };
  stopAutoplay();
  stopBestLineAnimation();

  let game;
  try {
    game = parseReviewGame(payload.pgn, payload.timeControl);
  } catch (err) {
    return { ok: false, error: pgnErrorText(err) };
  }
  const { headers, positions } = game;
  state.gameHeaders = headers;
  // Any game not chosen from a games list ends that list's round trip and closes it.
  if (payload.source !== "games-list") {
    state.gamesReturn = null;
    dom.gamesBackBar.classList.add("hidden");
    closeGamesPanel({ focusStrip: false, restore: false });
  }
  cancelDeepCheck();
  state.deepChecks.clear();
  clearPerformanceContext();
  dom.trainingNotice.classList.add("hidden");
  if (state.isAnalyzing) stopReviewEngines();
  state.analysisRunId++;
  state.isAnalyzing = false;

  const { whiteName, blackName, result, bookMoves, opening } = describeGame({ payload, headers, positions });
  // Trust the signed-in account or saved username over the page's bottom player when choosing a side.
  const knownSide = confirmedSide({
    colorConfirmed: payload.colorConfirmed,
    playedColor: payload.playedColor,
    accountUsername: payload.accountUsername,
    white: { username: whiteName },
    black: { username: blackName },
  }, accountNames(payload));

  state.gameMeta = {
    ...payload,
    result,
    opening,
    white: { username: whiteName, ...recordedRating(payload.white?.rating, headers.WhiteElo), result: payload.white?.result || "" },
    black: { username: blackName, ...recordedRating(payload.black?.rating, headers.BlackElo), result: payload.black?.result || "" },
    playedColor: knownSide || payload.playedColor || positions[1].move.color,
    // Whether the player's side is known. A PGN nobody owns names sides instead of saying "you".
    sideKnown: Boolean(knownSide),
  };
  state.readerActed = false;
  state.reviewDepth = null;
  resetWalk();

  state.positions = positions;
  state.bookMoves = bookMoves;
  state.openingDeparturePly = bookMoves.findIndex((match, ply) => ply > 0 && ply <= BOOK_MAX_PLY && !match);
  state.openingReentryPly = state.openingDeparturePly < 0 ? -1 :
    bookMoves.findIndex((match, ply) => ply > state.openingDeparturePly && match);
  dom.openingStudy.open = false;
  dom.openingStudy.classList.toggle("hidden", positions[0].searchOptions.initialFen !== DEFAULT_POSITION);
  dom.openingStudyName.textContent = opening;
  state.coachReplyPly = null;
  state.evals = new Array(positions.length).fill(null);
  state.comparisons = new Array(positions.length).fill(null);
  state.initialRoots = new Array(positions.length).fill(null);
  state.moveReviews = new Array(positions.length).fill(null);
  state.currentPly = 0;
  clearVariationState();
  resetDrillProgress();
  state.coachCache.clear();
  state.coachRequests.invalidate();
  state.humanForecasts.clear();
  state.humanForecastTried.clear();
  state.shapes.clear();
  state.variationEval = null;
  lineRegistry.clear();

  dom.phaseStrip.classList.add("hidden");
  dom.drillCountBadge.classList.add("hidden");
  renderVariationBanner();

  switchTab("review");
  // A game opened from a player's list is shown from that player's side.
  initBoard(payload.viewColor === "w" || payload.viewColor === "b" ? payload.viewColor : state.gameMeta.playedColor);
  renderPlayerStrips();
  renderReviewEmpty();
  renderMoveList();
  renderEvalGraph();
  goToPly(0, false);

  dom.gameResultTag.textContent = result;
  dom.accWhiteName.textContent = whiteName;
  dom.accBlackName.textContent = blackName;
  updateScoreboard();

  if (opening) {
    dom.openingTag.textContent = opening;
    dom.openingTag.classList.remove("hidden");
  } else {
    dom.openingTag.classList.add("hidden");
  }

  const tcLabel = state.gameMeta.timeClass ? ` • ${state.gameMeta.timeClass}` : "";
  // Moves as players count them, both sides' in one number.
  const moveCount = positions.at(-1).move.number - positions[1].move.number + 1;
  dom.plyCounter.textContent = String(moveCount);
  dom.gameMetaSubtitle.textContent = `${whiteName} vs ${blackName}${tcLabel} • ${moveCount} ${moveCount === 1 ? "move" : "moves"}`;

  return { ok: true };
}

// ── Player identity beside the board ──────────────────────────────────────────────────────────────
// A Chess.com player is one button: photo, handle, rating and Games. A pasted PGN's names are unverified and
// stay plain labels, as do the generic labels before a game.
const siteClients = createSiteClients();
// Photos by handle: undefined before asking, null for none (or one that failed to load), else the URL.
const avatars = new Map();
const avatarRequests = new Set();

/** The name the site itself said the reader is signed in with, when the open game came from its page. */
const signedInAs = (site) => (siteOfGame(state.gameMeta?.gameId) === site ? state.gameMeta?.accountUsername ?? null : null);

/** The reader's own handle on a site, as typed, when the page knows it. */
function knownAccount(site) {
  for (const name of [signedInAs(site), state.accounts[site]]) {
    if (SITES[site].normalizeName(name)) return name.trim();
  }
  return null;
}

/** The names that can be the reader in this game: their name on its site, or either name for a pasted PGN. */
function accountNames(meta) {
  const site = siteOfGame(meta?.gameId);
  return (site ? [state.accounts[site]] : Object.values(state.accounts)).filter(Boolean);
}

function attachPhoto(box, url, handle) {
  const img = document.createElement("img");
  img.className = "player-photo";
  img.alt = "";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("load", () => box.classList.add("has-photo"), { once: true });
  img.addEventListener("error", () => {
    // A photo that fails once is not tried again this session; the initials stay.
    avatars.set(handle, null);
    img.remove();
    box.classList.remove("has-photo");
  }, { once: true });
  img.src = url;
  box.append(img);
}

async function requestAvatar(handle) {
  if (avatarRequests.has(handle)) return;
  avatarRequests.add(handle);
  let url = null;
  try {
    url = (await siteClients.chesscom.profile(handle))?.avatar ?? null;
  } catch {
    url = null;
  }
  avatars.set(handle, url);
  if (!url) return;
  for (const box of document.querySelectorAll(".player-avatar[data-avatar-for]")) {
    if (box.dataset.avatarFor === handle && !box.querySelector("img")) attachPhoto(box, url, handle);
  }
}

/** A square photo with the handle's initials underneath, shown until (and unless) the photo loads. Lichess has no photos. */
function fillAvatar(box, handle, label = handle, site = DEFAULT_SITE) {
  box.replaceChildren();
  box.classList.remove("has-photo");
  if (site === "chesscom") box.dataset.avatarFor = handle;
  else delete box.dataset.avatarFor;
  const initials = document.createElement("span");
  initials.className = "player-initials";
  initials.textContent = initialsFor(label);
  box.append(initials);
  if (site !== "chesscom") return box;
  const url = avatars.get(handle);
  if (url) attachPhoto(box, url, handle);
  else if (url === undefined) requestAvatar(handle);
  return box;
}

/** Who sits on one side: the game's player, or before a game the reader's own account at the bottom. */
function identityFor(color) {
  const meta = state.gameMeta;
  if (meta) {
    const player = color === "w" ? meta.white : meta.black;
    const site = siteOfGame(meta.gameId);
    return {
      label: player.username,
      site,
      // The computer and players without an account have no games list.
      handle: site && player.username !== ANONYMOUS ? SITES[site].normalizeName(player.username) : null,
      rating: player.rating,
      ratingSource: player.ratingSource,
    };
  }
  if (color === state.orientation) {
    const site = Object.keys(SITES).find((id) => knownAccount(id));
    if (!site) return { label: "You" };
    const me = knownAccount(site);
    return { label: me, site, handle: SITES[site].normalizeName(me) };
  }
  return { label: "Opponent" };
}

function playerIdentity({ label, site, handle, rating, ratingSource }, color) {
  const element = document.createElement(handle ? "button" : "div");
  element.className = "player-id";
  const swatch = document.createElement("span");
  swatch.className = `player-swatch ${color === "w" ? "white" : "black"}`;
  swatch.setAttribute("aria-hidden", "true");
  element.append(swatch);
  if (handle) {
    element.type = "button";
    element.classList.add("is-link");
    element.dataset.username = handle;
    element.dataset.site = site;
    element.dataset.label = label;
    element.title = `${label}'s recent games`;
    element.setAttribute("aria-controls", "gamesPanel");
    element.setAttribute("aria-expanded", String(games.open && games.username === handle && games.site === site));
    const avatar = document.createElement("span");
    avatar.className = "player-avatar";
    avatar.setAttribute("aria-hidden", "true");
    element.append(fillAvatar(avatar, handle, label, site));
  }
  const name = document.createElement("span");
  name.className = "player-name";
  name.textContent = label;
  element.append(name);
  if (rating) {
    const ratingEl = document.createElement("span");
    ratingEl.className = "player-rating";
    ratingEl.textContent = `(${rating})`;
    ratingEl.title = `Player rating from ${ratingSource}`;
    element.append(ratingEl);
  }
  if (handle) {
    const cue = document.createElement("span");
    cue.className = "player-games-cue";
    cue.innerHTML = '<span class="cue-text">Games</span><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';
    element.append(cue);
    element.addEventListener("click", () => toggleGamesPanel(handle, site, element));
  }
  return element;
}

function renderPlayerStrips() {
  // A re-render (a flip, a new game) keeps keyboard focus on the same player's button.
  const focused = document.activeElement?.closest?.(".player-id.is-link")?.dataset.username ?? null;
  const topColor = state.orientation === "w" ? "b" : "w";
  dom.topPlayerSlot.replaceChildren(playerIdentity(identityFor(topColor), topColor));
  dom.bottomPlayerSlot.replaceChildren(playerIdentity(identityFor(state.orientation), state.orientation));
  renderClocks();
  if (focused) stripButtonFor(focused)?.focus({ preventScroll: true });
}

/** Each player's clock at the selected move, when the PGN has clocks. The side to move has the brighter one. */
function renderClocks() {
  const clocks = state.positions.length ? clocksAt(state.positions, state.currentPly) : null;
  const toMove = state.positions[state.currentPly]?.fen.split(" ")[1];
  for (const [element, color] of [[dom.topClock, state.orientation === "w" ? "b" : "w"], [dom.bottomClock, state.orientation]]) {
    element.textContent = clocks ? clockText(clocks[color]) : "";
    element.classList.toggle("hidden", !element.textContent);
    element.classList.toggle("is-to-move", color === toMove);
    element.title = `${sideName(color)}'s clock at this move`;
  }
}

function stripButtonFor(handle) {
  return [...document.querySelectorAll(".player-strip .player-id.is-link")].find((button) => button.dataset.username === handle) ?? null;
}

// ── Games by a player, in the inspector ────────────────────────────────────────────────────────────
// Nonmodal: the board keeps its position until a game is chosen. Opening remembers the review tab and move;
// closing before choosing a game restores both. A game opened from the list keeps one way back to its row.
const games = {
  open: false,
  site: DEFAULT_SITE,
  username: null,
  label: "",
  status: "idle",
  rows: [],
  error: null,
  filter: "all",
  requestId: 0,
  loadedAt: 0,
  lastIndex: -1,
  returnTab: "review",
  returnPly: 0,
  returnPositions: null,
  opener: null,
  // Review summaries by game ID: each side's accuracy and the move worth opening at.
  reviewIndex: {},
};
const GAMES_FRESH_MS = 5 * 60 * 1000;

/** One fade for the panel content that comes in. Reduced motion swaps instantly. */
function fadeIn(element) {
  if (!element) return;
  element.classList.remove("is-entering");
  if (reducedMotion()) return;
  void element.offsetWidth;
  element.classList.add("is-entering");
}
document.addEventListener("animationend", (event) => {
  if (event.animationName === "panel-fade") event.target.classList.remove("is-entering");
});

async function loadReviewIndex() {
  try {
    const stored = await trainingArea.get(REVIEW_INDEX_KEY);
    const index = stored?.[REVIEW_INDEX_KEY];
    games.reviewIndex = index && typeof index === "object" ? index : {};
  } catch {
    games.reviewIndex = {};
  }
}

/** Remember a finished review's accuracies and flagged moves, so the games list can show them. */
async function recordReviewIndex(runId, depth) {
  if (state.gameMeta?.example) return;
  try {
    const index = await saveReviewIndex({
      area: trainingArea, gameId: state.gameMeta?.gameId, positions: state.positions, moveReviews: state.moveReviews, depth,
      isStale: () => runId !== state.analysisRunId,
    });
    if (index) showReviewIndex(index);
  } catch {
    // The list simply shows the game as unreviewed.
  }
}

function showReviewIndex(index) {
  games.reviewIndex = index;
  if (games.open && games.status === "ok") renderGamesBody();
}

function setStripsExpanded() {
  for (const button of document.querySelectorAll(".player-strip .player-id.is-link")) {
    button.setAttribute("aria-expanded", String(games.open && games.username === button.dataset.username && games.site === button.dataset.site));
  }
}

function toggleGamesPanel(handle, site, opener) {
  if (games.open && games.username === handle && games.site === site) {
    closeGamesPanel();
    return;
  }
  openGamesPanel(handle, { site, label: opener?.dataset.label || handle, opener });
}

function openGamesPanel(handle, { site = DEFAULT_SITE, label = handle, opener = null, restore = null } = {}) {
  const switching = games.username !== handle || games.site !== site;
  startPanel.close();
  if (!games.open) {
    games.returnTab = state.activeTab;
    games.returnPly = state.currentPly;
    games.returnPositions = state.positions;
  }
  if (opener) games.opener = opener;
  games.open = true;
  if (switching) {
    games.requestId++;
    Object.assign(games, { site, username: handle, label, status: "idle", rows: [], error: null, filter: "all", lastIndex: -1, loadedAt: 0 });
  }
  if (restore) {
    games.filter = restore.filter;
    games.lastIndex = restore.index;
  }
  stopAutoplay();
  hideLinePreview();
  dom.inspector.classList.add("is-games");
  dom.gamesPanel.classList.remove("hidden");
  dom.gamesBackBar.classList.add("hidden");
  fadeIn(dom.gamesPanel);
  dom.gamesHandle.textContent = games.label;
  dom.gamesTitle.title = `Games by ${games.label}`;
  fillAvatar(dom.gamesAvatar, handle, games.label, site);
  renderGamesClaim();
  setStripsExpanded();
  if (!wideQuery.matches) dom.inspector.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });

  const fresh = games.status === "ok" && Date.now() - games.loadedAt < GAMES_FRESH_MS;
  if (fresh) {
    renderGamesBody();
    if (restore) dom.gamesBody.scrollTop = restore.scrollTop;
    focusGamesTarget({ preventScroll: Boolean(restore) });
  } else if (games.status !== "loading") {
    loadGames();
  } else {
    renderGamesBody();
    dom.gamesTitle.focus({ preventScroll: true });
  }
}

function closeGamesPanel({ focusStrip = true, restore = true } = {}) {
  if (!games.open) return;
  games.open = false;
  dom.gamesPanel.classList.add("hidden");
  dom.gamesPanel.classList.remove("is-entering");
  dom.inspector.classList.remove("is-games");
  // Closing the list ends the round trip: the game stays, and the strip opens the list again.
  state.gamesReturn = null;
  dom.gamesBackBar.classList.add("hidden");
  if (restore && state.positions === games.returnPositions) {
    const tab = availableTab(games.returnTab);
    if (state.activeTab !== tab) switchTab(tab);
    if (state.positions.length && state.currentPly !== games.returnPly && !state.exploring) goToPly(games.returnPly, false);
  }
  fadeIn(document.querySelector(`#inspector > .tab-panel:not(.hidden)`));
  setStripsExpanded();
  // Before any game the start panel is what the side column holds.
  if (restore && !state.positions.length) {
    openStart();
    return;
  }
  if (focusStrip) {
    const target = stripButtonFor(games.username) ?? (games.opener?.isConnected ? games.opener : null);
    target?.focus({ preventScroll: true });
  }
}

async function loadGames() {
  const id = ++games.requestId;
  const handle = games.username;
  games.status = "loading";
  games.error = null;
  renderGamesBody();
  if (games.open) dom.gamesTitle.focus({ preventScroll: true });
  const indexReady = loadReviewIndex();
  try {
    const result = await siteClients[games.site].recentGames(handle, { isCancelled: () => id !== games.requestId });
    if (id !== games.requestId) return;
    games.status = result.status === "ok" ? "ok" : "unavailable";
    games.rows = result.games;
    games.loadedAt = Date.now();
  } catch (error) {
    if (id !== games.requestId) return;
    games.status = "error";
    games.error = error;
  }
  await indexReady;
  if (id !== games.requestId) return;
  renderGamesBody();
  // Focus moves from the heading to the list only if the reader hasn't moved it meanwhile.
  if (games.open && document.activeElement === dom.gamesTitle) focusGamesTarget();
}

function filteredRows() {
  return games.filter === "all" ? games.rows : games.rows.filter((row) => row.timeClass === games.filter);
}

function gameRowDate(endTime) {
  const date = new Date(endTime * 1000);
  const options = { day: "numeric", month: "short" };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return date.toLocaleDateString(undefined, options);
}

function gameRowElement(row, index, focusIndex) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "game-row";
  button.dataset.index = String(index);
  button.dataset.id = row.id;
  button.tabIndex = index === focusIndex ? 0 : -1;
  const isCurrent = String(state.gameMeta?.gameId ?? "") === row.id;
  button.classList.toggle("is-current", isCurrent);
  if (isCurrent) button.setAttribute("aria-current", "true");
  button.classList.toggle("is-visited", index === games.lastIndex);

  const main = document.createElement("span");
  main.className = "game-row-main";
  const opponent = document.createElement("span");
  opponent.className = "game-opponent";
  const vs = document.createElement("span");
  vs.className = "game-vs";
  vs.textContent = "vs";
  const handle = document.createElement("span");
  handle.className = "game-opponent-name";
  handle.textContent = row.opponent.username;
  opponent.append(vs, handle);
  if (row.opponent.rating) {
    const rating = document.createElement("span");
    rating.className = "game-rating";
    rating.textContent = String(row.opponent.rating);
    opponent.append(rating);
  }
  const result = document.createElement("span");
  result.className = `game-result is-${row.outcome ?? "draw"}`;
  result.textContent = row.resultText;
  main.append(opponent, result);

  const reviewed = games.reviewIndex[row.id];
  const accuracy = reviewed?.accuracy?.[row.color];
  const meta = document.createElement("span");
  meta.className = "game-row-meta";
  const metaParts = [gameRowDate(row.endTime), row.timeText];
  if (!row.rated) metaParts.push("Casual");
  if (Number.isFinite(accuracy)) metaParts.push(`Accuracy ${accuracy.toFixed(1)}`);
  meta.textContent = metaParts.filter(Boolean).join(" · ");
  button.append(main, meta);

  const side = row.color === "w" ? "White" : "Black";
  let label = `${row.resultText} against ${row.opponent.username}${row.opponent.rating ? ` (${row.opponent.rating})` : ""}, as ${side}. ${metaParts.filter(Boolean).join(", ")}.`;
  if (reviewed) {
    const flag = document.createElement("span");
    flag.className = "game-row-flag";
    const flagged = reviewed.flagged?.[row.color];
    if (flagged) {
      // The grade's colour goes on its glyph; the text stays in a readable neutral.
      const grade = REVIEW_CLASSIFICATIONS[flagged.grade];
      if (grade) {
        const glyph = document.createElement("span");
        glyph.className = `grade-mark grade-tone-${gradeTone(grade.key)}`;
        glyph.style.setProperty("--grade-color", grade.color);
        glyph.setAttribute("aria-hidden", "true");
        glyph.appendChild(gradeIcon(grade.key, "", { small: true }));
        flag.append(glyph);
      }
      flag.append(flaggedMoveText(flagged));
      label += ` Opens at ${flaggedMoveText(flagged).replace(" · ", ", ")}.`;
    } else {
      flag.classList.add("is-clean");
      flag.textContent = "No mistakes, misses or blunders";
    }
    button.append(flag);
  }
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => openGameFromRow(row, index));
  item.append(button);
  return item;
}

function gamesState({ title, text, action = null, actionLabel = "", tone = "" }) {
  const box = document.createElement("div");
  box.className = `games-state${tone ? ` is-${tone}` : ""}`;
  const heading = document.createElement("p");
  heading.className = "games-state-title";
  heading.textContent = title;
  const body = document.createElement("p");
  body.className = "games-state-text";
  body.textContent = text;
  box.append(heading, body);
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-secondary btn-sm";
    button.textContent = actionLabel;
    button.addEventListener("click", action);
    box.append(button);
  }
  return box;
}

function errorCopy(error, site) {
  const { label } = SITES[site];
  const kind = error instanceof ChessComError || error instanceof LichessError ? error.kind : "http";
  if (kind === "network") return { title: `Couldn't reach ${label}`, text: "Check your connection, then try again." };
  if (kind === "rate-limited") return { title: `${label} is busy`, text: "It asked ChessBot to slow down. Wait a minute, then try again." };
  return { title: "Couldn't load these games", text: error?.message || `${label} sent an unexpected answer.` };
}

function renderGamesBody() {
  const focusedIndex = Number(dom.gamesBody.querySelector(".game-row:focus")?.dataset.index ?? NaN);
  const scrollTop = dom.gamesBody.scrollTop;
  const rows = filteredRows();
  const showFilter = games.status === "ok" && games.rows.length > 0;
  dom.gamesFilter.classList.toggle("hidden", !showFilter);
  for (const button of dom.gamesFilter.querySelectorAll("[data-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === games.filter));
    if (button.dataset.filter === "classical") button.classList.toggle("hidden", games.site !== "lichess");
  }
  dom.gamesBody.setAttribute("aria-busy", String(games.status === "loading"));

  let content;
  if (games.status === "loading" || games.status === "idle") {
    dom.gamesSummary.textContent = `Recent public games from ${SITES[games.site].label}`;
    content = document.createElement("div");
    content.className = "games-loading";
    const list = document.createElement("ul");
    list.className = "games-list";
    list.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      const item = document.createElement("li");
      item.className = "game-row-skeleton";
      item.innerHTML = '<span class="skeleton-line is-wide"></span><span class="skeleton-line"></span>';
      list.append(item);
    }
    const note = document.createElement("p");
    note.className = "games-state-text";
    note.textContent = "Loading games…";
    content.append(note, list);
  } else if (games.status === "error") {
    dom.gamesSummary.textContent = "";
    content = gamesState({ ...errorCopy(games.error, games.site), action: () => loadGames(), actionLabel: "Try again", tone: "error" });
  } else if (games.status === "unavailable") {
    dom.gamesSummary.textContent = "";
    // A name typed for the wrong site is the likeliest reason, so the other one is a click away.
    const other = games.site === "lichess" ? "chesscom" : "lichess";
    const handle = SITES[other].normalizeName(games.label);
    content = gamesState({
      title: "No public games found",
      text: `${SITES[games.site].label} has no public games for ${games.label}.`,
      action: handle ? () => openGamesPanel(handle, { site: other, label: games.label }) : null,
      actionLabel: `Try ${SITES[other].label}`,
    });
  } else if (!games.rows.length) {
    dom.gamesSummary.textContent = "";
    content = gamesState({ title: "No public standard games yet", text: `Finished standard games by ${games.label} will appear here.` });
  } else if (!rows.length) {
    dom.gamesSummary.textContent = `${games.rows.length} recent ${games.rows.length === 1 ? "game" : "games"}`;
    const label = dom.gamesFilter.querySelector(`[data-filter="${games.filter}"]`)?.textContent.toLowerCase() ?? games.filter;
    content = gamesState({
      title: `No ${label} games in these ${games.rows.length}`,
      text: "The list holds the latest standard games of every time control.",
      action: () => setGamesFilter("all", { focusList: true }),
      actionLabel: "Clear filter",
    });
  } else {
    const counts = tally(rows);
    const reviewed = rows.filter((row) => games.reviewIndex[row.id]).length;
    const parts = [`${rows.length} ${rows.length === 1 ? "game" : "games"}`, `${counts.win} W · ${counts.draw} D · ${counts.loss} L`];
    if (reviewed) parts.push(`${reviewed} reviewed`);
    dom.gamesSummary.textContent = parts.join(" · ");
    content = document.createElement("ul");
    content.className = "games-list";
    content.setAttribute("aria-label", `Games by ${games.label}`);
    const focusIndex = Number.isFinite(focusedIndex) ? focusedIndex : Math.max(0, Math.min(rows.length - 1, games.lastIndex));
    rows.forEach((row, index) => content.append(gameRowElement(row, index, focusIndex)));
  }
  dom.gamesBody.replaceChildren(content);
  dom.gamesBody.scrollTop = scrollTop;
  if (Number.isFinite(focusedIndex)) dom.gamesBody.querySelector(`.game-row[data-index="${focusedIndex}"]`)?.focus({ preventScroll: true });
  batchUi.sync();
}

/** The last visited row, else the first row, else the panel heading. */
function focusGamesTarget({ preventScroll = false } = {}) {
  if (batchUi.focusSummary()) return;
  const rows = [...dom.gamesBody.querySelectorAll(".game-row")];
  const target = rows[games.lastIndex] ?? rows[0] ?? dom.gamesBody.querySelector(".games-state button") ?? dom.gamesTitle;
  focusGameRow(target, { preventScroll });
}

function focusGameRow(target, { preventScroll = false } = {}) {
  if (!target) return;
  if (target.classList.contains("game-row")) {
    for (const row of dom.gamesBody.querySelectorAll(".game-row")) row.tabIndex = row === target ? 0 : -1;
  }
  target.focus({ preventScroll });
}

function setGamesFilter(filter, { focusList = false } = {}) {
  // Lichess has a time control Chess.com doesn't, so the buttons decide.
  const offered = [...dom.gamesFilter.querySelectorAll("[data-filter]:not(.hidden)")].some((button) => button.dataset.filter === filter);
  games.filter = offered ? filter : "all";
  games.lastIndex = -1;
  renderGamesBody();
  dom.gamesBody.scrollTop = 0;
  if (focusList) focusGamesTarget();
}

/** `ply` opens the game at that move; without it, at the move the list flags. */
function openGameFromRow(row, index, ply = null) {
  const scrollTop = dom.gamesBody.scrollTop;
  const result = loadGameFromPayload({
    ...row.payload,
    playedColor: row.color,
    viewColor: row.color,
    // A saved name can change in Settings, so it is never kept with the game.
    accountUsername: signedInAs(games.site),
    source: "games-list",
  });
  if (!result.ok) {
    dom.gamesSummary.textContent = `Couldn't open that game. ${result.error}`;
    return result;
  }
  games.lastIndex = index;
  closeGamesPanel({ focusStrip: false, restore: false });
  state.gamesReturn = { site: games.site, username: games.username, label: games.label, filter: games.filter, scrollTop, index };
  dom.gamesBackLabel.textContent = `Games by ${games.label}`;
  dom.gamesBackBar.classList.remove("hidden");
  const flagged = games.reviewIndex[row.id]?.flagged?.[row.color];
  const chosen = Boolean(state.positions[ply]?.move);
  if (chosen) goToPly(ply, false);
  else if (flagged && state.positions[flagged.ply]?.move?.san === flagged.san) goToPly(flagged.ply, false);
  rememberOpened(state.gameMeta);
  runFullAnalysis({ keepPly: chosen });
  dom.gamesBackBtn.focus({ preventScroll: true });
  return result;
}

/** From a game opened in the list, back to the same row with the filter and scroll kept. */
function backToGames() {
  const back = state.gamesReturn;
  if (!back) return;
  openGamesPanel(back.username, { site: back.site, label: back.label, restore: back });
}

dom.gamesCloseBtn.addEventListener("click", () => closeGamesPanel());
dom.gamesBackBtn.addEventListener("click", backToGames);
dom.gamesFilter.addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (button) setGamesFilter(button.dataset.filter);
});
// Up and Down move between rows without touching the board; Enter (the row is a button) opens the game.
dom.gamesBody.addEventListener("keydown", (event) => {
  const row = event.target.closest?.(".game-row");
  if (!row) return;
  const rows = [...dom.gamesBody.querySelectorAll(".game-row")];
  const index = rows.indexOf(row);
  const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  focusGameRow(rows[Math.max(0, Math.min(rows.length - 1, next))]);
});
/** "Is this you?" beside a list the reader opened, until they have a saved name on that site. */
function renderGamesClaim() {
  dom.gamesClaim.classList.toggle("hidden", Boolean(state.accounts[games.site]) || Boolean(knownAccount(games.site)));
}

dom.gamesClaimBtn.addEventListener("click", () => {
  saveAccount(games.site, games.label);
  dom.gamesTitle.focus({ preventScroll: true });
});

// ── Reviewing many games from the open list ────────────────────────────────────────────────────────
const batch = createBatchReview({
  area: trainingArea,
  reviewCache,
  engineId: STOCKFISH.id,
  // One engine fewer than a review uses: that core stays free for the game on the board.
  createPool: () => new EnginePool(() => new StockfishEngine(stockfish),
    Math.max(1, enginePoolSize({ cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory }) - 1)),
  onChange: (snapshot) => batchUi.update(snapshot),
  onIndex: showReviewIndex,
});

/** The reader's own accounts. A list by one of them is saved for practice; anyone else's isn't. */
const myAccounts = () => Object.keys(SITES).flatMap((site) => [state.accounts[site], knownAccount(site)]
  .filter(Boolean).map((name) => ({ site, name })));

const batchUi = createBatchUi({
  batch,
  dom: { gamesPanel: dom.gamesPanel, gamesBody: dom.gamesBody, panel: document.getElementById("batchPanel"),
    bar: document.getElementById("batchBar"), status: document.getElementById("batchStatus") },
  getList: () => {
    const player = { site: games.site, name: games.username, label: games.label };
    const accounts = myAccounts();
    return {
      open: games.open, ready: games.status === "ok", player, rows: games.rows, own: isOwnList(player, accounts),
      hasAccount: accounts.some(({ site, name }) => site === player.site && name),
    };
  },
  openGame: (item, ply) => {
    const result = openGameFromRow(item, filteredRows().findIndex((row) => row.id === item.id), ply);
    return result.ok ? "" : `Couldn't open that game. ${result.error}`;
  },
  openList: (player) => openGamesPanel(player.name, { label: player.label, site: player.site }),
  openSettings: () => {
    openSettingsDrawer();
    accountInputs[games.site].focus();
  },
  focusList: () => focusGamesTarget(),
});

/** Practice links here with ?batch=10: open the reader's own games with the form ready. False without an account. */
function openOwnGamesForBatch(count) {
  const site = Object.keys(SITES).find((id) => knownAccount(id));
  if (!site) {
    showTrainingNotice("Enter your username below to open your recent games, then review several at once.");
    return false;
  }
  const me = knownAccount(site);
  dom.gameMetaSubtitle.textContent = "Choose which games to review";
  batchUi.requestForm(count);
  openGamesPanel(SITES[site].normalizeName(me), { site, label: me });
  return true;
}

/** Before any game the inspector holds the start panel; the scores and charts arrive with a game. */
function renderReviewEmpty() {
  const empty = !state.positions.length;
  dom.inspector.classList.toggle("no-game", empty);
  // Nothing to re-analyze before a game.
  if (!state.isAnalyzing) dom.reanalyzeBtn.disabled = empty;
}

function showTrainingNotice(text) {
  dom.trainingNotice.textContent = text;
  dom.trainingNotice.classList.remove("hidden");
}

/** Show how many practice puzzles are due on the header's Practice link. */
async function refreshPracticeBadge() {
  try {
    const data = await loadTraining(trainingArea);
    const due = dueCount([...data.puzzles.values()], localDate());
    dom.practiceDueBadge.textContent = String(due);
    dom.practiceDueBadge.classList.toggle("hidden", due === 0);
  } catch {
    dom.practiceDueBadge.classList.add("hidden");
  }
}

/** Save the finished review's summary and the user's mistakes as practice puzzles. */
async function recordReviewedGame(runId, depth) {
  dom.trainingNotice.classList.add("hidden");
  const meta = state.gameMeta;
  if (!meta?.pgn) return;
  if (meta.example) return;
  const names = accountNames(meta);
  const playedColor = confirmedSide(meta, names);
  if (!playedColor) {
    const site = siteOfGame(meta.gameId);
    if (site) {
      showTrainingNotice([meta.accountUsername, ...names].some((name) => typeof name === "string" && name.trim())
        ? "Not saved for practice: you aren't a player in this game."
        : `Not saved for practice: ChessBot doesn't know which side is yours. Add your ${SITES[site].label} username in Settings.`);
    }
    return;
  }
  const isStale = () => runId !== state.analysisRunId;
  try {
    const outcome = await savePracticeReview({
      area: trainingArea, review: state, meta, headers: state.gameHeaders ?? {}, playedColor, depth, isStale,
      onSummary: (summaries) => renderPersonalPerformance(comparePersonalPerformance(summaries)),
    });
    if (outcome === "saved" && !isStale()) await refreshPracticeBadge();
  } catch (error) {
    console.warn("ChessBot: practice save failed", error);
    if (runId !== state.analysisRunId) return;
    showTrainingNotice(practiceSaveNotice(error));
  }
}

/** The progress bar's fill, as a transform so it never animates layout. */
function setProgress(percent) {
  dom.progressFill.style.transform = `scaleX(${(Math.max(0, Math.min(100, percent)) / 100).toFixed(3)})`;
}

/** The key a review is cached under: the same identity Practice uses for the game. */
function currentGameKey() {
  const { initialFen, history } = state.positions.at(-1).searchOptions;
  return gameKeyFor({ gameId: state.gameMeta?.gameId, headers: state.gameHeaders, initialFen, history });
}

/** Work out one move's grade, reasons and lines from Stockfish's results. */
function rescoreMove(ply) {
  const review = scoreMove(state, ply, { provisional: state.pendingPlies.has(ply) });
  if (!review) return;
  state.moveReviews[ply] = review;
  state.coachCache.delete(ply);
}

/** Fill the page from a stored review. Everything but Stockfish's own results is worked out again. */
function restoreReview(snapshot) {
  state.comparisons = snapshot.comparisons;
  state.initialRoots = snapshot.initialRoots;
  state.evals = snapshot.evals;
  for (let ply = 1; ply < state.positions.length; ply++) rescoreMove(ply);
}

/**
 * Review the loaded game, from the cache when it has this game at this depth or deeper. `fresh` always searches, and
 * `snapshot` is a finished review to show as it is, made by `engineName`. With `keepPly` the review stays on the move
 * the board already shows.
 */
async function runFullAnalysis({ fresh = false, snapshot = null, engineName = ENGINE_NAME, keepPly = false } = {}) {
  if (!state.positions.length || state.isAnalyzing) return;

  const runId = ++state.analysisRunId;
  state.isAnalyzing = true;
  state.engineError = "";
  // A reader who came to a certain move (a Practice link, or Re-analyze halfway through) stays on it. The games list only
  // guesses at one.
  state.readerActed = state.currentPly > 0 && (state.readerActed || keepPly || !state.gamesReturn);
  resetWalk();
  webEdition.reviewStarted();
  dom.retryAnalysisBtn.classList.add("hidden");
  updateExportButtons();
  const depth = Number(dom.depthSelect.value) || 16;
  state.reviewDepth = depth;
  state.reviewEngine = snapshot ? engineName : ENGINE_NAME;
  renderDepthMenu();

  cancelDeepCheck();
  state.deepChecks.clear();
  clearPerformanceContext();
  dom.progressBarWrap.classList.add("hidden");
  dom.reportErrorLink.classList.add("hidden");
  dom.reanalyzeBtn.disabled = true;
  state.evals.fill(null);
  state.moveReviews.fill(null);
  state.coachCache.clear();
  state.coachRequests.invalidate();
  state.humanForecasts.clear();
  state.humanForecastTried.clear();
  switchTab("review");
  resetDrillProgress();
  updateScoreboard();
  renderKeyMoments();
  renderMoveList();
  updateDrillBadgeCount();
  goToPly(state.currentPly, false);

  state.comparisons = new Array(state.positions.length).fill(null);
  state.initialRoots = new Array(state.positions.length).fill(null);
  state.pendingPlies.clear();

  const stale = () => runId !== state.analysisRunId;
  const decisions = state.positions.length - 1;
  let pool = null;
  let quickDone = 0;
  let deepTotal = 0;
  // Stockfish's download, while this review waits for it.
  const startedAt = performance.now();
  let download = null;
  let stopFollowing = () => {};
  let renderQueued = false;
  const touched = new Set();
  const showProgress = () => {
    const size = pool?.size ?? 1;
    dom.progressLabel.title = `Stockfish 19 at depth ${depth}, ${size} ${size === 1 ? "engine" : "engines"}`;
    if (quickDone === 0) {
      const text = engineLoadingLabel({ name: ENGINE_NAME, engines: size, download, waitedMs: performance.now() - startedAt });
      if (dom.progressLabel.textContent !== text) dom.progressLabel.textContent = text;
    } else if (quickDone < decisions) {
      dom.progressLabel.textContent = `Grading moves · ${quickDone} of ${decisions}`;
      setProgress(quickDone / Math.max(1, decisions) * 50);
    } else {
      const checked = deepTotal - state.pendingPlies.size;
      dom.progressLabel.textContent = `Every move is graded. Checking close calls · ${checked} of ${deepTotal}`;
      setProgress(50 + checked / Math.max(1, deepTotal) * 50);
    }
  };
  // Results arrive out of order from several engines; draw them at most every 100 ms.
  // A timer, unlike an animation frame, keeps the progress current in a background tab.
  const queueRender = (...plies) => {
    for (const ply of plies) touched.add(ply);
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => {
      renderQueued = false;
      if (stale()) return;
      // The finished review sets its own label.
      if (state.isAnalyzing) showProgress();
      updateScoreboard();
      renderEvalGraph();
      moveListSync.update(state.positions, touched);
      renderKeyMoments();
      if (state.graded) updateDrillBadgeCount();
      refreshOpenDrill();
      if (state.recap) renderRecap();
      const current = state.currentPly;
      // The open explanation shows this move's grade and the line from the position before it.
      if (touched.has(current) || touched.has(current - 1)) renderMoveExpansion(current);
      if (touched.has(current) || touched.has(current + 1)) refreshSelectedMove();
      // The opening card says whether its answer can still change, which depends on every check, not only this move's.
      else if (state.lead.open) renderCheckingLabel();
      touched.clear();
    }, 100);
  };
  const setComparison = (ply, comparison) => {
    state.comparisons[ply] = comparison;
    state.evals[ply - 1] = comparison.root;
    rescoreMove(ply);
    rescoreMove(ply + 1);
    queueRender(ply - 1, ply, ply + 1);
  };

  // The depth the finished review was searched at: a cached review can be deeper than asked for.
  let reviewDepth = depth;
  state.reviewDepth = depth;
  // Queued games give way while this one needs the engines, and go on once it is saved: then a queue that holds this
  // game finds it done instead of reviewing it again.
  let resumeBatch = () => {};
  const saves = [];
  const searchGame = async () => {
    resumeBatch = batch.hold();
    dom.progressBarWrap.classList.remove("hidden");
    setProgress(0);
    dom.progressLabel.textContent = `Loading ${ENGINE_NAME}…`;
    announceReview("Reviewing the game.");
    const size = enginePoolSize({ cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory });
    pool = enginePool = new EnginePool(() => new StockfishEngine(stockfish), size, engine);
    showProgress();
    stopFollowing = stockfish.onProgress((progress) => {
      download = progress;
      if (quickDone === 0 && !stale()) showProgress();
    });

    await runReview({
      positions: state.positions,
      depth,
      pool,
      isCancelled: stale,
      checkFirst: (ply) => checkPriority(invitationEntry(ply), knownSide()),
      onRoot: (index, root) => {
        state.initialRoots[index] = root;
        // A move's comparison replaces the position's evaluation; the final position keeps its own search.
        if (!state.comparisons[index + 1]) state.evals[index] = root;
        queueRender(index);
      },
      onQuick: (ply, quick) => {
        quickDone++;
        if (quick.needsRefinement) {
          deepTotal++;
          state.pendingPlies.add(ply);
        }
        setComparison(ply, quick.comparison);
        if (quickDone === decisions) openWhenGraded();
      },
      onFinal: (ply, comparison) => {
        if (!state.pendingPlies.delete(ply)) return;
        setComparison(ply, comparison);
        settleLead();
      },
    });
    if (stale()) return;

    pool.close();
    if (enginePool === pool) enginePool = null;
    setProgress(100);
    dom.progressLabel.textContent = "Review complete";
    setTimeout(() => {
      if (runId === state.analysisRunId) {
        dom.progressBarWrap.classList.add("hidden");
      }
    }, 1200);
  };

  try {
    engine ??= new StockfishEngine(stockfish);
    const gameKey = await currentGameKey();
    const cached = snapshot ?? (fresh ? null : await reviewCache.get(gameKey, { positions: state.positions, depth, engine: STOCKFISH.id }));
    if (stale()) return;
    if (cached) {
      restoreReview(cached);
      reviewDepth = cached.depth;
      state.reviewDepth = reviewDepth;
      renderDepthMenu();
      // Nothing was searched, so start the engine now for the threat view, variations and drills.
      engine.init().then(() => {
        if (!stale() && state.currentPly > 0) requestHumanForecast(state.currentPly);
      }, () => {});
    } else {
      await searchGame();
      if (stale()) return;
      saves.push(reviewCache.put(gameKey, snapshotReview({
        positions: state.positions, comparisons: state.comparisons, initialRoots: state.initialRoots, evals: state.evals,
        depth, engine: STOCKFISH.id,
      })));
    }
    state.isAnalyzing = false;

    updateScoreboard();
    renderPeerPerformance(reviewDepth);
    renderEvalGraph();
    renderMoveList();
    updateDrillBadgeCount();
    // A restored review has every grade at once, and nothing left to check.
    if (!state.graded) openWhenGraded();
    else followInvitation();
    renderKeyMoments();
    refreshSelectedMove();
    if (!cached) announceReview(`Review complete.${state.lead.offer ? ` ${invitationText()}` : ""}`);
    // One after the other: the practice save may prune to make room, and the index write must not take that room.
    saves.push(recordReviewedGame(runId, reviewDepth).then(() => recordReviewIndex(runId, reviewDepth)).then(refreshSavedPuzzles));
    // The example comes from the full engine, so the line about the smaller one would be wrong there.
    if (state.reviewEngine === ENGINE_NAME) webEdition.reviewFinished();
  } catch (err) {
    if (runId !== state.analysisRunId) return;
    pool?.abort();
    if (enginePool === pool) enginePool = null;
    dom.progressLabel.textContent = `Stockfish stopped: ${err.message}`;
    dom.reportErrorLink.href = reportUrl(err.message, pool?.size);
    dom.reportErrorLink.classList.remove("hidden");
    announceReview(`The review stopped. ${err.message}`);
    // Recovery sits beside the error: try the review again, or report it.
    state.engineError = err.message || "Stockfish stopped.";
    dom.retryAnalysisBtn.classList.remove("hidden");
  } finally {
    Promise.allSettled(saves).then(() => resumeBatch());
    stopFollowing();
    if (runId === state.analysisRunId) {
      state.isAnalyzing = false;
      dom.reanalyzeBtn.disabled = false;
      updateExportButtons();
      if (state.engineError) {
        updateScoreboard();
        if (state.currentPly === 0 && !state.exploring) renderCoachCard(0);
      }
    }
  }
}

// Stepping faster than a piece can move (held arrow keys, the wheel, scrubbing the chart) settles each position at once.
const RAPID_STEP_MS = 220;
let lastStepAt = 0;
let steppingTimer = null;

function markStep() {
  const now = performance.now();
  const rapid = now - lastStepAt < RAPID_STEP_MS;
  lastStepAt = now;
  document.documentElement.classList.toggle("is-stepping", rapid);
  clearTimeout(steppingTimer);
  if (rapid) steppingTimer = setTimeout(() => document.documentElement.classList.remove("is-stepping"), RAPID_STEP_MS + 40);
  return rapid;
}

/** Show a game move. `lead` is set when the review opens there by itself: the card then heads the move and the reply shows. */
function goToPly(ply, animate = true, withSound = false, { lead = false } = {}) {
  if (!state.positions.length) return;
  if (state.recap) closeRecap();
  animate = animate && !markStep() && !reducedMotion();
  stopBestLineAnimation();
  hideLinePreview();
  const clamped = Math.max(0, Math.min(state.positions.length - 1, ply));
  if (clamped !== state.currentPly) cancelDeepCheck();
  state.currentPly = clamped;
  state.lead.open = lead ? state.invitation : null;
  if (state.lead.offer === clamped) state.lead.offer = null;
  state.coachReplyPly = lead ? clamped : null;
  state.boardEpoch++;
  boardKeys.clear();
  state.drillChecking = false;
  clearWrongTry();

  if (state.exploring) {
    clearVariationState();
    renderVariationBanner();
  }

  const pos = state.positions[clamped];
  if (board) {
    state.answerArrow = null;
    state.lineArrow = null;
    showPosition(pos.fen, animate);
    board.removeMarkers(MARKER_TYPE.circle);
    if (pos.move && !state.drillActive) markPlayedMove(board, pos.move.from, pos.move.to);
    else clearPlayedMove(board);
  }

  if (withSound && pos.move) {
    playSound(pos.move.san.includes("+") ? "check" : pos.move.captured ? "capture" : "move");
  }

  updateCapturedPieces(pos.fen);
  renderClocks();
  updateEvalBar(clamped);
  updateArrowsForPly(clamped);
  updateSquareBadgeOverlay(clamped);
  renderCoachCard(clamped);
  renderOpeningStudy();
  updateGuidedCta(clamped);
  markMoment(clamped);
  highlightActiveMoveInList(clamped);
  renderTake();
  announceMove(clamped);
  renderEvalGraph();
}

/** Redraw what the page says about the selected move from the grades so far. The board's position never changes here. */
function refreshSelectedMove() {
  const ply = state.currentPly;
  // A variation or a retry on the board keeps its own evaluation and arrows.
  if (!state.exploring && !state.drillActive) {
    updateEvalBar(ply);
    updateArrowsForPly(ply);
  }
  updateSquareBadgeOverlay(ply);
  renderCoachCard(ply);
  updateGuidedCta(ply);
  if (state.recap) renderRecap();
}

/** The footer: one step either way, how far along the walk the reader is, and the walk's next stop. */
function updateGuidedCta(ply) {
  const lastPly = state.positions.length - 1;
  dom.guidedPrevBtn.disabled = ply <= 0 && !state.recap;
  dom.guidedNextBtn.disabled = state.recap || ply >= lastPly;
  const button = walkButton({ moments: state.moments, ply, graded: state.graded, recap: state.recap });
  dom.guidedMomentBtn.textContent = button.label;
  dom.guidedMomentBtn.disabled = Boolean(button.disabled);
  dom.guidedMomentBtn.dataset.kind = button.kind;
  dom.guidedMomentBtn.title = button.kind === "start" ? "" : `${button.label} (N)`;
  dom.walkProgress.textContent = walkProgress(state.moments, state.recap ? lastPly : ply);
  dom.walkLabel.textContent = state.moments.length ? "Key moments" : state.graded ? "No key moments in this game" : "";
  renderLeadOffer();
}

dom.guidedPrevBtn.addEventListener("click", () => {
  stopAutoplay();
  if (state.recap) closeRecap({ redraw: true });
  else if (state.exploring) exitVariation();
  else goToPly(state.currentPly - 1, true, true);
});

/** One move forward. At the last move this does nothing: the recap and the retries are the reader's own choice. */
function stepForward() {
  stopAutoplay();
  if (state.recap || state.currentPly >= state.positions.length - 1) return;
  goToPly(state.currentPly + 1, true, true);
}
dom.guidedNextBtn.addEventListener("click", stepForward);

dom.guidedMomentBtn.addEventListener("click", () => {
  const { kind } = dom.guidedMomentBtn.dataset;
  if (kind === "moment") goToMoment(nextMoment(state.moments, state.currentPly)?.ply);
  else if (kind === "recap") openRecap();
  // The same button opened the recap: the second half of a double-click must not leave it again.
  else if (kind === "start" && performance.now() - recapOpenedAt > 500) goToMoment(1);
});

/** Go to a move the reader chose away from the board, and make sure both the board and its card can be seen. */
function goToMoment(ply) {
  if (!ply) return;
  const pressed = document.activeElement;
  stopAutoplay();
  if (state.drillActive) switchTab("review");
  goToPly(ply, true, true);
  revealReview();
  keepKeyboardPlace(pressed);
}

const canHoldFocus = (element) => Boolean(element) && element !== document.body && element.isConnected && element.offsetParent !== null;

/** `pressed` may have gone with its panel. Someone on the keyboard then goes on from the move card. */
function keepKeyboardPlace(pressed) {
  if (lastInput !== "key" || !pressed || pressed === document.body) return;
  if (canHoldFocus(pressed) || canHoldFocus(document.activeElement)) return;
  dom.moveHeadline.focus({ preventScroll: true });
}

function revealReview() {
  const behavior = reducedMotion() ? "auto" : "smooth";
  dom.panelReview.querySelector(".inspector-scroll").scrollTo({ top: 0, behavior });
  // Stacked layouts scroll the page instead: a board scrolled away has to come back.
  const top = dom.boardThemeWrap.getBoundingClientRect().top;
  if (top < 0) window.scrollBy({ top: top - 60, behavior });
}

function updateEvalBarFromData(evalData) {
  // The rail, chart, grades, and accuracy share the Lichess win-probability curve. The title keeps
  // Stockfish's WDL estimate, which is a different calibration.
  const scale = evalScale(evalData);
  dom.evalBar.classList.toggle("flipped", state.orientation === "b");
  dom.evalBar.classList.toggle("is-unknown", !scale.known);
  dom.evalFillWhite.style.transform = `scaleY(${(scale.whitePct / 100).toFixed(4)})`;
  dom.evalScoreLabel.textContent = scale.label;
  dom.evalBar.setAttribute("aria-label", `Evaluation: ${scale.description}`);
  const wdl = evalData?.wdl;
  dom.evalBar.title = wdl
    ? `White · win ${wdl.win / 10}% · draw ${wdl.draw / 10}% · loss ${wdl.loss / 10}%`
    : scale.known ? "White's expected score on the Lichess curve" : "Not evaluated yet";
}

function updateEvalBar(ply) {
  updateEvalBarFromData(state.evals[ply]);
}

/**
 * The game position carries no engine arrows of its own. "Show reply" puts one arrow on it: the opponent's
 * verified answer to the played move. A drill shows nothing until it is solved.
 */
function updateArrowsForPly(ply) {
  // A variation draws its own arrows; the game move's arrows return when it ends.
  if (!board || state.exploring) return;
  state.lineArrow = null;
  state.answerArrow = null;
  const review = state.moveReviews[ply];
  const reply = review?.coachReply;
  if (ply > 0 && reply && state.coachReplyPly === ply && !(state.drillActive && !state.drillSolved)) {
    state.answerArrow = { key: shapeKey(state.positions[ply].fen), from: reply.from, to: reply.to, kind: "reply" };
  }
  renderShapeLayer();
}

function renderCoachReply(ply) {
  const reply = state.moveReviews[ply]?.coachReply;
  dom.coachReply.classList.toggle("hidden", !reply);
  dom.playReplyBtn.classList.toggle("hidden", !reply);
  if (reply) dom.coachReplyText.textContent = reply.text;
}

function toggleReply() {
  const ply = state.currentPly;
  if (!state.moveReviews[ply]?.coachReply) return;
  stopAutoplay();
  if (state.exploring) exitVariation();
  state.coachReplyPly = state.coachReplyPly === ply ? null : ply;
  updateArrowsForPly(ply);
  renderCoachCard(ply);
}

/** Restore the position before the move and draw Stockfish's choice there, labelled, with a way back. */
function showBetterMove(ply = state.currentPly) {
  const review = state.moveReviews[ply];
  const best = parseUci(review?.bestMoveUci);
  const before = state.positions[ply - 1];
  if (!best || !before || !board) return;
  state.answerShown.add(ply);
  stopAutoplay();
  stopBestLineAnimation();
  state.boardEpoch++;
  state.variationEvalRunId++;
  state.coachReplyPly = null;
  state.exploring = true;
  state.variationBasePly = ply - 1;
  state.variationUci = [];
  state.variationMoves = [];
  const { number, color } = state.positions[ply].move;
  state.variationLabel = `Before ${gameMoveLabel(ply)} · Stockfish plays ${number}${color === "w" ? "." : "..."} ${review.bestSan || `${best.from}-${best.to}`}`;
  state.lineArrow = null;
  clearPlayedMove(board);
  dom.squareBadgeOverlay.classList.add("hidden");
  state.answerArrow = { key: shapeKey(before.fen), from: best.from, to: best.to, kind: "better" };
  showPosition(before.fen, !reducedMotion());
  updateCapturedPieces(before.fen);
  updateEvalBar(ply - 1);
  renderVariationBanner();
  renderCoachCard(ply);
  renderMoveExpansion(ply);
  dom.snapBackBtn.focus({ preventScroll: true });
}

function playReplyLine() {
  const ply = state.currentPly;
  playVariationOnBoard(ply, state.moveReviews[ply]?.coachReply?.line ?? [], ARROW_COACH_REPLY);
}
dom.playReplyBtn.addEventListener("click", playReplyLine);

function cancelDeepCheck() {
  const check = state.deepCheck;
  state.deepCheck = null;
  check?.worker.abort();
}

function renderDeepCheck(ply) {
  const review = state.moveReviews[ply];
  const canCheck = review && !review.forced && !state.isAnalyzing;
  const running = state.deepCheck?.ply === ply;
  const stored = state.deepChecks.get(ply);
  dom.deepCheckBtn.classList.toggle("hidden", !canCheck);
  dom.deepCheckBtn.textContent = running ? "Cancel check" : stored?.line ? "Check again" : "Deep Check";
  dom.deepCheckResult.classList.toggle("hidden", !running && !stored);
  dom.deepCheckStatus.textContent = running ? "Stockfish is checking this decision at a higher depth…" : stored?.status ?? "";
  dom.deepCheckLine.textContent = running ? "" : stored?.line ?? "";
  dom.playDeepLineBtn.classList.toggle("hidden", running || !stored?.pv?.length);
}

async function checkCurrentDecision() {
  const ply = state.currentPly;
  if (state.deepCheck) {
    cancelDeepCheck();
    renderDeepCheck(ply);
    return;
  }
  const review = state.moveReviews[ply];
  if (!review || review.forced || state.isAnalyzing) return;
  const before = state.positions[ply - 1];
  const after = state.positions[ply];
  const previousLoss = state.moveReviews[ply - 1]?.winLoss ?? 0;
  const check = { ply, worker: new StockfishEngine(stockfish) };
  state.deepCheck = check;
  renderDeepCheck(ply);
  try {
    await check.worker.startNewGame();
    const comparison = await deepCheckDecision(check.worker, before, after, review.depth, previousLoss);
    if (state.deepCheck !== check) return;
    if (!comparison) {
      state.deepChecks.set(ply, { status: `The local search budget left the original depth-${review.depth} comparison as the deepest available.` });
      return;
    }
    const deeper = scoreDecision(before, after, comparison, previousLoss);
    const change = review.classification.key === deeper.classification.key ? deeper.classification.label :
      `${review.classification.label} → ${deeper.classification.label}`;
    const evidence = { stable: "Two deeper comparisons agree", single: "One deeper comparison", borderline: "Grade still uncertain" };
    state.deepChecks.set(ply, {
      status: `${depthText(deeper.depth, ENGINE_NAME)} · ${change} · ${deeper.winLoss.toFixed(1)} of 100 in winning chances lost. ${evidence[deeper.searchConfidence]}.`,
      line: pvToSan(before.fen, comparison.root.pv),
      pv: comparison.root.pv.slice(0, 6),
    });
  } catch (error) {
    if (state.deepCheck === check) state.deepChecks.set(ply, { status: `Deep Check could not finish. ${error.message}` });
  } finally {
    if (state.deepCheck === check) {
      cancelDeepCheck();
      renderDeepCheck(ply);
    }
  }
}

dom.deepCheckBtn.addEventListener("click", checkCurrentDecision);
dom.playDeepLineBtn.addEventListener("click", () => {
  playVariationOnBoard(state.currentPly - 1, state.deepChecks.get(state.currentPly)?.pv ?? [], ARROW_BEST);
});
window.addEventListener("pagehide", cancelDeepCheck);

/** "10. Ng5" or "10... Rd8" for a game move. */
function moveTitle(ply) {
  const move = state.positions[ply].move;
  return `${move.number}${move.color === "w" ? "." : "..."} ${move.san}`;
}

/** The local coach's explanation of a reviewed move: a title, text and tag. */
function moveInsight(ply) {
  const review = state.moveReviews[ply];
  const posAfter = state.positions[ply];
  if (review.book) {
    return { title: `${posAfter.move.san} is a book move`, text: review.book.name || "Recorded in the bundled opening book.", tag: review.book.eco };
  }
  const before = state.positions[ply - 1];
  return generateLocalCoachInsight({
    ChessClass: Chess,
    fenEarlier: state.positions[ply - 2]?.fen,
    fenBefore: before.fen,
    fenAfter: posAfter.fen,
    previousMove: before.move,
    phase: before.phase,
    move: posAfter.move,
    you: isPlayerMove(ply),
    evalBefore: state.evals[ply - 1],
    evalAfter: { eval: review.playedEval, bestMove: review.playedPv[1] },
    review,
  });
}

/** Whether the reader is known to have made this move. Without a known side, or for the opponent, text names the side. */
function isPlayerMove(ply) {
  return Boolean(state.gameMeta?.sideKnown) && state.positions[ply].move.color === state.gameMeta.playedColor;
}

/** "your", or the reviewed side's name when nobody knows which side the reader played. */
function playerWord() {
  return state.gameMeta?.sideKnown ? "your" : `${sideName(state.gameMeta?.playedColor)}'s`;
}

/** Whether the better move is still the player's to find. */
function answerHidden(ply) {
  const review = state.moveReviews[ply];
  return Boolean(review) && hidesAnswer({
    key: displayClassification(review).key, moverIsPlayer: isPlayerMove(ply),
    sideKnown: Boolean(state.gameMeta?.sideKnown), shown: state.answerShown.has(ply),
  });
}

/** The explanation's opening, shown on the card, the invitation and in the move list. It never gives away a hidden answer. */
function leadText(ply) {
  if (!answerHidden(ply)) return firstSentence(moveInsight(ply).text);
  const review = state.moveReviews[ply];
  return guardedInsight({
    move: state.positions[ply].move, review, bestEval: state.evals[ply - 1]?.eval, replySan: review.coachReply?.san,
  });
}

/** The player asked for the answer: the full explanation comes back everywhere at once. */
function revealAnswer(ply) {
  state.answerShown.add(ply);
  if (ply !== state.currentPly) return;
  renderCoachCard(ply);
  renderMoveExpansion(ply);
}

// Open details hold Stockfish's lines, so they close at a move still to be retried and open again after it.
let detailsParked = false;
function parkDetails(hidden) {
  if (hidden && dom.analysisDetails.open) {
    dom.analysisDetails.open = false;
    detailsParked = true;
  } else if (!hidden && detailsParked) {
    dom.analysisDetails.open = true;
    detailsParked = false;
  }
}
dom.analysisDetails.querySelector("summary").addEventListener("click", () => {
  if (dom.analysisDetails.open || !answerHidden(state.currentPly)) return;
  // This press opens them, so they must not be opened a second time.
  detailsParked = false;
  revealAnswer(state.currentPly);
});

/** The player's side when it is known, or null for a PGN nobody owns. */
function knownSide() {
  return state.gameMeta?.sideKnown ? state.gameMeta.playedColor : null;
}

/** What the invitation and the key moments weigh about one reviewed move. */
function invitationEntry(ply) {
  const review = state.moveReviews[ply];
  if (!review) return null;
  const { color } = state.positions[ply].move;
  const before = state.evals[ply - 1]?.eval;
  return {
    ply, color, key: displayClassification(review).key, provisional: Boolean(review.provisional), priority: trainingPriority(review),
    before: before ? evalToWinForColor(before, color) : NaN,
    after: review.playedEval ? evalToWinForColor(review.playedEval, color) : NaN,
  };
}

const invitationEntries = () => state.positions.map((_, ply) => (ply ? invitationEntry(ply) : null)).filter(Boolean);

function refreshInvitation() {
  const playedColor = knownSide();
  state.invitation = openingInvitation(invitationEntries(), {
    playedColor, analyzing: !state.graded, won: state.gameMeta?.result === (playedColor === "w" ? "1-0" : "0-1"),
  });
}

/** Forget where the last review opened and how far the reader walked through it. */
function resetWalk() {
  state.graded = false;
  state.invitation = { kind: "pending" };
  state.lead = { shown: null, changed: false, watch: [], fixed: false, open: null, offer: null };
  state.moments = [];
  state.savedPuzzles = null;
  if (state.recap) closeRecap();
}

/** Every move has a grade: open the moment that mattered, while deeper checks settle the leading candidates first. */
function openWhenGraded() {
  state.graded = true;
  const side = knownSide();
  state.lead.watch = invitationEntries().filter((entry) => entry.provisional)
    .sort((a, b) => checkPriority(b, side) - checkPriority(a, side)).slice(0, 3).map((entry) => entry.ply);
  followInvitation();
  announceReview(`Every move has a grade. ${invitationText()}`.trim());
  settleLead();
}

/** Once the leading candidates are settled the answer is as good as final, so the page stops moving by itself. */
function settleLead() {
  if (!state.graded || state.lead.fixed || state.lead.watch.some((ply) => state.pendingPlies.has(ply))) return;
  followInvitation();
  state.lead.fixed = true;
}

/** Open the invitation, offer it quietly, or leave the page as it is. */
function followInvitation() {
  refreshInvitation();
  const { lead, invitation } = state;
  // A puzzle or a line on the board is the reader's, however it got there.
  const readerActed = state.readerActed || state.exploring || state.activeTab === "drills";
  const step = invitationStep({ next: invitation, shown: lead.shown, at: state.currentPly, readerActed, fixed: lead.fixed });
  if (!invitation.ply) {
    // Nothing is worth opening, or a deeper check has just cleared the one move that was.
    // The board stays: the reader may be on that move, and its card becomes an ordinary one.
    Object.assign(lead, { shown: null, offer: null, open: null, changed: false });
    renderKeyMoments();
    refreshSelectedMove();
    return;
  }
  // The answer went back to a move already opened or offered: there is nothing left to offer.
  if (step === "keep") lead.offer = lead.offer === invitation.ply ? lead.offer : null;
  if (step === "offer") lead.offer = invitation.ply;
  if (lead.shown !== invitation.ply) lead.changed = lead.shown !== null;
  lead.shown = invitation.ply;
  if (step === "open") goToPly(invitation.ply, false, false, { lead: true });
  else renderLeadOffer();
}

/** Whether a check that is still running could make another move the turning point. */
function leadMayChange() {
  if (!state.isAnalyzing || !state.graded) return false;
  const side = state.invitation.kind === "error" ? knownSide() : null;
  return [...state.pendingPlies].some((ply) => !side || state.positions[ply].move.color === side);
}

function invitationText() {
  const { invitation, lead } = state;
  return invitation.ply ? invitationLine(invitation, moveTitle(invitation.ply), knownSide(), lead.changed) : "";
}

/** The quiet line in the footer. It has its own place, so nothing moves when it appears. */
function renderLeadOffer() {
  const shown = Boolean(state.lead.offer);
  dom.leadOffer.classList.toggle("hidden", !shown);
  if (!shown) return;
  dom.leadOfferText.textContent = invitationText();
  dom.leadOffer.title = dom.leadOfferText.textContent;
  dom.leadOfferBtn.setAttribute("aria-label", `Show ${moveTitle(state.lead.offer)}`);
}

dom.leadOfferBtn.addEventListener("click", () => goToMoment(state.lead.offer));

/** News about the review itself, for screen readers. */
function announceReview(text) {
  dom.reviewAnnouncer.textContent = text;
}

// A press on the board, the list, the chart or any button, or a step with the keyboard, means the reader has started.
const noteReader = () => { if (state.positions.length) state.readerActed = true; };
document.querySelector(".studio").addEventListener("pointerdown", noteReader, true);
// Enter and Space on a control, and a screen reader's own press, arrive only as a click.
document.querySelector(".studio").addEventListener("click", noteReader, true);
for (const element of [dom.boardThemeWrap, dom.panelMoves]) element.addEventListener("wheel", noteReader, { passive: true });

const ACTION_LABELS = {
  retry: "Retry move", reply: "Show reply", hideReply: "Hide reply", better: "Show better move", back: "Back to game",
  start: "Start from move 1", load: "Load PGN", playReply: "Play it out",
};

function actionButton(kind, label, primary) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn ${primary ? "btn-primary" : "btn-secondary"}`;
  button.dataset.action = kind;
  button.textContent = label;
  if (kind === "reply" || kind === "hideReply") button.setAttribute("aria-pressed", String(kind === "hideReply"));
  return button;
}

let drawnActions = "";
function renderActions(actions) {
  // The card is redrawn whenever a grade arrives. The same buttons stay, so a press or focus on one is never lost.
  const signature = JSON.stringify(actions);
  if (signature === drawnActions) return;
  drawnActions = signature;
  const focused = dom.coachActionsRow.contains(document.activeElement) ? document.activeElement.dataset.action : null;
  dom.coachActionsRow.replaceChildren(...actions.map(({ kind, label, primary }) => actionButton(kind, label, primary)));
  dom.coachActionsRow.classList.toggle("hidden", actions.length === 0);
  if (focused) {
    (dom.coachActionsRow.querySelector(`[data-action="${focused}"]`) ?? dom.coachActionsRow.querySelector("button"))?.focus({ preventScroll: true });
  }
}

function sideName(color) {
  return color === "b" ? "Black" : "White";
}

/** The starting position: an invitation to the moment that mattered, with move 1 one click away. */
function renderInvitationCard() {
  const meta = state.gameMeta;
  dom.moveBadge.className = "grade-mark grade-mark-card is-empty";
  dom.moveBadge.replaceChildren();
  dom.moveGradeLabel.classList.add("hidden");
  dom.checkingLabel.classList.add("hidden");
  dom.analysisDetails.classList.add("hidden");
  setCardContext("Starting position");
  if (!meta) {
    dom.moveHeadline.textContent = "Review a game";
    dom.moveSubline.textContent = "Finish a game on Chess.com, or load a PGN, to review it with Stockfish on this device.";
    renderActions([{ kind: "load", label: ACTION_LABELS.load, primary: true }]);
    return;
  }
  const invitation = state.invitation;
  const start = { kind: "start", label: ACTION_LABELS.start };
  const stopped = stoppedReviewCard({ engineError: state.engineError, isAnalyzing: state.isAnalyzing, start });
  if (stopped) {
    dom.moveHeadline.textContent = stopped.headline;
    dom.moveSubline.textContent = stopped.subline;
    renderActions(stopped.actions);
    return;
  }
  if (invitation.kind === "pending") {
    dom.moveHeadline.textContent = meta.opening || "Game review";
    dom.moveSubline.textContent = state.isAnalyzing
      ? "Stockfish is grading the moves. As soon as every move has a grade, the board opens on the one that mattered most. You can step through the game now."
      : "Reviewing the game…";
    renderActions([{ ...start, primary: true }]);
    return;
  }
  if (invitation.kind === "start") {
    dom.moveHeadline.textContent = "A clean game";
    dom.moveSubline.textContent = "Neither side made a mistake, miss or blunder. Step through from the first move.";
    renderActions([{ ...start, primary: true }]);
    return;
  }
  const { ply } = invitation;
  const review = state.moveReviews[ply];
  const cls = displayClassification(review);
  dom.moveHeadline.textContent = invitationHeadline(invitation, knownSide());
  setCardGlyph(cls);
  dom.moveSubline.textContent = `${moveTitle(ply)} · ${cls.label}. ${leadText(ply)}`;
  renderActions([{ kind: "invite", label: `Review ${moveTitle(ply)}`, primary: true }, start]);
}

const PHASE_NAME = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" };

/** The line over the move. It is always there, so the card's height doesn't depend on whether it has something special to say. */
function setCardContext(text, { lead = false, seconds = null } = {}) {
  dom.cardContext.textContent = text;
  dom.cardContext.classList.toggle("is-lead", lead);
  dom.moveTimeText.textContent = Number.isFinite(seconds) ? `took ${formatSeconds(seconds)}` : "";
  dom.moveTimeText.classList.toggle("hidden", !Number.isFinite(seconds));
}

function renderCardContext(ply) {
  const seconds = moveTimes(state.positions)?.[ply] ?? null;
  // While the reader stays where the review opened, its heading stays too, even if a deeper check now prefers another move.
  const lead = state.lead.open ?? (state.graded && state.invitation.ply === ply ? state.invitation : null);
  if (lead) setCardContext(invitationHeadline(lead, knownSide()), { lead: true, seconds });
  else if (state.moments.some((moment) => moment.ply === ply)) setCardContext("Key moment", { seconds });
  else setCardContext(PHASE_NAME[state.positions[ply].phase] ?? "", { seconds });
}

/** "Checking" on the card: this grade may still change or, on the opening move, another move may turn out to matter more. */
function renderCheckingLabel() {
  const review = state.moveReviews[state.currentPly];
  const leading = Boolean(state.lead.open) && leadMayChange();
  dom.checkingLabel.classList.toggle("hidden", Boolean(review) && !review.provisional && !leading);
  dom.checkingLabel.title = leading ? "Deeper checks may still find a move that mattered more" : "A deeper Stockfish search may still change this grade";
}

/** The card's grade: the bare 16px glyph in the grade's colour. The solid badge is kept for the board square. */
function setCardGlyph(cls) {
  dom.moveBadge.className = "grade-mark grade-mark-card";
  dom.moveBadge.style.setProperty("--grade-color", cls.color);
  dom.moveBadge.replaceChildren(gradeIcon(cls.key));
}

/** Render the AI explain button and reply panel together from the current request, error and cache state. */
function renderAiCoach(ply) {
  const review = state.moveReviews[ply];
  if (!review) {
    dom.aiCoachOutput.classList.add("hidden");
    return;
  }
  const view = state.coachRequests.view({
    runId: state.analysisRunId,
    ply,
    review,
    settings: state.aiSettings,
    cached: state.coachCache.get(ply) ?? null,
  });
  dom.explainMistakeBtn.disabled = view.busy;
  dom.explainMistakeBtn.textContent = view.label;
  dom.aiCoachText.textContent = view.text ?? "";
  dom.aiCoachOutput.classList.toggle("hidden", view.text === null);
}

/** After an error, what it cost: where the player stood and where they stand now. */
function renderMoveCost(ply) {
  const review = ply > 0 ? state.moveReviews[ply] : null;
  const { color } = state.positions[ply]?.move ?? {};
  const text = review && COSTLY_GRADES.has(review.classification.key)
    // The same scores as beside the board. The move's own comparison can end on a slightly different one.
    ? swingSentence({
      before: state.evals[ply - 1]?.eval, after: scoreAfter({ next: state.evals[ply]?.eval, played: review.playedEval, color }), color, you: isPlayerMove(ply),
    }) : "";
  dom.moveCost.textContent = text;
  dom.moveCost.classList.toggle("hidden", !text);
}
const COSTLY_GRADES = new Set(["inaccuracy", "mistake", "miss", "blunder"]);

function renderCoachCard(ply) {
  dom.aiCoachOutput.classList.add("hidden");
  renderMoveCost(ply);
  dom.moveBadge.title = "";
  renderCoachReply(ply);
  renderDeepCheck(ply);

  if (ply === 0 || !state.positions.length) {
    renderInvitationCard();
    return;
  }

  const posBefore = state.positions[ply - 1];
  const posAfter = state.positions[ply];
  const review = state.moveReviews[ply];
  dom.moveHeadline.textContent = moveTitle(ply);
  renderCardContext(ply);

  if (!review) {
    dom.moveBadge.className = "grade-mark grade-mark-card is-empty";
    dom.moveBadge.replaceChildren();
    dom.moveGradeLabel.classList.add("hidden");
    dom.checkingLabel.classList.remove("hidden");
    dom.moveSubline.textContent = "Stockfish hasn't reached this move yet.";
    dom.analysisDetails.classList.add("hidden");
    renderActions([]);
    return;
  }

  const cls = displayClassification(review);
  const insight = moveInsight(ply);
  setCardGlyph(cls);
  dom.moveGradeLabel.textContent = cls.label;
  dom.moveGradeLabel.style.setProperty("--grade-color", cls.color);
  dom.moveGradeLabel.dataset.grade = cls.key;
  dom.moveGradeLabel.classList.remove("hidden");
  dom.moveGradeLabel.title = review.book ? `Book · Stockfish grade ${review.classification.label}` : "";
  renderCheckingLabel();

  // One consequence in ordinary chess language; the rest of the coach's text waits under Analysis details.
  // While the move can still be retried, the card keeps the better move back and the details hold the whole text.
  const hidden = answerHidden(ply);
  const consequence = leadText(ply);
  dom.moveSubline.textContent = consequence;
  const more = hidden ? insight.text : insight.text.trim().slice(consequence.length).trim();
  dom.coachMoreText.textContent = more;
  dom.coachMoreText.classList.toggle("hidden", !more);
  dom.coachMotifTag.textContent = insight.tag || "";
  dom.coachMotifTag.classList.toggle("hidden", !insight.tag);

  const evalBeforeStr = formatEval(state.evals[ply - 1]?.eval);
  const evalAfterStr = formatEval(review.playedEval);
  dom.evalDeltaText.textContent = `Best ${evalBeforeStr} · played ${evalAfterStr} · ${(review.cpLoss / 100).toFixed(1)} pawns lost`;
  dom.engineLossText.textContent = `Winning chances lost: ${review.winLoss.toFixed(1)} of 100`;
  dom.engineLossText.title = `${depthText(review.depth)}, on Lichess's winning-chances curve. This loss decides the move's grade and accuracy; game accuracy uses a Chess.com-compatible calibration.`;
  dom.moveAccuracyPill.textContent = review.forced ? "Only legal move" : `Move accuracy ${review.accuracy.toFixed(0)}%`;
  dom.moveAccuracyPill.title = review.forced
    ? "The only legal move scores 100%."
    : "Lichess-style move accuracy. Game accuracy uses a Chess.com-compatible calibration.";
  dom.evalDeltaStrip.classList.remove("hidden");
  const impact = review.practicalImpact;
  const showImpact = impact && impact.loss >= 0.5;
  dom.practicalImpactText.classList.toggle("hidden", !showImpact);
  if (showImpact) {
    const basis = impact.model === "clock" ? "with the recorded clocks" : "using position evaluations";
    dom.practicalImpactText.textContent = `In practice, about ${impact.loss.toFixed(0)} of 100 lost`;
    dom.practicalImpactText.title = `Estimated change in winning chances ${basis}`;
  }

  renderDifficulty(ply, review);
  const searchEvidence = {
    single: "One comparison", stable: "Two depths agree", borderline: "Grade uncertain", forced: "Forced move",
    pending: "Checking deeper…",
  };
  dom.gradeConfidenceText.textContent = `${depthText(review.depth)} · ${searchEvidence[review.searchConfidence]}`;
  dom.gradeConfidenceText.classList.remove("hidden");

  if (review.pvSan) {
    const root = state.evals[ply - 1];
    dom.pvLinesBox.classList.remove("hidden");
    dom.pvLineWrap.classList.remove("hidden");
    dom.pvEval1.textContent = review.pvEvalStr || "";
    renderLineMoves(dom.pvLineText, "pv1", ply - 1, lineSteps(posBefore.fen, root?.pv, 6));
    dom.showBestLineBtn.classList.remove("hidden");

    if (review.secondPvSan) {
      dom.pvLine2Wrap.classList.remove("hidden");
      dom.pvEval2.textContent = review.secondEvalStr || "";
      renderLineMoves(dom.pvLine2Text, "pv2", ply - 1, lineSteps(posBefore.fen, root?.secondPv, 5));
    } else {
      dom.pvLine2Wrap.classList.add("hidden");
    }
  } else {
    dom.pvLinesBox.classList.add("hidden");
    dom.showBestLineBtn.classList.add("hidden");
  }

  dom.explainMistakeBtn.classList.remove("hidden");
  renderAiCoach(ply);
  dom.analysisDetails.classList.remove("hidden");
  parkDetails(hidden);

  // One primary action. The better move is offered only when Stockfish's choice differs from the game move.
  const bestUci = review.bestMoveUci;
  const { primary, secondary } = moveActions({
    key: cls.key,
    moverIsPlayer: posAfter.move.color === state.gameMeta?.playedColor,
    hasReply: Boolean(review.coachReply),
    hasBetter: Boolean(bestUci && bestUci !== posAfter.move.uci && review.bestSan),
  });
  const shownBetter = state.exploring && state.variationLabel && state.variationBasePly === ply - 1;
  const replyShown = state.coachReplyPly === ply;
  const label = (kind) => {
    if (kind === "reply") return replyShown ? ACTION_LABELS.hideReply : ACTION_LABELS.reply;
    if (kind === "better") return shownBetter ? ACTION_LABELS.back : ACTION_LABELS.better;
    return ACTION_LABELS[kind];
  };
  const kindFor = (kind) => (kind === "reply" && replyShown ? "hideReply" : kind === "better" && shownBetter ? "back" : kind);
  const actions = [
    ...(primary ? [{ kind: kindFor(primary), label: label(primary), primary: true }] : []),
    ...secondary.map((kind) => ({ kind: kindFor(kind), label: label(kind), primary: false })),
    ...takeAction(),
  ];
  if (state.lead.open) {
    // The reply is already drawn here, so hiding it can't be the main action; playing it out can.
    if (actions[0]?.kind === "hideReply") {
      actions[0].primary = false;
      actions.unshift({ kind: "playReply", label: ACTION_LABELS.playReply, primary: true });
    }
    actions.splice(1, 0, { kind: "start", label: ACTION_LABELS.start, primary: actions.length === 0 });
  }
  renderActions(actions);
}

/** Say the move and its grade once, for screen readers, when the selected move changes. */
function announceMove(ply) {
  if (!ply || !state.positions[ply]) {
    dom.moveAnnouncer.textContent = ply === 0 && state.positions.length ? "Starting position" : "";
    return;
  }
  const review = state.moveReviews[ply];
  dom.moveAnnouncer.textContent = review
    ? `${moveTitle(ply)}, ${displayClassification(review).label}${review.provisional ? ", checking" : ""}`
    : moveTitle(ply);
}

function renderDifficulty(ply, review) {
  const forecast = state.humanForecasts.get(ply);
  const difficulty = forecast ?? review.difficulty;
  dom.moveDifficultyText.classList.toggle("hidden", !difficulty);
  dom.temptingMoveText.classList.add("hidden");
  if (forecast) {
    const level = forecast.variant === "rated" ? "at this Lichess rating" : "in similar positions";
    dom.moveDifficultyText.textContent = `Players find a sound move ≈ ${Math.round(forecast.soundChance / 5) * 5}%`;
    dom.moveDifficultyText.title = `Move-level estimate ${level}: the chance of choosing a move that loses at most ` +
      `five of 100 in winning chances, from Stockfish's score for every legal move`;
    const tempting = forecast.tempting;
    if (tempting && tempting.probability >= 0.08) {
      // For the game move, quote the review's deeper loss so the card shows one figure for it.
      const played = tempting.uci === state.positions[ply].move.uci;
      const loss = played ? review.winLoss : (Number.isFinite(tempting.cpLoss) ? tempting.cpLoss : tempting.loss);
      dom.temptingMoveText.textContent = `Most tempting mistake: ${tempting.san}${played ? ", the game move" : ""} ` +
        `(≈${Math.round(tempting.probability * 100)}% of players, −${loss.toFixed(0)} in winning chances)`;
      dom.temptingMoveText.title = "The unsound move people are most likely to choose here, with the winning chances it loses";
      dom.temptingMoveText.classList.remove("hidden");
    }
  } else if (difficulty) {
    const rounded = Math.round(difficulty.chance / 5) * 5;
    dom.moveDifficultyText.textContent = `Estimated sound-move find rate ≈ ${rounded}%`;
    const basis = difficulty.model === "lichessRating" ? "at these Lichess ratings and clocks" : "in similar positions";
    dom.moveDifficultyText.title = `Estimated share of human moves ${basis} that lose at most five of 100 in winning chances`;
  }
  if (!forecast) requestHumanForecast(ply);
}

/** Search every legal move once the review is idle, then forecast which moves a human would choose. */
async function requestHumanForecast(ply) {
  if (!HUMAN_MOVE_MODEL || !engine?.ready || state.isAnalyzing || ply < 1 || state.humanForecasts.has(ply)) return;
  if (state.humanForecastTried.has(ply)) return;
  if (state.humanForecastBusy) {
    state.humanForecastNext = ply;
    return;
  }
  const before = state.positions[ply - 1];
  const after = state.positions[ply];
  if (!before || !after?.move || before.terminal || before.legalMoves < 2) return;
  // Do not repeat a heavy all-moves search when it could not return every legal move.
  state.humanForecastTried.add(ply);
  state.humanForecastBusy = true;
  const runId = state.analysisRunId;
  try {
    // Start from a cleared search table, as in training and validation. Entries left by the review's
    // deep search of the played move would otherwise single that move out.
    await engine.startNewGame();
    const search = await engine.analyzePosition(before.fen, HUMAN_MOVE_SEARCH_DEPTH, {
      ...before.searchOptions, multiPv: before.legalMoves,
    });
    if (runId !== state.analysisRunId || search.lines.length !== before.legalMoves) return;
    const { color } = after.move;
    const clocks = before.practicalContext;
    const context = humanContext({
      rating: before.lichessRatings?.[color] ?? null,
      clockSeconds: clocks ? (color === "w" ? clocks.whiteSeconds : clocks.blackSeconds) : null,
    });
    const rows = moveFeatureRows(replayVariation(before), candidateScores(search, color), context, before.move?.to ?? null,
      candidateCpScores(search, color));
    const forecast = forecastHumanMoves(rows, context);
    if (!forecast) return;
    state.humanForecasts.set(ply, forecast);
    if (state.currentPly === ply && !state.exploring && state.moveReviews[ply]) renderDifficulty(ply, state.moveReviews[ply]);
  } catch {
    // The review keeps the cohort estimate.
  } finally {
    state.humanForecastBusy = false;
    const next = state.humanForecastNext;
    state.humanForecastNext = null;
    if (next !== null && next === state.currentPly) requestHumanForecast(next);
  }
}

function retryCurrentMove() {
  const ply = state.currentPly;
  const plies = getPlayerMistakePlies();
  const idx = plies.indexOf(ply);
  if (idx >= 0) {
    state.drillPlies = plies;
    state.drillIndex = idx;
    switchTab("drills");
    loadCurrentDrillStep();
  }
}

function runCoachAction(kind) {
  if (kind === "invite" && state.invitation.ply) {
    stopAutoplay();
    goToPly(state.invitation.ply, !reducedMotion(), true);
  } else if (kind === "start") {
    stopAutoplay();
    goToPly(1, !reducedMotion(), true);
  } else if (kind === "load") {
    openStart();
  } else if (kind === "reanalyze") {
    runFullAnalysis();
  } else if (kind === "retry") {
    retryCurrentMove();
  } else if (kind === "reply" || kind === "hideReply") {
    toggleReply();
  } else if (kind === "playReply") {
    playReplyLine();
  } else if (kind === "better") {
    showBetterMove();
  } else if (kind === "take") {
    whatIfTheyTake();
  } else if (kind === "back") {
    exitVariation();
  }
}

dom.coachActionsRow.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const kind = button.dataset.action;
  runCoachAction(kind);
  // The card re-renders its buttons; keep keyboard focus on the action the player chose.
  const again = dom.coachActionsRow.querySelector(`[data-action="${kind === "reply" ? "hideReply" : kind === "hideReply" ? "reply" : kind}"]`);
  if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
  keepKeyboardPlace(button);
});

/** "22. Qg4" with the side that played it and its grade, as a button that goes there. */
function momentButton({ ply, color, key }, className) {
  const cls = REVIEW_CLASSIFICATIONS[key];
  const button = document.createElement("button");
  button.type = "button";
  button.className = `${className} ${key}`;
  button.dataset.ply = String(ply);
  const swatch = document.createElement("span");
  swatch.className = `player-swatch ${color === "w" ? "white" : "black"}`;
  swatch.setAttribute("aria-hidden", "true");
  const move = document.createElement("span");
  move.className = "moment-move";
  move.textContent = moveTitle(ply);
  button.append(swatch, move, gradeIcon(key, "", { small: true }));
  const owner = color === knownSide() ? "your move" : `${sideName(color)}'s move`;
  button.setAttribute("aria-label", `${moveTitle(ply)}, ${owner}, ${cls.label}`);
  button.title = `${cls.label}, ${owner}`;
  button.addEventListener("click", () => goToMoment(ply));
  return button;
}

let drawnMoments = "";
function renderKeyMoments() {
  state.moments = keyMoments(invitationEntries(), { playedColor: knownSide(), lead: state.lead.open?.ply ?? state.invitation.ply ?? null });
  dom.keyMomentsWrap.classList.toggle("hidden", state.moments.length === 0);
  // Results arrive every 100 ms; the pills are only redrawn, and lose focus, when they really change.
  const signature = JSON.stringify([state.analysisRunId, state.moments]);
  if (signature !== drawnMoments) {
    drawnMoments = signature;
    dom.keyMomentsList.replaceChildren(...state.moments.map((moment) => momentButton(moment, "moment-pill")));
  }
  markMoment(state.currentPly);
  updateGuidedCta(state.currentPly);
}

function markMoment(ply) {
  for (const pill of dom.keyMomentsList.children) {
    if (Number(pill.dataset.ply) === ply) pill.setAttribute("aria-current", "true");
    else pill.removeAttribute("aria-current");
  }
}

let recapOpenedAt = 0;
/** The end of the walk, over the final position. */
function openRecap() {
  recapOpenedAt = performance.now();
  stopAutoplay();
  if (state.activeTab !== "review") switchTab("review");
  goToPly(state.positions.length - 1, false);
  state.recap = true;
  dom.panelReview.classList.add("is-recap");
  dom.recapCard.classList.remove("hidden");
  renderRecap();
  updateGuidedCta(state.currentPly);
  revealReview();
  dom.recapTitle.focus({ preventScroll: true });
  void refreshSavedPuzzles();
}

function closeRecap({ redraw = false } = {}) {
  state.recap = false;
  dom.panelReview.classList.remove("is-recap");
  dom.recapCard.classList.add("hidden");
  if (redraw) goToPly(state.currentPly, false);
}

let drawnRecap = "";
function renderRecapMoments(moments, side) {
  dom.recapMoments.replaceChildren(...moments.map((moment) => {
    const item = document.createElement("li");
    const button = momentButton(moment, "recap-moment");
    const grade = document.createElement("span");
    grade.className = "recap-moment-grade";
    grade.textContent = moment.ply === state.invitation.ply ? invitationHeadline(state.invitation, side) : REVIEW_CLASSIFICATIONS[moment.key].label;
    button.append(grade);
    item.append(button);
    return item;
  }));
}

function renderRecap() {
  const { gameMeta: meta, moments } = state;
  const side = knownSide();
  const opponent = side && (side === "w" ? meta.black : meta.white).username;
  dom.recapTitle.textContent = resultHeadline(meta.result, side);
  dom.recapDetail.textContent = [opponent ? `against ${opponent}` : `${meta.white.username} against ${meta.black.username}`,
    meta.result === "*" ? "" : meta.result].filter(Boolean).join(" · ");
  dom.recapAccuracy.replaceChildren(...["w", "b"].map((color) => {
    const row = document.createElement("div");
    const name = document.createElement("dt");
    name.textContent = (color === "w" ? meta.white : meta.black).username;
    const value = document.createElement("dd");
    const [shown, trust] = color === "w" ? [dom.accWhiteVal, dom.accWhiteState] : [dom.accBlackVal, dom.accBlackState];
    if (!trust.classList.contains("hidden")) {
      const note = document.createElement("span");
      note.className = "accuracy-state";
      note.textContent = trust.textContent;
      value.append(note);
    }
    value.append(shown.textContent);
    row.append(name, value);
    return row;
  }));
  dom.recapMomentsWrap.classList.toggle("hidden", moments.length === 0);
  // Checks that are still running redraw the recap; a button is only replaced, and loses focus, when it changes.
  const signature = JSON.stringify([state.analysisRunId, moments, state.invitation.ply, side]);
  if (signature !== drawnRecap) {
    drawnRecap = signature;
    renderRecapMoments(moments, side);
  }
  const mistakes = getPlayerMistakePlies().length;
  dom.recapRetryBtn.classList.toggle("hidden", !mistakes);
  dom.recapRetryBtn.textContent = `Retry ${playerWord()} ${mistakes === 1 ? "mistake" : `${mistakes} mistakes`}`;
  const today = localDate();
  const day = (date) => {
    const [year, month, dayOfMonth] = date.split("-").map(Number);
    return new Date(year, month - 1, dayOfMonth).toLocaleDateString(undefined, { day: "numeric", month: "long" });
  };
  const line = puzzleLine(state.savedPuzzles ?? {}, { today, tomorrow: addDays(today, 1), day });
  dom.recapPuzzles.textContent = line;
  dom.recapPuzzles.classList.toggle("hidden", !line);
  dom.recapPracticeLink.classList.toggle("hidden", !line);
}

dom.recapRetryBtn.addEventListener("click", () => switchTab("drills"));

/** How many of this game's mistakes Practice holds, for the recap. */
async function refreshSavedPuzzles() {
  const runId = state.analysisRunId;
  try {
    const [gameKey, data] = await Promise.all([currentGameKey(), loadTraining(trainingArea)]);
    if (runId !== state.analysisRunId) return;
    // A pasted game that is saved under its site's key keeps its puzzles there.
    const savedKey = data.games.has(gameKey) ? gameKey : movedGame(data.games.values(), gameKey)?.gameKey ?? gameKey;
    state.savedPuzzles = savedPuzzles(data.puzzles.values(), savedKey);
  } catch {
    // Without a readable practice store the recap leaves the line out.
    if (runId !== state.analysisRunId) return;
    state.savedPuzzles = null;
  }
  if (state.recap) renderRecap();
}

function updatePhaseValue(valEl, score) {
  valEl.textContent = score === null || score === undefined ? "—" : `${score.toFixed(0)}%`;
}

function setPerformanceLine(element, text) {
  element.textContent = text;
  element.classList.toggle("hidden", !text);
  dom.performanceContext.classList.toggle("hidden", !Array.from(dom.performanceContext.children)
    .some((line) => !line.classList.contains("hidden")));
}

function clearPerformanceContext() {
  for (const element of [dom.peerWhiteContext, dom.peerBlackContext, dom.personalContext]) {
    setPerformanceLine(element, "");
  }
}

function renderPeerPerformance(depth) {
  const { positions, moveReviews, gameHeaders: headers } = state;
  for (const [color, side, element] of [["w", "White", dom.peerWhiteContext], ["b", "Black", dom.peerBlackContext]]) {
    const comparison = peerPerformance({ positions, moveReviews, color, headers, depth });
    if (!comparison) {
      setPerformanceLine(element, "");
      continue;
    }
    const { observedSound, expectedSound, decisions, rating, timeClass, pool } = comparison;
    const platform = pool === "chesscom" ? "Chess.com" : "Lichess";
    setPerformanceLine(element, `${side} found ${observedSound} of ${decisions} sound moves. ` +
      `The model expects ${expectedSound.toFixed(1)} for a ${rating}-rated ${platform} ${timeClass} player.`);
  }
}

function renderPersonalPerformance(comparison) {
  if (!comparison) return setPerformanceLine(dom.personalContext, "");
  const { currentAccuracy, medianAccuracy, difference, games, decisions, timeClass } = comparison;
  const movement = difference === 0 ? "matches" : `${Math.abs(difference).toFixed(1)} points ${difference > 0 ? "above" : "below"}`;
  setPerformanceLine(dom.personalContext, `Your ${currentAccuracy.toFixed(1)}% accuracy ${movement} your median ` +
    `of ${medianAccuracy.toFixed(1)}% in ${games} earlier ${timeClass} games (${decisions} decisions).`);
}

function updateScoreboard() {
  // Use the uniform quick-pass roots for the Lichess-style comparison. state.evals can contain
  // deeper re-search roots, which would add artificial volatility; game accuracy itself no longer
  // depends on this timeline.
  const timelineSource = state.initialRoots.some(Boolean) ? state.initialRoots : state.evals;
  const winTimeline = timelineSource.map((e) => e ? evalToWinWhite(e.eval) : null);
  const whiteMoves = [];
  const blackMoves = [];
  const whiteGameMoves = [];
  const blackGameMoves = [];
  const whiteCpLosses = [];
  const blackCpLosses = [];
  const reviewsByColor = { w: [], b: [] };

  const counts = {
    w: Object.fromEntries(CLASSIFICATION_ORDER.map((k) => [k, 0])),
    b: Object.fromEntries(CLASSIFICATION_ORDER.map((k) => [k, 0])),
  };

  for (let i = 1; i < state.positions.length; i++) {
    const rev = state.moveReviews[i];
    const move = state.positions[i]?.move;
    if (!rev || !move) continue;
    reviewsByColor[move.color].push(rev);
    counts[move.color][displayClassification(rev).key]++;
    const gameMove = { winLoss: rev.winLoss, book: rev.book, forced: rev.forced };
    if (move.color === "w") whiteGameMoves.push(gameMove);
    else blackGameMoves.push(gameMove);
    if (rev.forced) continue;
    if (move.color === "w") {
      whiteMoves.push({ ply: i, accuracy: rev.accuracy });
      whiteCpLosses.push(rev.cpLoss);
    } else {
      blackMoves.push({ ply: i, accuracy: rev.accuracy });
      blackCpLosses.push(rev.cpLoss);
    }
  }

  const whiteAcc = computeGameAccuracy(whiteGameMoves);
  const blackAcc = computeGameAccuracy(blackGameMoves);
  // Keep the Lichess-style number available for comparison and for users with older expectations.
  const whiteLichess = computeProGameAccuracy(winTimeline, whiteMoves);
  const blackLichess = computeProGameAccuracy(winTimeline, blackMoves);
  const whiteAcpl = computeACPL(whiteCpLosses);
  const blackAcpl = computeACPL(blackCpLosses);

  const trust = (color) => accuracyState({
    total: state.positions.filter((position) => position.move?.color === color).length,
    graded: reviewsByColor[color].length,
    pending: reviewsByColor[color].filter(({ provisional }) => provisional).length,
    analyzing: state.isAnalyzing,
  });
  // The reference scores and the phases are accuracies too, so they wait for the same grades.
  const known = {
    w: setAccuracyState(dom.accWhiteVal, dom.accWhiteState, whiteAcc, trust("w")),
    b: setAccuracyState(dom.accBlackVal, dom.accBlackState, blackAcc, trust("b")),
  };
  state.gameAccuracy = { w: whiteAcc, b: blackAcc };
  const you = state.gameMeta?.sideKnown ? state.gameMeta.playedColor : null;
  dom.accWhiteYou.classList.toggle("hidden", you !== "w");
  dom.accBlackYou.classList.toggle("hidden", you !== "b");
  const reference = state.gameMeta?.accuracies ?? state.gameMeta?.chesscomAccuracy;
  setAccuracyDetails(dom.accuracyRefWhite, known.w ? whiteLichess : null, reference?.white);
  setAccuracyDetails(dom.accuracyRefBlack, known.b ? blackLichess : null, reference?.black);
  dom.acplWhiteVal.textContent = whiteAcpl !== null ? String(whiteAcpl) : "—";
  dom.acplBlackVal.textContent = blackAcpl !== null ? String(blackAcpl) : "—";

  for (const [color, qualityEl, peakEl, countEl, count] of [
    ["w", dom.qualityWhiteVal, dom.worstWhiteVal, dom.scoredWhiteMoves, whiteMoves.length],
    ["b", dom.qualityBlackVal, dom.worstBlackVal, dom.scoredBlackMoves, blackMoves.length],
  ]) {
    const reviews = reviewsByColor[color];
    const uncertain = reviews.filter(({ searchConfidence }) => searchConfidence === "borderline").length;
    const checking = reviews.filter(({ provisional }) => provisional).length;
    countEl.textContent = `${count}${uncertain ? ` · ${uncertain} uncertain` : ""}${checking ? ` · ${checking} checking` : ""}`;
    const quality = computeDecisionQuality(reviews);
    qualityEl.textContent = quality ? quality.score.toFixed(1) : "—";
    peakEl.textContent = quality ? `${quality.biggestLoss.toFixed(0)} pts` : "—";
  }
  renderBreakdownTable(counts);

  if (state.gameMeta) {
    const myColor = state.gameMeta.playedColor || "w";
    const insights = computeGameInsights({
      positions: state.positions,
      winTimeline,
      moveReviews: state.moveReviews,
      playedColor: myColor,
    });

    const hasPhaseScores = known[myColor] && [insights.opening, insights.middlegame, insights.endgame].some((score) => score !== null);
    dom.phaseStrip.classList.toggle("hidden", !hasPhaseScores);
    if (hasPhaseScores) {
      updatePhaseValue(dom.phaseOpeningVal, insights.opening);
      updatePhaseValue(dom.phaseMiddleVal, insights.middlegame);
      updatePhaseValue(dom.phaseEndVal, insights.endgame);
    }
  }
}

/** A count that jumps to that side's next move of this grade when clicked, like Lichess's summary. */
function countCell(key, color, count, label) {
  const cell = document.createElement("td");
  cell.className = "num";
  if (!count) {
    cell.classList.add("is-zero");
    cell.textContent = "0";
    return cell;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "count-jump";
  button.textContent = String(count);
  const side = color === "w" ? "White" : "Black";
  button.setAttribute("aria-label", `Go to ${side}'s next ${label} (${count} in total)`);
  button.title = `Go to ${side}'s next ${label}`;
  button.addEventListener("click", () => {
    const plies = [];
    for (let ply = 1; ply < state.positions.length; ply++) {
      const review = state.moveReviews[ply];
      if (review && state.positions[ply].move?.color === color && displayClassification(review).key === key) plies.push(ply);
    }
    const next = plies.find((ply) => ply > state.currentPly) ?? plies[0];
    if (next !== undefined) goToMoment(next);
  });
  cell.appendChild(button);
  return cell;
}

let showAllGrades = false;
let lastGradeCounts = null;

/** The grades this game has, or every grade on request. Before any grade arrives, every row keeps its place. */
function renderBreakdownTable(counts) {
  lastGradeCounts = counts;
  const present = CLASSIFICATION_ORDER.filter((key) => counts.w[key] + counts.b[key] > 0);
  const keys = showAllGrades || present.length === 0 ? CLASSIFICATION_ORDER : present;
  dom.allGradesBtn.classList.toggle("hidden", present.length === 0 || present.length === CLASSIFICATION_ORDER.length);
  dom.allGradesBtn.textContent = showAllGrades ? "Grades in this game" : "All grades";
  dom.allGradesBtn.setAttribute("aria-pressed", String(showAllGrades));
  const frag = document.createDocumentFragment();
  for (const key of keys) {
    const cls = REVIEW_CLASSIFICATIONS[key];
    const tr = document.createElement("tr");

    const tdLabel = document.createElement("td");
    const cellSpan = document.createElement("span");
    cellSpan.className = "table-class-cell";
    const glyph = document.createElement("span");
    glyph.className = `grade-mark grade-tone-${gradeTone(key)}`;
    glyph.style.setProperty("--grade-color", cls.color);
    glyph.appendChild(gradeIcon(cls.key, "", { small: true }));
    const nameSpan = document.createElement("span");
    nameSpan.textContent = cls.label;
    if (key === "book") nameSpan.title = "Sound opening move in the bundled Lichess catalog";
    cellSpan.append(glyph, nameSpan);
    tdLabel.appendChild(cellSpan);

    tr.append(tdLabel, countCell(key, "w", counts.w[key], cls.label), countCell(key, "b", counts.b[key], cls.label));
    frag.appendChild(tr);
  }
  dom.breakdownBody.replaceChildren(frag);
}

dom.allGradesBtn.addEventListener("click", () => {
  showAllGrades = !showAllGrades;
  if (lastGradeCounts) renderBreakdownTable(lastGradeCounts);
});

function renderMoveList() {
  moveListSync.full(state.positions);
}

/** Redraw one move's cell in place, keeping its selection and focus. False when the cell isn't in the list. */
function patchMoveCell(ply) {
  const old = dom.moveList.querySelector(`.move-cell[data-ply="${ply}"]`);
  if (!old) return false;
  const cell = createMoveCell(ply);
  if (ply === moveListSync.active) {
    cell.classList.add("active");
    cell.setAttribute("aria-current", "true");
  }
  if (previewButton && old.contains(previewButton)) hideLinePreview();
  const hadFocus = document.activeElement === old;
  old.replaceWith(cell);
  if (hadFocus) cell.focus({ preventScroll: true });
  return true;
}

function rebuildMoveList() {
  const frag = document.createDocumentFragment();
  const totalPlies = state.positions.length - 1;
  const filler = () => {
    const span = document.createElement("span");
    span.className = "move-filler";
    span.textContent = "…";
    span.setAttribute("aria-hidden", "true");
    return span;
  };

  // One move-text column width for the whole list, so every grade glyph sits at the same x.
  const longestSan = Math.max(4, ...state.positions.slice(1).map((position) => position.move.san.length));
  dom.moveList.style.setProperty("--san-ch", String(longestSan));

  // A scoresheet: both sides of a move always share one row. The selected move's explanation opens under its pair.
  let row = null;
  for (let ply = 1; ply <= totalPlies; ply++) {
    const move = state.positions[ply].move;
    if (move.color === "w" || !row) {
      row = document.createElement("div");
      row.className = "move-row";
      const numEl = document.createElement("span");
      numEl.className = "move-num";
      numEl.textContent = `${move.number}.`;
      row.appendChild(numEl);
      if (move.color === "b") row.appendChild(filler());
      frag.appendChild(row);
    }
    row.appendChild(createMoveCell(ply));
    if (move.color === "b") row = null;
  }

  if (previewButton && dom.moveList.contains(previewButton)) hideLinePreview();
  dom.moveList.replaceChildren(frag);
  dom.movesEmpty.classList.toggle("hidden", totalPlies > 0);
  highlightActiveMoveInList(state.currentPly);
  updateExportButtons();
}

/**
 * The selected move's explanation, under its pair: the grade, one consequence, the evaluation change and, for an
 * error, Stockfish's line. A short rule in the grade's colour sits over the side that moved.
 */
function moveExpansion(ply) {
  const review = state.moveReviews[ply];
  const position = state.positions[ply];
  // During a retry, the comment on the move before it may describe the answer.
  if (!review || !position?.move || (state.drillActive && !state.drillSolved)) return null;
  const cls = displayClassification(review);
  const expansion = document.createElement("div");
  expansion.className = `move-expansion side-${position.move.color}`;
  expansion.classList.toggle("is-provisional", Boolean(review.provisional));
  expansion.style.setProperty("--grade-color", cls.color);
  expansion.setAttribute("aria-label", `${moveTitle(ply)} explained`);

  const rule = document.createElement("span");
  rule.className = "move-expansion-rule";
  rule.setAttribute("aria-hidden", "true");
  const body = document.createElement("div");
  body.className = "move-expansion-body";

  const text = document.createElement("p");
  const word = document.createElement("span");
  word.className = "move-expansion-grade";
  word.dataset.grade = cls.key;
  word.textContent = `${cls.label}${review.provisional ? " · checking" : ""}.`;
  text.append(word, ` ${leadText(ply)}`);
  const swing = document.createElement("span");
  swing.className = "move-expansion-swing";
  swing.textContent = `${formatEval(state.evals[ply - 1]?.eval)} → ${formatEval(review.playedEval)}`;
  swing.title = "Evaluation before and after the move, from White's side";
  text.append(" ", swing);
  body.append(text);

  if (!review.book && !answerHidden(ply) && mistakeComment(review.classification.key, review.bestSan)) {
    const steps = lineSteps(state.positions[ply - 1].fen, state.evals[ply - 1]?.pv, 6);
    if (steps.length) {
      const line = document.createElement("div");
      line.className = "line-moves";
      renderLineMoves(line, `list-${ply}`, ply - 1, steps);
      body.append(line);
    }
  }
  expansion.append(rule, body);
  return expansion;
}

/** The explanation under the current move, where the list has the width of the panel. Beside the card it would only repeat it. */
function renderMoveExpansion(ply) {
  const previous = dom.moveList.querySelector(".move-expansion");
  if (previous) {
    if (previewButton && previous.contains(previewButton)) hideLinePreview();
    previous.remove();
  }
  const cell = dom.moveList.querySelector(`.move-cell[data-ply="${ply}"]`);
  const expansion = cell && !wideQuery.matches ? moveExpansion(ply) : null;
  if (expansion) cell.closest(".move-row").after(expansion);
}

function createMoveCell(ply) {
  const pos = state.positions[ply];
  const rev = state.moveReviews[ply];
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "move-cell";
  btn.dataset.ply = String(ply);
  // One tab stop for the whole list, on the current move: a long game is not a hundred presses of Tab.
  btn.tabIndex = ply === Math.max(1, state.currentPly) ? 0 : -1;

  const sanSpan = document.createElement("span");
  sanSpan.textContent = pos.move.san;
  btn.appendChild(sanSpan);

  const moveName = `${pos.move.number}${pos.move.color === "w" ? "." : "..."} ${pos.move.san}`;
  if (rev) {
    const cls = displayClassification(rev);
    // The bare 16px glyph: routine grades in neutral ink, the rest in their grade colour.
    const glyph = document.createElement("span");
    glyph.className = `grade-mark grade-tone-${gradeTone(cls.key)}`;
    glyph.style.setProperty("--grade-color", cls.color);
    glyph.appendChild(gradeIcon(cls.key));
    glyph.title = rev.provisional ? `${cls.label} · checking deeper` : cls.label;
    glyph.setAttribute("aria-hidden", "true");
    btn.classList.toggle("is-provisional", Boolean(rev.provisional));
    btn.setAttribute("aria-label", `${moveName}, ${cls.label}${rev.provisional ? ", checking" : ""}`);
    btn.appendChild(glyph);
  } else {
    btn.setAttribute("aria-label", moveName);
  }

  btn.addEventListener("click", () => {
    stopAutoplay();
    goToPly(ply, true, true);
  });

  return btn;
}

function markMoveCell(ply, active) {
  const cell = dom.moveList.querySelector(`.move-cell[data-ply="${ply}"]`);
  if (!cell) return;
  cell.classList.toggle("active", active);
  if (active) cell.setAttribute("aria-current", "true");
  else cell.removeAttribute("aria-current");
}

function highlightActiveMoveInList(ply) {
  renderMoveExpansion(ply);
  moveListSync.select(ply);
  const cell = dom.moveList.querySelector(`.move-cell[data-ply="${Math.max(1, ply)}"]`);
  if (!cell) return;
  dom.moveList.querySelector('.move-cell[tabindex="0"]')?.setAttribute("tabindex", "-1");
  cell.tabIndex = 0;
  if (document.activeElement !== cell && dom.moveList.contains(document.activeElement)) cell.focus({ preventScroll: true });
  const behavior = reducedMotion() || document.documentElement.classList.contains("is-stepping") ? "auto" : "smooth";
  const { top: itemTop, bottom: itemBottom } = cell.getBoundingClientRect();
  if (wideQuery.matches) {
    // The notation column scrolls on its own; the page never moves to follow it.
    const scroller = cell.closest(".inspector-scroll");
    // Its title stays put, so the moves have the room below it.
    const boxTop = scroller.querySelector(".moves-header").getBoundingClientRect().bottom;
    const shift = comfortScroll({ boxTop, boxBottom: scroller.getBoundingClientRect().bottom, itemTop, itemBottom });
    if (shift) scroller.scrollBy({ top: shift, behavior });
  } else if (state.activeTab === "moves") {
    const scroller = cell.closest(".inspector-scroll");
    // Beside the board the panel scrolls; under it the page does, below a board that stays pinned (review-layout.css).
    const pageScrolls = getComputedStyle(scroller).overflowY === "visible";
    const column = document.querySelector(".board-column");
    const pinned = pageScrolls && getComputedStyle(column).position === "sticky";
    const box = pageScrolls ? { top: pinned ? column.getBoundingClientRect().bottom : 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const shift = comfortScroll({ boxTop: box.top, boxBottom: box.bottom, itemTop, itemBottom });
    if (shift) (pageScrolls ? window : scroller).scrollBy({ top: shift, behavior });
  }
}

// Chart colors: White's side light, Black's side dark, the current move in orange.
const CHART = {
  white: "rgba(236, 233, 226, 0.9)", black: "rgba(0, 0, 0, 0.62)", line: "rgba(255, 255, 255, 0.62)",
  center: "rgba(255, 255, 255, 0.2)", division: "rgba(255, 255, 255, 0.24)", label: "#a3a098",
  current: "#e8923a", hover: "rgba(255, 255, 255, 0.5)", whiteBar: "rgba(236, 233, 226, 0.88)", blackBar: "#5b5750",
};
const CHART_MARKED = new Set(["inaccuracy", "mistake", "miss", "blunder", "brilliant", "great"]);
let chartHoverPly = null;
let chartScrubbing = false;

/** The chart's size in CSS pixels, so dots and labels are drawn without stretching. */
function chartSize() {
  const box = dom.evalGraphSvg.getBoundingClientRect();
  return { width: Math.max(120, Math.round(box.width) || 420), height: Math.max(60, Math.round(box.height) || 132) };
}

function chartTimes() {
  return state.positions.length > 1 ? moveTimes(state.positions) : null;
}

function renderChartTabs() {
  const hasTimes = Boolean(chartTimes());
  dom.chartTabs.classList.toggle("hidden", !hasTimes);
  // With both charts available, the tabs name the chart.
  dom.chartTitle.classList.toggle("hidden", hasTimes);
  if (!hasTimes) state.chartMode = "advantage";
  for (const button of dom.chartTabs.querySelectorAll("[data-chart]")) {
    const active = button.dataset.chart === state.chartMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  }
  dom.chartTitle.textContent = state.chartMode === "times" ? "Move Times" : "Advantage";
}

function renderEvalGraph() {
  renderChartTabs();
  const svg = dom.evalGraphSvg;
  const { width: W, height: H } = chartSize();
  const mid = H / 2;
  const n = state.positions.length;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const frag = document.createDocumentFragment();
  frag.appendChild(createSvgEl("line", { x1: 0, y1: mid, x2: W, y2: mid, stroke: CHART.center, "stroke-width": 1 }));
  if (n <= 1) {
    svg.replaceChildren(frag);
    return;
  }
  const step = W / (n - 1);
  const xFor = (ply) => ply * step;

  // Phase divisions, labelled like a scoresheet's sections. The labels sit along the bottom edge and are drawn over
  // the series: White's ivory fill and bars only ever rise above the centre line, so a label always reads on a dark
  // ground. Near the right edge a label sits to the left of its line.
  const divisions = phaseDivisions(state.positions);
  const phaseLabels = [];
  for (const [phase, ply] of [["Middlegame", divisions.middlegame], ["Endgame", divisions.endgame]]) {
    if (ply === null) continue;
    const x = xFor(ply);
    frag.appendChild(createSvgEl("line", {
      x1: x, y1: 0, x2: x, y2: H, stroke: CHART.division, "stroke-width": 1, "stroke-dasharray": "3 3",
    }));
    const leftOfLine = x + 80 > W;
    const label = createSvgEl("text", { x: leftOfLine ? x - 4 : x + 4, y: H - 6, fill: CHART.label, "font-size": 13,
      "text-anchor": leftOfLine ? "end" : "start", class: "chart-label" });
    label.textContent = phase;
    phaseLabels.push(label);
  }

  let points;
  if (state.chartMode === "times") {
    points = drawMoveTimes(frag, chartTimes(), { W, H, mid, step, xFor });
  } else {
    // Lichess's centipawn curve, gentler than Stockfish's win-draw-loss estimate, keeps large advantages readable.
    points = advantagePoints(state.evals.map((entry) => entry ? evalToWinWhite(entry.eval) : undefined), n, W, H);
    const defs = createSvgEl("defs");
    const clip = (id, y, height) => {
      const path = createSvgEl("clipPath", { id });
      path.appendChild(createSvgEl("rect", { x: 0, y, width: W, height }));
      defs.appendChild(path);
    };
    clip("chartAbove", 0, mid);
    clip("chartBelow", mid, H - mid);
    frag.appendChild(defs);
    const area = areaPath(points, mid);
    frag.appendChild(createSvgEl("path", { d: area, fill: CHART.white, "clip-path": "url(#chartAbove)" }));
    frag.appendChild(createSvgEl("path", { d: area, fill: CHART.black, "clip-path": "url(#chartBelow)" }));
    frag.appendChild(createSvgEl("path", { d: linePath(points), fill: "none", stroke: CHART.line, "stroke-width": 1.2,
      "stroke-linejoin": "round" }));
    for (let ply = 1; ply < n; ply++) {
      const review = state.moveReviews[ply];
      if (!review || !CHART_MARKED.has(review.classification.key)) continue;
      frag.appendChild(createSvgEl("circle", {
        cx: points[ply].x.toFixed(1), cy: points[ply].y.toFixed(1), r: review.classification.key === "blunder" ? 3.6 : 3,
        fill: review.classification.color, stroke: "#11100e", "stroke-width": 1,
      }));
    }
  }
  frag.append(...phaseLabels);

  // The current move.
  const current = Math.min(state.currentPly, n - 1);
  const x = xFor(current);
  frag.appendChild(createSvgEl("line", { x1: x, y1: 0, x2: x, y2: H, stroke: CHART.current, "stroke-width": 1.5 }));
  if (points?.[current]) {
    frag.appendChild(createSvgEl("circle", { cx: x.toFixed(1), cy: points[current].y.toFixed(1), r: 3.8,
      fill: CHART.current, stroke: "#11100e", "stroke-width": 1.2 }));
  }
  const hover = createSvgEl("g", { id: "chartHover" });
  frag.appendChild(hover);
  svg.replaceChildren(frag);
  state.chartPoints = points;
  if (chartHoverPly !== null) showChartHover(chartHoverPly);
}

/** Bars of time spent per move: White's up from the center, Black's down. Errors take their grade color. */
function drawMoveTimes(frag, times, { W, H, mid, step, xFor }) {
  const known = times.filter(Number.isFinite);
  const longest = Math.max(1, ...known);
  const room = mid - 6;
  const width = Math.max(1, Math.min(10, step * 0.72));
  const points = [{ ply: 0, x: 0, y: mid }];
  for (let ply = 1; ply < state.positions.length; ply++) {
    const seconds = times[ply];
    const white = state.positions[ply].move.color === "w";
    const height = Number.isFinite(seconds) ? Math.max(1, (seconds / longest) * room) : 0;
    const y = white ? mid - height : mid;
    const review = state.moveReviews[ply];
    const error = review && ["inaccuracy", "mistake", "miss", "blunder"].includes(review.classification.key);
    if (height) {
      frag.appendChild(createSvgEl("rect", {
        x: (xFor(ply) - width / 2).toFixed(1), y: y.toFixed(1), width: width.toFixed(1), height: height.toFixed(1),
        fill: error ? review.classification.color : white ? CHART.whiteBar : CHART.blackBar, rx: Math.min(1.5, width / 3),
      }));
    }
    points.push({ ply, x: xFor(ply), y: white ? mid - height : mid + height });
  }
  return points;
}

/** The hover crosshair, dot, and tooltip beside the point. */
function showChartHover(ply) {
  const group = document.getElementById("chartHover");
  const point = state.chartPoints?.[ply];
  if (!group || !point) return;
  const { height: H, width: W } = chartSize();
  group.replaceChildren(
    createSvgEl("line", { x1: point.x, y1: 0, x2: point.x, y2: H, stroke: CHART.hover, "stroke-width": 1, "stroke-dasharray": "2 2" }),
    createSvgEl("circle", { cx: point.x, cy: point.y, r: 3.4, fill: "#f3f1ec", stroke: "#11100e", "stroke-width": 1 }),
  );
  const position = state.positions[ply];
  const review = state.moveReviews[ply];
  // Annotation marks attach to the move as on a scoresheet: Nf3?!, Bxf7+!!
  const mark = { brilliant: "!!", great: "!", inaccuracy: "?!", mistake: "?", blunder: "??", miss: "?" }[review?.classification.key] ?? "";
  let detail;
  if (state.chartMode === "times") {
    const seconds = chartTimes()?.[ply];
    const color = position.move?.color;
    const left = color && position.clock?.[color === "w" ? "whiteSeconds" : "blackSeconds"];
    detail = ply ? `${formatSeconds(seconds)}${Number.isFinite(left) ? ` · ${formatSeconds(left)} left` : ""}` : "";
  } else {
    detail = state.evals[ply] ? formatEval(state.evals[ply].eval) : "…";
  }
  const label = ply ? `${moveLabel(position)}${mark}` : "Start";
  dom.evalTooltip.textContent = detail ? `${label} · ${detail}` : label;
  dom.evalTooltip.classList.remove("hidden");
  const tipWidth = dom.evalTooltip.offsetWidth || 110;
  const left = point.x + 10 + tipWidth > W ? point.x - 10 - tipWidth : point.x + 10;
  dom.evalTooltip.style.left = `${Math.max(4, left)}px`;
  dom.evalTooltip.style.top = `${Math.max(4, Math.min(H - 26, point.y - 12))}px`;
}

function hideChartHover() {
  chartHoverPly = null;
  document.getElementById("chartHover")?.replaceChildren();
  dom.evalTooltip.classList.add("hidden");
}

function chartPlyFromEvent(event) {
  const box = dom.evalGraphSvg.getBoundingClientRect();
  return plyAt((event.clientX - box.left) / box.width, state.positions.length);
}

// Click or drag along the chart to move through the game.
dom.evalGraphSvg.addEventListener("pointerdown", (event) => {
  if (state.positions.length <= 1 || event.button !== 0) return;
  stopAutoplay();
  chartScrubbing = true;
  dom.evalGraphSvg.setPointerCapture(event.pointerId);
  const ply = chartPlyFromEvent(event);
  if (ply !== state.currentPly) goToPly(ply, false);
});

dom.evalGraphSvg.addEventListener("pointermove", (event) => {
  if (state.positions.length <= 1) return;
  const ply = chartPlyFromEvent(event);
  if (chartScrubbing && ply !== state.currentPly) goToPly(ply, false);
  if (ply !== chartHoverPly) {
    chartHoverPly = ply;
    showChartHover(ply);
  }
});

for (const type of ["pointerup", "pointercancel"]) {
  dom.evalGraphSvg.addEventListener(type, () => { chartScrubbing = false; });
}
dom.evalGraphSvg.addEventListener("pointerleave", () => {
  if (!chartScrubbing) hideChartHover();
});

dom.chartTabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-chart]");
  if (!button || button.dataset.chart === state.chartMode) return;
  state.chartMode = button.dataset.chart;
  hideChartHover();
  renderEvalGraph();
});

// Redraw at the new pixel size when the panel resizes.
new ResizeObserver(() => renderEvalGraph()).observe(dom.evalGraphWrap);

/**
 * "Retry Your Mistakes" Tabbed Trainer (Mistakes, Misses, and Blunders)
 */
function getPlayerMistakePlies() {
  const myColor = state.gameMeta?.playedColor || "w";
  const list = [];
  for (let i = 1; i < state.positions.length; i++) {
    const pos = state.positions[i];
    const rev = state.moveReviews[i];
    if (!pos?.move || !rev) continue;
    if (pos.move.color !== myColor) continue;
    const k = rev.classification.key;
    if (k === "mistake" || k === "miss" || k === "blunder") {
      list.push(i);
    }
  }
  return list.sort((a, b) => trainingPriority(state.moveReviews[b]) - trainingPriority(state.moveReviews[a]));
}

function updateDrillBadgeCount() {
  const count = getPlayerMistakePlies().length;
  if (count > 0) {
    dom.drillCountBadge.textContent = String(count);
    dom.drillCountBadge.classList.remove("hidden");
  } else {
    dom.drillCountBadge.classList.add("hidden");
  }
}

function renderDrillDots() {
  const frag = document.createDocumentFragment();
  state.drillPlies.forEach((ply, idx) => {
    const dot = document.createElement("span");
    dot.className = "drill-dot";
    if (state.drillSolvedSet.has(ply)) dot.classList.add("solved");
    if (idx === state.drillIndex) dot.classList.add("current");
    frag.appendChild(dot);
  });
  dom.drillDots.replaceChildren(frag);
}

function startDrillModeIfAvailable({ moveFocus = true } = {}) {
  stopAutoplay();
  const plies = getPlayerMistakePlies();
  if (plies.length === 0) {
    state.drillActive = false;
    const complete = state.positions.length > 1 && state.moveReviews.slice(1).every(Boolean);
    dom.drillCounter.textContent = complete ? "Clean game!" : state.isAnalyzing ? "Grading the moves" : "No mistakes to retry";
    dom.drillDots.replaceChildren();
    dom.drillPromptText.className = complete ? "drill-prompt success" : "drill-prompt";
    if (complete) {
      dom.drillPromptText.textContent = `Zero Mistakes, Misses, or Blunders detected for ${state.gameMeta?.sideKnown ? "your side" : sideName(state.gameMeta?.playedColor)} in this game!`;
    } else if (state.isAnalyzing) {
      dom.drillPromptText.textContent = "Your mistakes appear here as soon as every move has a grade.";
    } else {
      dom.drillPromptText.textContent = state.positions.length ? "The review stopped before every move had a grade." : "Review a game first.";
    }
    dom.drillControls.classList.add("hidden");
    dom.drillDoneCard.classList.add("hidden");
    return;
  }

  state.drillActive = true;
  // The same mistakes in another order are the same set: go on where the reader was.
  if (state.drillPlies.length !== plies.length || plies.some((ply) => !state.drillPlies.includes(ply))) {
    state.drillPlies = plies;
    state.drillIndex = 0;
  }
  dom.drillControls.classList.remove("hidden");
  dom.drillDoneCard.classList.add("hidden");
  loadCurrentDrillStep({ moveFocus });
}

/** Grades still arriving: start the puzzles once they are known, and add new ones after those already seen. */
function refreshOpenDrill() {
  if (state.activeTab !== "drills") return;
  if (!state.drillActive) {
    if (state.graded || !state.isAnalyzing) startDrillModeIfAvailable({ moveFocus: false });
    return;
  }
  const seen = state.drillPlies.slice(0, state.drillIndex + 1);
  const plies = [...seen, ...getPlayerMistakePlies().filter((ply) => !seen.includes(ply))];
  if (plies.join() === state.drillPlies.join()) return;
  state.drillPlies = plies;
  renderDrillCounter();
  renderDrillDots();
  if (state.drillSolved) renderDrillNext();
}

function resetDrillProgress() {
  state.drillActive = false;
  state.drillPlies = [];
  state.drillIndex = 0;
  state.drillSolvedSet.clear();
  state.drillSolved = false;
  state.drillChecking = false;
  state.answerShown.clear();
  clearWrongTry();
  clearTake();
}

/** Leave the retry for the move the reader was on when it began. */
function exitDrillMode() {
  state.drillActive = false;
  state.drillSolved = false;
  state.drillChecking = false;
  enableBoardInput();
  // The board would keep the arrow keys that now step through the game.
  const boardFocused = document.activeElement === dom.boardEl;
  if (boardFocused) dom.boardEl.blur();
  goToPly(state.drillReturnPly ?? state.currentPly, true);
  if (boardFocused) dom.coachActionsRow.querySelector("button")?.focus({ preventScroll: true });
}

/** Hint and Show Answer have nothing left to give once the answer is on the board. */
function showDrillHelp(shown) {
  const hadFocus = [dom.drillHintBtn, dom.drillRevealBtn].includes(document.activeElement);
  dom.drillHintBtn.classList.toggle("hidden", !shown);
  dom.drillRevealBtn.classList.toggle("hidden", !shown);
  // Hiding the pressed button would drop keyboard focus to the page.
  if (!shown && hadFocus) [dom.drillNextBtn, dom.drillRestartBtn].find((button) => !button.closest(".hidden"))?.focus({ preventScroll: true });
}

/** "Mistake 2 of 5 • Move 18". */
function renderDrillCounter() {
  const ply = state.drillPlies[state.drillIndex];
  const label = state.moveReviews[ply].missedMate?.drill ? "Missed mate" : "Mistake";
  dom.drillCounter.textContent = `${label} ${state.drillIndex + 1} of ${state.drillPlies.length} • Move ${state.positions[ply].move.number}`;
}

/** After a puzzle: the next one, or the end of the list. */
function renderDrillNext() {
  const more = state.drillIndex < state.drillPlies.length - 1;
  dom.drillNextBtn.classList.toggle("hidden", !more);
  dom.drillDoneCard.classList.toggle("hidden", more);
  if (more) dom.drillNextBtn.textContent = "Next Mistake →";
  else dom.drillDoneSummary.textContent = `You worked through all ${state.drillPlies.length} critical mistake${state.drillPlies.length > 1 ? "s" : ""} from this game.`;
}

function loadCurrentDrillStep({ moveFocus = true } = {}) {
  const mistakePly = state.drillPlies[state.drillIndex];
  const beforePly = mistakePly - 1;
  const rev = state.moveReviews[mistakePly];
  const playedSan = state.positions[mistakePly].move.san;

  state.drillSolved = false;
  state.drillChecking = false;
  setDrillDetail("");
  clearTake();

  renderDrillCounter();
  dom.drillPromptText.className = "drill-prompt";
  dom.drillPromptText.textContent = drillPrompt({ playedSan, review: rev, side: drillSide() });
  dom.drillNextBtn.classList.add("hidden");
  dom.drillDoneCard.classList.add("hidden");
  showDrillHelp(true);
  renderDrillDots();

  goToPly(beforePly, true);
  enableBoardInput();
  // Whoever got here with the keyboard can play the answer with it at once.
  if (moveFocus && lastInput === "key") dom.boardEl.focus({ preventScroll: true });
}

async function evaluateDrillAttempt(moveObj, attemptedUci, deliversMate, stillCurrent) {
  const mistakePly = state.drillPlies[state.drillIndex];
  const beforePos = state.positions[mistakePly - 1];
  const originalMove = state.positions[mistakePly].move;
  const review = state.moveReviews[mistakePly];
  const attempt = {
    attemptUci: attemptedUci, gameUci: originalMove.uci, review, color: originalMove.color, deliversMate,
  };
  let judgement = judgeDrillAttempt(attempt);
  // The review already compared the game move, so its reply is known.
  let comparison = judgement.verdict === "game-move" ? state.comparisons[mistakePly] : null;
  setDrillDetail("");

  // While the review still checks close calls, the search goes ahead of its queue.
  if (judgement.verdict === "unknown" && (engine?.ready || enginePool)) {
    dom.drillPromptText.className = "drill-prompt";
    dom.drillPromptText.textContent = `Checking ${moveObj.san} with Stockfish...`;
    try {
      comparison = await interactiveSearch((searchEngine) => (
        compareRootMoves(searchEngine, beforePos, attemptedUci, review.depth, state.evals[mistakePly - 1])));
      judgement = judgeDrillAttempt({ ...attempt, comparison });
    } catch {
      // Keep the unverified judgement.
    }
  }
  if (!stillCurrent()) return;

  if (judgement.verdict === "unknown") {
    dom.drillPromptText.className = "drill-prompt";
    dom.drillPromptText.textContent = `Couldn't check ${moveObj.san} with Stockfish. Try another move.`;
    setTimeout(() => {
      if (stillCurrent()) {
        showPosition(beforePos.fen, true);
        state.drillChecking = false;
      }
    }, 420);
    return;
  }

  if (judgement.verdict === "best" || judgement.verdict === "alternative") {
    playSound("success");
    const message = drillSuccess({ attemptSan: moveObj.san, judgement, review, deliversMate });
    const line = judgement.verdict === "best" ? state.evals[mistakePly - 1] : comparison?.played;
    markDrillSolved(message, review.bestMoveUci, mistakePly, { uci: attemptedUci, pv: line?.pv ?? [], evaluation: line?.eval });
    return;
  }

  playSound("error");
  const wrong = describeWrongTry({
    fenEarlier: state.positions[mistakePly - 2]?.fen, fenBefore: beforePos.fen, uci: attemptedUci, comparison,
    best: { uci: review.bestMoveUci, san: review.bestSan }, color: originalMove.color, phase: beforePos.phase,
    loss: judgement.loss ?? review.winLoss, target: review.missedMate?.drill ? review.missedMate.available : null,
    gameMove: judgement.verdict === "game-move", you: isPlayerMove(mistakePly),
  });
  if (wrong) showWrongTry(wrong);
  else {
    rejectDrillAttempt(drillRejection({ attemptSan: moveObj.san, judgement, review, side: drillSide() }), beforePos.fen, stillCurrent);
  }
}

/** The side a drill's text names, or "" when the reader played it. */
function drillSide() {
  return state.gameMeta?.sideKnown ? "" : sideName(state.gameMeta?.playedColor);
}

function setDrillDetail(text) {
  dom.drillDetail.textContent = text;
  dom.drillDetail.classList.toggle("hidden", !text);
}

const retrySteps = new StepTimer();

/** Leave the wrong try on the board, play the reply that refutes it, and wait for Try again or the next drag. */
function showWrongTry({ text, detail, reply }) {
  const epoch = state.boardEpoch;
  state.drillChecking = false;
  state.drillRefuted = true;
  dom.drillPromptText.className = "drill-prompt error";
  dom.drillPromptText.textContent = text;
  dom.moveAnnouncer.textContent = `${text} Press Enter on the board, or Try again, to put the position back.`;
  setDrillDetail(detail);
  dom.drillTryAgainBtn.classList.remove("hidden");
  if (!reply) return;
  retrySteps.start([{
    wait: REPLY_PAUSE_MS,
    run: () => {
      showPosition(reply.fen, true);
      setLineArrow({ fen: reply.fen, from: reply.from, to: reply.to, kind: ARROW_COACH_REPLY });
    },
  }], { isCurrent: () => state.drillRefuted && state.boardEpoch === epoch, instant: reducedMotion() });
}

/** Stop showing a wrong try. The board itself is the caller's to set. */
function clearWrongTry() {
  retrySteps.cancel();
  if (!state.drillRefuted) return;
  state.drillRefuted = false;
  dom.drillTryAgainBtn.classList.add("hidden");
  setLineArrow(null);
}

/** Put the puzzle back after a wrong try. The explanation stays until the next one. */
function tryAgain({ animate = true } = {}) {
  if (!state.drillRefuted) return;
  const hadFocus = document.activeElement === dom.drillTryAgainBtn;
  clearWrongTry();
  showPosition(state.positions[state.currentPly].fen, animate);
  if (hadFocus) dom.drillHintBtn.focus({ preventScroll: true });
}

dom.drillTryAgainBtn.addEventListener("click", () => tryAgain());
window.addEventListener("pagehide", () => {
  retrySteps.cancel();
  stopBestLineAnimation();
});

/** One verified sentence on why the solving move works, or "". */
function drillReason(mistakePly, { uci, pv, evaluation }) {
  const before = state.positions[mistakePly - 1];
  const { move } = state.positions[mistakePly];
  const review = state.moveReviews[mistakePly];
  return solveReason({
    fenEarlier: state.positions[mistakePly - 2]?.fen, fenBefore: before.fen, uci, pv, evaluation,
    previousUci: before.move?.uci, previousCaptured: before.move?.captured,
    game: { san: move.san, line: review.playedPv, evaluation: review.playedEval }, color: move.color, phase: before.phase,
    you: isPlayerMove(mistakePly),
  });
}

/** The drill is over, by a solution or by Show Answer. `solved` is the move on the board, with Stockfish's line for it. */
function markDrillSolved(message, bestUci, mistakePly, solved) {
  clearWrongTry();
  setDrillDetail("");
  state.drillChecking = false;
  state.drillSolved = true;
  state.drillSolvedSet.add(mistakePly);
  state.answerShown.add(mistakePly);
  state.drillMove = solved;
  renderDrillDots();
  renderMoveExpansion(state.currentPly);
  message = [message, drillReason(mistakePly, solved)].filter(Boolean).join(" ");
  dom.moveAnnouncer.textContent = message;

  dom.drillPromptText.className = "drill-prompt success";
  dom.drillPromptText.textContent = message;
  const [action] = takeAction();
  dom.drillTakeBtn.textContent = action?.label ?? "";
  dom.drillTakeBtn.classList.toggle("hidden", !action);

  const best = parseUci(bestUci);
  if (best) {
    state.answerArrow = { key: shapeKey(state.shownFen), from: best.from, to: best.to, kind: "better" };
    renderShapeLayer();
  }

  renderDrillNext();
  showDrillHelp(false);
}

function rejectDrillAttempt(message, resetFen, stillCurrent) {
  dom.drillPromptText.className = "drill-prompt error";
  dom.drillPromptText.textContent = message;
  setTimeout(() => {
    if (stillCurrent()) {
      showPosition(resetFen, true);
      state.drillChecking = false;
    }
  }, 420);
}

dom.drillHintBtn.addEventListener("click", () => {
  if (!state.drillActive || state.drillSolved) return;
  tryAgain();
  setDrillDetail("");
  const mistakePly = state.drillPlies[state.drillIndex];
  const best = parseUci(state.moveReviews[mistakePly]?.bestMoveUci);
  if (best) {
    board.removeMarkers(MARKER_TYPE.circle);
    board.addMarker(MARKER_TYPE.circle, best.from);
    dom.drillPromptText.className = "drill-prompt";
    dom.drillPromptText.textContent = drillHint({ review: state.moveReviews[mistakePly], fromSquare: best.from });
  }
});

dom.drillRevealBtn.addEventListener("click", () => {
  if (!state.drillActive) return;
  if (state.exploring) exitVariation();
  clearWrongTry();
  const mistakePly = state.drillPlies[state.drillIndex];
  const beforePos = state.positions[mistakePly - 1];
  const review = state.moveReviews[mistakePly];
  const bestFen = applyUciToFen(beforePos.fen, review.bestMoveUci);
  if (bestFen) {
    showPosition(bestFen, true);
  }
  const root = state.evals[mistakePly - 1];
  markDrillSolved(`Best move was ${review.bestSan}.`, review.bestMoveUci, mistakePly,
    { uci: review.bestMoveUci, pv: root?.pv ?? [], evaluation: root?.eval });
});

// ── "What if they take?": the capture a better move seems to allow, played out ───────────────────
const TAKE_DEPTH = 16;

/** The capture question for the better move, once that move is shown or solved: { base, question }, or null. */
function takeQuestion() {
  const drill = state.drillActive;
  if (drill ? !state.drillSolved : !state.answerShown.has(state.currentPly)) return null;
  const base = drill ? state.currentPly : state.currentPly - 1;
  const position = state.positions[base];
  const pv = drill ? state.drillMove?.pv : state.evals[base]?.pv;
  const uci = drill ? state.drillMove?.uci : pv?.[0];
  const question = position && uci ? captureQuestion({ fen: position.fen, uci, pv: pv ?? [] }) : null;
  return question && { base, question };
}

function takeAction() {
  const asked = takeQuestion();
  return asked ? [{ kind: "take", label: asked.question.question, primary: false }] : [];
}

function renderTake() {
  const { base, text } = state.take;
  const drill = state.drillActive;
  for (const [node, here] of [[dom.takeText, !drill && base === state.currentPly - 1], [dom.drillTakeText, drill && base === state.currentPly]]) {
    node.textContent = here ? text : "";
    node.classList.toggle("hidden", !here || !text);
  }
}

function setTake(base, text, { busy = false } = {}) {
  Object.assign(state.take, { base, text, busy });
  renderTake();
  if (text) dom.moveAnnouncer.textContent = text;
}

function clearTake() {
  state.take.run++;
  setTake(-1, "");
  dom.drillTakeBtn.classList.add("hidden");
}

/** Search the capture, play what follows on the board, and say how it ends once the captures have stopped. */
async function whatIfTheyTake() {
  const asked = takeQuestion();
  if (!asked) return;
  const { base, question } = asked;
  const { fen, searchOptions } = state.positions[base];
  stopAutoplay();
  stopBestLineAnimation();
  const run = ++state.take.run;
  setTake(base, "Stockfish is checking that capture…", { busy: true });
  let answer = null;
  try {
    answer = await interactiveSearch((searchEngine) => (run === state.take.run
      ? answerCapture(searchEngine, { question, fen, searchOptions, depth: TAKE_DEPTH }) : null));
  } catch {
    // Said below, unless the page has moved on.
  }
  if (run !== state.take.run) return;
  if (!answer) {
    setTake(base, "Couldn't check that capture with Stockfish. Try again.");
    return;
  }
  setTake(base, "");
  playVariationOnBoard(base, answer.line.slice(1), ARROW_COACH_REPLY, [question.uci], () => setTake(base, answer.text));
}

dom.drillTakeBtn.addEventListener("click", whatIfTheyTake);
dom.drillExitBtn.addEventListener("click", () => {
  switchTab("review");
  keepKeyboardPlace(dom.drillExitBtn);
});

dom.drillNextBtn.addEventListener("click", () => {
  if (state.drillIndex < state.drillPlies.length - 1) {
    state.drillIndex++;
    loadCurrentDrillStep();
  }
});

dom.drillRestartBtn.addEventListener("click", () => {
  state.drillSolvedSet.clear();
  state.drillIndex = 0;
  dom.drillDoneCard.classList.add("hidden");
  loadCurrentDrillStep();
});

async function explainCurrentMoveWithAi() {
  const { currentPly: ply, aiSettings: settings, analysisRunId } = state;
  const review = state.moveReviews[ply];
  if (!review) return;
  if (state.coachCache.has(ply)) return;

  if (!settings.endpoint || !settings.model || (!settings.apiKey && settings.preset !== "custom")) {
    openSettingsDrawer();
    dom.settingsSavedMsg.textContent = "Set up an AI provider to request an explanation.";
    return;
  }

  const pos = state.positions[ply];
  const evidence = {
    fen: state.positions[ply - 1].fen,
    mover: pos.move.color === "w" ? "White" : "Black",
    played: pos.move.san,
    grade: review.classification.label,
    bestLine: review.pvSan,
    playedLine: review.playedPvSan,
    secondLine: review.secondPvSan,
    bestWhiteEval: review.pvEvalStr,
    playedWhiteEval: formatEval(review.playedEval),
    expectedScoreLoss: Number(review.winLoss.toFixed(1)),
    searchDepth: review.depth,
  };
  const token = state.coachRequests.start({ runId: analysisRunId, ply, review, settings });
  if (!token) return;
  const isCurrent = () => state.coachRequests.isCurrent(token, {
    runId: state.analysisRunId,
    ply,
    review: state.moveReviews[ply],
    settings: state.aiSettings,
  });

  renderAiCoach(ply);
  let errorMessage = null;
  try {
    const url = coachEndpoint(settings.endpoint);
    const request = { origins: [`${url.protocol}//${url.hostname}/*`] };
    if (extension.runtime.getManifest().browser_specific_settings?.gecko) request.data_collection = ["websiteContent"];
    const allowed = await extension.permissions.request(request);
    if (!allowed) throw new CoachError("Permission was declined for this provider.");
    if (!isCurrent()) return;

    const headers = { "Content-Type": "application/json" };
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify(coachRequestBody(settings, evidence)),
    }).catch((error) => {
      throw coachFetchError(error);
    });
    if (!res.ok) throw new CoachError(`Provider returned HTTP ${res.status}. Check the selected model and API key.`);
    const content = coachReplyText(await res.json());
    // A deeper check may have regraded the move, or settings changed, while the provider answered.
    if (isCurrent()) state.coachCache.set(ply, content);
  } catch (err) {
    console.warn("ChessBot: AI Coach request failed", err);
    if (isCurrent()) errorMessage = `AI Coach unavailable. ${coachErrorMessage(err)} See the local review above.`;
  } finally {
    // Only the live request for its move/grade/settings settles itself and updates the visible move.
    const settled = state.coachRequests.settle(token, { error: isCurrent() ? errorMessage : null });
    if (settled && state.currentPly === ply) renderAiCoach(ply);
  }
}

dom.explainMistakeBtn.addEventListener("click", explainCurrentMoveWithAi);

function openSettingsDrawer() {
  rememberFocus();
  dom.settingsBackdrop.classList.remove("hidden");
  dom.reportProblemLink.href = reportUrl();
  dom.settingsDrawer.classList.remove("hidden");
  dom.settingsSavedMsg.textContent = "";
  dom.boardSavedMsg.textContent = "";
  dom.closeSettingsBtn.focus({ preventScroll: true });
}

function closeSettingsDrawer() {
  dom.settingsBackdrop.classList.add("hidden");
  dom.settingsDrawer.classList.add("hidden");
  restoreFocus();
}

dom.settingsBtn.addEventListener("click", openSettingsDrawer);
dom.closeSettingsBtn.addEventListener("click", closeSettingsDrawer);
dom.settingsBackdrop.addEventListener("click", closeSettingsDrawer);

function clearKeyOnEndpointChange() {
  if (!dom.aiApiKeyInput.value || dom.aiApiKeyInput.value !== state.aiSettings.apiKey) return;
  try {
    if (coachEndpoint(dom.aiEndpointInput.value).origin === coachEndpoint(state.aiSettings.endpoint).origin) return;
  } catch {
    // Invalid or blank endpoints cannot use a stored key.
  }
  dom.aiApiKeyInput.value = "";
}

dom.aiPresetSelect.addEventListener("change", () => {
  const preset = AI_PRESETS[dom.aiPresetSelect.value];
  if (preset && dom.aiPresetSelect.value !== "custom") {
    dom.aiEndpointInput.value = preset.endpoint;
    dom.aiModelInput.value = preset.model;
    clearKeyOnEndpointChange();
  }
});
dom.aiEndpointInput.addEventListener("change", clearKeyOnEndpointChange);

dom.saveSettingsBtn.addEventListener("click", async () => {
  state.coachCache.clear();
  state.coachRequests.invalidate();
  state.humanForecasts.clear();
  state.humanForecastTried.clear();
  state.aiSettings = {
    preset: dom.aiPresetSelect.value,
    endpoint: dom.aiEndpointInput.value.trim(),
    model: dom.aiModelInput.value.trim(),
    apiKey: dom.aiApiKeyInput.value.trim(),
  };
  renderAiCoach(state.currentPly);

  try {
    await trainingArea.set({
      // The web version has no AI Coach: its address is shared, so an API key must never be stored there.
      ...(EDITION === "web" ? {} : { aiSettings: state.aiSettings }),
    });
    dom.settingsSavedMsg.textContent = "Saved locally.";
  } catch {
    dom.settingsSavedMsg.textContent = "Saved for this session.";
  }
});

async function loadSavedSettings() {
  // Board settings come from storage.local, or Web Storage outside the extension, the same keys Practice reads.
  try {
    adoptBoardPrefs(normalizeBoardPrefs(await trainingArea.get(BOARD_PREF_KEYS)));
  } catch {
    // Keep the default board.
  }
  try {
    const stored = await trainingArea.get([
      "aiSettings",
      "fallbackUsername",
      "lichessUsername",
      "soundEnabled",
      REVIEW_DEPTH_KEY,
    ]);
    dom.depthSelect.value = String(reviewDepthFrom(stored[REVIEW_DEPTH_KEY]));
    if (stored.aiSettings && EDITION !== "web") {
      state.aiSettings = migrateCoachSettings({ ...state.aiSettings, ...stored.aiSettings });
    }
    if (typeof stored.soundEnabled === "boolean") {
      state.soundEnabled = stored.soundEnabled;
    }
    updateSoundIcon();
    dom.aiPresetSelect.value = state.aiSettings.preset || "openai";
    dom.aiEndpointInput.value = state.aiSettings.endpoint;
    dom.aiModelInput.value = state.aiSettings.model;
    dom.aiApiKeyInput.value = state.aiSettings.apiKey || "";
    state.accounts = { chesscom: stored.fallbackUsername || "", lichess: stored.lichessUsername || "" };
    dom.fallbackUsernameInput.value = state.accounts.chesscom;
    dom.lichessUsernameInput.value = state.accounts.lichess;
  } catch {
    updateSoundIcon();
  }
}

dom.soundToggleBtn.addEventListener("click", async () => {
  state.soundEnabled = !state.soundEnabled;
  updateSoundIcon();
  try {
    await trainingArea.set({ soundEnabled: state.soundEnabled });
  } catch {
    // Ignore
  }
});

// ── Your accounts, and opening a game ─────────────────────────────────────────────────────────────
const ACCOUNT_KEYS = { chesscom: "fallbackUsername", lichess: "lichessUsername" };
const accountInputs = { chesscom: dom.fallbackUsernameInput, lichess: dom.lichessUsernameInput };

/** Save one username, or clear it with an empty name. Returns false for a name the site can't have. */
async function saveAccount(site, name) {
  const trimmed = name.trim();
  if (trimmed && !SITES[site].normalizeName(trimmed)) return false;
  state.accounts[site] = trimmed;
  accountInputs[site].value = trimmed;
  startPanel.setAccounts(state.accounts);
  // The open game and the open list may just have become the reader's own.
  refreshSide();
  renderPlayerStrips();
  renderGamesClaim();
  batchUi.sync();
  try {
    await trainingArea.set({ [ACCOUNT_KEYS[site]]: trimmed });
  } catch {
    // Kept for this visit.
  }
  return true;
}

/** A saved name changed: work out again which side of the open game is the reader's, and save its finished review. */
function refreshSide() {
  const { gameMeta: meta } = state;
  if (!meta || meta.example) return;
  const side = confirmedSide(meta, accountNames(meta));
  if (side === knownSide()) return;
  meta.sideKnown = Boolean(side);
  if (side && side !== meta.playedColor) {
    // The puzzles were the other side's.
    if (state.activeTab === "drills") switchTab("review");
    resetDrillProgress();
    meta.playedColor = side;
  }
  updateScoreboard();
  updateDrillBadgeCount();
  if (state.graded) {
    noteReader();
    followInvitation();
  }
  renderKeyMoments();
  refreshSelectedMove();
  // A review that is still running saves itself when it ends.
  if (state.isAnalyzing || !state.moveReviews.slice(1).every(Boolean)) return;
  const runId = state.analysisRunId;
  void recordReviewedGame(runId, state.reviewDepth).then(refreshSavedPuzzles);
}

for (const [site, input] of Object.entries(accountInputs)) {
  input.addEventListener("change", async () => {
    const saved = await saveAccount(site, input.value);
    dom.accountsSavedMsg.textContent = saved ? "Saved on this computer." : `That can't be a ${SITES[site].label} username.`;
  });
}

/** Load a game and review it. Returns text for the start panel when it can't be read. */
function openGame(payload) {
  const result = loadGameFromPayload(payload);
  if (!result.ok) return result.error;
  startPanel.close();
  startPanel.reset();
  rememberOpened(state.gameMeta);
  runFullAnalysis();
  return "";
}

/** Keep the game in "Opened before", and in this tab's address so a reload brings it back. */
async function rememberOpened(meta) {
  if (!meta || meta.example) return;
  // Only what opening it again needs: page state such as `source` stays out.
  const { gameId, url, pgn, timeClass, timeControl, rated, endTime, accuracies, playedColor, colorConfirmed, accountUsername, white, black } = meta;
  const side = ({ username, rating, result }) => ({ username, rating, result });
  let game = {
    gameId, url, pgn, timeClass, timeControl, rated, endTime, accuracies, playedColor, colorConfirmed, accountUsername,
    white: side(white), black: side(black),
  };
  // A paste is known by its moves, so pasting the same game again doesn't list it twice.
  if (!siteOfGame(gameId) && !String(gameId).startsWith("pasted:")) {
    game = { ...game, gameId: pastedGame(game, { key: await currentGameKey(), white: white.username, black: black.username }).gameId };
    if (state.gameMeta !== meta) return;
  }
  history.replaceState(null, "", `?recent=${encodeURIComponent(game.gameId)}`);
  void rememberRecentGame(trainingArea, game);
}

const startPanel = createStartPanel({
  clients: siteClients,
  on: {
    toggle: (open) => {
      dom.inspector.classList.toggle("is-start", open);
      if (open) closeGamesPanel({ focusStrip: false, restore: false });
    },
    player: ({ name, site }) => {
      openGamesPanel(SITES[site].normalizeName(name), { site, label: name.trim(), opener: dom.pastePgnBtn });
    },
    pgn: ({ pgn, side }) => openGame({
      gameId: `manual-${Date.now()}`, pgn, playedColor: side, colorConfirmed: Boolean(side), timeClass: "",
    }),
    game: openGame,
    recent: (id) => {
      const game = recentGames.find((entry) => String(entry.gameId) === id);
      return game ? openGame(game) : "That game is no longer saved.";
    },
    example: openExample,
    lichess: () => setLichessButton(true),
  },
});

let recentGames = [];
/** "vs Rival", from the reader's side when it is known. */
function recentRow(game) {
  const side = confirmedSide(game, accountNames(game));
  const [white, black] = [game.white?.username || "White", game.black?.username || "Black"];
  const summary = games.reviewIndex[game.gameId];
  const accuracy = side ? summary?.accuracy?.[side] : null;
  const label = SITES[siteOfGame(game.gameId)]?.label ?? "PGN";
  return {
    id: String(game.gameId),
    title: side ? `vs ${side === "w" ? black : white}` : `${white} vs ${black}`,
    meta: [label, game.endTime ? gameRowDate(game.endTime) : ""].filter(Boolean).join(" · "),
    accuracy: Number.isFinite(accuracy) ? accuracy.toFixed(1) : "",
  };
}

/** Show the start panel: before any game, or over the current one, which stays as it is until another opens. */
async function openStart({ error = "", focus = true } = {}) {
  startPanel.open({ focus, error, canClose: state.positions.length > 0 });
  try {
    const stored = await trainingArea.get("recentGames");
    recentGames = (Array.isArray(stored.recentGames) ? stored.recentGames : []).filter((game) => game?.pgn && game.gameId);
    await loadReviewIndex();
  } catch {
    recentGames = [];
  }
  startPanel.setRecent(recentGames.slice(0, 6).map(recentRow));
}
dom.pastePgnBtn.addEventListener("click", () => openStart());

/** The example: a finished review shipped with ChessBot, so its first screen needs no engine and no network. */
async function openExample() {
  const { payload, packed, engineName } = EXAMPLE_REVIEW;
  if (!loadGameFromPayload({ ...payload, example: true }).ok) return;
  startPanel.close();
  let snapshot = null;
  try {
    const stored = await unpackSnapshot(Uint8Array.from(atob(packed), (char) => char.charCodeAt(0)));
    if (snapshotFits(stored, { positions: state.positions, depth: stored.depth, engine: stored.engine })) snapshot = stored;
  } catch (error) {
    console.warn("ChessBot: the example review could not be read", error);
  }
  runFullAnalysis({ snapshot, engineName });
}

// The button on Lichess is off until the player asks for it: the browser then asks for access to lichess.org.
const LICHESS_ACCESS = { origins: ["https://lichess.org/*"] };
async function renderLichessButton() {
  let on = null;
  try {
    on = extension?.permissions ? await extension.permissions.contains(LICHESS_ACCESS) : null;
  } catch {
    on = null;
  }
  dom.lichessButtonField.classList.toggle("hidden", on === null);
  dom.lichessOnBtn.setAttribute("aria-pressed", String(on === true));
  dom.lichessOffBtn.setAttribute("aria-pressed", String(on === false));
  dom.lichessOnBtn.classList.toggle("active", on === true);
  dom.lichessOffBtn.classList.toggle("active", on === false);
  startPanel.setLichessOffer(on === false && Boolean(state.accounts.lichess || games.site === "lichess" || !state.accounts.chesscom));
}
async function setLichessButton(on) {
  try {
    // The request must be the first thing the click does, or the browser refuses to ask.
    if (on) await extension.permissions.request(LICHESS_ACCESS);
    else await extension.permissions.remove(LICHESS_ACCESS);
  } catch (error) {
    console.warn("ChessBot: could not change access to lichess.org", error);
  }
  renderLichessButton();
}
dom.lichessOnBtn.addEventListener("click", () => setLichessButton(true));
dom.lichessOffBtn.addEventListener("click", () => setLichessButton(false));

function stopAutoplay() {
  if (state.autoplayTimer) {
    clearInterval(state.autoplayTimer);
    state.autoplayTimer = null;
    updatePlayIcon(false);
  }
}

function toggleAutoplay() {
  if (state.autoplayTimer) {
    stopAutoplay();
    return;
  }
  if (state.drillActive) switchTab("review");
  if (state.currentPly >= state.positions.length - 1) {
    goToPly(0, false);
  }
  updatePlayIcon(true);
  state.autoplayTimer = setInterval(() => {
    if (state.currentPly >= state.positions.length - 1) {
      stopAutoplay();
      return;
    }
    goToPly(state.currentPly + 1, true, true);
  }, 850);
}

dom.navPlayBtn.addEventListener("click", toggleAutoplay);
dom.navFirstBtn.addEventListener("click", () => {
  stopAutoplay();
  if (state.drillActive) switchTab("review");
  goToPly(0, true);
});
dom.navPrevBtn.addEventListener("click", () => {
  stopAutoplay();
  if (state.exploring) exitVariation();
  else {
    if (state.drillActive) switchTab("review");
    goToPly(state.currentPly - 1, true, true);
  }
});
dom.navNextBtn.addEventListener("click", () => {
  stopAutoplay();
  if (state.drillActive) switchTab("review");
  goToPly(state.currentPly + 1, true, true);
});
dom.navLastBtn.addEventListener("click", () => {
  stopAutoplay();
  if (state.drillActive) switchTab("review");
  goToPly(state.positions.length - 1, true, true);
});

dom.flipBoardBtn.addEventListener("click", () => {
  if (!board) return;
  state.orientation = state.orientation === "w" ? "b" : "w";
  board.setOrientation(state.orientation === "b" ? COLOR.black : COLOR.white, !reducedMotion());
  renderCoordinates(dom.rankCoords, dom.fileCoords, state.orientation);
  renderPlayerStrips();
  updateEvalBar(state.currentPly);
  updateSquareBadgeOverlay(state.currentPly);
  renderShapeLayer();
  const pos = state.positions[state.currentPly];
  if (pos) updateCapturedPieces(pos.fen);
});

dom.snapBackBtn.addEventListener("click", () => {
  exitVariation();
  keepKeyboardPlace(dom.snapBackBtn);
});

dom.retryAnalysisBtn.addEventListener("click", () => runFullAnalysis());

dom.reanalyzeBtn.addEventListener("click", () => runFullAnalysis({ fresh: true }));

const isOpen = (element) => !element.classList.contains("hidden");

const CLOSE = {
  shortcuts: () => closeShortcuts(),
  settings: () => closeSettingsDrawer(),
  start: () => startPanel.close({ restoreFocus: true }),
  // From the list: close it and return to the player's strip.
  games: () => closeGamesPanel(),
  variation: () => exitVariation(),
  drills: () => switchTab("review"),
  recap: () => closeRecap({ redraw: true }),
  // From a game opened in the list: back to its row, filter and scroll kept.
  gamesReturn: () => backToGames(),
};

const COMMANDS = {
  back: () => stepBack(),
  forward: () => stepForward(),
  stay: () => {},
  // Enter takes the card's invitation.
  accept: () => dom.coachActionsRow.querySelector(".btn-primary")?.click(),
  first: () => { stopAutoplay(); goToPly(0, true); },
  last: () => { stopAutoplay(); goToPly(state.positions.length - 1, true, true); },
  play: () => toggleAutoplay(),
  flip: () => dom.flipBoardBtn.click(),
  threat: () => setThreat(!state.showThreat),
  retry: () => {
    if (state.drillActive) tryAgain();
    else if (dom.coachActionsRow.querySelector('[data-action="retry"]')) retryCurrentMove();
  },
  nextMoment: () => { if (!state.recap && !dom.guidedMomentBtn.disabled) dom.guidedMomentBtn.click(); },
  previousMoment: () => goToMoment(previousMoment(state.moments, state.recap ? Infinity : state.currentPly)?.ply),
  shortcuts: () => openShortcuts(),
};

document.addEventListener("keydown", (ev) => {
  // The board's square cursor, or the promotion picker, has already used this key.
  if (ev.defaultPrevented) return;
  const tag = (ev.target && ev.target.tagName) || "";
  const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  // A field keeps its keys, except that Escape still closes the Settings drawer it is in.
  if (inField && !(ev.key === "Escape" && dom.settingsDrawer.contains(ev.target))) return;

  if (ev.key === "Escape") {
    stopAutoplay();
    const target = escapeTarget({
      shortcuts: isOpen(dom.shortcutsBackdrop), settings: isOpen(dom.settingsDrawer), start: startPanel.isOpen && state.positions.length > 0,
      games: games.open, variation: state.exploring, drills: state.activeTab === "drills", recap: state.recap, gamesReturn: Boolean(state.gamesReturn),
    });
    if (!target) return;
    ev.preventDefault();
    CLOSE[target]();
    return;
  }

  // Browser shortcuts such as Cmd+F are not ChessBot's.
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if ([dom.shortcutsBackdrop, dom.settingsDrawer].some(isOpen)) return;
  // The games list and the start panel own their keys: nothing there steps, flips or plays the game on the board.
  if (dom.gamesPanel.contains(ev.target) || startPanel.contains(ev.target)) return;
  const command = reviewKeyCommand(
    { key: ev.key, onControl: tag === "BUTTON" || tag === "A" || tag === "SUMMARY" },
    { drilling: state.drillActive, recap: state.recap, ply: state.currentPly, lastPly: state.positions.length - 1 },
  );
  if (!command) return;
  ev.preventDefault();
  noteReader();
  COMMANDS[command]();
});

// ── Engine lines you can hover and click, as in Lichess's analysis board ─────────────────────────
// Each rendered line is registered by id; its move buttons carry the id and their index.
const lineRegistry = new Map();
let previewBoard = null;
let previewOrientation = null;
let previewButton = null;

/** Fill `container` with a line's moves. `basePly` is the game position the line starts from (null for a threat line). */
function renderLineMoves(container, id, basePly, steps, { previewOnly = false } = {}) {
  // A redrawn line never sends mouseout, so a preview of one of its old moves would stay up.
  if (previewButton && container.contains(previewButton)) hideLinePreview();
  lineRegistry.set(id, { basePly, steps, previewOnly });
  container.classList.toggle("is-preview-only", previewOnly);
  const frag = document.createDocumentFragment();
  steps.forEach((step, index) => {
    if (step.number) {
      const number = document.createElement("span");
      number.className = "line-num";
      number.textContent = step.number;
      frag.append(number);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "line-move";
    button.textContent = step.san;
    button.dataset.line = id;
    button.dataset.index = String(index);
    button.setAttribute("aria-label", previewOnly ? step.label : `${step.label}: show on the board`);
    frag.append(button);
  });
  container.replaceChildren(frag);
}

function lineStepFor(button) {
  const entry = lineRegistry.get(button.dataset.line);
  const index = Number(button.dataset.index);
  return entry?.steps[index] ? { entry, index, step: entry.steps[index] } : null;
}

function showLinePreview(button) {
  const found = lineStepFor(button);
  if (!found) return;
  const { step } = found;
  previewButton = button;
  dom.linePreview.classList.remove("hidden");
  const orientation = state.orientation === "b" ? COLOR.black : COLOR.white;
  if (!previewBoard) {
    previewBoard = createBoard(dom.linePreviewBoard, { orientation: state.orientation, position: step.fen, coordinates: false });
  } else {
    if (previewOrientation !== orientation) previewBoard.setOrientation(orientation, false);
    previewBoard.setPosition(step.fen, false);
  }
  previewOrientation = orientation;
  markPlayedMove(previewBoard, step.from, step.to);
  dom.linePreviewLabel.textContent = step.label;

  // Above the move when there is room, otherwise below; always inside the window.
  const rect = button.getBoundingClientRect();
  const width = dom.linePreview.offsetWidth;
  const height = dom.linePreview.offsetHeight;
  const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left + rect.width / 2 - width / 2));
  const top = rect.top - height - 8 >= 8 ? rect.top - height - 8 : Math.min(window.innerHeight - height - 8, rect.bottom + 8);
  dom.linePreview.style.left = `${left}px`;
  dom.linePreview.style.top = `${top}px`;
}

function hideLinePreview() {
  previewButton = null;
  dom.linePreview.classList.add("hidden");
}

function playLineMove(button) {
  const found = lineStepFor(button);
  hideLinePreview();
  if (!found || found.entry.previewOnly || state.drillActive || !state.positions.length) return;
  const { entry, index } = found;
  const uci = entry.steps.map((step) => step.uci);
  // A line starts from the position before a move; show that move, then the line from before it.
  if (state.currentPly !== entry.basePly + 1) goToPly(entry.basePly + 1, false);
  playVariationOnBoard(entry.basePly, [uci[index]], ARROW_BEST, uci.slice(0, index));
}

document.addEventListener("mouseover", (event) => {
  const button = event.target.closest?.(".line-move");
  if (button) showLinePreview(button);
});
document.addEventListener("mouseout", (event) => {
  const button = event.target.closest?.(".line-move");
  if (button && !button.contains(event.relatedTarget)) hideLinePreview();
});
document.addEventListener("focusin", (event) => {
  if (event.target.matches?.(".line-move")) showLinePreview(event.target);
});
document.addEventListener("focusout", (event) => {
  if (event.target.matches?.(".line-move")) hideLinePreview();
});
document.addEventListener("click", (event) => {
  const button = event.target.closest?.(".line-move");
  if (button) playLineMove(button);
});
document.addEventListener("scroll", hideLinePreview, true);

// ── Arrows and circles drawn with the right mouse button ──────────────────────────────────────────
// The player's brushes keep their colours. The engine's arrows (best, reply, threat) use the arrow component.
const SHAPE_STROKE = { green: "#15781b", red: "#882020", blue: "#003088", yellow: "#e68f00" };
let drawing = null;

const shapeKey = (fen) => (fen ? fen.split(" ").slice(0, 2).join(" ") : "");

function boardSquareAt(event) {
  const rect = dom.boardEl.getBoundingClientRect();
  return squareAt((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, state.orientation);
}

function shapeElement(shape, { pending = false } = {}) {
  const classes = ["shape", shape.to ? "shape-arrow" : "shape-circle"];
  if (pending) classes.push("shape-pending");
  if (!shape.to) {
    const { x, y } = squareCenter(shape.from, state.orientation);
    return createSvgEl("circle", { cx: x, cy: y, r: 0.46, stroke: SHAPE_STROKE[shape.color], class: classes.join(" ") });
  }
  const line = arrowLine(shape.from, shape.to, state.orientation, 0.5);
  return createSvgEl("line", {
    ...line, stroke: SHAPE_STROKE[shape.color], "marker-end": `url(#shape-head-${shape.color})`, class: classes.join(" "),
  });
}

/** The engine arrow of a playing line or a variation's best move, on `fen`; null clears it. */
function setLineArrow(arrow) {
  state.lineArrow = arrow ? { key: shapeKey(arrow.fen), from: arrow.from, to: arrow.to, kind: arrow.kind } : null;
  renderShapeLayer();
}

const arrowWidth = () => state.boardPrefs.arrowWidth;

/** The variation label's key: the glyph of the arrow on the board, beside the words that name it. */
function renderVariationLegend(kind) {
  const legend = dom.variationLegend;
  if (!legend) return;
  legend.replaceChildren(...(kind ? [buildSvg(legendParts(kind))] : []));
  legend.classList.toggle("hidden", !kind || !state.exploring);
}

function renderShapeLayer() {
  const layer = dom.shapeLayer;
  if (!layer) return;
  const key = shapeKey(state.shownFen);
  const shapes = [...(state.shapes.get(key) ?? [])];
  const children = [];
  // Bottom to top: the best or better arrow, the reply, the threat, then the player's own drawings.
  const engine = [];
  const answer = state.answerArrow?.key === key ? state.answerArrow : null;
  if (answer) engine.push({ ...answer, kind: answer.kind === "reply" ? "reply" : "best" });
  const line = state.lineArrow?.key === key ? state.lineArrow : null;
  if (line) engine.push(line);
  engine.sort((a, b) => (a.kind === "best" ? 0 : 1) - (b.kind === "best" ? 0 : 1));
  const threat = state.showThreat && threatView.key === key ? threatView.arrow : null;
  if (threat) engine.push({ ...threat, kind: "threat", minor: !threat.serious });
  if (shapes.length || drawing?.current) {
    const defs = createSvgEl("defs");
    for (const [color, stroke] of Object.entries(SHAPE_STROKE)) {
      const marker = createSvgEl("marker", {
        id: `shape-head-${color}`, viewBox: "0 0 10 10", refX: 0, refY: 5,
        markerWidth: 4, markerHeight: 4, orient: "auto", markerUnits: "strokeWidth",
      });
      marker.append(createSvgEl("path", { d: "M0,0 L10,5 L0,10 Z", fill: stroke }));
      defs.append(marker);
    }
    children.push(defs);
  }
  for (const arrow of engine) children.push(buildSvg(arrowParts(arrow, state.orientation, arrowWidth())));
  for (const shape of shapes) children.push(shapeElement(shape));
  if (drawing?.current) children.push(shapeElement(makeShape(drawing.from, drawing.current, drawing.color), { pending: true }));
  layer.replaceChildren(...children);
  renderVariationLegend(engine.find((arrow) => arrow.kind !== "threat")?.kind ?? null);
}

dom.boardThemeWrap.addEventListener("mousedown", (event) => {
  if (!state.shownFen) return;
  if (event.button === 0) {
    // A left click clears the drawings on this position, as on Lichess.
    if (state.shapes.delete(shapeKey(state.shownFen))) renderShapeLayer();
    return;
  }
  if (event.button !== 2) return;
  const square = boardSquareAt(event);
  if (!square) return;
  event.preventDefault();
  drawing = { from: square, current: square, color: shapeColor(event) };
  renderShapeLayer();
});
window.addEventListener("mousemove", (event) => {
  if (!drawing) return;
  const square = boardSquareAt(event) ?? drawing.current;
  if (square !== drawing.current) {
    drawing.current = square;
    renderShapeLayer();
  }
});
window.addEventListener("mouseup", (event) => {
  if (!drawing || event.button !== 2) return;
  const { from, color } = drawing;
  const to = boardSquareAt(event);
  drawing = null;
  if (to && state.shownFen) {
    const key = shapeKey(state.shownFen);
    const shapes = toggleShape(state.shapes.get(key) ?? [], makeShape(from, to, color));
    if (shapes.length) state.shapes.set(key, shapes);
    else state.shapes.delete(key);
  }
  renderShapeLayer();
});
dom.boardThemeWrap.addEventListener("contextmenu", (event) => event.preventDefault());

// ── Show threat (X): what the side that just moved would play if it could move again ────────────
const THREAT_DEPTH = 14;
const threatView = { runId: 0, key: null, arrow: null };

/** Search on the review pool while a review runs (ahead of its queue), otherwise on the main engine. */
function interactiveSearch(task) {
  if (enginePool) return enginePool.run(task, { priority: true });
  if (!engine) return Promise.reject(new Error("Stockfish has not started"));
  return task(engine);
}

/** The engine's evaluation of a position the page already searched, if any. */
function knownEval(fen) {
  if (state.positions[state.currentPly]?.fen === fen && state.evals[state.currentPly]) return state.evals[state.currentPly].eval;
  if (state.variationEval?.fen === fen) return state.variationEval.eval;
  return null;
}

function setThreat(enabled) {
  state.showThreat = enabled;
  dom.threatBtn.setAttribute("aria-pressed", String(enabled));
  dom.threatBtn.title = enabled ? "Hide threat (X)" : "Show threat (X)";
  refreshThreat();
}

async function refreshThreat() {
  const runId = ++threatView.runId;
  const fen = state.shownFen;
  threatView.key = shapeKey(fen);
  threatView.arrow = null;
  dom.threatBanner.classList.toggle("hidden", !state.showThreat || !fen);
  renderShapeLayer();
  if (!state.showThreat || !fen) return;

  const passed = threatFen(fen);
  const attacker = fen.split(" ")[1] === "w" ? "Black" : "White";
  dom.threatBanner.classList.add("is-minor");
  dom.threatEval.textContent = "";
  dom.threatLine.replaceChildren();
  if (!passed) {
    const inCheck = new Chess(fen).inCheck();
    dom.threatText.textContent = inCheck ? `${attacker} is already giving check.` : "The game is over in this position.";
    return;
  }
  dom.threatText.textContent = `Checking what ${attacker} threatens…`;
  const current = knownEval(fen);
  let result;
  try {
    result = await interactiveSearch(async (searchEngine) => {
      if (runId !== threatView.runId) return null;
      const threat = await searchEngine.analyzePosition(passed, THREAT_DEPTH, { multiPv: 1 });
      // Judging the threat needs the real position's evaluation too.
      const real = current ?? (runId === threatView.runId ? (await searchEngine.analyzePosition(fen, THREAT_DEPTH, { multiPv: 1 })).eval : null);
      return { threat, real };
    });
  } catch {
    if (runId === threatView.runId) dom.threatText.textContent = "Stockfish isn't ready yet. Try again in a moment.";
    return;
  }
  if (runId !== threatView.runId || !result) return;
  const { threat, real } = result;
  const steps = lineSteps(passed, threat.pv, 6);
  const verdict = describeThreat({
    attacker: passed.split(" ")[1], steps, threatEval: threat.eval, currentEval: real,
    // The six moves shown: a longer line picks up later trades that have nothing to do with the threat.
    tactic: findTactic(passed, threat.pv), gain: captureGain(passed, steps),
  });
  dom.threatText.textContent = verdict.headline;
  dom.threatBanner.classList.toggle("is-minor", !verdict.serious);
  dom.threatEval.textContent = steps.length ? formatEval(threat.eval) : "";
  dom.threatEval.title = "Stockfish's evaluation if the threat could be played";
  renderLineMoves(dom.threatLine, "threat", null, steps, { previewOnly: true });
  if (steps[0]) threatView.arrow = { from: steps[0].from, to: steps[0].to, serious: verdict.serious };
  renderShapeLayer();
}

dom.threatBtn.addEventListener("click", () => setThreat(!state.showThreat));

// ── Stepping: wheel on the board, and stepping back inside a variation ───────────────────────────
function stepBackInVariation() {
  stopBestLineAnimation();
  if (state.variationUci.length <= 1) {
    exitVariation();
    return;
  }
  state.variationUci.pop();
  state.variationMoves.pop();
  state.boardEpoch++;
  state.variationEvalRunId++;
  const sim = replayVariation(state.positions[state.variationBasePly], state.variationUci);
  setLineArrow(null);
  showPosition(sim.fen(), true);
  updateCapturedPieces(sim.fen());
  renderVariationBanner();
  evaluateVariationPosition();
}

function stepBack() {
  stopAutoplay();
  if (state.recap) {
    closeRecap({ redraw: true });
    return;
  }
  if (state.exploring) stepBackInVariation();
  else goToPly(state.currentPly - 1, true, true);
}

// One move per wheel notch. Trackpads send many small pixel deltas, so those add up to a step.
const WHEEL_STEP = 50;
let wheelTotal = 0;
dom.boardThemeWrap.addEventListener("wheel", (event) => {
  if (!state.positions.length || state.drillActive) return;
  event.preventDefault();
  wheelTotal += event.deltaMode === 0 ? event.deltaY : Math.sign(event.deltaY) * WHEEL_STEP;
  if (Math.abs(wheelTotal) < WHEEL_STEP) return;
  const forward = wheelTotal > 0;
  wheelTotal = 0;
  if (forward) {
    if (state.exploring) return;
    stopAutoplay();
    goToPly(state.currentPly + 1, true, true);
  } else {
    stepBack();
  }
}, { passive: false });

// ── Shortcut sheet (?) ────────────────────────────────────────────────────────────────────────────
function openShortcuts() {
  rememberFocus();
  dom.shortcutsBackdrop.classList.remove("hidden");
  dom.closeShortcutsBtn.focus();
}

function closeShortcuts() {
  dom.shortcutsBackdrop.classList.add("hidden");
  restoreFocus();
}

dom.shortcutsBtn.addEventListener("click", openShortcuts);
dom.closeShortcutsBtn.addEventListener("click", closeShortcuts);
dom.shortcutsBackdrop.addEventListener("click", (event) => {
  if (event.target === dom.shortcutsBackdrop) closeShortcuts();
});

// ── Annotated PGN export ──────────────────────────────────────────────────────────────────────────
function buildAnnotatedPgn() {
  const moves = [];
  for (let ply = 1; ply < state.positions.length; ply++) {
    const position = state.positions[ply];
    const before = state.positions[ply - 1];
    const review = state.moveReviews[ply];
    const grade = review && !review.book ? review.classification.key : null;
    // Each [%eval] is the position's own evaluation, as on the chart, so a comment's change runs from
    // the previous move's [%eval] to this one's.
    const after = state.evals[ply]?.eval ?? review?.playedEval ?? null;
    const comment = grade ? mistakeComment(grade, review.bestSan, commentReason(moveInsight(ply).text, position.move.color)) : "";
    moves.push({
      san: position.move.san,
      color: position.move.color,
      number: position.move.number,
      nag: grade ? GRADE_NAG[grade] : undefined,
      eval: after,
      clock: position.clock?.[position.move.color === "w" ? "whiteSeconds" : "blackSeconds"],
      comment: comment ? `${swingText(state.evals[ply - 1]?.eval, after)} ${comment}` : "",
      variation: comment ? lineSteps(before.fen, state.evals[ply - 1]?.pv, 8) : null,
    });
  }
  return annotatedPgn({
    headers: state.gameHeaders ?? {}, moves,
    annotator: annotatorTag({ version: APP_VERSION, engine: state.reviewEngine, depth: state.reviewDepth }),
  });
}

let exportStatusTimer = null;
function showExportStatus(text) {
  dom.exportStatus.textContent = text;
  clearTimeout(exportStatusTimer);
  exportStatusTimer = setTimeout(() => { dom.exportStatus.textContent = ""; }, 2500);
}

function updateExportButtons() {
  const ready = state.positions.length > 1 && !state.isAnalyzing;
  for (const button of [dom.copyPgnBtn, dom.downloadPgnBtn]) {
    button.disabled = !ready;
  }
  dom.copyPgnBtn.title = ready ? "Copy the game as PGN with evaluations, grades, and Stockfish's better lines"
    : "Available when the review finishes";
  // A review that stopped part-way has no turning point to share.
  shareBtn.disabled = !ready || !state.moveReviews.slice(1).every(Boolean);
  shareBtn.title = shareBtn.disabled ? "Available when the review finishes" : "Share an image or a link to this game";
  recapShareBtn.disabled = shareBtn.disabled;
  recapShareBtn.title = shareBtn.title;
}

dom.copyPgnBtn.addEventListener("click", async () => {
  const pgn = buildAnnotatedPgn();
  try {
    await navigator.clipboard.writeText(pgn);
    showExportStatus("Copied");
  } catch {
    // Some pages can't use the clipboard API; fall back to a selected text area.
    const area = document.createElement("textarea");
    area.value = pgn;
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    showExportStatus(copied ? "Copied" : "Copy failed");
  }
});

dom.downloadPgnBtn.addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([buildAnnotatedPgn()], { type: "application/x-chess-pgn" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = pgnFileName(state.gameHeaders ?? {});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showExportStatus("Saved");
});

// ── Sharing: an image of one moment, and a link that carries the game after "#" ───────────────────
const shareBtn = document.getElementById("shareBtn");
const recapShareBtn = document.getElementById("recapShareBtn");

/** The board's square colours as they are drawn, so a shared picture follows the theme in Settings. */
function boardColors() {
  const fill = (color, fallback) => {
    const square = dom.boardEl.querySelector(`.square.${color}`);
    return (square && getComputedStyle(square).fill) || fallback;
  };
  return { light: fill("white", "#f0ead6"), dark: fill("black", "#5f7d4e") };
}

const shareDialog = createShareDialog({
  onOpen: () => {
    stopAutoplay();
    rememberFocus();
  },
  onClose: restoreFocus,
  readReview: () => ({
    positions: state.positions, headers: state.gameHeaders, invitation: state.invitation, currentPly: state.currentPly,
    white: state.gameMeta.white, black: state.gameMeta.black, result: state.gameMeta.result, opening: state.gameMeta.opening,
    timeControl: state.gameMeta.timeControl, accuracy: state.gameAccuracy, orientation: state.orientation,
    colors: boardColors(), spriteUrl: `./vendor/cm-chessboard/assets/${PIECE_SETS[state.pieceSet]}`,
    note: EDITION === "web" ? `Reviewed with ${state.reviewEngine}` : undefined,
    momentOf: (ply) => {
      const review = state.moveReviews[ply];
      if (!review) return null;
      const { key, label, color } = displayClassification(review);
      return { grade: { key, label, color, ink: badgeTextColor(color) }, sentence: firstSentence(moveInsight(ply).text), reply: review.coachReply };
    },
  }),
});
for (const button of [shareBtn, recapShareBtn]) button.addEventListener("click", () => shareDialog.open());

let sharedLinkRun = 0;
/**
 * Load the game in the address's "#g=...". Returns { status } of "none", "loaded", "failed" with an error to show, or
 * "replaced" when another link was opened while this one was read. The address is cleaned up either way, so a reload
 * or a copied address never brings the game back by surprise.
 */
async function openSharedLink() {
  const code = sharedGameCode(location.hash);
  if (code === null) return { status: "none" };
  const run = ++sharedLinkRun;
  let error = "";
  try {
    const game = await decodeGame(code);
    if (run !== sharedLinkRun) return { status: "replaced" };
    shareDialog.close();
    const result = loadGameFromPayload(sharedGamePayload(game));
    if (result.ok) goToPly(game.ply, false);
    else error = LINK_MESSAGES.damaged;
  } catch (reason) {
    console.warn("ChessBot: could not open a shared link", reason);
    if (run !== sharedLinkRun) return { status: "replaced" };
    error = reason instanceof SharedLinkError ? reason.message : LINK_MESSAGES.damaged;
  }
  history.replaceState(null, "", location.pathname);
  return error ? { status: "failed", error } : { status: "loaded" };
}

/** A shared link opened in a tab that already shows ChessBot only changes the hash. */
async function openLinkInThisTab() {
  const { status, error } = await openSharedLink();
  if (status === "loaded") {
    startPanel.close();
    runFullAnalysis();
  } else if (status === "failed" && state.positions.length) {
    showTrainingNotice(error);
  } else if (status === "failed") {
    await openStart({ error });
  }
}

// ── The web version's own parts (edition-note.js); nothing here in the extension ──────────────────
const webEdition = setupEdition({
  area: trainingArea, engineName: ENGINE_NAME, userAgent: navigator.userAgent,
  reviewSection: document.getElementById("accuracySection"), settingsAnchor: document.getElementById("reportGroup"),
});
if (EDITION === "web") {
  dom.settingsBtn.title = "Settings";
  dom.depthSelect.title = `Search depth for ${ENGINE_NAME}`;
}

async function bootstrap() {
  renderDepthMenu();
  await loadSavedSettings();
  initBoard("w");
  applyWideLayout();
  renderPlayerStrips();
  renderReviewEmpty();
  renderMoveList();
  updateScoreboard();
  refreshPracticeBadge();

  startPanel.setAccounts(state.accounts);
  renderLichessButton();
  // A queue that a reload interrupted is offered, never started.
  void batch.offerStored();
  const params = new URLSearchParams(location.search);
  if (params.has("site")) startPanel.chooseSite(params.get("site"));
  globalThis.addEventListener("hashchange", openLinkInThisTab);
  const shared = await openSharedLink();
  if (shared.status === "replaced") return;
  if (shared.status === "loaded") {
    runFullAnalysis();
    return;
  }
  if (params.has("batch") && openOwnGamesForBatch(Number(params.get("batch")))) return;
  // A damaged link says so on the start panel, instead of opening whichever game was last reviewed.
  const startup = shared.status === "failed" ? { ...shared, source: "shared-link" }
    : await openStartupGame({ params, area: trainingArea, loadTraining, load: loadGameFromPayload });
  if (startup.missingGame) showTrainingNotice("That game is no longer saved for practice.");
  if (startup.status === "loaded") {
    // The Practice page links here with ?game=<gameKey>&ply=<ply> to open a saved game at that move.
    const ply = Number(params.get("ply"));
    if (startup.source === "practice" && Number.isInteger(ply)) goToPly(ply, false);
    runFullAnalysis();
    return;
  }
  dom.gameMetaSubtitle.textContent = "Private game review on this computer";
  await openStart({ error: startup.error ?? "", focus: startup.status !== "find" });
  if (startup.status === "find") {
    const { site, account = "" } = startup.request;
    await startPanel.find({ ...startup.request, account: account || state.accounts[site] || "", savedAccount: !account });
    // Found, failed or cancelled: a reload must not start this search again.
    void endOpenRequest(trainingArea, startup.id);
    if (new URLSearchParams(location.search).has("open")) history.replaceState(null, "", location.pathname);
  }
}

bootstrap();
