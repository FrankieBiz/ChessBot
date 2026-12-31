import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TARGETS, sourcePath, targetFiles } from "./lib/source-files.mjs";
import { SOCIAL_IMAGE, notFoundPage, webEditionModule, webManifest, webPage, webSourceNote } from "./lib/web-edition.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const at = (...parts) => join(root, ...parts);
const { version } = JSON.parse(await readFile(at("package.json"), "utf8"));
const chessModule = at("node_modules", "chess.js", "dist", "esm", "chess.js");
const { version: stockfishVersion } = JSON.parse(await readFile(at("node_modules", "stockfish", "package.json"), "utf8"));

// The page fetches the .wasm file; the worker imports the script. Both paths are relative to the package's root.
async function engineConfig({ base, name }) {
  const { size } = await stat(at("node_modules", "stockfish", "bin", `${base}.wasm`));
  return `export const STOCKFISH = ${JSON.stringify({
    // Names the engine that made a cached review, so another build of Stockfish never reuses it.
    id: `${base}@${stockfishVersion}`,
    // How the page names it to the reader.
    name,
    script: `./vendor/stockfish/${base}.js`,
    wasm: `./vendor/stockfish/${base}.wasm`,
    bytes: size,
    bootstrap: "./engine-worker.js",
  }, null, 2)};\n`;
}

async function copyChess(vendor) {
  await mkdir(join(vendor, "chess.js"), { recursive: true });
  await cp(chessModule, join(vendor, "chess.js", "chess.js"));
}

async function copySource(path, stage) {
  await mkdir(dirname(join(stage, path)), { recursive: true });
  await cp(at(sourcePath(path)), join(stage, path));
}

/** Put one target's files in dist/<name>. A missing file stops the build before anything is written. */
async function stageTarget(name, target) {
  const files = await targetFiles(target);
  const stage = at("dist", name);
  const vendor = join(stage, "vendor");
  const engineDir = join(vendor, "stockfish");
  const { base } = target.engine;
  // Start from an empty folder, so a removed file or a stray folder never ends up in the zip.
  await rm(stage, { recursive: true, force: true });
  await mkdir(engineDir, { recursive: true });
  await Promise.all([
    // Vendored packages are copied whole below: the board also loads sprites that only a string names.
    ...files.filter((path) => !path.startsWith("vendor/")).map((path) => copySource(path, stage)),
    copyChess(vendor),
    cp(at("node_modules", "cm-chessboard", "src"), join(vendor, "cm-chessboard", "src"), { recursive: true }),
    cp(at("node_modules", "cm-chessboard", "assets"), join(vendor, "cm-chessboard", "assets"), { recursive: true }),
    cp(at("LICENSE"), join(stage, "LICENSE")),
    cp(at("node_modules", "chess.js", "LICENSE"), join(vendor, "chess.js", "LICENSE")),
    cp(at("node_modules", "cm-chessboard", "LICENSE"), join(vendor, "cm-chessboard", "LICENSE")),
    cp(at("node_modules", "stockfish", "Copying.txt"), join(engineDir, "COPYING.txt")),
    ...["js", "wasm"].map((ext) => cp(at("node_modules", "stockfish", "bin", `${base}.${ext}`), join(engineDir, `${base}.${ext}`))),
    engineConfig(target.engine).then((text) => writeFile(join(engineDir, "engine-config.js"), text)),
    writeFile(join(engineDir, "SOURCE.txt"), `Stockfish.js ${stockfishVersion} corresponding source and build scripts\nhttps://github.com/nmrugg/stockfish.js/tree/v${stockfishVersion}\n`),
  ]);
  return stage;
}

/** Stamp the version into a browser's manifest and zip the package. */
async function packExtension(name, target, stage) {
  const manifest = JSON.parse(await readFile(at(target.manifest), "utf8"));
  manifest.version = version;
  await writeFile(join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const archive = at("dist", `chessbot-${name}-v${version}.zip`);
  execFileSync("zip", ["-q", "-r", "-FS", archive, "."], { cwd: stage });
  console.log(`Built dist/${basename(archive)}`);
}

/** Turn the staged pages into a website: their website head, a 404 page and the web edition's own files. */
async function finishWebsite(stage) {
  const text = (name) => readFile(at(name), "utf8");
  const page = webPage(await text("review.html"));
  await Promise.all([
    // The review page is the site's front page. It keeps its old name too, because Practice links to it by that name.
    writeFile(join(stage, "index.html"), page),
    writeFile(join(stage, "review.html"), page),
    writeFile(join(stage, "practice.html"), webPage(await text("practice.html"), {
      path: "practice.html", title: "ChessBot Practice: puzzles from your own games",
      description: "Practice the mistakes from the games you reviewed, on a schedule. Your puzzles stay in this browser.",
    })),
    writeFile(join(stage, "404.html"), notFoundPage()),
    writeFile(join(stage, "edition.js"), webEditionModule(await text("edition.js"), version)),
    writeFile(join(stage, "manifest.webmanifest"), webManifest()),
    writeFile(join(stage, "SOURCE.txt"), webSourceNote({ version, commit: process.env.GITHUB_SHA })),
    cp(at("icons"), join(stage, "icons"), { recursive: true }),
    cp(at(SOCIAL_IMAGE.source), join(stage, SOCIAL_IMAGE.path)),
  ]);
  console.log("Built dist/web");
}

if (process.argv[2] === "--test") {
  await copyChess(at("vendor"));
} else {
  // `npm run build` makes every target; `node scripts/build.mjs web` makes only the ones named.
  const chosen = process.argv.slice(2);
  const unknown = chosen.filter((name) => !Object.hasOwn(TARGETS, name));
  if (unknown.length) throw new Error(`Unknown build target: ${unknown.join(", ")}. Use ${Object.keys(TARGETS).join(", ")} or none for all.`);
  await Promise.all((chosen.length ? chosen : Object.keys(TARGETS)).map(async (name) => {
    const target = TARGETS[name];
    const stage = await stageTarget(name, target);
    await (target.manifest ? packExtension(name, target, stage) : finishWebsite(stage));
  }));
}
