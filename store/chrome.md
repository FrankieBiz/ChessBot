# Chrome Web Store

Listing: https://chromewebstore.google.com/detail/lhdcjllimijihbohcnpebnlaiaedmone · Dashboard: https://chrome.google.com/webstore/devconsole

Written for version 4.0. Read [the shared rules](README.md) before changing the text.

## Before submitting 4.0

1. Build and tag the release ([docs/releasing.md](../docs/releasing.md)) and upload `chessbot-chrome-v4.0.1.zip` under **Package**.
2. **Store listing:** replace the description, change the category to Education, and replace the screenshots and tiles with ones from 4.0. The live description still promises "Chess.com-Compatible" and "CAPS2-calibrated" accuracy. The text below doesn't.
3. **Privacy:** add the texts for `activeTab` and `scripting`, which are new in 4.0, and replace the others. Point the policy link at PRIVACY.md. In December 2026 the listing linked to an older text from November.
4. Add the translated descriptions from [translations/](translations/).
5. Submit. Chrome says most reviews take a few days.

Version 4.0 adds no permission warning for people who already have ChessBot. `activeTab` and `scripting` show none, and access to Lichess is asked for only when a player turns its button on.

## Name and summary

They come from the package (`_locales`), in 16 languages. The dashboard doesn't let you type them.

```text
ChessBot: Free Chess Review & Analysis
```

```text
Checked reasons for the mistakes in your Chess.com and Lichess games. Free, no limits, no account. See what keeps going wrong.
```

## Description

```text
Find out why a move was a mistake, with a reason that was checked on the board.

Finish a game on Chess.com or Lichess, or paste a PGN. Stockfish 19 grades every move on your own computer. ChessBot then opens the move that decided the game and tells you what happened, for example "Black wins your queen and your bishop for a rook and a pawn".

REASONS CHECKED ON THE BOARD
• When a reason can be checked on the board or in the engine's line, you get it in plain words. Otherwise you see the change in evaluation and the better line.
• A fork, pin, skewer or back-rank mate is named only when the line wins material or mates.
• If the better move seems to lose a piece, "What if they take?" plays the capture and shows what happens.

FREE, WITH NO LIMITS
• Review as many games as you like. No account, no ads and nothing to pay.
• The engine is included and runs on your computer, so your reviews stay there.
• Open source under the GPL.

SEE WHAT KEEPS GOING WRONG
• Review your last 10 or 20 games in one go, then see which mistakes repeat.
• Retry a mistake with the answer hidden. A wrong try plays the reply that refutes it.
• Your mistakes come back as puzzles after 1, 3, 7, 21 and 60 days. Miss a day and your puzzles, XP and level stay.

ALSO INCLUDED
• Ten move grades, an accuracy estimate for both players, an advantage chart and a move-time chart.
• A picture of the turning point to share, or a link that opens the game for a friend.
• Annotated PGN export, four board themes, two piece sets and an arrow palette for colour-blind players.
• An optional AI explanation with your own API key. It is off until you set it up.

HOW TO START
1. Finish a game and select the ChessBot Review button, or select ChessBot in the toolbar.
2. Or type your player name, paste a game link or paste a PGN.
3. Start at your turning point, then retry your mistakes.

GOOD TO KNOW
• ChessBot is never offered during a live game.
• The app and its explanations are in English.
• Accuracy is ChessBot's own estimate and can differ from the number your chess site shows.
• The download is about 80 MB, because the full engine is inside.
• The button on Lichess game pages is off until you turn it on.

YOUR DATA
• To find what you ask for, ChessBot reads the address and the player names on that game page (yours too, if you are signed in), or the name you type. Names and game IDs are sent only to the chess site they belong to. If a game has just ended, ChessBot asks again for a few minutes until it appears.
• It loads public profile photos from Chess.com for the players shown and for the Chess.com name you saved, also when you open ChessBot.
• Games, settings and practice progress are saved in your browser. Nothing is sent to the developer.
• If you set up AI explanations, your API key is saved unencrypted in your browser. Selecting AI explain sends the key, the position, the move and its grade, and the engine's lines to the provider you chose.

NEW IN 4.0
• Works with Lichess, and with a player name, a game link or a PGN in one box.
• Retry hides the answer and shows why a wrong try fails.
• Review your last 10 or 20 games together.
• A reviewed game opens again at once.
• Share a picture or a link, and try ChessBot in the browser without installing it.

Try it without installing: https://frankiebiz.github.io/ChessBot/
Source code: https://github.com/FrankieBiz/ChessBot
Privacy policy: https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md

ChessBot is an independent project. It is not affiliated with or endorsed by Chess.com or Lichess.
```

There is no "What's new" field. New things go in the description, as above.

## Category, language and links

| Field | Value | Why |
| :- | :- | :- |
| Category | **Education** | Chrome describes it as extensions for learning or teaching. Games is for "desktop and arcade-style games" and Just for Fun, the present category, is for entertainment |
| Language | English | The app is in English. Other languages appear in the list because the package has `_locales` |
| Homepage | `https://github.com/FrankieBiz/ChessBot` | Its README links straight to the privacy policy, which the Limited Use rules ask for. The description links the web version |
| Support | `https://github.com/FrankieBiz/ChessBot/issues` | The same address as **Report a problem** in the app |
| Mature content | No | |

## Images

