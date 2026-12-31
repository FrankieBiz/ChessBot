// Checks finished packages in dist/: every import, tag, stylesheet, worker and manifest entry points to a file that
// is there, and every imported name is one its module exports. The build's file list is kept by hand, so a mistake
// would otherwise only show up in a browser.
// dist/web must also carry its content policy and none of the extension's own files.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WEB_APP_URL } from "../edition.js";
import { filesIn, manifestFiles, missingExports, reachableFiles } from "./lib/page-files.mjs";
import { CONTENT_SECURITY_POLICY } from "./lib/web-edition.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const PAGES = ["review.html", "practice.html"];

/** The problems in one package, as lines to print. `kind` is "web" or "extension". */
export async function packageProblems(folder, kind) {
  const web = kind === "web";
  const entries = web ? ["index.html", "404.html", "manifest.webmanifest", ...PAGES] : ["manifest.json", ...PAGES];
  const { files, missing } = await reachableFiles(folder, entries, { base: web ? WEB_APP_URL : null });
  const problems = missing.map(({ from, to }) => (from ? `${from} refers to ${to}, which is not in the package` : `${to} is missing`));
  for (const { from, to, name } of await missingExports(folder, files)) problems.push(`${from} imports ${name}, which ${to} does not export`);
  for (const name of ["LICENSE", "vendor/stockfish/SOURCE.txt", "vendor/stockfish/COPYING.txt", ...(web ? ["SOURCE.txt"] : [])]) {
    if (!existsSync(join(folder, name))) problems.push(`${name} is missing`);
  }
  const present = await filesIn(folder);
  // It would make every first visit a 95 MB download.
  if (web && present.some((name) => name.endsWith("stockfish-19-single.wasm"))) problems.push("the full engine is in the web version");
  if (!web) return problems;

  const extensionOnly = new Set(["manifest.json", "background.js"]);
  for (const browser of ["chrome", "firefox"]) {
    const manifest = JSON.parse(await readFile(join(root, "browsers", browser, "manifest.json"), "utf8"));
    for (const name of manifestFiles(manifest)) if (/\.(?:js|css|html)$/.test(name)) extensionOnly.add(name);
  }
  for (const name of present) {
    if (extensionOnly.has(name)) problems.push(`${name} belongs to the extension`);
    else if (/^[^/]+\.(?:js|css|html)$/.test(name) && !files.has(name)) problems.push(`${name} is not used by any page`);
  }
  for (const page of present.filter((name) => name.endsWith(".html"))) {
    const html = await readFile(join(folder, page), "utf8");
    if (!html.includes(`content="${CONTENT_SECURITY_POLICY}"`)) problems.push(`${page} has no content security policy`);
    for (const [script] of html.matchAll(/<script\b[^>]*>/gi)) {
      if (!/\ssrc="\.\/[^"]+"/.test(script)) problems.push(`${page} has a script the policy blocks: ${script}`);
    }
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const targets = process.argv.length > 2 ? process.argv.slice(2) : ["chrome", "firefox", "web"];
  let failed = false;
  for (const target of targets) {
    const folder = join(root, "dist", target);
    const problems = existsSync(folder) ? await packageProblems(folder, target === "web" ? "web" : "extension") : ["it has not been built"];
    if (problems.length) failed = true;
    console.log(problems.length ? `dist/${basename(folder)}: ${problems.length} problem(s)\n  ${problems.join("\n  ")}` : `dist/${basename(folder)}: every reference resolves`);
  }
  if (failed) process.exitCode = 1;
}
