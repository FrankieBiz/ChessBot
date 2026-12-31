# ChessBot privacy policy

Last updated: 12 December 2026. This policy covers the ChessBot browser extension for Chrome and Firefox (store name: ChessBot: Offline Game Review), version 3.10.0 and later.

ChessBot reviews chess games on your computer. Stockfish runs inside the extension. ChessBot has no account, no server, no analytics and no tracking, and it sends nothing to its developers.

## What ChessBot stores on your device

ChessBot keeps the following in the browser's extension storage (`storage.local`) on your computer:

- Your settings: board theme, piece set, arrow width and colours, whether the board shows coordinates, sound, daily practice limit, and the Chess.com username you enter in Settings or when ChessBot asks for it on Chess.com.
- The last 15 Chess.com games you opened with the ChessBot Review button, with the players' names and ratings. If the Chess.com page shows your signed-in username, ChessBot saves it with the game to tell which side you played.
- The games you reviewed and your practice progress: your mistakes as practice puzzles and when each one is due, and your practice totals (how many puzzles you solved on the first try, on how many days, the date of the last one, how often you found each kind of tactic, your momentum bonus and your practice rating). Each puzzle also keeps a note of its last saved result: a random ID, the date, and the XP, find and rating change it added. The practice totals keep a revision number and the random IDs of up to the last 50 credited results. ChessBot uses these only to tell whether a save that reported an error already counted. If it can't tell, it adds nothing and says so, rather than risk counting a result twice.
- If you set up AI Coach: the provider, the endpoint address, the model name and the API key you enter.

**Your AI API key is stored in plain text.** It is not encrypted. Other software or people with access to your browser profile could read it. Use a key you can revoke, and clear the API Key field in Settings and save when you stop using AI Coach.

None of this is sent to the ChessBot developers. Uninstalling the extension deletes it.

## What leaves your device

1. **Chess.com.** ChessBot sends requests to Chess.com's public API (`api.chess.com`):
   - ChessBot reads the page's game URL on your device to place the ChessBot Review button and, when you select the button on a finished game, sends usernames and archive dates to Chess.com's public API and matches the game ID against the IDs in the returned games on your device.
   - On the review page, it loads the public profile of each Chess.com player shown beside the board, and of the username you saved in Settings, to show their photo. Photos load from Chess.com's image servers (such as `images.chesscomfiles.com`).
   - When you open a player's games, it loads that player's public game archives.

   ChessBot sends your Chess.com username to Chess.com's public API when it looks up games or loads public profiles for that username, and uses it on your device for display and to identify your side for the Weaknesses report and when importing PGNs. Chess.com's privacy policy applies to them.
2. **AI Coach, only if you set it up.** AI Coach is off until you set up a provider in Settings. Nothing is sent until you select AI Explain. Then ChessBot sends the position, the side that played the move, the move played, its grade, the expected-score loss, Stockfish's lines and evaluations, the search depth and the selected model to the endpoint you chose, with your API key if you entered one. Player names and the rest of the game are not sent. The endpoint can be OpenAI, DeepSeek, Google Gemini, any HTTPS address you enter, or a local model on `localhost` or `127.0.0.1`. The browser asks your permission for that address the first time. The provider's own privacy policy applies to what it does with the request.
3. **Links you choose to open.** Report a problem opens a GitHub bug form in a new tab, with your ChessBot version, browser and any error message in the link. It includes no game data, and nothing is filed unless you submit the form. Example games in opening study open on `lichess.org`.

## Sharing a review

Share is something you start, and nothing is uploaded when you use it.

- **The image** is drawn on your computer. It shows the position, the move, both players' names and ratings, and the accuracy.
- **The link** holds the game itself: the moves, the players' names and ratings, the result, the date, the time control and, when they fit, the clock times. All of it comes after the `#` in the address, which browsers do not send to the website. Anyone who has the link can see the game.
- **Hide player names** replaces the names with White and Black in both. The ratings and the date stay.
- If you use your device's share sheet, the app you pick receives the image and the link.

A game opened from a shared link is not saved for practice.

## The web version

The [web version](https://frankiebiz.github.io/ChessBot/) runs the same pages without installing anything, and the rest of this policy applies to it with these differences:

- It is hosted on GitHub Pages. Like any website, opening it sends GitHub your IP address and browser details. [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies. ChessBot adds no analytics, no cookies and no trackers.
- Your settings, reviewed games and practice puzzles are kept in this browser's site data for the web version's address. Clearing the site's data deletes them. They are separate from the extension's.
- AI Coach is not offered, so no API key is stored there.

## What ChessBot does not do

- It does not sell your data or share it, except as described above.
- It does not load remote code. Stockfish and every script ship inside the extension.
- On Chess.com pages, it reads the page only to add the ChessBot Review button and, when you select it, to read the game ID and usernames.

## Changes and contact

Changes to this policy are dated above and recorded in this file's history on GitHub. Questions: open an issue at https://github.com/FrankieBiz/ChessBot/issues. Report security problems privately as described in [SECURITY.md](SECURITY.md).
