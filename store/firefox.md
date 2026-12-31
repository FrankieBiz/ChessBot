# Firefox Add-ons

Listing: https://addons.mozilla.org/firefox/addon/chess-com-local-game-review/ · Dashboard: https://addons.mozilla.org/developers/

Written for version 4.0. Read [the shared rules](README.md) before changing the text.

## Fix today, before 4.0

None of this needs a new version. Uploading a package doesn't change an existing listing: version 3.10.1 renamed the extension, and the listing still has the old name.

1. **Name:** replace "Chess.com Free Game Review", which uses Chess.com's name and its feature name.
2. **Images:** upload the five screenshots. There are none now.
3. **Homepage and support:** set both links. The homepage is empty.
4. **Privacy policy:** paste the whole of [PRIVACY.md](../PRIVACY.md). Mozilla asks for the text itself.
5. **Reply** to the 4-star review about Brilliant and Excellent moves. ChessBot decides Brilliant and Great at the end of a review, after a deeper check.

## Name, summary and address

Paste the name and summary for each language from `_locales/<language>/messages.json`. Mozilla's own summary limit is 250 characters, so English can use this longer one:

```text
ChessBot: Free Chess Review & Analysis
```

```text
Checked reasons for the mistakes in your Chess.com and Lichess games. Free, with no limits and no account. Stockfish 19 runs on your own computer, your mistakes come back as puzzles, and you see what keeps going wrong.
```

Leave the listing's address (`chess-com-local-game-review`) as it is. The README, the release notes and other sites link to it.

## Description

Markdown works here. Translations are in [translations/](translations/).

```text
Find out why a move was a mistake, with a reason that was checked on the board.

Finish a game on Chess.com or Lichess, or paste a PGN. Stockfish 19 grades every move on your own computer. ChessBot then opens the move that decided the game and tells you what happened, for example "Black wins your queen and your bishop for a rook and a pawn".

**Reasons checked on the board**

* When a reason can be checked on the board or in the engine's line, you get it in plain words. Otherwise you see the change in evaluation and the better line.
* A fork, pin, skewer or back-rank mate is named only when the line wins material or mates.
* If the better move seems to lose a piece, "What if they take?" plays the capture and shows what happens.

**Free, with no limits**

* Review as many games as you like. No account, no ads and nothing to pay.
* The engine is included and runs on your computer, so your reviews stay there.
* Open source under the GPL.

**See what keeps going wrong**

* Review your last 10 or 20 games in one go, then see which mistakes repeat.
* Retry a mistake with the answer hidden. A wrong try plays the reply that refutes it.
* Your mistakes come back as puzzles after 1, 3, 7, 21 and 60 days. Miss a day and your puzzles, XP and level stay.

**Also included**

* Ten move grades, an accuracy estimate for both players, an advantage chart and a move-time chart.
* A picture of the turning point to share, or a link that opens the game for a friend.
* Annotated PGN export, four board themes, two piece sets and an arrow palette for colour-blind players.
* An optional AI explanation with your own API key. It is off until you set it up.

**How to start**

1. Finish a game and select the ChessBot Review button, or select ChessBot in the toolbar.
2. Or type your player name, paste a game link or paste a PGN.
3. Start at your turning point, then retry your mistakes.

**Good to know**

* ChessBot is never offered during a live game.
* The app and its explanations are in English.
* Accuracy is ChessBot's own estimate and can differ from the number your chess site shows.
* The download is about 80 MB, because the full engine is inside.
* The button on Lichess game pages is off until you turn it on.

Try it without installing: https://frankiebiz.github.io/ChessBot/
Source code: https://github.com/FrankieBiz/ChessBot
Privacy policy: https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md

ChessBot is an independent project. It is not affiliated with or endorsed by Chess.com or Lichess.
```

## Categories, tags and links

