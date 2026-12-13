<p align="center">
  <img src="icons/icon-128.png" width="96" height="96" alt="ChessBot logo: a green knight on a dark square">
</p>

<h1 align="center">ChessBot: Offline Game Review</h1>

<p align="center">
  Private game review for Chess.com games and PGNs, with Stockfish 19 running in your browser.
</p>

<p align="center">
  <a href="https://github.com/FrankieBiz/ChessBot/releases/latest"><img src="https://img.shields.io/github/v/release/FrankieBiz/ChessBot?sort=semver" alt="Latest release"></a>
  <a href="https://github.com/FrankieBiz/ChessBot/actions/workflows/ci.yml"><img src="https://github.com/FrankieBiz/ChessBot/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue" alt="License: GPL-3.0-or-later"></a>
</p>

## See it in action

[![Download the ChessBot 3.12 film](docs/media/chessbot-3.12-poster.png)](docs/media/chessbot-3.12-film.mp4?raw=true)

Select the poster to download a 52-second film about game review and practice in ChessBot 3.12.

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#review-a-game">Review a game</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#ai-coach-optional">AI Coach</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

ChessBot is a browser extension for Chrome and Firefox that reviews your finished chess games. Stockfish 19 grades every move, ChessBot explains each mistake in plain words and shows the better line, and your mistakes come back later as practice puzzles. The engine runs on your computer, so there is no account, no upload and no limit on reviews.

<p align="center">
  <img src="docs/images/review-reply-arrows.png" width="900" alt="ChessBot reviewing a blitz game at 10. Ng5, graded Blunder. The move card says Black wins the queen and a bishop for a rook and a pawn with Bxd1, an orange arrow on the board draws that reply, and the move list repeats the explanation under the move.">
</p>

## Features

### Every move graded and explained

Each move gets one of ten grades: Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss or Blunder. Every Inaccuracy, Mistake, Miss and Blunder gets a reason checked against the board and Stockfish's lines, such as the material the reply wins, a check against your king, or the capture you missed. On your own Mistakes, Misses and Blunders, **Retry move** lets you try again. **Show reply** draws Stockfish's reply to the move, and **Show better move** shows its choice in the position before.

When a review finishes, ChessBot points you to your turning point: your most important mistake, or your best move in a clean game. Start there, or start from move 1.

<p align="center">
  <img src="docs/images/review-turning-point.png" width="900" alt="A finished review points the player to their turning point, 10. Ng5, a Blunder, with buttons to review that move or start from move 1. Below are each player's game accuracy, 84.8 and 96.6, and the advantage chart with the drop at move 10.">
</p>

### Named tactics

The coach names the tactic in Stockfish's line: a fork, pin, skewer, discovered attack or check, double check, back-rank mate, checkmate, or a free capture of an undefended piece. An error names the tactic it allowed and the one it missed. A tactic is named only when the line wins material or mates, so the coach never describes a pattern the line does not use.

### The whole game at a glance

Game accuracy uses a Chess.com-compatible calibration and is printed once per player. The advantage chart marks the Brilliant and Great moves and every Inaccuracy, Mistake, Miss and Blunder. Games with clock data add a chart of the time spent on each move. The grade table counts every grade for both sides, and each count jumps to the next move with that grade.

<p align="center">
  <img src="docs/images/tournament-board-grades.png" width="900" alt="A review of a game played as Black, on the flipped board after 17. Rd8#. The move list shows a grade beside every move, and the Move grades table counts each grade from Brilliant to Mistake for White and Black, with a button to retry the player's two mistakes.">
</p>

### Spaced practice

Your Mistakes, Misses and Blunders become practice puzzles. Retry them on the Mistakes tab right after the review, or on the Practice page later, where each puzzle returns after 1, 3, 7, 21 and 60 days, up to 20 a day by default. A first-try solve on a due puzzle earns 10 XP toward your practice level, the first solve of a day marks one of five practice days (the days can be apart), and a tactic you actually play, such as a fork or a pin, joins your Collection. Practice days in a row raise a momentum bonus of up to ×1.5 that fades a step for each missed day, each tactic shows mastery marks, and a practice rating (for this extension only, not a chess rating) rises with first-try solves and never falls. XP and practice days are never taken away. The Weaknesses tab groups your errors across reviewed games, for example by kind of mistake, game phase or low clock, with a button to practice each group.

<p align="center">
  <img src="docs/images/practice-puzzle.png" width="900" alt="The Practice page shows puzzle 1 of 3 due today. The prompt says the player played Nf6, a Mistake, and asks them to drag a piece to find a stronger move, with Hint and Show Answer buttons.">
</p>

### A player's recent games

Select a player beside the board to see their last 20 finished public Chess.com games, newest first, with the result, date and time control. Filter by Bullet, Blitz, Rapid or Daily. Games you have already reviewed show their accuracy and the move worth opening at. Open a game to review it, then press <kbd>Esc</kbd> to return to the list.

