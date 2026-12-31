# Store listings

What to paste where. Each file has the fields of one store in the order its dashboard asks for them.

| File | Store | Status on 30 December 2026 |
| :- | :- | :- |
| [chrome.md](chrome.md) | [Chrome Web Store](https://chromewebstore.google.com/detail/lhdcjllimijihbohcnpebnlaiaedmone) | Live with the 3.14.0 text |
| [firefox.md](firefox.md) | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/chess-com-local-game-review/) | Live under the old name "Chess.com Free Game Review", with no screenshots and no homepage |
| [edge.md](edge.md) | Microsoft Edge Add-ons | Not submitted, as far as this repository shows. Check Partner Center first |
| [translations/](translations/) | Descriptions in other languages, for all three | |

The images are in [`chrome-web-store/`](../chrome-web-store/). [Releasing](../docs/releasing.md) covers tags, packages and uploads.

## The name

**ChessBot: Free Chess Review & Analysis**

The name and the summary come from the package: `_locales/<language>/messages.json`. Change them there. `tests/locales.test.js` checks their length in every language and that no name uses someone else's.

Why this name:

- **It says what people search for.** It contains "chess review", "free chess", "chess analysis" and "free". With the old name, "Offline Game Review", ChessBot was missing from the first page of Chrome's results for "chess review", "free chess review", "chess analysis", "chess game review", "free game review", "game review" and "stockfish" on 30 December 2026. It appeared for "offline chess review" and "chessbot".
- **It leaves out "Chess.com" and "Game Review".** [Chess.com's rules for extensions](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it) say not to use its name for a tool, and give "Game Review" as the example. They allow saying that a tool is compatible with Chess.com, so the summary names both sites to say where the games come from. The texts here avoid "Game Review" as a title too.
- **ChessBot comes first**, so the people who have it still recognise it.
- **It is 38 characters.** Firefox's validator stops at 45, addons.mozilla.org at 50 and Chrome at 75.

The translated names say "free chess analysis" in the words players of each language search with. They haven't been checked by native speakers yet.

## Rules for the text

- Order: the checked reasons first, then free without limits or an account, then recurring mistakes.
- No promise about ratings, no user counts, no "best" or "number one". Nothing the board or the engine doesn't support.
- Call the accuracy number ChessBot's own estimate.
- Say that the app is in English. Edge requires the listing to state the limits of a translation.
- [Chrome treats](https://developer.chrome.com/docs/webstore/program-policies/policies) the same keyword more than five times as spam. `tests/store-listing.test.js` counts them.
- Edge's text must not name another browser.
- Never offer anything for a rating or a review. Every store bans it.
