# ChessBot privacy policy

Last updated: 30 December 2026. This policy covers the ChessBot browser extension, version 4.0.0 and later, and the web version at https://frankiebiz.github.io/ChessBot/.

ChessBot reviews chess games on your computer. Stockfish runs inside the extension, or inside the web page. ChessBot has no account, no server, no analytics and no tracking, and it sends nothing to its developers.

## What ChessBot stores on your device

ChessBot keeps the following in the browser's extension storage (`storage.local`):

- Your settings: board theme, piece set, arrow width and colours, whether the board shows coordinates, sound, daily practice limit, and the Chess.com or Lichess username you enter.
- The last 15 games you opened, with the players' names and ratings. If the game page shows your signed-in username, ChessBot saves it with the game to tell which side you played.
- The games you reviewed and your practice progress: your mistakes as practice puzzles and when each one is due, and your practice totals (how many puzzles you solved on the first try, on how many days, the date of the last one, how often you found each kind of tactic, your momentum bonus and your practice rating). Each puzzle also keeps a note of its last saved result: a random ID, the date, and the XP, find and rating change it added. The practice totals keep a revision number and the random IDs of up to the last 50 credited results. ChessBot uses these only to tell whether a save that reported an error already counted. If it can't tell, it adds nothing and says so, rather than risk counting a result twice.
- If you review many games at once: which games are waiting and how far the queue has got, so you can pause it and carry on later.
- If you set up AI Coach: the provider, the endpoint address, the model name and the API key you enter.

**Saved reviews.** So that a game you have reviewed opens at once, ChessBot also keeps Stockfish's results and the moves of up to 500 reviewed games in the browser's database (IndexedDB). When there are more, it drops the ones you opened longest ago.

**Your AI API key is stored in plain text.** It is not encrypted. Other software or people with access to your browser profile could read it. Use a key you can revoke, and clear the API Key field in Settings and save when you stop using AI Coach.

None of this is sent to the ChessBot developers. Uninstalling the extension deletes it.

## What leaves your device

As with any web request, a site you contact also sees your IP address and browser type. Its own privacy policy applies to what it does with them.

1. **Chess.com.** ChessBot sends requests to Chess.com's public API (`api.chess.com`):
   - When you ask for a game, by selecting the ChessBot Review button or the toolbar button on a finished game or by pasting its link, ChessBot sends players' usernames and archive dates to the API and looks for the game ID in the answer on your device. A game that has just ended can take a few minutes to appear. ChessBot asks again until it does, or until it gives up and says so.
   - When you open a player's games, or review many games at once, it asks for that player's public game archives.
   - On the review page, it loads the public profile of each Chess.com player shown beside the board, and of the username you saved, to show their photo. Photos load from Chess.com's image servers (such as `images.chesscomfiles.com`).
2. **Lichess.** ChessBot sends requests to Lichess's public API (`lichess.org`):
   - When you open a Lichess player's games, or review many of them at once, it sends that username and asks for their latest public games.
   - When you open one Lichess game, it sends the game's ID. If you paste your own link to a game, ChessBot removes the last four characters first, because they are private to you.
3. **AI Coach, only if you set it up.** AI Coach is off until you set up a provider in Settings. Nothing is sent until you select AI explain. Then ChessBot sends the position, the side that played the move, the move played, its grade, the expected-score loss, Stockfish's lines and evaluations, the search depth and the selected model to the endpoint you chose, with your API key if you entered one. Player names and the rest of the game are not sent. The endpoint can be OpenAI, DeepSeek, Google Gemini, any HTTPS address you enter, or a local model on `localhost` or `127.0.0.1`. The browser asks your permission for that address the first time. The provider's own privacy policy applies to what it does with the request.
4. **Links you choose to open.** Report a problem opens a GitHub bug form in a new tab, with your ChessBot version, browser and any error message in the link. It includes no game data, and nothing is filed unless you submit the form. Example games in opening study open on `lichess.org`.

Reviewing 10 or 20 games in one go sends nothing extra. ChessBot asks the site for the list of games, and every review runs on your computer.

## Sharing a review

Nothing is shared unless you choose to share it.

- **Images.** ChessBot draws the picture on your device and gives it to you to copy or save. It shows a position, the move, the players' names and ratings, and their accuracy.
- **Links.** A share link opens the game in the web version. The game itself (the moves, the players' names and ratings, the result, the date, the time control and, when they fit, the clock times) is in the part of the link after `#`, which browsers don't send to a server. ChessBot keeps no copy of it anywhere else. **Anyone who has the link can read the game**, including the app or site you send it through, and a link can't be taken back once you have sent it.
- **Names.** Turn on **Hide player names** to leave the names out of both.

## What ChessBot reads on web pages

- **Chess.com.** ChessBot reads a page only to add the ChessBot Review button once a game is over and, when you select it, to read the game ID and the usernames.
- **Lichess.** The button on Lichess is off until you turn it on and the browser asks for your permission. Then ChessBot reads the address of the page to find the game ID, and whether the game is over, so that it can add the button. You can take the permission back at any time in your browser's extension settings. Lichess lookups by name or link work without it.
- **The toolbar button.** When you select it, ChessBot reads the address of the page you are on to see whether it is a game. It has no access to other sites, except an AI endpoint you allow.

ChessBot does not offer a review during a live game.

## The web version

The web version is the same review page without the extension.

- It is hosted on GitHub Pages. GitHub receives ordinary web requests for the page and its files, and [logs and stores visitors' IP addresses for security purposes](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). ChessBot's developers get no visitor statistics from it.
- Your settings, reviews and practice progress stay in that browser's storage for `frankiebiz.github.io`. They are separate from the extension's. Clearing the site's data in your browser deletes them.
- It asks Chess.com and Lichess for games in the same way as the extension, and only when you ask for a game or a player.
- It has no AI Coach, so it never asks for an API key, and it adds nothing to other web pages.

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
- It does not load remote code. Stockfish and every script ship inside the extension, and the web version loads them only from its own address.
- It has no ads and no trackers, and it sets no cookies.

## Changes and contact

Changes to this policy are dated above and recorded in this file's history on GitHub. Questions: open an issue at https://github.com/FrankieBiz/ChessBot/issues. Report security problems privately as described in [SECURITY.md](SECURITY.md).