<p align="center">
  <img src="docs/images/review-player-games.png" width="900" alt="The Games panel beside the board lists a player's 20 recent games with All, Bullet, Blitz, Rapid and Daily filters. Each row shows the opponent and rating, the result in words, the date and the time control. The reviewed game also shows its accuracy, 84.8, and its 10. Ng5 blunder.">
</p>

### Chess.com games and PGNs

On Chess.com, a **ChessBot Review** button appears beside Chess.com's own review controls when a game is over. It is not offered during a live game. Any other game can be pasted as PGN. Every review can be copied or downloaded as an annotated PGN with evaluations, grades, Stockfish's better lines and, when the game has them, clock times.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| <kbd>←</kbd> <kbd>→</kbd> or <kbd>K</kbd> <kbd>J</kbd> | Previous and next move |
| <kbd>↑</kbd> <kbd>↓</kbd> or <kbd>Home</kbd> <kbd>End</kbd> | Start and end of the game |
| <kbd>Space</kbd> | Play through the game |
| <kbd>F</kbd> | Flip the board |
| <kbd>X</kbd> | Show what the side that just moved threatens |
| <kbd>R</kbd> | Retry your mistake |
| <kbd>Esc</kbd> | Leave a variation and go back to the game |
| <kbd>?</kbd> | Show every shortcut |

Scrolling on the board also steps through the moves. Right-drag draws an arrow and right-click circles a square. Hold <kbd>Shift</kbd>, <kbd>Alt</kbd> or both for red, blue or yellow instead of green.

### Also included

- **Deep check** runs a separate, deeper Stockfish search on one move.
- **Human difficulty** estimates how often players find a sound move and names the most tempting mistake. The model was trained on public-domain Lichess games.
- **Practical impact** estimates how much a move changed a human player's chances, taking the clock into account.
- **Opening study** shows where your game left the book and how the common alternatives scored in rated Lichess games between players rated 2100 and up. The opening catalog works offline.
- **Parallel engines.** ChessBot runs up to four Stockfish engines at once, depending on the cores and memory your device reports. A quick pass grades every move first, then close calls are checked deeper in the background.
- **Free exploration.** Try your own moves on the board, with a full promotion picker.

## How accurate it is

ChessBot's grading rules and models are tested against deeper searches and held-out games. [docs/benchmarks.md](docs/benchmarks.md) has the full results and the commands to reproduce them, and [How ChessBot works](docs/methodology.md) explains the grading, search and difficulty models.

| Measurement | Result |
| --- | --- |
| Grades matching a depth-22 Stockfish reference (144 decisions) | 116 exact, 142 on serious versus minor |
| Find-rate forecast error on held-out Lichess games (Brier score, lower is better) | 0.1305, down from 0.1569 in v3.3 |
| The same forecast on held-out Chess.com games | 0.1246, down from 0.1421 in v3.3 |
| Clock-aware expected-score model versus the published Lichess curve | 5.8% lower squared error |
| Game accuracy versus Chess.com's public Game Review scores | 2.6 points mean absolute error on 24 held-out sides; 4.4 on a harder 46-side check at depth 16 |

