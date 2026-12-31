// The build ships what the pages, workers and manifests reach. A file nobody lists by hand can't be forgotten.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TARGETS, manifestFiles, sourceFiles, targetFiles } from "../scripts/lib/source-files.mjs";

const from = (files) => async (path) => files[path] ?? null;
const walk = (files, ...entries) => sourceFiles({ entries: entries.map((path) => ({ path, from: "the build" })), read: from(files) });

test("imports of every form are followed, once, from file to file", async () => {
  const files = {
    "page.js": 'import a, { b } from "./a.js";\nimport {\n  c,\n  d,\n} from "./lib/c.js";\nimport "./side.js";\nexport { e } from "./e.js";\nexport * from "./f.js";\nconst g = await import("./g.js");\n',
    "a.js": 'import { x } from "./page.js";\n', "lib/c.js": 'import { up } from "../e.js";\n',
    "side.js": "", "e.js": "", "f.js": "", "g.js": 'new Worker("./worker.js");\n', "worker.js": "",
  };
  assert.deepEqual(await walk(files, "page.js"), Object.keys(files).sort());
});

test("pages bring their scripts, styles, images and linked pages; styles bring their files", async () => {
  const files = {
    "index.html": '<link rel="stylesheet" href="./a.css"><img src="./icons/x.svg"><a href="./other.html?game=1#top">x</a>\n<a href="https://example.com/no.html">y</a><a href="#top">z</a>\n<!-- <script src="./gone.js"></script> -->\n<script type="module" src="./app.js"></script>',
    "a.css": '@import "./b.css";\n.x { background: url("./img/bg.png") } .y { mask: url(#m) } .z { background: url(data:image/png;base64,AA) }\n/* url(./gone.png) */',
    "b.css": "", "img/bg.png": "", "icons/x.svg": "", "other.html": "", "app.js": 'extension.runtime.getURL("late.html");\n', "late.html": "",
  };
  assert.deepEqual(await walk(files, "index.html"), Object.keys(files).sort());
});

test("text that only looks like an import is ignored", async () => {
  const files = { "a.js": '// import x from "./no.js";\n/*\n * import y from "./no.js";\n */\nexport const list = Array.from("./no.js");\nconst s = `from "./no.js"`;\n' };
  assert.deepEqual(await walk(files, "a.js"), ["a.js"]);
});

test("a missing file fails the build and names who asked for it", async () => {
  const files = { "review.js": 'import { x } from "./gone.js";\nimport { y } from "./also-gone.js";\n' };
  await assert.rejects(walk(files, "review.js", "practice.html"), ({ message }) => /gone\.js \(from review\.js\)/.test(message) &&
    /also-gone\.js \(from review\.js\)/.test(message) && /practice\.html \(from the build\)/.test(message));
});

test("a bare import fails too, because no browser can load it", async () => {
  await assert.rejects(walk({ "a.js": 'import { Chess } from "chess.js";\n' }, "a.js"), /"chess\.js".*a\.js/);
});

test("a manifest names its background, content scripts, icons, pages and default locale", () => {
  assert.deepEqual(manifestFiles({
    icons: { 16: "icons/16.png" }, action: { default_icon: { 16: "icons/16.png", 48: "icons/48.png" }, default_popup: "popup.html" },
    background: { service_worker: "background.js", scripts: ["bg.js"] },
    content_scripts: [{ js: ["content.js"], css: ["content.css"] }, { js: ["lichess.js"] }],
    options_ui: { page: "options.html" }, default_locale: "en",
    web_accessible_resources: [{ resources: ["shared.js", "img/*"], matches: ["<all_urls>"] }],
  }), ["_locales/en/messages.json", "background.js", "bg.js", "content.css", "content.js", "icons/16.png", "icons/48.png", "lichess.js",
    "options.html", "popup.html", "shared.js"]);
});

test("each target finds every module its pages use, and nothing from the tests or tools", async () => {
  assert.deepEqual(Object.keys(TARGETS), ["chrome", "firefox", "web"]);
  for (const name of ["chrome", "firefox"]) {
    const files = await targetFiles(TARGETS[name]);
    for (const needed of ["review.html", "review.js", "practice.js", "pgn-errors.js", "game-identity.js", "engine-worker.js", "background.js",
      "content.js", "content-lichess.js", "content.css", "icons/icon-128.png", "icons/brand-mark.svg", "vendor/chess.js/chess.js", "vendor/stockfish/engine-config.js"]) {
      assert.ok(files.includes(needed), `${name} is missing ${needed}`);
    }
    assert.ok(files.every((path) => !/^(tests|scripts|browsers|node_modules|research)\//.test(path)));
  }
});
