# Product

<!-- impeccable:product-schema 1 -->

This is ChessBot's product contract: what it is, who it is for, and what it must and must not do. The visual system is in [DESIGN.md](DESIGN.md). Together the two files replace the old `.impeccable.md`, because Impeccable 4.13.11 loads `PRODUCT.md` and `DESIGN.md` and does not read `.impeccable.md`.

The facts below come from the shipped code, [README.md](README.md), [PRIVACY.md](PRIVACY.md), [CHANGELOG.md](CHANGELOG.md) and the screenshots in `docs/images/`, not from an interview with the owner. Anything the owner has not confirmed is marked **Unconfirmed** where it appears and is listed again in [Unconfirmed](#unconfirmed) at the end.

## Platform

web

## Users

- Club and online players who have just finished a game on Chess.com or Lichess, or who have a PGN, and want to know where it went wrong.
- They review in a desktop browser (Chrome, or Firefox 140 and later), often straight after a blitz or rapid game. The board is the main object on screen and the explanation is one glance away.
- Their job: find the moment that decided the game, understand it in plain words, see the better line, then practise that mistake later.
- They care about privacy. The engine runs on their own computer, with no account and no upload.

**Unconfirmed:** the primary user and their situation are inferred from the README and the screenshots. There is no interview, survey or usage data behind them, and ChessBot collects none.

## Product Purpose

ChessBot is a browser extension for Chrome and Firefox that reviews finished chess games. Its store name is **ChessBot: Free Chess Review & Analysis**.

- Stockfish 19 grades every move with one of ten grades: Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss and Blunder.
- An Inaccuracy, Mistake, Miss or Blunder gets a reason in plain words when one can be checked against the board and Stockfish's lines. Otherwise the card gives the change in evaluation and the better line. The coach names a tactic only when the line wins material or mates.
- When a review finishes, ChessBot points the player to their turning point: their most important mistake, or their best move in a clean game.
- The player's Mistakes, Misses and Blunders come back later as practice puzzles on a spaced schedule.
- Ten or twenty games can be reviewed in one go, and the result says which mistakes keep happening.

A review succeeds when the player leaves knowing which move decided the game and why, and the mistake is queued for practice.

## Positioning

- **Full-strength and private.** Stockfish 19 with its full neural network runs inside the extension. There is no account, no server, no upload and no limit on reviews.
- **Explanations that are checked.** A reason or a named tactic is shown only when the board and the engine line support it.
- **Measured, not claimed.** Grade agreement, find-rate forecasts and Chess.com-compatible game accuracy are benchmarked against held-out games, with the results and the commands to reproduce them in `docs/benchmarks.md`.
- **Free software.** GPL-3.0-or-later. ChessBot is independent and is not affiliated with or endorsed by Chess.com or Lichess.

## Operating Context

- **Surfaces.** The review page (`review.html`, `review.css`, `review.js`), the Practice page (`practice.html`, `practice.css`, `practice.js`), the **ChessBot Review** button on a finished Chess.com game (`content.js`), and the same button on Lichess once the player turns it on (`content-lichess.js`).
- **Editions.** The extension runs full-strength Stockfish. The web version (`dist/web`, on GitHub Pages) is the same pages with Stockfish's small network, needs no install, works on phones, and has no AI Coach. It says which engine it uses.
- **Ways in.** The **ChessBot Review** button on a finished game (never during a live game), the toolbar button (it opens the game on the current page, or the start panel), and the start panel: a player's name on either site, a game link, a PGN, a game opened before, or the example. A share link opens its game in the web version. **Practice** is in the header.
- **Layout.** Desktop first. At 1200 px and wider the review is three columns: notation, board, inspector. Narrower windows stack the panels.
- **Keyboard.** Left and Right (or K and J) step through moves, Up and Down (or Home and End) jump to the start and end, Space plays, F flips, X shows the threat, R retries a mistake, Esc returns to the main line, and `?` lists every shortcut. Right-drag draws arrows and right-click circles a square.
- **Storage.** Settings, reviewed games and practice puzzles live in the browser's extension storage (`storage.local`) on the player's computer.

## Capabilities and Constraints

- Up to four Stockfish engines run at once, depending on the cores and memory the device reports. A quick pass grades every move, then close calls are checked deeper in the background.
- Whole-game search depth runs from 12 to 20. The default is 16.
- Practice puzzles return after 1, 3, 7, 21 and 60 days, up to 20 a day by default.
- Network requests are limited to Chess.com's and Lichess's public APIs (games, a player's game lists, Chess.com profile photos), the player's own AI Coach endpoint when they set one up and ask for an explanation, and links the player chooses to open. [PRIVACY.md](PRIVACY.md) lists every one.
- No remote code. Stockfish and every script ship inside the extension, so each release package is about 80 MB.
- A new site is asked for at run time (`optional_host_permissions`), never added to the required permissions: that would switch the extension off for everyone who has it until they accept.
- Sharing is local. The image is drawn on the device, and a link carries the game after `#`, which browsers don't send to a server.
- AI Coach is optional and off by default. ChessBot's grades and explanations do not depend on it.
- The UI is dark only. There is no light theme and no `prefers-color-scheme` handling. **Unconfirmed:** whether a light theme is ever wanted.
- **Terminology.** Use the grade names exactly as above, with capitals. The product's own terms are "turning point", **Retry move**, **Show reply**, **Show better move**, **Deep check**, **Practice**, **Weaknesses** and **ChessBot Review**.

## Anti-goals

These are hard limits. A change that crosses one is out of scope, however it is framed. The first five come from the owner's brief for this file. The last two come from the shipped behaviour and the design brief these files replace.

- **No accounts.** No sign-up, sign-in or ChessBot server.
- **No analytics.** No telemetry, usage metrics, crash reporting or A/B testing. Nothing is sent to the developers.
- **No trackers.** No third-party scripts, pixels, ad SDKs or remote code.
- **No streak loss.** Practice progress never resets, decays or is taken away because the player missed a day.
- **No punishment.** A wrong move, a hint, Show Answer or a skipped day costs the player nothing. Nothing is deducted, and no copy shames the player.
- **No nags.** No pressure to come back, no upsells and no interruptions while the player studies a game.
- **No help during live games.** The ChessBot Review button is offered only once a game is over.

## Brand Commitments

- **Name.** ChessBot. The store name is ChessBot: Free Chess Review & Analysis (see [store/README.md](store/README.md)), and the button on Chess.com reads **ChessBot Review**.
- **Mark.** A green knight on a dark square (`icons/`, `icons/brand-mark.svg`).
- **Voice.** Plain words and short, concrete sentences that say what happened on the board, such as "Black wins your queen and your bishop for a rook and a pawn". Grades and numbers are stated, not dramatised.
- **Independence.** Do not borrow Chess.com's or Lichess's names, marks or visual identity beyond what is needed to say where a game came from.
- **Brand words: tournament, precise, calm.** **Unconfirmed.** They were inferred from the default Tournament board, the Staunton piece default, the dark warm palette and the owner's standing direction (premium, tournament style, professional, finished small details). The owner has not chosen these three words. Until they do, read them as a working description:
  - *Tournament:* a serious analysis board at a club or on a broadcast, not a game or a toy.
  - *Precise:* every number, grade and arrow means something, and the small details are finished.
  - *Calm:* a quiet room with the board as the brightest thing in it, and premium through restraint rather than effects.

## Evidence on Hand

- Screenshots in `docs/images/`: `review-reply-arrows.png`, `practice-puzzle.png`, `review-player-games.png` and `social-preview.png` show 4.0 with invented players. `review-turning-point.png` and `tournament-board-grades.png` are older. The store pictures are in `chrome-web-store/`.
- Benchmarks and methods: `docs/benchmarks.md`, `docs/methodology.md` and the outputs in `research/`.
- The privacy policy: [PRIVACY.md](PRIVACY.md).
- There are no testimonials, user counts, store ratings, reviews or usage data. Do not invent them.

## Product Principles

1. **Lead with the turning point.** Open on the one move that decided the game, in plain words, with one clear next action.
2. **Every claim is checked.** Grades, reasons, named tactics and accuracy come from the board, the engine or a published benchmark. If ChessBot cannot support a claim, it does not make it.
3. **Private by construction.** The engine, the data and the practice queue stay on the player's computer. Every request that leaves is listed in PRIVACY.md.
4. **Mistakes become practice.** A review ends with the player's own errors queued as puzzles, on a schedule that never punishes a missed day.
5. **Respect the player.** No nags, nothing taken away, every action reachable from the keyboard, and reduced motion honoured.

## Accessibility & Inclusion

- **Target: WCAG 2.2 level AA.** **Unconfirmed** as a formal target. The shipped work already aims at AA: text on a grade colour is picked for at least 4.5:1 contrast (`review.js`), Blunder badges use a white symbol for 5.2:1, and keyboard hints and tab counts meet 4.5:1 (CHANGELOG).
- **Contrast.** Body text at least 4.5:1, large text and non-text UI (focus rings, control edges, chart marks) at least 3:1.
- **Keyboard.** Every control is reachable and shows a visible 2 px focus ring. Tabs move with the arrow keys, Home and End. Menus move with the arrow keys and close with Escape, and focus returns to the control that opened them. The board has its own shortcuts (see Operating Context).
- **Colour is never the only signal.** Every grade also has a glyph and a name, such as `??` for Blunder.
- **Motion.** `prefers-reduced-motion: reduce` settles every transition and animation at once, the board included, and state changes stay visible.
- **Targets.** Controls are 32 px tall, above the WCAG 2.2 minimum of 24 px. The Chess.com button is at least 44 px tall.
- **Labels.** Icon-only buttons carry an `aria-label`.
- **Not yet covered.** There is no `forced-colors` or `prefers-contrast` handling in the stylesheets, and no recorded screen-reader, 200% zoom or touch-device check.

## Unconfirmed

These are assumptions, not facts. Confirm them with the owner before treating them as settled.

1. The primary user and their situation, inferred from the README and the screenshots.
2. The brand words **tournament, precise, calm**, and the meaning given to each.
3. Dark only. No light theme is planned as far as the code shows, but the owner has not said that one will never be wanted.
4. WCAG 2.2 AA as the formal accessibility target.
5. The visual assumptions in [DESIGN.md](DESIGN.md#unconfirmed): keeping Inter and Roboto in `--font-sans`, and leaving the baselined pure-white colours unfixed.
