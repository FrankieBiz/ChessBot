import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const at = (...parts) => join(root, ...parts);
const browsers = ["chrome", "firefox"];
const { version } = JSON.parse(await readFile(at("package.json"), "utf8"));
const chessModule = at("node_modules", "chess.js", "dist", "esm", "chess.js");
const engineBase = "stockfish-19-single";

const { version: stockfishVersion } = JSON.parse(await readFile(at("node_modules", "stockfish", "package.json"), "utf8"));
const { size: engineBytes } = await stat(at("node_modules", "stockfish", "bin", `${engineBase}.wasm`));
// The page fetches the .wasm file; the worker imports the script. Both paths are relative to the extension's root.
const engineConfig = `export const STOCKFISH = ${JSON.stringify({
  // Names the engine that made a cached review, so another build of Stockfish never reuses it.
  id: `${engineBase}@${stockfishVersion}`,
  script: `./vendor/stockfish/${engineBase}.js`,
  wasm: `./vendor/stockfish/${engineBase}.wasm`,
  bytes: engineBytes,
  bootstrap: "./engine-worker.js",
}, null, 2)};\n`;

async function copyChess(vendor) {
  await mkdir(join(vendor, "chess.js"), { recursive: true });
  await cp(chessModule, join(vendor, "chess.js", "chess.js"));
}

if (process.argv[2] === "--test") {
  await copyChess(at("vendor"));
} else {
  const files = ["analysis.js", "annotated-pgn.js", "background.js", "batch-review.css", "batch-review.js", "batch-summary.js", "batch-ui.js", "board-keyboard.js", "board-prefs.js", "board-setup.js", "board-shapes.js", "calibration-data.js", "coach-api.js", "coach-evidence.js", "coach-reasons.js", "coach.js", "content.css", "content.js", "decision-quality.js", "deck.js", "difficulty-data.js", "difficulty-model.js", "drills.js", "engine-pool.js", "engine-source.js", "engine-worker.js", "engine.js", "eval-chart.js", "game-sites.js", "game-trends.js", "grade-icons.js", "human-move-data.js", "human-move-model.js", "icons", "lichess-games.js", "lines.js", "motifs.js", "move-list-sync.js", "opening-book-data.js", "opening-book.js", "opening-explorer-data.js", "opening-explorer.js", "performance-data.js", "performance.js", "player-games.js", "practical-model.js", "practice.css", "practice.html", "practice.js", "progress.js", "report.js", "review-cache.js", "review-guide.js", "review-record.js", "review-run.js", "review-scoring.js", "review-start.js", "review.css", "review.html", "review.js", "share-card.js", "tactics.js", "training-store.js", "trend-view.js", "trends.css", "variation.js", "weakness.js"];
  await Promise.all(browsers.map(async (browser) => {
    const stage = at("dist", browser);
    const vendor = join(stage, "vendor");
    const engineDir = join(vendor, "stockfish");
    // Start from an empty folder, so a removed file or a stray folder never ends up in the zip.
    await rm(stage, { recursive: true, force: true });
    await mkdir(engineDir, { recursive: true });
    await Promise.all([
      ...files.map((name) => cp(at(name), join(stage, name), { recursive: true })),
      copyChess(vendor),
      cp(at("node_modules", "cm-chessboard", "src"), join(vendor, "cm-chessboard", "src"), { recursive: true }),
      cp(at("node_modules", "cm-chessboard", "assets"), join(vendor, "cm-chessboard", "assets"), { recursive: true }),
      cp(at("LICENSE"), join(stage, "LICENSE")),
      cp(at("node_modules", "chess.js", "LICENSE"), join(vendor, "chess.js", "LICENSE")),
      cp(at("node_modules", "cm-chessboard", "LICENSE"), join(vendor, "cm-chessboard", "LICENSE")),
      cp(at("node_modules", "stockfish", "Copying.txt"), join(engineDir, "COPYING.txt")),
      ...["js", "wasm"].map((ext) => cp(at("node_modules", "stockfish", "bin", `${engineBase}.${ext}`), join(engineDir, `${engineBase}.${ext}`))),
      writeFile(join(engineDir, "engine-config.js"), engineConfig),
      writeFile(join(engineDir, "SOURCE.txt"), "Stockfish.js 19.0.2 corresponding source and build scripts\nhttps://github.com/nmrugg/stockfish.js/tree/v19.0.2\n"),
    ]);
    if (browser === "firefox") {
      await cp(at("browsers", browser, "background.js"), join(stage, "background.js"));
    }
    const manifest = JSON.parse(await readFile(at("browsers", browser, "manifest.json"), "utf8"));
    manifest.version = version;
    await writeFile(join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    const archive = at("dist", `chessbot-${browser}-v${version}.zip`);
    execFileSync("zip", ["-q", "-r", "-FS", archive, "."], { cwd: stage });
    console.log(`Built dist/${basename(archive)}`);
  }));
}
