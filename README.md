<p align="center">
  <img src="icons/icon-128.png" width="80" height="80" alt="">
</p>

<h1 align="center">ChessBot</h1>

<p align="center">
  A free review of your finished games for Chess.com and Lichess players who want to know <b>why</b> a move was a mistake, with every reason checked on the board.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/lhdcjllimijihbohcnpebnlaiaedmone"><img src="https://img.shields.io/badge/Add_to_Chrome-4c7a2b?style=for-the-badge&logo=googlechrome&logoColor=f3f1ec" alt="Add to Chrome"></a>
  <a href="https://addons.mozilla.org/firefox/addon/chess-com-local-game-review/"><img src="https://img.shields.io/badge/Add_to_Firefox-4c7a2b?style=for-the-badge&logo=firefoxbrowser&logoColor=f3f1ec" alt="Add to Firefox"></a>
  <a href="https://frankiebiz.github.io/ChessBot/"><img src="https://img.shields.io/badge/Try_it_in_your_browser-26241f?style=for-the-badge" alt="Try it in your browser"></a>
</p>

<p align="center">
  <sub>Edge and Brave use the Chrome button. Edge asks you to allow extensions from other stores the first time.</sub>
</p>

<p align="center">
  <img src="docs/images/review-reply-arrows.png" width="900" alt="ChessBot opens on the turning point, 10. Ng5, a Blunder. The card says: Black wins your queen and your knight for a rook and a pawn, Bxd1 takes the queen on d1. You were slightly ahead, now you are losing. An arrow on the board shows the capture, with buttons to retry the move, hide the reply or show the better move.">
</p>

## What makes it different

- **Reasons that are checked.** Stockfish 19 grades each move. ChessBot then says what went wrong, such as the piece the reply wins, when it can check that against the board and the engine's lines. When it can't, it shows the change in evaluation and the better line instead of guessing. A fork or a pin is named only when the line wins material or mates. If the better move seems to lose a piece, **What if they take?** plays the capture and shows what happens.
- **Practice from your own mistakes.** Retry keeps the answer hidden until you find it or ask for it, and a wrong try plays the reply that refutes it. Your mistakes then come back as puzzles after 1, 3, 7, 21 and 60 days. Miss a day and your puzzles, XP and level stay.
- **What keeps happening across your games.** Review your last 10 or 20 games in one go, and pause whenever you like. **Weaknesses** groups the mistakes that repeat, for example by kind of mistake, game phase or low clock.
- **It runs on your computer.** There is no server and no account, and your reviews stay in your browser.
- **Free, with no limits.** Review as many games as you like. There is no paid tier and there are no ads.

A game you have reviewed opens again at once. **Share** makes a picture of the turning point, or a link that opens the game in the web version.

<p align="center">
  <img src="docs/images/practice-puzzle.png" width="720" alt="A practice puzzle from the player's own game. The try Nh2 is refuted on the board: Bxd1 takes the queen, Black wins your queen for a bishop. Buttons offer Try again, Hint and Show Answer.">
</p>

## How to use it

**On Chess.com.** Finish a game, then select **ChessBot Review** beside Chess.com's own review button, or the ChessBot button in the toolbar. If Chess.com hasn't published the game yet, ChessBot keeps checking and opens it when it appears.

**On Lichess.** Select the ChessBot toolbar button, choose **Lichess** and type your name there to see your recent games, or paste a game link. To get a **ChessBot Review** button on finished Lichess games too, turn it on in ChessBot. Your browser asks for permission first.

**With a PGN.** Paste it into the same box on the start screen. You can copy or download any review as an annotated PGN.

ChessBot opens at your turning point, the move that decided the game. <kbd>←</kbd> and <kbd>→</kbd> step through the moves, <kbd>R</kbd> retries a mistake, <kbd>X</kbd> shows the threat and <kbd>?</kbd> lists every shortcut.

## Privacy

ChessBot has no account, no server, no analytics and no tracking. It asks Chess.com and Lichess for the games you want to see, and Stockfish reviews them on your computer. A share link carries the game after the `#`, a part that browsers don't send to a server, so only people with the link can read it. The [privacy policy](PRIVACY.md) lists everything ChessBot stores and every request it makes.