The grade rows were measured before the 3.8.1 change to the grading curve. See [Chess.com-compatible game accuracy](docs/benchmarks.md#chesscom-compatible-game-accuracy) for how the accuracy score was fitted.

## Install

Each release package is about 80 MB because it includes Stockfish's full neural network.

### Chrome

A Chrome Web Store listing is coming. Until then, install the release package:

1. Download `chessbot-chrome-vX.Y.Z.zip` from the [latest release](https://github.com/FrankieBiz/ChessBot/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked** and choose the unzipped folder.

### Firefox

1. Download `chessbot-firefox-vX.Y.Z.zip` from the [latest release](https://github.com/FrankieBiz/ChessBot/releases/latest) and unzip it.
2. In Firefox 140 or later, open `about:debugging#/runtime/this-firefox`.
3. Select **Load Temporary Add-on** and choose `manifest.json` in the unzipped folder.

Firefox removes a temporary add-on when it closes, so load it again after a restart.

### Build from source

You need [Node.js](https://nodejs.org/) 24 or later and the `zip` command. CI tests on Node.js 24 and 26.

```bash
git clone https://github.com/FrankieBiz/ChessBot.git
cd ChessBot
npm ci
npm test
npm run build
```

The build writes unpacked extensions to `dist/chrome` and `dist/firefox`, and the packages `dist/chessbot-chrome-vX.Y.Z.zip` and `dist/chessbot-firefox-vX.Y.Z.zip`. Load an unpacked folder as described above.

<details>
<summary>Project layout</summary>

| Path | Contents |
| --- | --- |
| `review.html`, `review.js`, `review.css` | The review page: board, move card, summary, drills and settings |
| `review-guide.js` | What the review shows first and which actions a move card offers |
| `engine.js`, `analysis.js` | Stockfish worker control, move grading and adaptive search |
| `engine-pool.js`, `review-run.js` | Several Stockfish workers at once, and the quick-then-deeper review schedule |
| `eval-chart.js` | Geometry and clock data for the advantage and move-time charts |
| `decision-quality.js` | The Decision Quality score |
| `grade-icons.js` | The move-grade glyphs |
| `player-games.js` | Chess.com profile photos and a player's latest public games, with caching and rate-limit backoff |
| `opening-book.js`, `opening-book-data.js` | Offline opening recognition and the Lichess opening catalog |
| `opening-explorer.js`, `opening-explorer-data.js` | Sampled opening results and playable example continuations |
| `coach.js`, `coach-api.js`, `tactics.js` | Built-in coaching text, optional AI Coach requests and missed-mate detection |
| `motifs.js`, `coach-reasons.js` | Named tactics and the verified reason behind each mistake |
| `coach-evidence.js`, `performance.js` | Board evidence for coaching and game performance context |
| `lines.js`, `board-shapes.js` | Steppable engine lines, the threat view, and drawn arrows and circles |
| `annotated-pgn.js` | The annotated PGN export |
| `report.js` | The pre-filled bug-report link |
| `drills.js`, `variation.js` | Drill checking and variation replay |
| `practice.html`, `practice.js`, `practice.css` | The Practice page: daily review, theme practice, the scoresheet, the collection and the weakness report |
| `deck.js`, `weakness.js`, `training-store.js`, `progress.js` | Spaced-review schedule, weakness report, saved practice data and practice progress (XP, practice days, tactic finds) |
| `board-keyboard.js` | Keyboard move entry for the Practice board |
| `board-setup.js` | The board, piece sets and promotion picker shared by both pages |
| `human-move-model.js`, `difficulty-model.js`, `practical-model.js` | Human difficulty and practical-impact models |
| `human-move-data.js`, `difficulty-data.js`, `calibration-data.js`, `performance-data.js` | Fitted model data, generated by the scripts in `scripts/` |
| `content.js`, `content.css`, `background.js` | The Chess.com page button and game fetching |
| `browsers/` | Manifests for Chrome and Firefox |
| `scripts/` | Build script, benchmarks and model training |
| `research/` | Benchmark outputs and source hashes |
| `tests/` | Unit tests for the Node.js built-in test runner |

</details>

## Review a game

- **From Chess.com:** finish a game, then select **ChessBot Review** on the game page.
- **From a PGN:** select the ChessBot toolbar icon, choose **Load PGN**, paste the game, pick your color and select **Analyze Game**. Untick **Save my mistakes for practice** for a game you only want to study.
- **Depth:** choose a whole-game search depth from 12 to 20. The default is 16.
- **Practice:** select **Practice** in the header. A game's puzzles first come due the day after you review it.
- **Problems:** open **Settings** and select **Report a problem**. It opens a GitHub bug form with your ChessBot version and browser filled in. Nothing is sent until you submit the form, and no game data is included.

## Privacy

ChessBot has no account, no server, no analytics and no tracking, and it sends nothing to its developers. Stockfish runs inside the extension.

- Your settings, reviewed games and practice puzzles stay in the browser's extension storage on your computer.
- Chess.com games, player photos and a player's game lists come from Chess.com's public API. Your Chess.com username is used only in those requests.
- AI Coach sends nothing unless you set it up and ask for an explanation.

The [privacy policy](PRIVACY.md) lists everything ChessBot stores and every request it makes.

## AI Coach (optional)

AI Coach is off by default, and ChessBot's grades and explanations do not depend on it. To add a short written explanation from a language model, open **Settings & AI Coach** and choose OpenAI, DeepSeek, Google Gemini or a custom OpenAI-compatible endpoint (any HTTPS address, or a local model on `localhost` or `127.0.0.1`), then enter the model and your API key. Nothing is sent until you select **AI explain** on a move. The first time, the browser asks your permission to contact that endpoint. ChessBot then sends it the position before the move, the move played, its grade, and Stockfish's lines, evaluations and search depth, with your API key if you entered one. Player names and the rest of the game are not sent. Your API key is stored unencrypted in the browser's extension storage and is sent only to the endpoint you chose, so use a key you can revoke. The provider's own privacy policy applies to what it does with the request.

## License and credits

ChessBot is free software, released under the [GNU General Public License v3.0 or later](LICENSE).

It bundles:

- [Stockfish](https://stockfishchess.org/) 19, built for the browser by [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause
- [cm-chessboard](https://github.com/shaack/cm-chessboard), MIT
- The chess pieces shipped with cm-chessboard: the default Staunton set is the Cburnett set from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), and the optional Staunty set is [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

The human-difficulty and calibration models were trained on the [Lichess open database](https://database.lichess.org/), released under CC0. The opening book combines named lines from the [Lichess chess-openings project](https://github.com/lichess-org/chess-openings) with frequent continuations from the CC0 game archives. The benchmark documentation lists the pinned inputs and the [command to regenerate the book](docs/benchmarks.md#opening-book-coverage).

ChessBot is an independent project. It is not affiliated with or endorsed by Chess.com or Lichess.

## Contributing and security

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, tests and the evidence expected for engine or model changes. Report security problems privately as described in [SECURITY.md](SECURITY.md), not in public issues. Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). User-facing changes are recorded in the [changelog](CHANGELOG.md).
