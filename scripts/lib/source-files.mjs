// Works out which files a build target ships, by following what its pages, workers and manifest refer to.
// The build used to keep this list by hand, and nothing noticed a module that was missing from it.
import { readFile, readdir } from "node:fs/promises";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { EXTENSION_ENGINE, WEB_ENGINE } from "./web-edition.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

const PAGES = ["review.html", "practice.html"];
// background.js registers the Lichess button's script when the player turns it on.
const EXTENSION_SCRIPTS = ["engine-worker.js", "content-lichess.js"];

/**
 * One entry per build target.
 * `manifest`: the browser manifest, or null for a target without one.
 * `pages` and `scripts`: files that only a string in the code names, so no import leads to them.
 * `engine`: the Stockfish build in node_modules/stockfish/bin, and how the page names it.
 */
export const TARGETS = {
  chrome: { manifest: "browsers/chrome/manifest.json", pages: PAGES, scripts: EXTENSION_SCRIPTS, engine: EXTENSION_ENGINE },
  firefox: { manifest: "browsers/firefox/manifest.json", pages: PAGES, scripts: EXTENSION_SCRIPTS, engine: EXTENSION_ENGINE },
  // The no-install website: the same pages with the small network. The build adds its own head, icons and 404 page.
  web: { manifest: null, pages: PAGES, scripts: ["engine-worker.js"], engine: WEB_ENGINE },
};

/** Where a shipped file comes from, relative to the repository. Null for a file the build writes itself. */
export function sourcePath(path, { engine } = {}) {
  if (path === "vendor/stockfish/engine-config.js") return null;
  if (path === "vendor/chess.js/chess.js") return "node_modules/chess.js/dist/esm/chess.js";
  if (path.startsWith("vendor/cm-chessboard/")) return path.replace(/^vendor/, "node_modules");
  if (engine && path.startsWith(`vendor/stockfish/${engine.base}.`)) return path.replace("vendor/stockfish/", "node_modules/stockfish/bin/");
  return path;
}

const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const isLocal = (address) => address && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(address);
const withoutQuery = (address) => address.replace(/[?#].*$/, "");

/** The files one file refers to, as { path, bare } with `path` relative to the package's root. */
function references(path, text) {
  const beside = (address) => ({ path: posix.normalize(posix.join(posix.dirname(path), withoutQuery(address))) });
  if (/\.m?js$/.test(path)) {
    // An import or export starts its line, so the same words in a comment or a string don't count.
    const modules = [
      ...all(text, /^[ \t]*import\s*(?:[\w*{][^"'`;()]*?\bfrom\s*)?["']([^"']+)["']/gm),
      ...all(text, /^[ \t]*export\s*(?:\*|\{)[^"'`;()]*?\bfrom\s*["']([^"']+)["']/gm),
      ...all(text, /\bimport\(\s*["']([^"']+)["']\s*\)/g),
    ].map((name) => (/^\.{0,2}\//.test(name) ? beside(name) : { path: name, bare: true }));
    return [
      ...modules,
      ...all(text, /\bnew Worker\(\s*["']([^"']+)["']/g).map(beside),
      ...all(text, /\bnew URL\(\s*["'](\.{1,2}\/[^"']+)["']\s*,\s*import\.meta\.url/g).map(beside),
      // Extension addresses start at the package's root, wherever the script is.
      ...all(text, /\bgetURL\(\s*["']([^"']+)["']/g).map((name) => ({ path: posix.normalize(withoutQuery(name).replace(/^\//, "")) })),
    ];
  }
  if (/\.html?$/.test(path)) {
    const markup = text.replace(/<!--[\s\S]*?-->/g, "");
    return all(markup, /<(?:link|script|img|a|source|iframe)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']*)["']/gi)
      .filter((address) => isLocal(address) && withoutQuery(address)).map(beside);
  }
  if (path.endsWith(".css")) {
    const rules = text.replace(/\/\*[\s\S]*?\*\//g, "");
    return [...all(rules, /@import\s+["']([^"']+)["']/g), ...all(rules, /url\(\s*["']?([^"')]+)["']?\s*\)/g)].filter(isLocal).map(beside);
  }
  return [];
}

/**
 * Every file reached from `entries` ([{ path, from }], where `from` says who asks for it), sorted.
 * `read(path)` resolves to a file's text, or null when there is no such file. Throws with every missing file.
 */
export async function sourceFiles({ entries, read }) {
  const found = new Set();
  const problems = new Set();
  const queue = [...entries];
  while (queue.length) {
    const { path, from, bare } = queue.shift();
    if (bare) {
      problems.add(`"${path}" is not a file a browser can load (from ${from})`);
      continue;
    }
    if (found.has(path)) continue;
    const text = await read(path);
    if (text === null) {
      problems.add(`${path} (from ${from})`);
      continue;
    }
    found.add(path);
    for (const reference of references(path, text)) queue.push({ ...reference, from: path });
  }
  if (problems.size) throw new Error(`The package would be incomplete. Missing:\n  ${[...problems].join("\n  ")}`);
  return [...found].sort();
}

/** The files a manifest names. A pattern such as "img/*" names none. */
export function manifestFiles(manifest) {
  const action = manifest.action ?? {};
  const icons = (value) => (typeof value === "string" ? [value] : Object.values(value ?? {}));
  const named = [
    ...icons(manifest.icons), ...icons(action.default_icon), action.default_popup,
    manifest.background?.service_worker, ...(manifest.background?.scripts ?? []),
    ...(manifest.content_scripts ?? []).flatMap(({ js = [], css = [] }) => [...js, ...css]),
    ...(manifest.web_accessible_resources ?? []).flatMap(({ resources = [] }) => resources).filter((path) => !path.includes("*")),
    manifest.options_ui?.page, manifest.options_page,
    manifest.default_locale ? `_locales/${manifest.default_locale}/messages.json` : null,
  ];
  return [...new Set(named.filter(Boolean).map((path) => path.replace(/^\.?\//, "")))].sort();
}

/** Every file a target ships from the repository, plus the vendored files its code asks for. */
export async function targetFiles(target) {
  const manifest = target.manifest ? JSON.parse(await readFile(join(root, target.manifest), "utf8")) : null;
  const read = async (path) => {
    const source = sourcePath(path, target);
    if (source === null) return "";
    try {
      return await readFile(join(root, source), "utf8");
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EISDIR") return null;
      throw error;
    }
  };
  // A browser picks a locale by its folder, so nothing names the ones beside the default.
  const locales = manifest?.default_locale
    ? (await readdir(join(root, "_locales")).catch(() => [])).filter((name) => !name.startsWith(".")).map((name) => `_locales/${name}/messages.json`)
    : [];
  return sourceFiles({
    entries: [
      ...[...target.pages, ...target.scripts].map((path) => ({ path, from: "the build target" })),
      ...[...(manifest ? manifestFiles(manifest) : []), ...locales].map((path) => ({ path, from: target.manifest })),
    ],
    read,
  });
}