ChessBot's use of user data complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

## How accurate it is

| Check | Result |
| :- | :- |
| Grades against a deeper, depth-22 search (144 decisions) | 118 had the same grade, and 142 agreed on whether the move was a serious mistake. Measured before the grading curve changed in 3.8.1 |
| Game accuracy against Chess.com's public scores | 2.6 points average error on 24 held-out sides, and 4.4 on a harder set of 46. A single game can differ by more than 10 |

[Benchmarks](docs/benchmarks.md) has every result and the commands to repeat it, including what didn't work. [How ChessBot works](docs/methodology.md) explains the grades, the search and the reasons.

## Questions

**Is it really free?** Yes. The engine runs on your computer, so a review costs nothing to provide. ChessBot is free software under the GPL.

**Is it cheating?** No. ChessBot reviews games that are over and is never offered during a live one. Don't use it, or any engine, on a game you are still playing, such as a daily game.

**Why does accuracy differ from Chess.com?** Chess.com doesn't publish its formula. ChessBot's number is its own estimate, fitted to Chess.com's public scores, and the engine and search depth differ too.

**Why is it about 80 MB?** It includes Stockfish's full neural network, so it works at full strength without a server.

**Does it work on a phone?** The [web version](https://frankiebiz.github.io/ChessBot/) does. It runs Stockfish 19 lite, which is weaker than the full engine in the extension.

**Does it use AI?** Not for grades or reasons. If you want a language model's explanation as well, add your own API key under **Settings & AI Coach**. It is off by default. The key is stored unencrypted in your browser, so use one you can revoke.

## For developers

<details>
<summary>Build from source, or install a package by hand</summary>

You need [Node.js](https://nodejs.org/) 24 or later and the `zip` command.

```bash
git clone https://github.com/FrankieBiz/ChessBot.git
cd ChessBot
npm ci
npm test
npm run build
```

The build writes unpacked copies and zip packages to `dist/`. The [latest release](https://github.com/FrankieBiz/ChessBot/releases/latest) has the same packages.

- **Chrome, Edge and Brave:** open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked** and choose `dist/chrome` or the unzipped package.
- **Firefox 140 or later:** open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and choose `dist/firefox/manifest.json`. Firefox removes it when it closes.

</details>

<details>
<summary>Project layout</summary>

ChessBot is plain ES modules, with no framework and no bundler.

| Files | What they do |
| :- | :- |
| `review.*`, `practice.*` | The two pages. The logic they use is in the modules below |
| `engine*.js`, `analysis.js`, `review-run.js` | Stockfish workers, grading and the quick-then-deeper review |
| `coach*.js`, `motifs.js`, `tactics.js` | Reasons, named tactics and the optional AI Coach |
| `drills.js`, `deck.js`, `weakness.js`, `progress.js`, `training-store.js` | Retry, the puzzle schedule, recurring mistakes and saved progress |
| `player-games.js`, `lichess-games.js`, `game-sites.js`, `background.js`, `content.*` | Games from Chess.com and Lichess, and the button on game pages |
| `opening-*.js`, `*-model.js`, `*-data.js` | Openings, and the difficulty and calibration models |
| `browsers/`, `_locales/`, `store/` | Manifests, the translated name and summary, and the store listings |
| `scripts/`, `research/`, `tests/` | Build, benchmarks, model training, their results and the tests |

</details>

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup and the evidence an engine change needs. Report security problems as [SECURITY.md](SECURITY.md) describes. There is a [code of conduct](CODE_OF_CONDUCT.md) and a [changelog](CHANGELOG.md).

## License and credits

ChessBot is released under the [GNU General Public License v3.0 or later](LICENSE). It includes [Stockfish](https://stockfishchess.org/) 19 built by [Stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause) and [cm-chessboard](https://github.com/shaack/cm-chessboard) (MIT). The Staunton pieces are the Cburnett set from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard) ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)), and the Staunty pieces are [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Models and openings come from the CC0 [Lichess database](https://database.lichess.org/) and [chess-openings](https://github.com/lichess-org/chess-openings).

ChessBot is an independent project. It is not affiliated with or endorsed by Chess.com or Lichess.
