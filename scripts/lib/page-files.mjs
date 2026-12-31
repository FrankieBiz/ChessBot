// Which files a page needs, read from the source: tags, stylesheets, imports, and the "./file" strings that become
// fetches, workers and links. The build uses it to put only the pages' own files in dist/web, and
// scripts/check-dist.mjs uses it to prove that nothing in a finished package points to a file that isn't there.
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join, posix, relative, sep } from "node:path";

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
const RUN_TIME_PATH = /["'`](\.\/[\w./-]+\.(?:html|js|mjs|css|svg|png|wasm|json|webmanifest))(?=["'`?#$])/g;
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

/**
 * The files `text` refers to, as paths from the package's root. `path` is the file's own path there and `base` the
 * address the package is published at, whose absolute links count as links into the package.
 */
export function referencesIn(path, text, { base = null } = {}) {
  const here = posix.dirname(path);
  const sitePath = base ? new URL(base).pathname : null;
  const found = new Set();
  const add = (reference, from = here) => {
    let target = reference;
    for (const prefix of base ? [base, sitePath] : []) {
      if (!target.startsWith(prefix)) continue;
      target = `./${target.slice(prefix.length)}`;
      from = ".";
      break;
    }
    if (EXTERNAL.test(target)) return;
    target = target.replace(/[?#].*$/, "");
    if (!target) return;
    const resolved = posix.normalize(posix.join(from, target));
    found.add(resolved === "." || resolved === "./" || resolved.endsWith("/") ? posix.join(resolved, "index.html") : resolved);
  };

  const type = extname(path);
  if (type === ".html") {
    for (const reference of all(text, /<[a-z][^>]*?\s(?:href|src)="([^"]+)"/gi)) add(reference);
    // Link previews name their picture with a full address.
    for (const content of all(text, /\scontent="(https?:[^"]+)"/gi)) if (base && content.startsWith(base)) add(content);
  } else if (type === ".css") {
    const rules = text.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const reference of all(rules, /url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(reference);
    for (const reference of all(rules, /@import\s+["']([^"']+)["']/gi)) add(reference);
  } else if (type === ".js" || type === ".mjs") {
    const code = withoutComments(text);
    for (const reference of all(code, /^[ \t]*(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']/gm)) add(reference);
    for (const reference of all(code, /^[ \t]*import\s*["']([^"']+)["']/gm)) add(reference);
    for (const reference of all(code, /\bimport\(\s*["']([^"']+)["']\s*\)/g)) add(reference);
    // Paths a page's own script opens while it runs are relative to the page, at the root. Vendored modules get theirs
    // from the page, apart from the generated engine-config.js.
    if (!path.includes("/") || path === "vendor/stockfish/engine-config.js") {
      for (const reference of all(code, RUN_TIME_PATH)) add(reference, ".");
      for (const reference of all(code, /\bgetURL\(\s*["']([^"']+)["']/g)) add(reference, ".");
      for (const reference of all(code, /["'](pieces\/[\w-]+\.svg)["']/g)) add(reference, "vendor/cm-chessboard/assets");
    }
  } else if (type === ".webmanifest") {
    const { start_url: start, icons = [] } = JSON.parse(text);
    for (const reference of [start, ...icons.map(({ src }) => src)]) if (reference) add(reference);
  } else if (path === "manifest.json") {
    for (const reference of manifestFiles(JSON.parse(text))) add(reference);
  }
  return [...found].sort();
}

/** Every file an extension manifest names. */
export function manifestFiles(manifest) {
  const { background = {}, action = {}, content_scripts: scripts = [], icons = {}, options_ui: options = {}, web_accessible_resources: open = [] } = manifest;
  return [
    background.service_worker, ...(background.scripts ?? []), action.default_popup, options.page,
    ...Object.values(action.default_icon ?? {}), ...Object.values(icons),
    ...scripts.flatMap(({ js = [], css = [] }) => [...js, ...css]),
    ...open.flatMap(({ resources = [] }) => resources).filter((name) => !name.includes("*")),
  ].filter(Boolean);
}

/**
 * Follow the references from `entries` through `root`. Returns { files, missing } with paths from the root; `missing`
 * holds { from, to }. `skip` leaves out paths another step provides, such as the vendored engine.
 */
export async function reachableFiles(root, entries, { skip = () => false, base = null } = {}) {
  const files = new Set();
  const missing = [];
  const queue = entries.map((to) => ({ from: "", to }));
  while (queue.length) {
    const { from, to } = queue.shift();
    if (files.has(to) || skip(to)) continue;
    const path = join(root, to);
    if (to.startsWith("../") || !existsSync(path) || !(await stat(path)).isFile()) {
      if (!missing.some((known) => known.to === to && known.from === from)) missing.push({ from, to });
      continue;
    }
    files.add(to);
    if (!/\.(?:html|css|m?js|webmanifest)$/.test(to) && to !== "manifest.json") continue;
    const text = await readFile(path, "utf8");
    queue.push(...referencesIn(to, text, { base }).map((next) => ({ from: to, to: next })));
  }
  return { files, missing };
}

const withoutComments = (text) => text.replace(/^[ \t]*(?:\/\/|\/?\*).*$/gm, "");
const names = (list) => list.replace(/\/\*.*?\*\/|\/\/.*$/gm, "").split(",").map((part) => part.trim()).filter(Boolean);

/** The names a module exports, or null when it re-exports everything from another one. */
function exportsOf(text) {
  const code = withoutComments(text);
  if (/^[ \t]*export\s*\*/m.test(code)) return null;
  const found = new Set(all(code, /^[ \t]*export\s+(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([\w$]+)/gm));
  for (const list of all(code, /^[ \t]*export\s*\{([^}]*)\}/gm)) for (const name of names(list)) found.add(name.split(/\s+as\s+/).at(-1));
  if (/^[ \t]*export\s+default\b/m.test(code)) found.add("default");
  return found;
}

/**
 * Named imports that the module they come from doesn't export, as { from, to, name }. The page would stop loading at
 * the first one, and nothing but a browser would say so. `files` are the scripts to check, as paths from `root`.
 */
export async function missingExports(root, files) {
  const known = new Map();
  const problems = [];
  for (const from of files) {
    if (!/\.m?js$/.test(from)) continue;
    const code = withoutComments(await readFile(join(root, from), "utf8"));
    for (const [, list, source] of code.matchAll(/^[ \t]*(?:import|export)\b[^"'`;{]*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/gm)) {
      const to = posix.normalize(posix.join(posix.dirname(from), source));
      if (!existsSync(join(root, to))) continue;
      if (!known.has(to)) known.set(to, exportsOf(await readFile(join(root, to), "utf8")));
      for (const name of names(list).map((entry) => entry.split(/\s+as\s+/)[0])) {
        if (known.get(to) && !known.get(to).has(name)) problems.push({ from, to, name });
      }
    }
  }
  return problems;
}

/** Every file in a folder, as paths from it. */
export async function filesIn(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/")).sort();
}
