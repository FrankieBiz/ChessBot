// Which ChessBot this is, and where the other ones live. Both extension packages ship this file as it is; for
// dist/web the build fills in the first two values (scripts/lib/web-edition.mjs), so the pages can tell.

/** "extension", or "web" for the no-install version, which runs Stockfish's small network. */
export const EDITION = "extension";
/** ChessBot's version in the web version, which has no extension manifest to read it from. */
export const WEB_VERSION = "";

/** Where the web version is published. Shared links point here. */
export const WEB_APP_URL = "https://frankiebiz.github.io/ChessBot/";
export const STORE_LINKS = [
  { browser: "Chrome", url: "https://chromewebstore.google.com/detail/lhdcjllimijihbohcnpebnlaiaedmone" },
  { browser: "Firefox", url: "https://addons.mozilla.org/firefox/addon/chess-com-local-game-review/" },
];
export const SOURCE_URL = "https://github.com/FrankieBiz/ChessBot";
