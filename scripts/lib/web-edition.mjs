// What makes dist/web different from the extension: the pages' <head>, the edition module, and the files a website
// needs. Text in, text out, so tests can check it without building.
import { SOURCE_URL, WEB_APP_URL } from "../../edition.js";

export const WEB_ENGINE = { base: "stockfish-19-lite-single", name: "Stockfish 19 lite" };
export const EXTENSION_ENGINE = { base: "stockfish-19-single", name: "Stockfish 19" };

/** The store screenshot used for link previews. This one makes no engine claim and shows nothing the web version lacks. */
export const SOCIAL_IMAGE = {
  source: "chrome-web-store/04-player-lookup-history-1280x800.png", path: "icons/social-preview.png", width: 1280, height: 800,
};

const TITLE = "ChessBot: free chess game review";
const DESCRIPTION = "Review a Chess.com or Lichess game, or any PGN, in your browser. Stockfish grades every move and explains " +
  "the mistakes in plain words. No account and no upload.";

/**
 * The website's own rules, since GitHub Pages can't send headers. Style attributes are allowed because the board
 * library sets them on a dragged piece; stylesheets still come only from here. The image hosts are the ones
 * avatarUrl in player-games.js accepts.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self' https://api.chess.com https://lichess.org",
  "img-src 'self' blob: data: https://chess.com https://*.chess.com https://chesscomfiles.com https://*.chesscomfiles.com",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
const POLICY_TAG = `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`;

const attribute = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Change one known piece of a file. A file that no longer has it stops the build instead of shipping without it. */
function swap(text, pattern, change, what) {
  if ([...text.matchAll(new RegExp(pattern, "g"))].length !== 1) throw new Error(`The web build expects exactly one ${what}.`);
  return text.replace(pattern, change);
}

/** One of the extension's pages as a page of the website. `path` is its address under WEB_APP_URL. */
export function webPage(html, { path = "", title = TITLE, description = DESCRIPTION } = {}) {
  const url = `${WEB_APP_URL}${path}`;
  const image = `${WEB_APP_URL}${SOCIAL_IMAGE.path}`;
  const meta = (kind, name, content) => `  <meta ${kind}="${name}" content="${attribute(content)}" />`;
  const head = [
    `<title>${attribute(title)}</title>`,
    meta("name", "description", description),
    `  <link rel="canonical" href="${url}" />`,
    '  <link rel="manifest" href="./manifest.webmanifest" />',
    '  <link rel="apple-touch-icon" href="./icons/icon-128.png" />',
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "ChessBot"),
    meta("property", "og:title", title),
    meta("property", "og:description", description),
    meta("property", "og:url", url),
    meta("property", "og:image", image),
    meta("property", "og:image:width", String(SOCIAL_IMAGE.width)),
    meta("property", "og:image:height", String(SOCIAL_IMAGE.height)),
    meta("property", "og:image:alt", "A ChessBot review: the board with a blunder marked, the move list and a player's recent games"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", description),
    meta("name", "twitter:image", image),
  ].join("\n");
  const noScript = '  <noscript><p class="web-noscript">ChessBot needs JavaScript, because Stockfish runs in this page. Turn it on, then reload.</p></noscript>';

  let page = swap(html, /<html lang="en">/, () => '<html lang="en" data-edition="web">', "<html> tag");
  // First in the head, because a policy only covers what comes after it.
  page = swap(page, /<meta charset="UTF-8" \/>/, (tag) => `${tag}\n  ${POLICY_TAG}`, "charset tag");
  page = swap(page, /<title>[^<]*<\/title>/, () => head, "<title>");
  return swap(page, /<body[^>]*>/, (tag) => `${tag}\n${noScript}`, "<body> tag");
}

/** edition.js with the web version's two values filled in. */
export function webEditionModule(source, version) {
  const edition = swap(source, /export const EDITION = "extension";/, () => 'export const EDITION = "web";', "EDITION value");
  return swap(edition, /export const WEB_VERSION = "";/, () => `export const WEB_VERSION = ${JSON.stringify(version)};`, "WEB_VERSION value");
}

/** GitHub Pages serves this for any unknown address, however deep, so its own links start from the site's root. */
export function notFoundPage() {
  const root = new URL(WEB_APP_URL).pathname;
  return `<!DOCTYPE html>
<html lang="en" data-edition="web">
<head>
  <meta charset="UTF-8" />
  ${POLICY_TAG}
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#11100e" />
  <meta name="robots" content="noindex" />
  <title>Page not found · ChessBot</title>
  <link rel="icon" type="image/svg+xml" href="${root}icons/brand-mark.svg" />
  <link rel="stylesheet" href="${root}review.css" />
  <link rel="stylesheet" href="${root}edition.css" />
</head>
<body>
  <main class="not-found">
    <h1>Page not found</h1>
    <p>There is nothing at this address. If you followed a link to a shared game, copy the whole link and open it again.</p>
    <a class="btn btn-primary" href="${root}">Open ChessBot</a>
  </main>
</body>
</html>
`;
}

export function webManifest() {
  return `${JSON.stringify({
    name: "ChessBot Game Review",
    short_name: "ChessBot",
    description: DESCRIPTION,
    id: "./",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#11100e",
    theme_color: "#11100e",
    icons: [
      { src: "./icons/brand-mark.svg", sizes: "any", type: "image/svg+xml" },
      { src: "./icons/icon-128.png", sizes: "128x128", type: "image/png" },
      { src: "./icons/icon-48.png", sizes: "48x48", type: "image/png" },
    ],
  }, null, 2)}\n`;
}

/** Where to get the source of what the website serves, as the GPL asks. */
export function webSourceNote({ version, commit = "" }) {
  return `ChessBot ${version}, web version. Free software under GPL-3.0-or-later; see LICENSE.\n` +
    `Source and build scripts: ${SOURCE_URL}/tree/${commit || `v${version}`}\n\n` +
    "Stockfish.js: vendor/stockfish/SOURCE.txt and COPYING.txt.\n" +
    "chess.js and cm-chessboard: the LICENSE file in each folder under vendor.\n";
}
