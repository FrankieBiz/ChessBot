# Chrome Web Store Listing Kit — ChessBot v3.14.0

Everything needed to publish **ChessBot: Offline Game Review (`v3.14.0`)** on the Chrome Web Store, grounded 100% in the shipped `v3.14.0` codebase, [`browsers/chrome/manifest.json`](browsers/chrome/manifest.json), [`PRIVACY.md`](PRIVACY.md), and [`CHANGELOG.md`](CHANGELOG.md).

---

## 1. Quick Upload Checklist (`v3.14.0`)

1. **Download the Chrome release package** (`76.31 MiB`):
   - From the [`v3.14.0` GitHub Release](https://github.com/FrankieBiz/ChessBot/releases/tag/v3.14.0), download **`chessbot-chrome-v3.14.0.zip`** (or build locally with `npm ci && npm run build`, which outputs `dist/chessbot-chrome-v3.14.0.zip`).
2. **Upload in Chrome Web Store Developer Dashboard**:
   - Open [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → **New Item** (or **Package → Upload new package**) → upload `chessbot-chrome-v3.14.0.zip`.
3. **Store Listing tab**:
   - Paste **Summary** (Section 2B) and **Detailed Description** (Section 2C).
   - Set **Category** (`Games`), **Language** (`English`), and **Homepage / Support / Privacy Policy URLs** (Section 2D).
   - Upload the **Store Icon** (`chrome-web-store/icon-128x128.png`), **5 Screenshots** (`01` through `05`, `1280×800`, 24-bit RGB PNG without alpha), and **Promo Tiles** (`promo-small-440x280.png`, `promo-marquee-1400x560.png`) in the exact order shown in Section 3.
4. **Privacy Practices tab**:
   - Paste the **Single Purpose**, **Permission Justifications**, **Remote Code (`No`)**, and **Data Usage Disclosures** from Section 4.
   - Set **Privacy Policy URL** to `https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md`.
5. **Release Notes & Submit**:
   - Paste the **What's New in 3.14.0** block (Section 5) when updating an existing listing, verify all tabs show green checkmarks, and click **Submit for Review**.

---

## 2. Store Listing Fields (Copy-Paste Ready)

### 2A. Store Name

| Field | Value | Exact Length | Notes |
| --- | --- | --- | --- |
| **Extension Name** (from `manifest.json`) | `ChessBot: Offline Game Review` | **29 / 75 chars** | Matches `browsers/chrome/manifest.json` `"name"`. **Do not change in dashboard without bumping `manifest.json`** — keeping this exact name preserves 100% compatibility with `chessbot-chrome-v3.14.0.zip`. |

### 2B. Summary / Short Description (`<= 132 chars`)

**Primary Recommendation (Maximum Search CTR — 123 / 132 chars):**

```text
Free, private Stockfish 19 chess game review. Move grades, tactical arrows & spaced practice puzzles—no account or paywall.
```

> **Note:** `browsers/chrome/manifest.json` `"description"` is `"Private, offline Stockfish 19 game review with move grades, named tactics and spaced practice. Works with Chess.com games and PGNs."` (**131 / 132 chars**). You can either keep the manifest description or paste the conversion-focused primary summary above into the dashboard **Summary** field.

**A/B Test Variants (also `<= 132 chars`):**

- **Variant A — Chess.com & PGN Search Intent (122 / 132 chars):**
  ```text
  Free unlimited Chess.com & PGN game review with local Stockfish 19. Turn your own mistakes into spaced-repetition puzzles.
  ```
- **Variant B — Privacy & Local Depth Intent (124 / 132 chars):**
  ```text
  Offline Stockfish 19 chess analysis in Chrome. Move grades, plain-English explanations & daily mistake drills. 100% private.
  ```

### 2C. Detailed Description (`<= 16,000 chars`, exact count: 3,528 chars)

```text
Review every chess game for free with full-strength Stockfish 19 running locally in Chrome—no paywalls, no daily review caps, no account, and no data sent to ChessBot servers.

One click after a finished Chess.com game (or paste any PGN) gives you move-by-move accuracy, plain-English explanations, tactical board arrows, and spaced-repetition puzzles built from your own mistakes.

WHY PLAYERS INSTALL CHESSBOT
• Unlimited Free Game Reviews — Analyze blitz, rapid, bullet, or daily games at depth 12–20 (default 16) using bundled Stockfish 19 NNUE WebAssembly. Up to 4 local engine workers run in parallel, with automatic deeper checks on close calls and an on-demand Deep Check for any move.
• 10 Move Grades & Game Accuracy — Every move is graded (Brilliant !!, Great !, Best ★, Excellent ✓, Good •, Book, Inaccuracy ?!, Mistake ?, Miss ×, or Blunder ??) alongside a game accuracy score that is ChessBot's own estimate, an advantage chart, a move-time chart, and clickable turning points.
• Verified Plain-English Coaching & Named Tactics — Every Inaccuracy, Mistake, Miss, and Blunder explains what happened on the board (material lost, missed check, or stronger continuation) and names tactics—forks, pins, skewers, discovered attacks/checks, double checks, back-rank mates, checkmates, and hanging captures—only when Stockfish's line proves them.
• Tactical Arrows & Customizable Board — Inspect opponent replies (with origin dots), best moves, and immediate threats (X), or draw your own arrows and square circles with right-click. Choose from 4 board themes (Tournament, Emerald, Slate, Walnut), 2 piece sets (Staunton, Staunty), standard or bold arrows, and a colour-blind-friendly arrow palette.
• Turn Mistakes Into Gamified Spaced Practice — Your Mistakes, Misses, and Blunders queue automatically on a 1, 3, 7, 21, and 60-day schedule. Track today's ring, earn XP and levels, ink a 5-day scoresheet, build up to a ×1.5 momentum bonus, grow your tactic mastery Collection, and inspect your Weaknesses report—with zero streak loss or punishment if you miss a day.
• Instant Chess.com Player Lookup & Annotated PGN Export — Click any player beside the board to browse their last 20 finished public standard games, filter by Bullet, Blitz, Rapid, or Daily, and jump straight to already-reviewed turning points. Copy or download any review as an annotated PGN with evaluations, grades, better lines, and clock times.
• Optional BYOK AI Coach (Off by Default) — Connect your own OpenAI, DeepSeek, Google Gemini, custom HTTPS, or local (localhost) model to request a 2-sentence explanation grounded in Stockfish's lines when you click AI explain.

QUICK START (3 STEPS)
1. Install ChessBot from the Chrome Web Store.
2. Finish a game on Chess.com and click the "ChessBot Review" button (never shown during live games), or click the ChessBot toolbar icon to Load PGN or open a player's recent games.
3. Jump straight to your turning point, retry your mistakes on the board, and open Practice to drill them on a spaced schedule.

PRIVACY & OPEN SOURCE
• 100% local Stockfish 19 WASM engine—no ChessBot servers, no accounts, no analytics, and no trackers.
• Settings, reviewed games, and practice progress live in your browser's local extension storage.
• Open source under GPL-3.0-or-later: https://github.com/FrankieBiz/ChessBot
• Full privacy policy: https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md

ChessBot is an independent open-source project and is not affiliated with or endorsed by Chess.com or Lichess.
```

### 2D. Category, Language & Store Links

| Field | Recommended Value | Rationale |
| --- | --- | --- |
| **Category** | **`Games`** | Primary user intent is chess analysis, Chess.com game review, and tactical puzzle practice. (`Education` is a secondary option if positioning strictly as a study trainer, but `Games` captures the highest-intent chess players browsing CWS.) |
| **Language** | `English` | Matches all UI copy (`review.html`, `practice.html`, `content.js`). |
| **Homepage URL** | `https://github.com/FrankieBiz/ChessBot` | Official repository homepage. |
| **Support URL** | `https://github.com/FrankieBiz/ChessBot/issues` | Matches `package.json` `bugs.url` and the in-app **Report a problem** link. |
| **Privacy Policy URL** | `https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md` | Published policy covering `v3.10.0` through `v3.14.0`. |

---

## 3. Visual Assets Gallery & Upload Map

All five screenshots were captured from the built `v3.14.0` Chrome extension (`dist/chrome/`) running Stockfish 19 WASM. Both promo tiles match `v3.14.0`: the marquee tile was rebuilt from `v3.14.0` captures of the review and Practice pages and its badge reads `v3.14.0`, and the small tile shows no version label and no UI that changed in 3.14.0, so it is unchanged. The AI Coach reply in #5 is a sample provider reply served by a local test server; the request and the way the app shows the reply are the shipped code. All assets are formatted to exact Chrome Web Store pixel dimensions and **24-bit RGB PNG (no alpha channel)** (`icon-128x128.png` retains its required RGBA transparency).

| Upload Slot | File | Dimensions & Format | What It Proves |
| --- | --- | --- | --- |
| **Store Icon** | [`chrome-web-store/icon-128x128.png`](chrome-web-store/icon-128x128.png) | `128×128` RGBA PNG | Verified copy of `icons/icon-128.png` (96×96 green knight tile with 16 px padding). |
| **Screenshot #1 (Hero)** | [`chrome-web-store/01-hero-game-review-1280x800.png`](chrome-web-store/01-hero-game-review-1280x800.png) | `1280×800` RGB PNG (no alpha) | Instant value in 1 second: Tournament board, eval bar, move grades, reply arrow, game accuracy estimate (`88.2` vs `97.3`), advantage chart, and turning point. |
| **Screenshot #2** | [`chrome-web-store/02-board-arrows-analysis-1280x800.png`](chrome-web-store/02-board-arrows-analysis-1280x800.png) | `1280×800` RGB PNG (no alpha) | Best-move arrow, dashed Threat (`X`) arrow + banner, MultiPV lines, named tactic reason, human find-rate forecast, and clock impact. |
| **Screenshot #3** | [`chrome-web-store/03-puzzle-practice-gamified-1280x800.png`](chrome-web-store/03-puzzle-practice-gamified-1280x800.png) | `1280×800` RGB PNG (no alpha) | Gamified Practice page with the board centred in its frame: Puzzle 1 of 3 is a real puzzle from the `v3.14.0` review at depth 16 (`6. d3`, graded Miss, vs knightowl), plus the daily Today ring (`2 of 5 reviewed`), Level & XP, 5-day scoresheet, `×1.3` momentum bonus, and extension-only practice rating. |
| **Screenshot #4** | [`chrome-web-store/04-player-lookup-history-1280x800.png`](chrome-web-store/04-player-lookup-history-1280x800.png) | `1280×800` RGB PNG (no alpha) | One-click Chess.com player lookup panel with Bullet/Blitz/Rapid/Daily filters, results in words, and reviewed game accuracy badges. |
| **Screenshot #5** | [`chrome-web-store/05-custom-board-ai-coach-1280x800.png`](chrome-web-store/05-custom-board-ai-coach-1280x800.png) | `1280×800` RGB PNG (no alpha) | Walnut theme, Staunty pieces, bold colour-blind-friendly arrows, Settings & AI Coach drawer, and a plain-English BYOK AI Coach reply (a sample provider reply). |
| **Small Promo Tile** | [`chrome-web-store/promo-small-440x280.png`](chrome-web-store/promo-small-440x280.png) | `440×280` RGB PNG (no alpha) | High-contrast search/grid tile with ChessBot mark, `"Free Stockfish 19 Game Review"` hook, and crisp Tournament board/grade motif. |
| **Marquee Promo Tile** | [`chrome-web-store/promo-marquee-1400x560.png`](chrome-web-store/promo-marquee-1400x560.png) | `1400×560` RGB PNG (no alpha) | Featured placement tile combining the `v3.14.0` Review UI, Practice Today ring/scoresheet, a `v3.14.0` badge, and zero-paywall positioning. |

### Inline Previews

#### 1. Hero — Free Unlimited Chess Game Review (`1280×800`)
![Free Unlimited Chess Game Review](chrome-web-store/01-hero-game-review-1280x800.png)

#### 2. Tactical Arrows & Deep Breakdown (`1280×800`)
![Tactical Arrows and Deep Breakdown](chrome-web-store/02-board-arrows-analysis-1280x800.png)

#### 3. Gamified Puzzle Practice from Your Mistakes (`1280×800`)
![Gamified Puzzle Practice](chrome-web-store/03-puzzle-practice-gamified-1280x800.png)

#### 4. Instant Chess.com Player Lookup & History (`1280×800`)
![Instant Chess.com Player Lookup](chrome-web-store/04-player-lookup-history-1280x800.png)

#### 5. Custom Boards, Pieces & Optional AI Coach (`1280×800`)
![Custom Boards and Optional AI Coach](chrome-web-store/05-custom-board-ai-coach-1280x800.png)

#### Small Promo Tile (`440×280`) & Store Icon (`128×128`)
![Small Promo Tile 440x280](chrome-web-store/promo-small-440x280.png) ![Store Icon 128x128](chrome-web-store/icon-128x128.png)

#### Marquee Promo Tile (`1400×560`)
![Marquee Promo Tile 1400x560](chrome-web-store/promo-marquee-1400x560.png)

---

## 4. Privacy Practices & Permissions Tab Answers

All answers below match [`browsers/chrome/manifest.json`](browsers/chrome/manifest.json), [`PRIVACY.md`](PRIVACY.md), `background.js`, `content.js`, `player-games.js`, `coach-api.js`, `review.js`, and `practice.js` 100%.

### 4A. Single Purpose Description

```text
Reviews finished chess games locally in the browser using bundled Stockfish 19 WebAssembly, explains mistakes, and turns them into spaced-repetition practice puzzles.
```

### 4B. Permission & Host Permission Justifications

- **`storage` (`chrome.storage.local`)**:
  > Stores user preferences locally on the user's device: board theme, piece set, arrow width and colours, coordinate visibility, move sound toggle, daily practice limit, optional Chess.com fallback username, the last 15 opened Chess.com game payloads (`recentGames`), reviewed game summaries and spaced-practice puzzles/progress (`training:*`, `practice:progress`), and—only if the user configures it—the optional AI Coach provider, endpoint URL, model name, and API key (stored in plain text locally; nothing is sent to ChessBot developers).
- **Host permission `*://*.chess.com/*` (and `content_scripts` match `*://*.chess.com/*`)**:
  > Injects `content.js` and `content.css` on Chess.com pages solely to place the **ChessBot Review** button beside finished game review controls (never during live play) and, when clicked by the user, reads the game ID from the URL and candidate player usernames from the page DOM so the extension can fetch the finished game from Chess.com's public API.
- **Host permission `https://api.chess.com/*`**:
  > Used by `background.js` and `player-games.js` to fetch finished public games, monthly game archives, and public player profiles (including Chess.com avatar URLs, which load via `<img>` from Chess.com's image CDN such as `images.chesscomfiles.com`) from Chess.com's official public API (`api.chess.com`).
- **Optional host permissions (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`)**:
  > Requested at runtime via `chrome.permissions.request()` only if the user explicitly sets up an optional BYOK AI Coach provider in Settings and clicks **AI explain**. The browser prompts the user for access to that specific provider hostname before sending only the selected board position (FEN), move played, grade, expected-score loss, Stockfish lines/evaluations, search depth, and model name (never player names or the rest of the game).
- **Content Security Policy (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`)**:
  > Required solely to load and execute the bundled Stockfish 19 WebAssembly engine (`vendor/stockfish/stockfish-19-single.wasm`) locally inside the extension's own pages.

### 4C. Remote Code

- **Are you using remote code?** **`No`**
- **Justification (if asked):**
  > All JavaScript and WebAssembly (`stockfish-19-single.js`, `stockfish-19-single.wasm`, `chess.js`, `cm-chessboard`, and all extension scripts) are bundled inside the extension package. No remote scripts or executable code are fetched or evaluated.

### 4D. Data Usage Disclosures & Certifications

- **Developer Data Collection**: ChessBot has **no developer backend, no accounts, no analytics, and no telemetry**. Zero data is transmitted to the ChessBot developers.
- **Data Usage Checkboxes**:
  - **Website content**: Check **Yes** if disclosing that `content.js` reads the active Chess.com finished-game URL and player usernames on user click to fetch that game from `api.chess.com`, and that optional user-triggered **AI explain** sends only the selected chess position and Stockfish lines to the user's chosen AI provider endpoint. Do **not** check financial/payment, health, personal communications, location, or web history (ChessBot does not collect or read any of those).
  - **Authentication information**: Check **Yes**. The optional AI Coach API key the user enters is stored unencrypted in `chrome.storage.local` on the user's device and sent only to the endpoint the user configured when they click **AI explain**. [`PRIVACY.md`](PRIVACY.md) states this.
  - **Owner check:** Google's documentation does not list the dashboard checkbox labels. Its [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) names "Authentication information (such as logins, password, and authentication cookies)" as user data, but the exact labels **Authentication information** and **Website content** were not confirmed. Match them to the checkboxes in the dashboard before submitting.
- **Required CWS Certifications** (check all 3 if applicable):
  1. **I do not sell or transfer user data to third parties**, outside of the approved use cases (user-initiated Chess.com public API lookups and user-configured BYOK AI Coach requests).
  2. **I do not use or transfer user data for purposes that are unrelated to my item's single purpose.**
  3. **I do not use or transfer user data to determine creditworthiness or for lending purposes.**

---

## 5. Release Notes ("What's New in 3.14.0")

Copy-paste into the Chrome Web Store **What's new** field for `v3.14.0`:

```text
ChessBot 3.14.0 makes Chess.com lookups more reliable and tidies the desktop layout:

• More reliable Chess.com lookups: One failed month, such as an HTTP 500, no longer ends the search of older months. Each month is tried on its own, every candidate player's archive list is read, and an error shows only when nothing older could be read.
• A centred board on desktop: From 1200 px wide the board sits centred in its frame, Practice's board reaches its full 576 px on a laptop, and the review fits a laptop window with the shortcut row in view.
• Clearer charts and names: The Advantage chart's Middlegame and Endgame labels sit along the bottom, where they stay readable, and long player names show in full in Game accuracy.
• Keyboard focus: The focus ring on Depth and Daily puzzles goes round the whole control.
• Stockfish.js 19.0.2: The bundled engine package is updated from 19.0.1 to 19.0.2.
```

### Previous release: What's New in 3.13.0

For reference, the block used for `v3.13.0`:

```text
ChessBot 3.13.0 hardens network lookups, PGN parsing, Stockfish engine recovery, and Practice storage:

• Faster, more reliable Chess.com lookups: Immediate first request (removing an unintended 3 s pause), bounded timeouts, HTTP 429 rate-limit handling, strict api.chess.com archive URL checks, and clearer network error messages.
• Resilient Stockfish WASM workers: Faster recovery if an engine worker fails to initialize, with queued moves preserved in order on healthy workers.
• Safer PGN parsing & export: Linear-time handling of malformed quoted tags, 1,200-ply game length safety cap, clean quote/backslash round-trips on exported PGNs, and automatic draw-rule verification.
• Practice storage protection & faster long reviews: Byte-accurate storage checks with rollback safety on failed saves, per-request AI Coach isolation, and smoother in-place UI updates during long games.
```
