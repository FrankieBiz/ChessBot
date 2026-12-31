import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reachableFiles } from "./lib/page-files.mjs";
import {
  EXTENSION_ENGINE, SOCIAL_IMAGE, WEB_ENGINE, notFoundPage, webEditionModule, webManifest, webPage, webSourceNote,
} from "./lib/web-edition.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const at = (...parts) => join(root, ...parts);
// `npm run build` makes all three; `node scripts/build.mjs web` makes only the ones named.
const TARGETS = ["chrome", "firefox", "web"];
const { version } = JSON.parse(await readFile(at("package.json"), "utf8"));
const chessModule = at("node_modules", "chess.js", "dist", "esm", "chess.js");

const { version: stockfishVersion } = JSON.parse(await readFile(at("node_modules", "stockfish", "package.json"), "utf8"));

// The page fetches the .wasm file; the worker imports the script. Both paths are relative to the page's folder.
async function engineConfig({ base, name }) {
  const { size: bytes } = await stat(at("node_modules", "stockfish", "bin", `${base}.wasm`));
  return `export const STOCKFISH = ${JSON.stringify({
    // Names the engine that made a cached review, so another build of Stockfish never reuses it.
    id: `${base}@${stockfishVersion}`,
    // How the page names it to the reader.
    name,
    script: `./vendor/stockfish/${base}.js`,
    wasm: `./vendor/stockfish/${base}.wasm`,
    bytes,
    bootstrap: "./engine-worker.js",
  }, null, 2)};\n`;
}

async function copyChess(vendor) {
  await mkdir(join(vendor, "chess.js"), { recursive: true });
  await cp(chessModule, join(vendor, "chess.js", "chess.js"));
}

if (process.argv[2] === "--test") {
  await copyChess(at("vendor"));
} else {
  const files = ["_locales", "analysis.js", "annotated-pgn.js", "background.js", "batch-review.css", "batch-review.js", "batch-summary.js", "batch-ui.js", "board-keyboard.js", "board-prefs.js", "board-setup.js", "board-shapes.js", "calibration-data.js", "coach-api.js", "coach-evidence.js", "coach-reasons.js", "coach.js", "content-lichess.js", "content.css", "content.js", "decision-quality.js", "deck.js", "difficulty-data.js", "difficulty-model.js", "drills.js", "edition-note.js", "edition.css", "edition.js", "engine-pool.js", "engine-progress.js", "engine-source.js", "engine-worker.js", "engine.js", "eval-chart.js", "example-review.js", "game-finder.js", "game-sites.js", "game-trends.js", "grade-icons.js", "human-move-data.js", "human-move-model.js", "icons", "lichess-games.js", "lines.js", "motifs.js", "move-list-sync.js", "opening-book-data.js", "opening-book.js", "opening-explorer-data.js", "opening-explorer.js", "performance-data.js", "performance.js", "player-games.js", "practical-model.js", "practice.css", "practice.html", "practice.js", "progress.js", "report.js", "review-cache.js", "review-guide.js", "review-record.js", "review-run.js", "review-scoring.js", "review-start.js", "review.css", "review.html", "review.js", "share-card.js", "share-dialog.js", "share-link.js", "share-moment.js", "share.css", "start-panel.js", "start.css", "tactics.js", "training-store.js", "trend-view.js", "trends.css", "variation.js", "weakness.js"];
  const chosen = process.argv.slice(2);
  const unknown = chosen.filter((target) => !TARGETS.includes(target));
  if (unknown.length) throw new Error(`Unknown build target: ${unknown.join(", ")}. Use ${TARGETS.join(", ")} or none for all.`);

  /** The website's own files: the pages with their website head, and only what the pages use. */
  async function writeWebFiles(stage) {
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
      cp(at(SOCIAL_IMAGE.source), join(stage, SOCIAL_IMAGE.path)),
    ]);
  }

  await Promise.all((chosen.length ? chosen : TARGETS).map(async (browser) => {
    const web = browser === "web";
    const { base: engineBase } = web ? WEB_ENGINE : EXTENSION_ENGINE;
    // engine-worker.js is named only in the engine-config.js written below.
    const { files: used } = web ? await reachableFiles(root, ["review.html", "practice.html", "engine-worker.js"], { skip: (name) => name.startsWith("vendor/") }) : {};
    const shipped = web ? files.filter((name) => used.has(name) || name === "icons") : files;
    const stage = at("dist", browser);
    const vendor = join(stage, "vendor");
    const engineDir = join(vendor, "stockfish");
    // Start from an empty folder, so a removed file or a stray folder never ends up in the zip.
    await rm(stage, { recursive: true, force: true });
    await mkdir(engineDir, { recursive: true });
    await Promise.all([
      ...shipped.map((name) => cp(at(name), join(stage, name), { recursive: true })),
      copyChess(vendor),
      cp(at("node_modules", "cm-chessboard", "src"), join(vendor, "cm-chessboard", "src"), { recursive: true }),
      cp(at("node_modules", "cm-chessboard", "assets"), join(vendor, "cm-chessboard", "assets"), { recursive: true }),
      cp(at("LICENSE"), join(stage, "LICENSE")),
      cp(at("node_modules", "chess.js", "LICENSE"), join(vendor, "chess.js", "LICENSE")),
      cp(at("node_modules", "cm-chessboard", "LICENSE"), join(vendor, "cm-chessboard", "LICENSE")),
      cp(at("node_modules", "stockfish", "Copying.txt"), join(engineDir, "COPYING.txt")),
      ...["js", "wasm"].map((ext) => cp(at("node_modules", "stockfish", "bin", `${engineBase}.${ext}`), join(engineDir, `${engineBase}.${ext}`))),
      writeFile(join(engineDir, "engine-config.js"), await engineConfig(web ? WEB_ENGINE : EXTENSION_ENGINE)),
      writeFile(join(engineDir, "SOURCE.txt"), `Stockfish.js ${stockfishVersion} corresponding source and build scripts\nhttps://github.com/nmrugg/stockfish.js/tree/v${stockfishVersion}\n`),
    ]);
    if (web) {
      await writeWebFiles(stage);
      console.log("Built dist/web");
      return;
    }
    const manifest = JSON.parse(await readFile(at("browsers", browser, "manifest.json"), "utf8"));
    manifest.version = version;
    await writeFile(join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    const archive = at("dist", `chessbot-${browser}-v${version}.zip`);
    execFileSync("zip", ["-q", "-r", "-FS", archive, "."], { cwd: stage });
    console.log(`Built dist/${basename(archive)}`);
  }));
}
