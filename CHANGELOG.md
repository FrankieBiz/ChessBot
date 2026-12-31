# Changelog

All notable changes to ChessBot are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [4.0.1] - 2026-12-31

The same as [4.0.0](https://github.com/FrankieBiz/ChessBot/releases/tag/v4.0.0), with two corrections for Firefox.

### Changed

- **Firefox now says what ChessBot sends.** To find your games and show profile photos, ChessBot sends players' names and game IDs to Chess.com and Lichess. The Firefox package used to declare that it needs no data. It now declares "browsing activity" and "website content", so Firefox tells you when you install, and may ask you to accept it before it updates. What ChessBot sends hasn't changed; [PRIVACY.md](PRIVACY.md) lists all of it.
- **ChessBot stays out of Firefox's private windows.** It saves the games you open, and nothing from a private window should be saved.

## [4.0.0] - 2026-12-31

ChessBot 4.0 works with Lichess as well as Chess.com, runs in the browser without being installed, and teaches more from each mistake. You can try it at https://frankiebiz.github.io/ChessBot/.

### Added

- **Lichess.** Choose Lichess and type a name to see that player's recent games, or paste a link to a game. Lichess games get the same review, practice and Weaknesses as Chess.com games. You can also turn on a **ChessBot Review** button for finished games on Lichess. It is off until you do, and your browser asks for permission first.
- **One box to start.** The start screen takes a player's name, a game link or a PGN, from either site. If you have no game at hand, open the example review. It is there at once.
- **What if they take?** Sometimes the better move seems to lose a piece. This button plays the capture and shows what happens next.
- **Review many games in one go.** Pick your last 10 or 20 games and let ChessBot work through them. You can pause and carry on later. At the end, **What keeps happening** shows the mistakes that repeat. These reviews use a faster, shallower search, and opening a game gives it the full one.
- **Share a review.** Copy or save an image of the turning point, or copy a link that opens the game for someone else, even if they don't have ChessBot. The image is drawn on your computer. The game travels inside the link and isn't uploaded, so anyone with the link can read it. You can hide the players' names in both.
- **A web version.** The same review and practice pages work in a browser, on a phone too, with nothing to install. It runs Stockfish 19 lite, which has a smaller network, so some grades can differ from the extension's. It says so on the page. AI Coach is in the extension only.
- **Key moments and a recap.** As soon as every move has a grade, the board opens on your turning point. **Next key moment** takes you through the moves that mattered, up to eight, and ends with a recap: the result, both accuracies, those moves and what was saved for practice.
- **What a mistake cost, in words.** "You were ahead (+2.8). Now you are behind (−2.9)."
- **Clocks beside the board.** Both players' clocks show the time they had at each move, for every game that recorded it.
- **Accuracy over time and results by opening.** Both are new in Practice, under Weaknesses. Games you reviewed before count too.
- **Something to practice on day one.** New mistakes used to wait until the next day. Now you can go through them straight away, without changing their schedule.
- **A name and summary in 16 languages.** The stores and your browser's list of extensions show them in your language. The app itself is still in English.

### Changed

- **Retry makes you think first.** The answer stays hidden until you find it or ask for it, on the review and in Practice. After a wrong try, ChessBot plays the reply that refutes it and says what goes wrong, instead of showing only a number.
- **A bigger board that stays put.** The board now takes the room the window has, and progress, notices and lines no longer push it around. On a phone it fills the width of the screen.
- **Praise that says something.** A good move used to get a fixed sentence about pressure and control. Now it gets a fact that was checked on the board, or it says plainly that the move was Stockfish's choice.
- **A game you have reviewed opens at once.** ChessBot keeps Stockfish's results for your last 500 reviewed games on your computer and shows the same grades again without another search.
- **The engine starts faster.** All engines share one copy of Stockfish instead of each loading its own. You can see the progress, and if the engine can't start, ChessBot says so straight away.
- **Games that have just ended.** Chess.com can take a few minutes to publish a game. ChessBot now keeps checking and opens the game when it appears, so you don't have to click again.
- **The toolbar button knows where you are.** On a finished game it opens that game's review. Anywhere else it opens the start screen.
- **A new store name: ChessBot: Free Chess Review & Analysis.** It replaces ChessBot: Offline Game Review. Your games, settings and practice progress stay as they are.
- **Clearer errors for a PGN that can't be read.** ChessBot says which move is the problem, or that the paste holds several games.
- **The privacy policy covers all of this.** [PRIVACY.md](PRIVACY.md) lists the requests to Lichess, the saved reviews, what a share link contains and how the web version is hosted.

### Fixed

- A review goes on when one of the Stockfish engines crashes, instead of stopping.
- A game opened from its site, from a link and as a PGN is one game in Practice, not three. A PGN copied before the game ended no longer stands in for the finished game.
- Clocks are kept for classical and very short games, and for a PGN without a time control. They used to be dropped.
- An explanation no longer counts a promoted pawn as a piece won, or a trade that is still going on as a loss.
- The annotated PGN names the depth the review used, and gives the reason for a mistake when ChessBot found one.
- The ChessBot Review button on Chess.com no longer depends on the site being in English.

**Permissions.** ChessBot now also uses `activeTab`, to read the address of the page when you select the toolbar button, and `scripting`, to add the Lichess button if you turn it on. Neither shows a warning, and updating doesn't turn the extension off.

### For contributors

- A tag now builds and publishes the GitHub release, with checksums and the notes from this file. Uploads to the stores stay a separate, manual step. See [docs/releasing.md](docs/releasing.md).
- The store texts are in [`store/`](store/README.md), one file for each store, with translations.
- The README is half as long, and links to both stores.

## [3.14.0] - 2026-12-16

This release keeps Chess.com lookups searching older months when one month fails, fits and centres the board on desktop, and updates the bundled Stockfish.js package to 19.0.2. The repository also gains a Chrome Web Store listing kit.

### Added

- **A Chrome Web Store listing kit.** [CHROME_WEB_STORE_LISTING.md](CHROME_WEB_STORE_LISTING.md) and the `chrome-web-store/` folder hold the store copy, the privacy and data-use answers, five screenshots, two promo tiles and the store icon. The data-use answers list the AI API key under Authentication information, and the listing describes game accuracy as ChessBot's own estimate.

### Changed

- **Stockfish.js 19.0.2.** The bundled engine package is updated from Stockfish.js 19.0.1 to 19.0.2, and the engine's `SOURCE.txt` in the extension now points to the 19.0.2 source.
- **Dependency checks.** Dependabot now checks the npm packages monthly as well as the GitHub Actions, and CI uses `actions/checkout` v7 and `actions/upload-artifact` v7.

### Fixed

- **Chess.com lookups keep searching older months past a failed month.** One error used to end the whole older-month search, so a single HTTP 500 showed the server error even when a later month held the game, and only the first player's archive list was read. Each archive list and month is now requested on its own, every candidate player's archive list is read (up to six older months each, inside the same 25 s budget), and older-month errors are reported only when nothing older could be read. An HTTP 429 still stops the lookup at once. This fixes the older-month HTTP 500 known issue from 3.13.0.
- **The board sits centred in its frame on desktop.** At 1200 px and wider the board overflowed its frame's right padding by 4 px. On Practice an empty rail track also pushed the board right. The frame now has 16 px of padding on every side, and Practice's board reaches its 576 px size on a laptop.
- **The review fits a laptop window.** The board's height budget now counts the shortcut row, so the page no longer scrolls by a few pixels and the row is no longer cut off at the bottom of the window.
- **The Advantage chart's phase labels are readable.** "Middlegame" and "Endgame" now sit along the bottom of the chart, over the series, instead of under White's ivory fill.
- **Long player names show in full in Game accuracy.** Between 981 and 1199 px each player has their own row, as on wider screens, so a name is no longer cut to its first letter.
- **The focus ring on Depth and Daily puzzles goes round the whole control,** instead of squeezing between the field and the control's border.

**Known issues.** The other three known issues listed for 3.13.0 (`N6`, `M3` and the `analysis.js:203` spread `RangeError`) are not addressed in this release.

## [3.13.0] - 2026-12-14

This release fixes Chess.com lookups in Firefox, hardens network timeouts and retries, and keeps PGN parsing, Stockfish workers, Practice storage, AI Coach requests, and long game reviews reliable under heavy or malformed input.

### Fixed

- **Chess.com lookups in Firefox.** Removed the custom `User-Agent` header on Firefox requests that triggered rejected CORS preflight checks and `"NetworkError when attempting to fetch resource."` failures.
- **Bounded Chess.com timeouts, retries, and error reporting.** Lookups now run one at a time per game with an immediate first request (fixing an unintended 3 s initial pause), 8 s per-request timeouts within a 25 s overall budget (and 15 s timeouts in Player games), `Retry-After` rate-limit handling on HTTP 429, strict `api.chess.com` archive URL validation, stack-safe reading of large monthly archives, and readable error messages instead of masking failed requests as "not found yet."
- **Stockfish WASM worker recovery.** Worker startup failures now fail fast (20 s silent-init timeout) and requeue waiting work on healthy engines while preserving queue order, rather than stalling for 60 s or failing every queued task on a broken primary worker. Engine root-move validation and legal-line grading guards also reject malformed engine moves.
- **PGN parsing and draw-rule safety.** Fixed catastrophic regex backtracking on unterminated quoted tags, capped games at 1,200 plies to prevent quadratic memory growth, unescaped quoted and backslash-escaped tags cleanly on export round-trips, rejected conflicting duplicate player tags and multi-game pastes with clear errors, enforced automatic draw rules (checkmate, stalemate, fivefold repetition, 75-move rule, and insufficient material) against contradictory `Result` tags or moves played past a draw, and neutralized markup-like tag text.
- **Practice storage quota and rollback protection.** Practice saves now account for size in UTF-8 bytes, refuse single games that exceed the storage budget before touching existing data, and roll back partial changes if a retry save fails so previously saved games and cards are preserved. Read errors are surfaced clearly instead of silently returning empty state.
- **AI Coach per-request isolation.** AI Coach explanations, loading indicators, and errors are bound to the active review run and move, preventing stale or overlapping replies from overwriting another move's card, and non-text or failed responses show ChessBot wording.
- **Practice deep-link and startup error handling.** Opening a broken or invalid Practice deep link now displays a clear error instead of silently falling back to an unrelated `activeGame`, and unexpected startup or rating-lookup errors are caught and surfaced cleanly.

### Changed

- **Faster UI updates during long reviews.** Long games (such as 500-move reviews) patch only the newly graded moves in place and skip off-screen row layout work instead of rebuilding the entire move list on every progress tick.

**Known issues.** Four edge cases remain deferred past 3.13.0:
- Cross-tab `activeGame` startup cleanup race (`N6`).
- Raw PGN input size cap ahead of `chess.js` (`M3`).
- Pre-existing older-month HTTP 500 fallback loop.
- `analysis.js:203` spread `RangeError` when a PGN contains 130,000+ duplicate player tag names.

## [3.12.0] - 2026-12-12

This release draws clearer arrows on the board and puts the board options first in settings. It also fixes the Today screen and tightens touch targets, reduced motion and page colours.

### Added

- **A shared arrow component with its own tokens.** Each arrow has a casing so it reads on any square colour. A dot marks the origin of a reply. A threat is a dashed arrow, and a minor threat is shown by a thinner width. A legend in the Threat pill explains each style.
- **A Board section at the top of the settings drawer.** You can set the arrow width, choose the arrow colours, including a colour-blind-friendly preset, and show or hide the board coordinates.
- **Board settings are saved on your device.** They stay in sync across your open ChessBot pages.

### Changed

- **Variation arrows and Practice arrows use the shared shape layer.** They now look and behave like the arrows on the review board.
- **The grade badge scales with the square.** It stays in proportion when the board changes size.
- **The settings drawer shows the Board options first.** The other settings follow below them.

### Fixed

- **Today no longer offers XP for a card another tab already credited.** This fixes the known issue from 3.11.0.
- **Touch targets are 44 px at narrow widths and with coarse pointers.**
- **The shape layer respects reduced motion.**
- **The page sets color-scheme and the theme colour.**

**Not in this release.** Piece size is not included.

## [3.11.0] - 2026-12-12

This release turns your review puzzles into a practice game. You can see how much of today's set you have reviewed, earn practice levels, and build a collection of tactics you played.

### Added

- **A daily ring and a five-day scoresheet.** The ring shows how many of today's puzzles you have reviewed. A first-try solve on a due puzzle earns 10 XP before bonuses, and every 100 XP earns a level. The first qualifying solve each day marks the scoresheet. The five days can be apart. Wrong moves, hints and Show Answer earn no XP, and the puzzle comes back on its review schedule.
- **Momentum and a practice rating.** Each consecutive practice day after the first adds 0.1 to the XP multiplier, up to ×1.5. Each missed day lowers it by 0.1. Earned XP and practice days stay on the scoresheet. The extension's separate Elo-style practice rating only rises, with larger gains for harder due puzzles solved on the first try.
- **A tactic collection and session recap.** Verified tactics such as forks, pins and skewers join the Collection when supported by Stockfish's line for the move you played. Mastery marks track 1, 3, 6 and 10 finds, including solves of returning puzzles. The recap shows your totals, puzzles solved on a retry, and one move worth remembering.
- **Keyboard moves and promotion.** Tab to the board and use the arrows to move the cursor. Use Enter or Space to select a piece and its destination, or Escape to cancel. Promotion buttons let you choose any promotion piece. The board shows whose turn it is, and narrow screens show the day's count above the board.

### Changed

- **Practice progress is stored locally under `practice:progress`.** Existing decks and schedules carry forward. Upgrades without the key start with zero XP and a practice rating of 1200. Older progress records keep their totals and receive defaults for newer fields as they are read.
- **Practice confirms saves before showing credit.** Failed saves offer Try again. Results from multiple Practice tabs and game re-reviews are coordinated so a retry can recover a confirmed award without counting it twice.
- **Practice respects reduced motion.** With reduced motion enabled, the board and reward feedback settle without the usual movement.

### Fixed

- **Weaknesses refreshes before offering practice rewards.** It picks up reviews and daily limit changes from other tabs, leaves mastered cards out of theme practice, and treats theme repeats as extra practice. Cards with a pending save stay out of new sets until the save is resolved.

**Known issues.** In rare cross-tab timing, Today can briefly show a stale 10 XP offer. The credit itself is correct. A fix is planned for 3.11.1.

## [3.10.1] - 2026-12-11

This release gets the store listing ready. ChessBot has a new store name, a published privacy policy and a store icon with the recommended padding.

### Changed

- **The store name is now ChessBot: Offline Game Review.** It replaces Chess.com Free Game Review in the Chrome and Firefox manifests and in the toolbar button's tooltip. The project name, the ChessBot branding inside the app and the **ChessBot Review** button on Chess.com are unchanged.
- **The privacy policy is published in the repository.** [PRIVACY.md](PRIVACY.md) lists what ChessBot stores on your device, what it sends to Chess.com and, only if you set one up, to an AI provider. It also says that the AI API key is stored in plain text. The README links to it.

### Fixed

- **The store icon now has the recommended padding.** The tile is 96 by 96 pixels in the centre of the 128-pixel icon, with 16 pixels of transparent space on each side. The smaller icons keep the same proportions, so the toolbar icon looks slightly smaller. The icon in the app's header and the browser tab is unchanged.

## [3.10.0] - 2026-12-10

This release puts the players beside the board. Each Chess.com player shows their photo, selecting a player opens their recent games so you can go from one review to the next, and a wide window shows the moves, the board and the coaching side by side.

### Added

- **Player photos beside the board.** Each Chess.com player's strip shows their profile photo, handle, rating and Games, and the whole strip is one button. A missing or broken photo shows the player's initials, and a pasted PGN keeps plain names.
- **A player's recent games.** Selecting a player opens Games by that player in the right panel: their last 20 finished public standard games, newest first, with the result in words, the date and the time control. Games ChessBot has already reviewed also show their accuracy and the move worth opening at. A game opens at that move, and Back or Escape returns you to the same place in the list with your filter and scroll kept. ChessBot asks Chess.com for one thing at a time, remembers what it fetched, and waits when Chess.com asks it to slow down.
- **The games list works from the keyboard.** Enter or Space on a player opens their games, Up and Down move through the list without moving the board, Enter opens a game, and Escape steps back out.

### Changed

- **Desktop layout.** From 1200px wide, the moves have their own column on the left, the board sits in the centre sized to the window height so both players and the controls stay on screen, and coaching and history stay on the right.
- **A short start.** Before a game is loaded, the review panel says what to do next (open your recent games when ChessBot knows your username, or Load PGN) instead of showing empty scores.

### Fixed

- The board no longer leaves an empty, board-sized gap below it.

## [3.9.0] - 2026-12-10

This release reworks how a review reads. It opens on the moment that mattered, each move has one explanation and one action, and the board, grades and phone layout are cleaner and calmer.

### Added

- **The review opens on the moment that mattered.** When the review finishes, the starting position invites you to your highest-priority confirmed mistake, miss or blunder (or your best move in a clean game), with Start from move 1 beside it. A PGN that belongs to nobody names the side instead of saying "you".
- **The review works from the keyboard.** The tabs move with the arrow keys, Home and End. The More and Board options menus move with the up and down arrows and close with Escape. When a menu or dialog closes, focus returns to the button that opened it.
- **An engine error shows Try again beside it**, on the progress bar and on the review card.

### Changed

- **Each move gets one explanation and one action.** The card leads with the move and its grade, then one verified consequence. A trainable error offers Retry move first and Show reply beside it. Lines, depth, confidence, Deep check and AI explain sit under Analysis details, and a grade that a deeper search may still change says Checking instead of pulsing.
- **Arrows answer a question.** The game position no longer carries engine arrows. The played move shows as an amber wash on its origin and amber corner marks on its destination. Show reply draws one solid, dark-edged arrow on the position after the move; Show better move restores the position before it, labels it, draws Stockfish's move there and offers Back to game.
- **The Tournament board has a cleaner finish.** Coordinates sit in outer left and bottom gutters aligned to the squares, the field has a single 1px charcoal edge, and the top light and piece shadow are gone. Saved themes and piece sets keep working.
- **The evaluation bar is an 8px scale** aligned to the first and last ranks, with a midpoint tick, and the signed score has a fixed place beside the player name, from White's side. An unevaluated position shows a dash instead of 0.0.
- **Phones get a playable first screen.** The game title, Practice and a More menu (depth, re-analysis, sound, settings) share one header row, and Previous and Next sit right under the board at 44px with the rarer board commands in Board options.
- **Grades have two optical sizes.** Moves and the review card use the bare glyph, with routine grades in neutral ink, the solid badge is kept for the mark on the board, and 12px places use glyphs drawn on their own 12-unit grid. Excellent is now a double tick.
- **Game accuracy is printed once per player**, on one baseline with a You marker, followed by the advantage chart and the grades that occur in the game (All grades on request). Reference scores, ACPL, decision quality and phase figures are under Scoring details.
- **Moves read like a scoresheet.** Both sides of a move stay on one row, and the selected move's explanation opens under its pair.
- **One interaction vocabulary.** Buttons press at 0.98, hover is one neutral step on pointer devices, motion is 120ms for feedback and 160ms for pieces, stepping quickly through moves settles at once, and reduced motion settles everything, the board included.
- The Chess.com Review button is flat, with one border and no glow.

### Fixed

- **The Practice board can no longer lose files and ranks on a phone.** A board measured at a larger size now scales to its frame and redraws at the real size immediately.
- **An idle Practice page shows an empty board** with a Review a game action, instead of a starting position that looks like a puzzle.
- The PGN window's checkbox uses the app's green, and dialog close buttons have a full-size target with hover, pressed and focus states.

## [3.8.5] - 2026-12-08

### Fixed

- **Removed duplicate ChessBot Review buttons on Chess.com game over.** The page script now ignores hidden reference controls, keeps at most one button per region (modal and sidebar) even when fallback injection runs or extra Game Review links exist inside the modal, and prunes any stray duplicate wrappers.

## [3.8.4] - 2026-12-07

### Changed

- The extension is now named **Chess.com Free Game Review** for the next release, matching the Firefox Add-ons listing. The project, in-app ChessBot branding, and the on-page **ChessBot Review** button keep the ChessBot name.
- **The board now uses the Tournament theme and the Staunton piece set by default.** The Tournament board is a cream and muted-olive pair with a thin dark frame, and the Staunton pieces are the classic tournament design. The earlier green board is still available as Emerald, and the earlier cartoon pieces as Staunty. A theme or piece set you already saved keeps working, and Settings now has a Pieces choice beside Board Theme.
- **Move grades have new icons.** Each grade has its own round badge and glyph (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder), so grades stay distinguishable without colour. They appear on the board, in the coach card, the move list, the breakdown table and the key moments.
- **The move list and the grade breakdown sit on one grid.** Move number, move text and grade icon line up in fixed columns, the icon stays next to its move, the two sides have equal widths, and the mistake and inaccuracy notes indent to the move column. The breakdown counts are right-aligned with tabular figures, on the same baseline as the grade names and with one row height.
- **The top bar is flat, and the tabs use an underline.** The bar has a single border and lines up with the board and panel below it. The opening name is plain text beside the title, section labels are in sentence case, and the active tab (Review, Moves, Mistakes) is marked with an underline.
- **Text is at least 12px everywhere, and spacing follows one 4px scale.** Surfaces are flat with one border style, one shadow for floating layers, and one set of corner radii. Board coordinates stay at 12px or larger on phone-sized boards.
- **The app icon is a flat green knight** on a neutral square, without the glow and sparkle badge.
- **The phone layout is recomposed.** The header is a brand row over one row of icon buttons, the depth label stays whole, and the chessboard keeps priority.
- **The Practice board frame has equal insets** on every side.

### Fixed

- **Resizing a desktop review to a phone width no longer scrolls sideways.** The board and panel now shrink with the window instead of staying about 600px wide.
- **Form fields in Settings and the PGN window show the 2px keyboard focus ring.** Hover, pressed and disabled states are now defined for the depth select, opening study, chart tabs, move counts, move cells, recent games and the theme and piece choices.

## [3.8.3] - 2026-12-05

### Fixed

- **The ChessBot Review button now appears reliably when a Chess.com game ends.** The page script still targeted Chess.com's old game-over markup, so the center game-over modal never received a button. It now follows the current `.game-over-modal-shell-buttons` and `.game-review-buttons-component` containers, with the old selectors and a generic "Game Review" fallback kept for layout changes.
- **The injected button is the same size as the Game Review button beside it.** It is measured from the native control and placed inside the same button group, so it renders at 368×56 in the game-over modal and 268×64 in the sidebar, and stays aligned when the window is resized.
- **The button no longer needs a page refresh when Chess.com reveals a panel with a class or style change.** The observer now watches attribute changes as well as inserted nodes, with a one-second retry as a safety net, and it survives re-renders and client-side navigation.
- **The sidebar button no longer pushes Chess.com's own Game Review button out of view.** It is added inside the native button group and scrolled into view when it first appears.

## [3.8.2] - 2026-11-26

### Changed

- **Game accuracy now follows Chess.com's CAPS2 scale instead of Lichess's game blend.** The old Lichess-style score used a volatility-weighted mean plus a harmonic mean; one blunder among many good moves could pull a game 15–25 points below Chess.com. Game accuracy now uses a calibrated Chess.com-compatible move curve and power mean, scores forced moves and sound book matches as 100, and is fitted to public Chess.com `accuracies` labels. The Lichess-style value and Chess.com's own Game Review score appear under each ring when available. Saved games store an accuracy-model version; older summaries are excluded from accuracy averages and personal medians until re-reviewed.
- Phase accuracy now uses the same Chess.com-compatible move scores and phase-local move sets, so the phase bars and weakness report no longer reuse the full-game harmonic window.
- Chess.com games keep the `accuracies` values from the public API and show them beside ChessBot's score.

### Fixed

- The move-card tooltip still described the old engine-self-play loss after the 3.8.1 Lichess-curve change; it now describes the Lichess win-probability loss and the separate game-accuracy calibration.

## [3.8.1] - 2026-11-25

### Fixed

- **Move grades and move accuracy now use the same expected-score curve.** Grades were computed from Stockfish's WDL self-play estimate while accuracy, Decision Quality, drills, and practical impact used the Lichess centipawn-to-win curve. A move losing about 4 win-probability points could be graded Mistake and still show 84% move accuracy, or be graded Excellent and show 58%. Grades, accuracy, Decision Quality, drills, the eval bar, and the chart now use the Lichess curve, so the move card's grade, expected-score loss, and Move % always agree. The eval bar's tooltip still shows Stockfish's WDL estimate. The human-choice find-rate model keeps its own WDL-calibrated loss.
- **Blunder now starts above 30 expected-score points, as in Lichess.** Losses from 20 to 30 were previously called Blunders; they are now Mistakes.
- **One huge blunder no longer halves the accuracy score.** Game accuracy averages a weighted mean and a harmonic mean of each move's accuracy. A move that threw away about 89 or more points of winning chances scored 0%, which made the harmonic mean 0 and capped the game at half the weighted mean, below 50% however well the rest was played. As in Lichess, each move now counts as at least 1% in the harmonic mean. Phase accuracy and the comparison with your earlier games use the same fix. Games you reviewed before keep their saved score until you review them again.
- **A promoted pawn is no longer listed as a captured pawn.** The captured-pieces strip inferred captures from the current board and counted every missing pawn, including pawns that had promoted and were still on the board.
- **Chess.com reviews use the signed-in account to choose your side.** The bottom player was assumed to be you, so reviewing a game where the board was not on your side could orient the board and open the Mistakes tab for the wrong player.
- **A retry that Stockfish cannot check is no longer called wrong.** The in-review drill now says it couldn't verify the move and lets you try again, instead of showing the generic rejection.
- Reduced-motion preferences now disable the floating badge and loading-spinner animations and the move-list smooth scroll.
- Evaluations that round to zero show `0.0` instead of `-0.0` or `+0.0`.

## [3.8.0] - 2026-11-25

Versions 3.5.0, 3.6.0, and 3.7.0 were never released on their own. This release includes them, so their entries below are part of it too.

### Added

- **Faster reviews.** Stockfish runs on up to four engines at once. ChessBot uses half the logical cores, and fewer engines on devices that report less than 8 GB of memory. A quick pass grades every move first, so the summary, graph and move list fill in early. Close calls are then checked deeper in the background and marked as checking until they finish. On a MacBook Air M3, the quick pass covered three 70–79-ply club games in 17–30 seconds. The full review took 49–139 seconds instead of 125–352 seconds with one engine. Every grade, loss and confidence label matches checking each move on its own: 220 of 220 moves in those games and 144 of 144 in the search benchmark. Each engine holds its own copy of the network, so a review uses more memory while it runs. The extra engines close when the review finishes.
- **Named tactics in the coach.** Move cards name the tactic in Stockfish's line: a fork, pin, skewer, discovered attack or check, double check, back-rank mate, short forced mate, or undefended piece. Errors name the tactic they allow and the one they missed, with the squares involved. Strong moves name the tactic they carry out. A tactic is named only when the line wins one of the attacked pieces or mates within a few moves. Material is counted from before the current exchange, so a recapture is never credited as a tactic. **Show on board** draws the tactic's lines and marks the attacked pieces.
- **A reason for every mistake.** Each Inaccuracy, Mistake, Miss, and Blunder gets a concrete explanation checked on the board and in Stockfish's lines:
  - the material the reply wins, with the capture that decides it and whether the piece was undefended or attacked more often than defended;
  - checks against your king, or a passed pawn that runs or promotes;
  - a missed recapture, or the material the better move would have won;
  - plain facts about the move itself: a king move that gives up castling, a pawn moved in front of the castled king, an early queen move, or a retreat that cuts a piece's moves;
  - otherwise, the evaluation change and Stockfish's best line.
- **Lichess-style game chart.** The advantage chart shades White's edge light and Black's dark from a center line, on Lichess's centipawn scale. It marks where the middlegame and endgame begin, and dots every Inaccuracy, Mistake, Miss, Blunder, Great, and Brilliant move. Hover for the move and evaluation, and click or drag along the chart to move through the game. Games with clock times add a **Move times** chart: White's moves rise and Black's fall, errors take their grade color, and hovering shows the time spent and the clock left.
- In the summary table, each nonzero count jumps to that side's next move of that grade, cycling through them.
- **Comments in the move list.** Under each Inaccuracy, Mistake, Miss, and Blunder, the Moves tab says which move was best, shows the evaluation before and after, and gives Stockfish's line, as Lichess's computer analysis does.
- **Engine lines you can explore.** Hover a move in any engine line to preview the position on a small board. Click it to play the line on the main board up to that move. This works in the move card, the move-list comments, and the threat line.
- **Show threat.** Press <kbd>X</kbd> or the target button to see what the side that just moved would play if it could move again: mates, named tactics, and checks or captures that cost real material. A quiet move that only gains a tempo is described as no direct threat. The threat appears as a dashed red arrow with its line and evaluation.
- **Draw on the board.** Right-drag draws an arrow and right-click circles a square. Shift, Alt, or both switch from green to red, blue, or yellow, and a left click clears the drawings. Drawings stay with their position as you move through the game.
- **Annotated PGN.** The Moves tab copies or downloads the game as PGN with an evaluation and clock time after every move, grades as standard annotation symbols, and a comment and Stockfish's better line after each mistake. Lichess, Chess.com, and ChessBase can import it.
- **More ways to move through a game.** Scroll on the board to step through moves. <kbd>K</kbd> and <kbd>J</kbd> step back and forward, and <kbd>Home</kbd> and <kbd>End</kbd> jump to the start and end. Stepping back inside a variation takes back one move instead of leaving it. <kbd>?</kbd> opens a list of every shortcut.
- Variation evaluations and threats work while a review is still running. They run on the next free engine, ahead of the review's queue, and don't change the review's results.
- **Report a problem.** Settings, and any engine error, link to a GitHub bug form with the ChessBot version, browser, and error filled in. Nothing is sent until you submit the form, and no game data is included.
- The weakness report adds **Weakened your king** and **Slow development**, and sorts named tactics into the matching mistake types.

### Changed

- The extension is now called **ChessBot: Local Game Review**, and its button on Chess.com reads **ChessBot Review**. ChessBot is not affiliated with Chess.com.

### Fixed

- Browser shortcuts such as <kbd>Cmd</kbd>+<kbd>F</kbd> no longer flip the board, and <kbd>Enter</kbd> or <kbd>Space</kbd> on a focused button no longer also steps or plays the game.
- A search slowed by a busy computer no longer stops the review. The time limit now counts from Stockfish's last output, so only a search that has stopped responding fails.
- Blunder badges use a white symbol for 5.2:1 contrast. Keyboard hints and tab counts meet 4.5:1, and every control shows a visible keyboard focus outline.

## [3.7.0] - 2026-11-24

### Added

- **Opening study** identifies where a game departed from the book and shows common alternatives with sample counts and results. Try a move or play an example continuation offline.
- **Deep Check** gives a selected move a larger Stockfish search budget. It reports the completed depth, any grade change, and a playable continuation.
- Coach cards can highlight the opponent's reply and its target square, then play through the verified continuation.
- Performance can compare a completed review with the player's median across comparable saved games.

### Changed

- Expanded recorded opening coverage with 153,664 rated Lichess games across eight months. On the held-out sample, lookup coverage at ply 8 rose from 33.3% to 50.9% before Stockfish screening.
- The move card now shows the completed search depth and whether the grade came from one comparison, agreed across depths, or remained uncertain.

## [3.6.0] - 2026-11-24

### Added

- **Book** on the review card, board badge, move list, and game summary. The bundled opening book recognizes 8,403 position–move pairs offline, including transpositions, using Lichess opening theory and common continuations from rated games. Stockfish still evaluates the move and preserves any tactical warnings.
- Each move card shows the expected-score loss that drives its engine grade. The summary shows the number of scored decisions and uncertain grades, and recorded player ratings show their source.
- A reproducible single-game rating study measures prediction error by time control and compares it with simple baselines.

### Fixed

- Stockfish comparisons keep complete, same-depth sets of lines. A capped recheck that cannot confirm a grade leaves it marked uncertain.
- A collapse above the 20-point expected-score loss boundary keeps its Blunder grade after an opponent's error. Exact loss boundaries classify consistently despite floating-point rounding.
- Reanalyzing a game or leaving a drill safely discards pending move checks for that board position.

## [3.5.0] - 2026-11-24

### Added

- **Practice page** with a spaced review of your own mistakes. Every Mistake, Miss, and Blunder from a reviewed game becomes a puzzle that comes back after 1, 3, 7, 21, and 60 days, mixed across games. A wrong first try, a hint, or Show Answer sends a puzzle back to one day. The daily limit defaults to 20 puzzles.
- **Weakness report** across your 50 most recently reviewed games: mistakes by type, mistakes in easy positions, accuracy by game phase, mistakes when low on time, and winning positions you didn't convert. Each finding links to matching puzzles.
- On Chess.com, ChessBot reads your signed-in username from the page to tell which side you played.
- **Practice** link in the review header, with the number of puzzles due.
- Only your own games feed the deck: Chess.com games where your signed-in account, or the username in Settings, is one of the players, and pasted PGNs with **Save my mistakes for practice** ticked.
- Repository documentation: license, contributing guide, security policy, code of conduct, issue and pull request templates.
- Continuous integration that runs the test suite on Node.js 24 and 26 and builds both browser packages.

### Changed

- The review page and the Practice page share one board setup and one set of drill messages.
- The README is now an overview. Scoring details moved to [docs/methodology.md](docs/methodology.md), and benchmark results moved to [docs/benchmarks.md](docs/benchmarks.md).
- The browser packages include the project license.

## [3.4.0] - 2026-11-24

### Added

- Missed mates are graded **Miss** and added to the Mistakes trainer. A missed mate in 1 counts, and so does a mate in 2 or 3 that the played move no longer forces. Accuracy and Decision Quality are unchanged because the position stays won. A mate that is only delayed is described on the move card without a drill.
- Missed-mate drills accept only a mate at least as fast as the one available, and the coach names the mate.
- Pawn promotions open a piece picker, so underpromotions can be played in drills and variations.
- A move-level model of human choices estimates how often players find a sound move and names the most tempting mistake. It was trained on public-domain Lichess games and tested on held-out Lichess and Chess.com games.

### Changed

- Explored variations keep the full game history, so threefold repetition and the 50-move rule are recognized. The variation tag notes when a draw can be claimed.
- The broad third search pass runs only when a grade is at risk. On 144 benchmark decisions, it matches v3.3's grades with 7% fewer search nodes.
- The all-moves search for the difficulty estimate starts from a cleared hash table. A warm table leaked the played move's deeper result into the estimate.

## [3.3.0] - 2026-11-23

This is the first version in this repository. Earlier releases (3.1 and 3.2) were developed before version control. It includes local Stockfish 19 review, move grades, Lichess-style accuracy, Decision Quality, the built-in coach with optional AI explanations, the Mistakes trainer, clock-aware practical impact, and the cohort difficulty model.

[Unreleased]: https://github.com/FrankieBiz/ChessBot/compare/v4.0.1...HEAD
[4.0.1]: https://github.com/FrankieBiz/ChessBot/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.14.0...v4.0.0
[3.14.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.13.0...v3.14.0
[3.13.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.12.0...v3.13.0
[3.12.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.11.0...v3.12.0
[3.11.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.10.1...v3.11.0
[3.10.1]: https://github.com/FrankieBiz/ChessBot/compare/v3.10.0...v3.10.1
[3.10.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.9.0...v3.10.0
[3.9.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.5...v3.9.0
[3.8.5]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.4...v3.8.5
[3.8.4]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.3...v3.8.4
[3.8.3]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.2...v3.8.3
[3.8.2]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.1...v3.8.2
[3.8.1]: https://github.com/FrankieBiz/ChessBot/compare/v3.8.0...v3.8.1
[3.8.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.4.0...v3.8.0
[3.7.0]: https://github.com/FrankieBiz/ChessBot/commit/41af3defc7e487ba0e43950efc2c2ad4f636f68e
[3.6.0]: https://github.com/FrankieBiz/ChessBot/commit/bcc32d8eacce90d2112ef4de441e906be8d01ad9
[3.5.0]: https://github.com/FrankieBiz/ChessBot/commit/704db0ac8ab070a7fa3c7314bbfe4662b861ad3b
[3.4.0]: https://github.com/FrankieBiz/ChessBot/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/FrankieBiz/ChessBot/releases/tag/v3.3.0
