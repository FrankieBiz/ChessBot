# Graph Report - foxface  (2026-12-12)

## Corpus Check
- 141 files · ~268,596 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 3)

## Summary
- 1556 nodes · 3617 edges · 70 communities (69 shown, 1 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 210 edges (avg confidence: 0.87)
- Token cost: 575,559 input · 0 output

## Community Hubs (Navigation)
- Python research and training scripts
- Review page controller core
- Annotated PGN and human-move model
- Performance, difficulty and engine pool
- Training store persistence
- Content script test harness
- Opening book builder
- Weakness report and game insights
- Review guide and move display
- CI workflow
- Coach reasons explanations
- Chess.com content script
- Chess.com player games client
- Firefox manifest
- Variation and drill board state
- Practice page controller
- Spaced practice deck
- Stockfish engine wrapper
- Two-phase position analysis
- Tactical motif detection
- Review benchmark script
- Package manifest and dependencies
- Practical model and tactics
- Chrome manifest
- Practice and player games screenshots
- Deep check and drill mode
- Board theme and piece set settings
- Practice deck design spec
- Eval to win-probability maths
- Advantage chart
- Performance decision collector
- Build and review speed scripts
- Release history: tournament UI
- Review screenshots
- Practice deck implementation plan
- Human move collector
- Release history: opening book
- Benchmarks and search policy
- Local coach insight and material
- Grade icons
- Bug report template
- User-drawn board shapes
- Methodology and find-rate models
- Opening book lookup
- Chrome background worker
- Shared board setup
- Puzzle board input
- Firefox background script
- Contributing guide
- Validation and grading design
- Engine tests
- Chess.com game fetcher
- Accuracy model and expected score
- Privacy and AI coach
- Drill messages
- v3.6 and v3.7 review designs
- Feature request template
- Move list rendering
- Line and threat descriptions
- Changelog and review button
- Practice session building
- Cross-game weakness themes
- Coach card and deep check UI
- Training data records design
- Optional AI coach API
- Dependabot config
- Daily practice schedule design
- Issue template config
- Stockfish CLI worker
- Extension icon set

## God Nodes (most connected - your core abstractions)
1. `runFullAnalysis()` - 39 edges
2. `goToPly()` - 38 edges
3. `ChessBot README` - 29 edges
4. `loadGameFromPayload()` - 26 edges
5. `parseReviewGame()` - 23 edges
6. `StockfishEngine` - 22 edges
7. `FakeElement` - 21 edges
8. `loadCurrentPuzzle()` - 20 edges
9. `Game Review Page (review.html)` - 20 edges
10. `recordReviewedGame()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `Re-review keeps the first reviewedAt` --semantically_similar_to--> `puzzlesFromDecisions()`  [INFERRED] [semantically similar]
  docs/superpowers/plans/2026-11-24-practice-deck-and-weakness-report.md → deck.js
- `Puzzle best line stored as UCI pv and SAN lineSan` --references--> `puzzlesFromDecisions()`  [EXTRACTED]
  docs/superpowers/plans/2026-11-24-practice-deck-and-weakness-report.md → deck.js
- `Unverified outcome leaves the schedule untouched` --references--> `applyResult()`  [EXTRACTED]
  docs/superpowers/plans/2026-11-24-practice-deck-and-weakness-report.md → deck.js
- `Mistake types mapped from coach tags` --references--> `userDecisions()`  [EXTRACTED]
  docs/superpowers/plans/2026-11-24-practice-deck-and-weakness-report.md → weakness.js
- `Spaced-repetition practice deck` --references--> `puzzlesFromDecisions()`  [EXTRACTED]
  docs/superpowers/plans/2026-11-24-practice-deck-and-weakness-report.md → deck.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Practice deck scheduling rules** — docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_review_intervals, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_daily_cap, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_early_practice_rule, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_unverified_outcome, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_interleaving, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_failed_puzzle_requeue [INFERRED 0.85]
- **Weakness report findings** — docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_mistake_themes, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_main_focus, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_easy_mistake, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_low_clock_rule, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_unconverted_wins [EXTRACTED 1.00]
- **Training storage safeguards** — docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_per_key_storage, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_training_versioning, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_storage_pruning, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_web_storage_fallback, docs_superpowers_plans_2026_11_24_practice_deck_and_weakness_report_game_identity [INFERRED 0.85]
- **Search benchmarks against the depth-22 Stockfish reference** — docs_benchmarks_deeper_search_benchmark, docs_benchmarks_broad_pass_policy, docs_benchmarks_complete_search_handling, docs_benchmarks_deep_check_audit, docs_benchmarks_parallel_review_benchmark [EXTRACTED 1.00]
- **Scores built on the Lichess expected-score curve** — docs_methodology_lichess_win_curve, docs_methodology_move_grades, docs_methodology_game_accuracy, docs_methodology_decision_quality, changelog_lichess_curve_unification [INFERRED 0.85]
- **Mistake-to-practice pipeline (drills, spaced deck, weakness report)** — docs_methodology_mistake_explanations, docs_methodology_practice_drills, docs_methodology_practice_deck, docs_methodology_weakness_report [INFERRED 0.85]
- **Review-to-Practice Training Data Flow** — review_game_review_page, docs_superpowers_specs_2026_11_24_practice_deck_and_weakness_report_design_weakness_module, docs_superpowers_specs_2026_11_24_practice_deck_and_weakness_report_design_deck_module, docs_superpowers_specs_2026_11_24_practice_deck_and_weakness_report_design_training_store, practice_practice_page [INFERRED 0.85]
- **ChessBot 3.7 Review Workstreams** — docs_superpowers_plans_2026_11_24_v3_7_review_and_training_opening_explorer, docs_superpowers_plans_2026_11_24_v3_7_review_and_training_deep_check, docs_superpowers_plans_2026_11_24_v3_7_review_and_training_board_coaching, docs_superpowers_plans_2026_11_24_v3_7_review_and_training_performance_context [EXTRACTED 1.00]
- **Evidence-Gated Claims (intervals and sample sizes before user-facing claims)** — docs_superpowers_specs_2026_11_23_validation_and_rating_aware_grading_design_honesty_guard, docs_superpowers_specs_2026_11_24_v3_6_review_design_rating_source_policy, docs_superpowers_plans_2026_11_24_v3_7_review_and_training_performance_context, docs_superpowers_specs_2026_11_24_practice_deck_and_weakness_report_design_spec [INFERRED 0.75]
- **ChessBot browser-extension icon set (16/48/96/128 px variants of one knight logo)** — icons_icon_16, icons_icon_48, icons_icon_96, icons_icon_128 [INFERRED 0.85]
- **Mistake-to-Practice Learning Loop** — docs_images_review_player_games_move_classifications, docs_images_review_reply_arrows_mistake_review_panel, docs_images_review_reply_arrows_opponent_reply_arrow, docs_images_practice_puzzle_practice_mode, docs_images_practice_puzzle_daily_review_queue [INFERRED 0.85]
- **Engine Evaluation Display Surfaces** — docs_images_review_player_games_evaluation_bar, docs_images_review_reply_arrows_advantage_graph, docs_images_review_reply_arrows_game_accuracy, docs_images_review_reply_arrows_eval_swing_annotation, docs_images_review_player_games_stockfish_engine [INFERRED 0.85]
- **Post-game review feedback surfaces** — docs_images_review_turning_point_turning_point_card, docs_images_review_turning_point_game_accuracy, docs_images_review_turning_point_advantage_graph, docs_images_tournament_board_grades_move_grades_table, docs_images_tournament_board_grades_key_move_chips, docs_images_tournament_board_grades_inline_move_explanation [INFERRED 0.85]
- **Desktop review layout shell (shared across review screens)** — docs_images_review_turning_point_analysis_toolbar, docs_images_review_turning_point_moves_panel, docs_images_review_turning_point_review_sidebar, docs_images_review_turning_point_player_header, docs_images_review_turning_point_board_controls [INFERRED 0.85]
- **Mistake-to-practice learning loop** — docs_images_review_turning_point_turning_point_card, docs_images_review_turning_point_review_sidebar, docs_images_tournament_board_grades_retry_mistakes, docs_images_review_turning_point_analysis_toolbar [INFERRED 0.75]

## Communities (70 total, 1 thin omitted)

### Community 0 - "Python research and training scripts"
Cohesion: 0.06
Nodes (57): benchmark(), conformal_radius(), digest(), extract_game(), main(), measures(), model_predictions(), paired_mae_change() (+49 more)

### Community 1 - "Review page controller core"
Cohesion: 0.05
Nodes (67): computeACPL(), initialsFor(), pruneReviewIndex(), tally(), ACTION_LABELS, ANSWER_STROKE, ARROW_BEST, ARROW_COACH_REPLY (+59 more)

### Community 2 - "Annotated PGN and human-move model"
Cohesion: 0.07
Nodes (43): terminalPosition(), annotatedPgn(), clockTag(), escapeComment(), escapeTag(), evalTag(), GRADE_NAG, GRADE_WORD (+35 more)

### Community 3 - "Performance, difficulty and engine pool"
Cohesion: 0.06
Nodes (31): Report a problem (pre-filled GitHub bug form), computeDecisionQuality(), DIFFICULTY_COEFFICIENTS, clamp(), difficultyFeatures(), estimateDifficulty(), readLichessRatings(), ACCURACY_MODEL_VERSION (+23 more)

### Community 4 - "Training store persistence"
Cohesion: 0.09
Nodes (23): Training data versioning (newer data is read-only), BrokenArea, FullArea, MemoryArea, PruneFailsArea, QuotaArea, assertWritable(), gameKeyFor() (+15 more)

### Community 5 - "Content script test harness"
Cohesion: 0.06
Nodes (8): CONTENT_JS, createHarness(), FakeClassList, FakeElement, FakeStyle, matchCompound(), matchSingleSelector(), splitSelectorList()

### Community 6 - "Opening book builder"
Cohesion: 0.08
Nodes (29): [archiveDirectory, holdoutPath], archives, bookLimits, commonHeader, counts, edgeCount, exampleLimits, [, , exampleSha256] (+21 more)

### Community 7 - "Weakness report and game insights"
Cohesion: 0.10
Nodes (29): computeGameInsights(), PUZZLE_GRADES, 'Save my mistakes for practice' checkbox, computeGameAccuracy(), computeProGameAccuracy(), standardDeviation(), recordReviewedGame(), renderPersonalPerformance() (+21 more)

### Community 8 - "Review guide and move display"
Cohesion: 0.10
Nodes (32): formatEval(), lineSteps(), actionButton(), announceMove(), displayClassification(), evaluateVariationPosition(), ERROR_GRADES, evalScale() (+24 more)

### Community 9 - "CI workflow"
Cohesion: 0.06
Nodes (34): name, needs, runs-on, steps, concurrency, cancel-in-progress, group, jobs (+26 more)

### Community 10 - "Coach reasons explanations"
Cohesion: 0.14
Nodes (31): bestFacts(), castled(), CENTER, defenseOf(), describeError(), describeLoss(), explainError(), fileOf() (+23 more)

### Community 11 - "Chess.com content script"
Cohesion: 0.15
Nodes (32): activateGameWatchers(), createReviewButtonBlock(), createSparkleIcon(), createSpinner(), deactivateGameWatchers(), detectAccountUsername(), detectGameUsernames(), ensureWrapperAfter() (+24 more)

### Community 12 - "Chess.com player games client"
Cohesion: 0.13
Nodes (26): API_ROOT, avatarUrl(), ChessComError, CLASS_LABEL, createChessComClient(), getJson(), profile(), recentGames() (+18 more)

### Community 13 - "Firefox manifest"
Cohesion: 0.06
Nodes (30): action, default_icon, default_title, background, scripts, browser_specific_settings, gecko, gecko_android (+22 more)

### Community 14 - "Variation and drill board state"
Cohesion: 0.17
Nodes (31): clearVariationState(), commitBoardMove(), countCell(), evaluateDrillAttempt(), exitVariation(), gameMoveLabel(), getActiveChessInstance(), getActiveFen() (+23 more)

### Community 15 - "Practice page controller"
Cohesion: 0.14
Nodes (29): renderCoordinates(), dueCount(), isRepeat(), allPuzzles(), applySavedBoardTheme(), ARROW_BEST, board, BOARD_THEMES (+21 more)

### Community 16 - "Spaced practice deck"
Cohesion: 0.13
Nodes (25): addDays(), advanceQueue(), applyResult(), currentId(), DEFAULT_DAILY_CAP, isDue(), localDate(), newSchedule() (+17 more)

### Community 17 - "Stockfish engine wrapper"
Cohesion: 0.12
Nodes (19): StockfishEngine, auditDecisions(), difficultyBands, fullBatch(), phases, referenceComparison(), referenceDepth, ReferenceEngine (+11 more)

### Community 18 - "Two-phase position analysis"
Cohesion: 0.17
Nodes (27): agreesAtDepth(), analyzeDecision(), analyzeGamePosition(), compareRootMoves(), comparisonDepth(), DEEP_CHECK_PASSES, deepCheckDecision(), describePass() (+19 more)

### Community 19 - "Tactical motif detection"
Cohesion: 0.14
Nodes (24): attackedBy(), backRankMate(), BISHOP_RAYS, classify(), ERROR_GRADES, fileOf(), findTactic(), lineFrom() (+16 more)

### Community 20 - "Review benchmark script"
Cohesion: 0.10
Nodes (23): asResult(), cacheDir, collect(), count, defaultEngine, depth, engineId, enginePath (+15 more)

### Community 21 - "Package manifest and dependencies"
Cohesion: 0.09
Nodes (25): bugs, url, dependencies, chess.js@1.4.0, cm-chessboard@8.15.8, stockfish@19.0.1, description, engines (+17 more)

### Community 22 - "Practical model and tactics"
Cohesion: 0.13
Nodes (17): describePosition(), parseReviewGame(), CALIBRATION, clamp(), parseClockSeconds(), parseTimeControl(), practicalImpact(), trainingPriority() (+9 more)

### Community 23 - "Chrome manifest"
Cohesion: 0.09
Nodes (22): action, default_icon, default_title, background, service_worker, content_scripts, content_security_policy, extension_pages (+14 more)

### Community 24 - "Practice and player games screenshots"
Cohesion: 0.15
Nodes (21): Practice Puzzle Screenshot, Daily Puzzles Limit Setting, Hint and Show Answer Controls, Practice Mode (Puzzles From Own Mistakes), Weaknesses Tab, Review Screen With Player Games Panel Screenshot, Evaluation Bar, Move List With Classification Badges (+13 more)

### Community 25 - "Deep check and drill mode"
Cohesion: 0.13
Nodes (22): applyUciToFen(), cancelDeepCheck(), checkCurrentDecision(), clearPerformanceContext(), enableBoardInput(), exitDrillMode(), getPlayerMistakePlies(), loadCurrentDrillStep() (+14 more)

### Community 26 - "Board theme and piece set settings"
Cohesion: 0.13
Nodes (20): normalizePieceSet(), setPieceSet(), flaggedMoveText(), applyBoardTheme(), applyPieceSet(), bootstrap(), extractOpeningName(), gameRowDate() (+12 more)

### Community 27 - "Practice deck design spec"
Cohesion: 0.16
Nodes (20): board-setup.js Shared Board Factory, Charness, Tuffiash, Krampe, Reingold & Vasyukova (2005), Drill Judging Rules (judgeDrillAttempt, compareRootMoves, DRILL_ACCEPT_LOSS), Dunlosky et al. (2013) Improving Students' Learning With Effective Learning Techniques, Puzzle Screen, Spaced Mistake Deck, Practice Deck and Weakness Report Design (v3.5.0), ChessBot Brand Mark (green knight on dark rounded tile) (+12 more)

### Community 28 - "Eval to win-probability maths"
Cohesion: 0.18
Nodes (14): computeMoveCpLoss(), cpToWinProbability(), evalMoveWinLoss(), evalToCappedCpWhite(), evalToWinForColor(), evalToWinWhite(), GAME_ACCURACY_MODEL, IncompleteStockfishSearch (+6 more)

### Community 29 - "Advantage chart"
Cohesion: 0.22
Nodes (16): advantagePoints(), areaPath(), formatSeconds(), linePath(), moveLabel(), moveTimes(), phaseDivisions(), plyAt() (+8 more)

### Community 30 - "Performance decision collector"
Cohesion: 0.12
Nodes (14): candidates, completion, flush(), headers, jobs, moves, perBand, ratingBand() (+6 more)

### Community 31 - "Build and review speed scripts"
Cohesion: 0.12
Nodes (11): depth, engines, games, newEngine(), rootDir, sequential(), { values: args }, browsers (+3 more)

### Community 32 - "Release history: tournament UI"
Cohesion: 0.16
Nodes (18): Extension store naming history, One interaction vocabulary (motion and press tokens), Move grade badges and glyphs, Tournament board theme and Staunton pieces (default), ChessBot 3.8.0 (parallel engines, named tactics, mistake reasons), ChessBot 3.8.4 (Tournament theme, grade icons, flat UI), ChessBot 3.9.0 (review reading rework), Code of Conduct (+10 more)

### Community 33 - "Review screenshots"
Cohesion: 0.21
Nodes (18): Screenshot: Game Review with Turning Point (Italian Game, blitz), Advantage graph (evaluation over time), Analysis toolbar (Depth, Re-analyze, Load PGN, Practice), Board navigation controls and keyboard shortcut bar, Game Accuracy panel, Moves panel with per-move grade icons, Player header (photo, rating, Games link), Review sidebar (Review / Mistakes tabs) (+10 more)

### Community 34 - "Practice deck implementation plan"
Cohesion: 0.14
Nodes (13): Browser check (Task 12), ChessBot v3.5.0 release, Practice Deck and Weakness Report Design Spec, Dunlosky et al., 2013 (effective learning techniques), Live Stockfish move checks with drill rules, fix/miss-blunder-grading branch, Open game deep link (?game=&ply=), Morphy Opera Game test PGN (+5 more)

### Community 35 - "Human move collector"
Cohesion: 0.14
Nodes (16): count, decisions(), done, lichessDecisionSource(), lichessGames(), next(), pickDecision(), reused (+8 more)

### Community 36 - "Release history: opening book"
Cohesion: 0.18
Nodes (16): ChessBot 3.3.0 (first version in repository), ChessBot 3.7.0 (opening study, Deep Check), Optional Deep Check audit (v3.7), Opening book coverage benchmark (3.6), Opening explorer and expanded coverage benchmark (3.7), Book moves (bundled opening book), Local Stockfish.js WASM engine workers, chess.js (+8 more)

### Community 37 - "Benchmarks and search policy"
Cohesion: 0.20
Nodes (14): ChessBot 3.6.0 (opening book, complete comparisons), Benchmarks, Broad-pass policy benchmark (grade at risk rule), Complete-search result handling benchmark (v3.6), Deeper-search benchmark (depth-22 reference, v3.2 vs v3.3), Maia-2 (rating-conditioned move prediction), Parallel two-phase review timing benchmark, Regan and Haworth, Intrinsic Chess Ratings (+6 more)

### Community 38 - "Local coach insight and material"
Cohesion: 0.17
Nodes (12): computeCapturedAndMaterial(), generateLocalCoachInsight(), PIECE_NAMES, STARTING_COUNTS, UNICODE_PIECES, PIECE_VALUES, describeTactic(), points() (+4 more)

### Community 39 - "Grade icons"
Cohesion: 0.17
Nodes (11): CLASSIFICATIONS, bang(), bang12(), dot(), GRADE_GLYPHS, GRADE_GLYPHS_SMALL, query(), query12() (+3 more)

### Community 40 - "Bug report template"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, render, value, body, attributes (+7 more)

### Community 41 - "User-drawn board shapes"
Cohesion: 0.25
Nodes (13): arrowLine(), makeShape(), SHAPE_COLORS, shapeColor(), squareAt(), squareCenter(), toggleShape(), boardSquareAt() (+5 more)

### Community 42 - "Methodology and find-rate models"
Cohesion: 0.25
Nodes (13): ChessBot 3.4.0 (missed mates, move-level human model), ChessBot 3.5.0 (Practice page, weakness report, repo docs), Cohort find-rate model benchmark, Move-level find-rate model benchmark (v3.4), How ChessBot works (methodology), Dunlosky et al., 2013 (effective learning techniques), Human-choice find-rate model (softmax over legal moves), Missed mate grading (Miss) (+5 more)

### Community 43 - "Opening book lookup"
Cohesion: 0.20
Nodes (11): BOOK_GRADES, bookForReview(), BOOK_MAX_PLY, BOOK_POSITIONS, GAME_BOOK_MAX_PLY, findBookMoves(), positionKey(), UNNAMED_OPENING (+3 more)

### Community 44 - "Chrome background worker"
Cohesion: 0.24
Nodes (13): buildGamePayload(), detectPlayedColor(), fetchGameWithRetry(), fetchMonthlyGames(), fetchPlayerArchives(), findGameById(), getRecentYearMonths(), isValidUsername() (+5 more)

### Community 45 - "Shared board setup"
Cohesion: 0.16
Nodes (8): createBoard(), DEFAULT_PIECE_SET, keepFitted(), PIECE_SETS, PLAYED_FROM, PLAYED_TO, requestPromotion(), cm-chessboard 8.15.8

### Community 46 - "Puzzle board input"
Cohesion: 0.22
Nodes (14): clearPlayedMove(), markPlayedMove(), puzzlePosition(), puzzleReview(), commitMove(), finishPuzzle(), handleBoardInput(), judgeAttempt() (+6 more)

### Community 47 - "Firefox background script"
Cohesion: 0.24
Nodes (13): buildGamePayload(), detectPlayedColor(), fetchGameWithRetry(), fetchMonthlyGames(), fetchPlayerArchives(), findGameById(), getRecentYearMonths(), isValidUsername() (+5 more)

### Community 48 - "Contributing guide"
Cohesion: 0.15
Nodes (11): Continuous integration (Node.js 24 and 26, both browser packages), Contributing Guide, Conventional Commits, Development setup (Node.js 24+, zip, Python for research), Chrome and Firefox with separate manifests in browsers/, Tests with node:test in tests/, Versions and release process, Build from source (npm ci, test, build) (+3 more)

### Community 49 - "Validation and grading design"
Cohesion: 0.21
Nodes (13): benchmark-review.mjs Reference Pass, Bootstrap Confidence Interval Evaluator, Chess.com Holdout Sample (sample-chesscom.py), Benchmark CI Guard (npm run bench:guard), Deep-Engine Reference Ground Truth (Stockfish 19, depth 22, 3 PV), Difficulty Model (difficulty-model.js), Hard to Find / Expected at Your Level Qualifier, Human Move Model (human-move-model.js) (+5 more)

### Community 50 - "Engine tests"
Cohesion: 0.15
Nodes (5): gameMoveScore(), move, SlowWorker, TestWorker, CHESSCOM_ACCURACY_FIXTURES

### Community 51 - "Chess.com game fetcher"
Cohesion: 0.15
Nodes (6): order(), perPlayer, seen, target, usernames, { values: args }

### Community 52 - "Accuracy model and expected score"
Cohesion: 0.24
Nodes (10): ChessBot 3.8.1 (unified Lichess expected-score curve), ChessBot 3.8.2 (Chess.com CAPS2-compatible accuracy), Chess.com CAPS2 accuracy (proprietary), Chess.com-compatible game accuracy fit, Lichess-style accuracy blend (volatility-weighted + harmonic mean), Practical impact calibration benchmark, Decision Quality score (100 minus RMS loss), Game accuracy and ACPL (+2 more)

### Community 53 - "Privacy and AI coach"
Cohesion: 0.27
Nodes (10): ChessBot 3.10.1 (store listing release), AI explanation presets (GPT-6.2 Sol, DeepSeek V4.1 Flash, Gemini 4 Hydrogen), ChessBot Privacy Policy, AI Coach outbound request data, Local extension storage (storage.local), Runtime host permission for AI endpoint, AI Coach (optional), Security Policy (+2 more)

### Community 54 - "Drill messages"
Cohesion: 0.24
Nodes (8): DRILL_ACCEPT_LOSS, drillHint(), drillPrompt(), drillRejection(), drillSuccess(), judgeDrillAttempt(), mateReview, plainReview

### Community 55 - "v3.6 and v3.7 review designs"
Cohesion: 0.23
Nodes (11): CC0 Opening Book Expansion (build-opening-book.mjs), Chess.com Capability Gap Audit, Bundled Opening Explorer (opening-explorer.js), Peer-Relative Performance Context (performance.js), ChessBot 3.7 Review and Training Plan, Book Move Label, Miss vs Blunder Priority (20-point severity boundary), ChessBot 3.6 Review Design (+3 more)

### Community 56 - "Feature request template"
Cohesion: 0.17
Nodes (11): description, label, body, attributes, id, type, validations, description (+3 more)

### Community 57 - "Move list rendering"
Cohesion: 0.18
Nodes (12): build(), gradeIcon(), applyWideLayout(), badgeTextColor(), createMoveCell(), hideLinePreview(), highlightActiveMoveInList(), renderBreakdownTable() (+4 more)

### Community 58 - "Line and threat descriptions"
Cohesion: 0.26
Nodes (9): captureGain(), describeThreat(), lineText(), materialBalance(), scoreFor(), SIDE, threatFen(), VALUE (+1 more)

### Community 59 - "Changelog and review button"
Cohesion: 0.24
Nodes (10): ChessBot Changelog, Desktop three-column layout (from 1200px), Keep a Changelog and Semantic Versioning, Chess.com review button injection robustness, ChessBot 3.10.0 (players beside the board), ChessBot 3.8.3 (review button injection fix), ChessBot 3.8.5 (duplicate review button fix), Requests to Chess.com public API (+2 more)

### Community 60 - "Practice session building"
Cohesion: 0.24
Nodes (8): buildSession(), byDue(), interleave(), Theme practice sessions, startSession(), stopLine(), switchTab(), reportFilter()

### Community 61 - "Cross-game weakness themes"
Cohesion: 0.25
Nodes (8): Easy-position mistakes (find chance >= 70%), 'Your main focus' label, Mistake types mapped from coach tags, Unconverted wins (expected score >= 85, not won), Cross-game weakness report, per100(), weaknessReport(), weightedMean()

### Community 62 - "Coach card and deep check UI"
Cohesion: 0.25
Nodes (9): Board Coaching from Legal Engine Continuations (coach-evidence.js), Per-Move Deep Check (deepCheckDecision), Complete MultiPV Iteration Rule and Uncertain Grades, Grade Checking Indicator, Coach Card (Selected Move), Coach Reply Evidence and Play Reply Line, Deep Check Controls, Settings and AI Coach Drawer (+1 more)

### Community 63 - "Training data records design"
Cohesion: 0.33
Nodes (9): Coach Tag to Weakness Theme Mapping, Game Identity (chesscom:<id> or pgn:<sha256>), Game Summary Record, Low-Clock Rule (max 15 s or 10% of base time), Puzzle Record, training-store.js Storage Layer, weakness.js Pure Report Logic, Weakness Report (+1 more)

### Community 64 - "Optional AI coach API"
Cohesion: 0.46
Nodes (6): AI_PRESETS, coachEndpoint(), coachRequestBody(), migrateCoachSettings(), clearKeyOnEndpointChange(), explainCurrentMoveWithAi()

### Community 65 - "Dependabot config"
Cohesion: 0.29
Nodes (6): interval, updates, directory, package-ecosystem, schedule, version

### Community 66 - "Daily practice schedule design"
Cohesion: 0.40
Nodes (6): Daily Practice Session (dailyCap and interleaving), deck.js Pure Deck Logic, Fixed-Interval Schedule (1, 3, 7, 21, 60 days), Theme Practice Session, Daily Puzzles Cap Input, Today Session Panel

### Community 67 - "Issue template config"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 69 - "Extension icon set"
Cohesion: 0.40
Nodes (5): ChessBot Icon 128px (green knight on dark rounded square), Green Chess Knight Logo (brand mark), ChessBot Icon 16px (toolbar/favicon size), ChessBot Icon 48px (green knight on dark rounded square), ChessBot Icon 96px (green knight on dark rounded square)

## Knowledge Gaps
- **34 isolated node(s):** `Easy-position mistakes (find chance >= 70%)`, `Unconverted wins (expected score >= 85, not won)`, `Training data versioning (newer data is read-only)`, `'Save my mistakes for practice' checkbox`, `Morphy Opera Game test PGN` (+29 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 443 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `ChessBot README` connect `Release history: tournament UI` to `Release history: opening book`, `Benchmarks and search policy`, `Methodology and find-rate models`, `Contributing guide`, `Accuracy model and expected score`, `Privacy and AI coach`, `Changelog and review button`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **What connects `Easy-position mistakes (find chance >= 70%)`, `Unconverted wins (expected score >= 85, not won)`, `Training data versioning (newer data is read-only)` to the rest of the system?**
  _34 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Python research and training scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.06067845198279981 - nodes in this community are weakly interconnected._
- **Why does `Move-level find-rate model benchmark (v3.4)` connect `Methodology and find-rate models` to `Python research and training scripts`, `Annotated PGN and human-move model`, `Human move collector`, `Benchmarks and search policy`, `Chess.com game fetcher`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `Review page controller core` be split into smaller, more focused modules?**
  _Cohesion score 0.046948356807511735 - nodes in this community are weakly interconnected._
- **Why does `ChessBot Review button on Chess.com` connect `Changelog and review button` to `Release history: tournament UI`, `Chess.com content script`, `Release history: opening book`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `Annotated PGN and human-move model` be split into smaller, more focused modules?**
  _Cohesion score 0.0701344243132671 - nodes in this community are weakly interconnected._