The files are in [`chrome-web-store/`](../chrome-web-store/). Chrome takes up to five screenshots of 1280 by 800, a 440 by 280 tile and a 1400 by 560 tile. They show 4.0 with invented players.

| Slot | File | What it shows |
| :- | :- | :- |
| 1 | `01-why-it-was-a-mistake-1280x800.png` | The turning point: a Blunder with its reason, the reply arrow and Retry |
| 2 | `02-what-if-they-take-1280x800.png` | "What if they take?" answered on the board |
| 3 | `03-practice-your-mistakes-1280x800.png` | A puzzle from the player's own mistake, with a wrong try refuted |
| 4 | `04-what-keeps-going-wrong-1280x800.png` | The result of reviewing the last 10 or 20 games: what keeps happening |
| 5 | `05-your-games-1280x800.png` | A player's recent games, with accuracy and the worst move of each |
| Small tile | `promo-small-440x280.png` | "Why was that a mistake?" and a queen about to be lost |
| Large tile | `promo-marquee-1400x560.png` | The same, with the reason. It has no version number and no browser name, so it stays true and works for Edge |
| Icon | `icon-128x128.png` | Unchanged |

## Privacy tab

**Single purpose**

```text
Reviews the player's own finished chess games on their device: it grades the moves, explains the mistakes and turns them into practice puzzles.
```

### Permissions

**`storage`**

```text
Keeps the player's settings, reviewed games and practice progress in the browser's own storage on this device: board options, sound, daily practice limit, player name, the last 15 opened games, practice puzzles and their schedule, and, only if the player sets it up, the optional AI Coach provider, model and API key. Nothing is sent to the developer.
```

**`activeTab`**

```text
Needed for games on lichess.org. When the player selects the toolbar button there, activeTab lets the extension read that tab's address and open the game's review. The extension has no standing access to lichess.org, so without activeTab the address is hidden from it. On any other site the address is checked for a game and ignored. Nothing is injected through activeTab.
```

**`scripting`**

```text
Adds the ChessBot Review button to finished games on lichess.org, only after the player turns this on and grants access to lichess.org. It registers one script from the package. When the player selects the button, the script reads the game ID from the address and the signed-in username, to know which side they played. No code is loaded from the network.
```

**`*://*.chess.com/*`**

```text
Adds the ChessBot Review button to a Chess.com game page once the game is over. When the player selects it or the toolbar button, the extension reads the game ID from the address, the player names on the page and, if the player is signed in, their own username. The public API finds a game through its players, and the signed-in name tells which side to review. It adds nothing during a live game and changes nothing else on the page.
```

**`https://api.chess.com/*`**

```text
Loads finished public games, a player's public game lists and public profile photos from Chess.com's documented public API. Requests are made when the player opens a game or a player's games, and to show the profile photo of the saved name when ChessBot opens.
```

**Optional: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`**

```text
Never granted at installation. The extension asks for one address at a time, and only after the player's own action. (1) https://lichess.org, when the player turns on the ChessBot Review button for Lichess game pages. (2) The address of the AI service the player set up, when they first select AI explain. The player can type any HTTPS address, or a local model on localhost or 127.0.0.1, so it is known only at run time and can't be listed. The request holds the position, the move, its grade, the engine's lines, the model name and the player's own API key, never player names or the rest of the game.
```

If a field asks about WebAssembly or the content security policy:

```text
The page policy is script-src 'self' 'wasm-unsafe-eval'. wasm-unsafe-eval is needed to run the Stockfish chess engine, a WebAssembly file inside the package.
```

### Remote code

```text
No. Every script and the WebAssembly engine are inside the package. The extension fetches only data: games in PGN or JSON, profile photos and, if the player sets it up, the text of an AI explanation.
```

### Data use

The store's documentation doesn't list the exact labels, so match these by meaning.

| Type of data | Answer | Why |
| :- | :- | :- |
| Website content | Yes | It reads the game ID and usernames on a finished game's page |
| Authentication information | Yes | A player can save their own AI API key. It is stored on the device, unencrypted, and sent only to the address they chose |
| Personally identifiable information | Yes | The store's User Data FAQ counts usernames. ChessBot reads, stores and sends public player names |
| Web history, location, health, finance, personal messages, user activity | No | It doesn't collect them |

Then select the three statements, which are all true of ChessBot: it doesn't sell or transfer user data outside the approved uses, doesn't use it for anything unrelated to its single purpose, and doesn't use it for credit or lending.

**Privacy policy:** `https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md`

## Note for the reviewer

```text
No account or key is needed. Open the extension from the toolbar and select the example review, or paste any PGN. Or type a public player name to list recent games. Finished Chess.com games show a ChessBot Review button; live games never do. The large file is the Stockfish chess engine (WebAssembly), included in the package. Source and exact build steps: https://github.com/FrankieBiz/ChessBot (tag v4.0.1), then: npm ci && npm run build
```

To rebuild the package exactly, with Node.js 24 or later and `zip`:

```bash
git clone --branch v4.0.1 --depth 1 https://github.com/FrankieBiz/ChessBot.git
cd ChessBot
npm ci
npm run build
unzip -q ../chessbot-chrome-v4.0.1.zip -d ../submitted
diff -r ../submitted dist/chrome && echo identical
```

Compare the unpacked files, not the two zip files: a zip also stores when each file was written.
