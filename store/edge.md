# Microsoft Edge Add-ons

Dashboard: https://partner.microsoft.com/dashboard/microsoftedge/. Registration is free. Check there first that ChessBot isn't already listed.

Written for version 4.0. Read [the shared rules](README.md) before changing the text. [Edge's policy](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies) says a listing must not name other browsers, so don't copy text from the other two files.

## Package

Upload the Chromium package from the release. It is the same file as for the other Chromium store: `chessbot-chrome-v4.0.0.zip`. Nothing the player sees in it names a browser.

Visibility: Public. Markets: all.

## Name and short description

They come from the package (`_locales`), in 16 languages.

```text
ChessBot: Free Chess Review & Analysis
```

```text
A checked reason for every mistake in your Chess.com and Lichess games. Free, no limits, no account. See what keeps going wrong.
```

## Description

From 250 to 10,000 characters. Edge wants a description **and** a logo for every language in the package, 16 in all. Use [translations/](translations/) for the others, and **Duplicate** to copy the logo to all of them.

```text
Find out why a move was a mistake, with a reason that was checked on the board.

Finish a game on Chess.com or Lichess, or paste a PGN. Stockfish 19 grades every move on your own computer. ChessBot then opens the move that decided the game and tells you what happened, for example "Black wins your queen and your bishop for a rook and a pawn".

REASONS CHECKED ON THE BOARD
• Every inaccuracy, mistake, miss and blunder gets a reason that fits the position and the engine's lines.
• A fork, pin, skewer or back-rank mate is named only when the line wins material or mates.
• If the better move seems to lose a piece, "What if they take?" plays the capture and shows what happens.

FREE, WITH NO LIMITS
• Review as many games as you like. No account, no ads and nothing to pay.
• The engine is included and runs on your computer, so your reviews stay there.
• Open source under the GPL.

SEE WHAT KEEPS GOING WRONG
• Review your last 10 or 20 games in one go, then see which mistakes repeat.
• Retry a mistake with the answer hidden. A wrong try plays the reply that refutes it.
• Your mistakes come back as puzzles after 1, 3, 7, 21 and 60 days. Nothing is taken away if you miss a day.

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

Try it without installing: https://frankiebiz.github.io/ChessBot/
Source code: https://github.com/FrankieBiz/ChessBot
Privacy policy: https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md

ChessBot is an independent project. It is not affiliated with or endorsed by Chess.com or Lichess.
```

## Properties

| Field | Value |
| :- | :- |
| Category | The one closest to learning. Education if it is offered |
| Website | `https://frankiebiz.github.io/ChessBot/` |
| Support contact | `https://github.com/FrankieBiz/ChessBot/issues` |
| Mature content | No |

## Search terms

At most seven terms, 30 characters each and 21 words in all.

```text
chess analysis
chess review
analyze chess games
chess mistakes
chess puzzles
stockfish
lichess
```

## Images

| Slot | File |
| :- | :- |
| Logo (at least 128 by 128, 300 by 300 advised) | `chrome-web-store/icon-128x128.png` |
| Screenshots (up to six, 1280 by 800) | The five in `chrome-web-store/`, retaken for 4.0 |
| Small tile (440 by 280) | `chrome-web-store/promo-small-440x280.png` |
| Large tile (1400 by 560) | `chrome-web-store/promo-marquee-1400x560.png`, **only after it is redrawn**. The 3.14.0 tile names another browser |

## Privacy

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

### Remote code

Select **No, I am not using remote code**.

### Data use

The store's documentation doesn't list the exact labels, so match these by meaning.

| Type of data | Answer | Why |
| :- | :- | :- |
| Website content | Yes | It reads the game ID and usernames on a finished game's page |
| Authentication information | Yes | A player can save their own AI API key. It is stored on the device, unencrypted, and sent only to the address they chose |
| Personally identifiable information | Check the wording | It handles public player names and sends each one only to the site it belongs to. Select this if the dashboard's description covers usernames |
| Web history, location, health, finance, personal messages, user activity | No | It doesn't collect them |

Then select the three statements, which are all true of ChessBot: it doesn't sell or transfer user data outside the approved uses, doesn't use it for anything unrelated to its single purpose, and doesn't use it for credit or lending.

**Privacy policy:** `https://github.com/FrankieBiz/ChessBot/blob/main/PRIVACY.md`. It names no browser, because Edge's policy asks that it refer mainly to Edge and not to others.

## Notes for certification

```text
No account or key is needed. Select the toolbar button and open the example review, or paste any PGN. Or type a public Chess.com or Lichess player name to list their games. A finished Chess.com game shows a ChessBot Review button; a live game never does. The same button on Lichess is off until the user turns it on and grants access to lichess.org.

The app is in English. Only its name and short description are translated, and each description says so.

The large file is the Stockfish chess engine (WebAssembly), included in the package. Nothing is minified by us and no code is loaded from the network.

Source: https://github.com/FrankieBiz/ChessBot, tag v4.0.0. To rebuild with Node.js 24 or later and zip: npm ci && npm run build. Then compare dist/chrome with the unpacked package. The files are identical. The zip files differ only in the times stored inside them.
```
