import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TARGETS, sourcePath, targetFiles } from "./lib/source-files.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const at = (...parts) => join(root, ...parts);
const { version } = JSON.parse(await readFile(at("package.json"), "utf8"));
const chessModule = at("node_modules", "chess.js", "dist", "esm", "chess.js");
const { version: stockfishVersion } = JSON.parse(await readFile(at("node_modules", "stockfish", "package.json"), "utf8"));

// The page fetches the .wasm file; the worker imports the script. Both paths are relative to the package's root.
async function engineConfig(engine) {
  const { size } = await stat(at("node_modules", "stockfish", "bin", `${engine}.wasm`));
  return `export const STOCKFISH = ${JSON.stringify({
    // Names the engine that made a cached review, so another build of Stockfish never reuses it.
    id: `${engine}@${stockfishVersion}`,
    script: `./vendor/stockfish/${engine}.js`,
    wasm: `./vendor/stockfish/${engine}.wasm`,
    bytes: size,
    bootstrap: "./engine-worker.js",
  }, null, 2)};\n`;
}

async function copyChess(vendor) {
  await mkdir(join(vendor, "chess.js"), { recursive: true });
  await cp(chessModule, join(vendor, "chess.js", "chess.js"));
}

async function copySource(path, stage, target) {
  await mkdir(dirname(join(stage, path)), { recursive: true });
  await cp(at(sourcePath(path, target)), join(stage, path));
}

/** Put one target's files in dist/<name>. A missing file stops the build before anything is written. */
async function stageTarget(name, target) {
  const files = await targetFiles(target);
  const stage = at("dist", name);
  const vendor = join(stage, "vendor");
  const engineDir = join(vendor, "stockfish");
  // Start from an empty folder, so a removed file or a stray folder never ends up in the zip.
  await rm(stage, { recursive: true, force: true });
  await mkdir(engineDir, { recursive: true });
  await Promise.all([
    // Vendored packages are copied whole below: the board also loads sprites that only a string names.
    ...files.filter((path) => !path.startsWith("vendor/")).map((path) => copySource(path, stage, target)),
    copyChess(vendor),
    cp(at("node_modules", "cm-chessboard", "src"), join(vendor, "cm-chessboard", "src"), { recursive: true }),
    cp(at("node_modules", "cm-chessboard", "assets"), join(vendor, "cm-chessboard", "assets"), { recursive: true }),
    cp(at("LICENSE"), join(stage, "LICENSE")),
    cp(at("node_modules", "chess.js", "LICENSE"), join(vendor, "chess.js", "LICENSE")),
    cp(at("node_modules", "cm-chessboard", "LICENSE"), join(vendor, "cm-chessboard", "LICENSE")),
    cp(at("node_modules", "stockfish", "Copying.txt"), join(engineDir, "COPYING.txt")),
    ...["js", "wasm"].map((ext) => cp(at("node_modules", "stockfish", "bin", `${target.engine}.${ext}`), join(engineDir, `${target.engine}.${ext}`))),
    engineConfig(target.engine).then((text) => writeFile(join(engineDir, "engine-config.js"), text)),
    writeFile(join(engineDir, "SOURCE.txt"), "Stockfish.js 19.0.2 corresponding source and build scripts\nhttps://github.com/nmrugg/stockfish.js/tree/v19.0.2\n"),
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

if (process.argv[2] === "--test") {
  await copyChess(at("vendor"));
} else {
  await Promise.all(Object.entries(TARGETS).map(async ([name, target]) => {
    const stage = await stageTarget(name, target);
    if (target.manifest) await packExtension(name, target, stage);
  }));
}