| Field | Value | Why |
| :- | :- | :- |
| Category | Games & Entertainment | Mozilla has no education category. One is enough |
| Tags | None | Mozilla allows only [its own list](https://addons.mozilla.org/api/v5/addons/tags/), and nothing on it is about chess |
| Homepage | `https://frankiebiz.github.io/ChessBot/` | Use `https://github.com/FrankieBiz/ChessBot` until the web version is live |
| Support site | `https://github.com/FrankieBiz/ChessBot/issues` | |
| License | GPL-3.0-only, as now | Mozilla's list has no "or later" version. To state it exactly, choose a custom license, name it GPL-3.0-or-later and paste [LICENSE](../LICENSE) |
| Requires payment, experimental | No | |

## Images

Mozilla advises against text inside the images, so use the five in [`chrome-web-store/without-text/`](../chrome-web-store/without-text/), which are [Chrome's](chrome.md#images) without their headings. Put these under them instead:

1. Your turning point: which move decided the game, and why.
2. The better move seems to lose a piece? See what happens if they take.
3. Practice from your own mistakes. A wrong try shows its refutation.
4. What keeps going wrong across your last games.
5. Type a player name, or paste a game link or a PGN.

## Permissions

Mozilla has no field for these. Put them in the notes for reviewers if they ask.

**`storage`**

```text
Keeps the player's settings, reviewed games and practice progress in the browser's own storage on this device: board options, sound, daily practice limit, player name, the last 15 opened games, practice puzzles and their schedule, and, only if the player sets it up, the optional AI Coach provider, model and API key. Nothing is sent to the developer.
```

**`activeTab`**

```text
When the player selects the toolbar button, the extension reads the address of the current tab to see whether it is a finished game, and opens that game's review. It uses activeTab so that it needs no standing access to other pages.
```

**`scripting`**

```text
Adds the ChessBot Review button to finished games on lichess.org, only after the player turns this on and grants access to lichess.org. Scripting registers that one packaged script. No code is loaded from the network.
```

**`*://*.chess.com/*`**

```text
Adds the ChessBot Review button to a Chess.com game page once the game is over. When the player selects it, the extension reads the game ID from the address and the two usernames from the page, so it can find the finished game. It adds nothing during a live game and changes nothing else on the page.
```

**`https://api.chess.com/*`**

```text
Loads finished public games, a player's public game lists and public profile photos from Chess.com's documented public API. Requests are made when the player opens a game or a player's games.
```

**Optional: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`**

```text
Never granted at installation. The extension asks for one address at a time, and only after the player's own action. (1) https://lichess.org, when the player turns on the ChessBot Review button for Lichess game pages. (2) The address of an AI service the player types in, when they first select AI explain. That address can be any HTTPS host or a local model on localhost or 127.0.0.1, so it can't be listed in advance. The request holds the position, the move, its grade and the engine's lines, never names or the rest of the game.
```

If a field asks about WebAssembly or the content security policy:

```text
The page policy is script-src 'self' 'wasm-unsafe-eval'. wasm-unsafe-eval is needed to run the Stockfish chess engine, a WebAssembly file inside the package.
```

## Data collection

`browsers/firefox/manifest.json` declares `"required": ["websiteContent"]` since 4.0.1. Mozilla counts [anything sent outside the add-on](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) as data transmission. ChessBot sends player names to Chess.com and Lichess, and not only after a click: it loads profile photos when a review opens, and keeps asking for a game that isn't published yet. That rules out Mozilla's implicit consent, so the type is declared.

AI Coach sends the same type, so it doesn't ask for it again. Firefox refuses a request for a type that is declared as required. It still asks for access to the provider's address.

## Notes for reviewers

```text
ChessBot reviews finished chess games on the user's own computer. No account or key is needed.

To test: select the toolbar button and open the example review, or paste any PGN. Or type a public Chess.com or Lichess player name to list their games. Finished Chess.com games show a ChessBot Review button; live games never do. The same button on Lichess is off until the user turns it on and grants access to lichess.org.

Requests: api.chess.com and lichess.org for public games, and Chess.com's image servers for profile photos. The optional AI Coach contacts only the address the user enters, after they grant access. Player names are sent only to the site they belong to, to find games and load profile photos. That is why websiteContent is declared as required.

Third-party code is unmodified and comes from npm at the versions in package-lock.json:
- Stockfish.js 19.0.2 (GPL-3.0), engine script and WebAssembly: https://github.com/nmrugg/stockfish.js/tree/v19.0.2
- chess.js 1.4.0 (BSD-2-Clause): https://github.com/jhlywa/chess.js
- cm-chessboard 8.15.8 (MIT): https://github.com/shaack/cm-chessboard

Nothing is minified or bundled by us. The build copies files, writes the version into the manifest and writes vendor/stockfish/engine-config.js.

To rebuild (Node.js 24 or later, npm and zip, on Linux or macOS):
npm ci
npm run build
Then compare dist/firefox with the unpacked package. The files are identical. The zip files differ only in the times stored inside them.
```

Say **yes** when asked whether source code is needed, because the engine script is generated code, and upload the source archive of the tag from the GitHub release.

To check the rebuild yourself:

```bash
git clone --branch v4.0.1 --depth 1 https://github.com/FrankieBiz/ChessBot.git
cd ChessBot
npm ci
npm run build
unzip -q ../chessbot-firefox-v4.0.1.zip -d ../submitted
diff -r ../submitted dist/firefox && echo identical
```

## Version notes

Mozilla allows 3,000 characters. This prints the changelog section at the right length:

```bash
node scripts/release-notes.mjs 4.0.1 --store
```
