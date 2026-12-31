import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { browserInfo, problemReportUrl } from "../report.js";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0";
const EDGE = `${CHROME} Edg/142.0.0.0`;

test("the browser choice matches the bug form's options", () => {
  assert.deepEqual(browserInfo(CHROME), { name: "Chrome", version: "Chromium 142.0.0.0" });
  assert.deepEqual(browserInfo(FIREFOX), { name: "Firefox", version: "Firefox 146.0" });
  assert.equal(browserInfo(EDGE).name, "Other Chromium browser");
  const safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15";
  assert.deepEqual(browserInfo(safari), { name: "Safari (web version)", version: "Safari 19.0" });
  const phones = {
    "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1": "Safari 19.0 on iOS",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.1 Mobile/15E148 Safari/604.1": "Chrome 142.0.1 on iOS",
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36": "Chrome 142.0.0.0 on Android",
    "Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0": "Firefox 146.0 on Android",
  };
  for (const [agent, version] of Object.entries(phones)) assert.deepEqual(browserInfo(agent), { name: "Phone or tablet (web version)", version });
});

test("every browser and edition a link fills in is an option of the bug form", () => {
  const form = readFileSync(new URL("../.github/ISSUE_TEMPLATE/bug_report.yml", import.meta.url), "utf8");
  const options = new Set([...form.matchAll(/^ {8}- (.+)$/gm)].map(([, option]) => option));
  for (const userAgent of [CHROME, FIREFOX, EDGE, "Version/19.0 Safari/605.1.15", "iPhone Version/19.0", ""]) {
    for (const edition of ["extension", "web"]) {
      const params = new URL(problemReportUrl({ userAgent, edition })).searchParams;
      assert.ok(options.has(params.get("browser")), params.get("browser"));
      assert.ok(options.has(params.get("edition")), params.get("edition"));
    }
  }
});

test("a report link fills the form with version, browser and error only", () => {
  const url = new URL(problemReportUrl({ version: "3.8.0", userAgent: CHROME, engines: 4, error: "Stockfish search timed out" }));
  assert.equal(url.origin + url.pathname, "https://github.com/FrankieBiz/ChessBot/issues/new");
  assert.equal(url.searchParams.get("template"), "bug_report.yml");
  assert.equal(url.searchParams.get("version"), "3.8.0");
  assert.equal(url.searchParams.get("browser"), "Chrome");
  assert.equal(url.searchParams.get("what-happened"), "The review stopped with this message: Stockfish search timed out");
  assert.equal(url.searchParams.get("console"), "ChessBot 3.8.0\nChromium 142.0.0.0\n4 Stockfish engines\nError: Stockfish search timed out");
  assert.deepEqual([...url.searchParams.keys()].sort(), ["browser", "console", "edition", "labels", "template", "version", "what-happened"]);
});

test("a report without an error leaves the description to the player", () => {
  const url = new URL(problemReportUrl({ version: "3.8.0", userAgent: FIREFOX }));
  assert.equal(url.searchParams.get("what-happened"), null);
  assert.equal(url.searchParams.get("console"), "ChessBot 3.8.0\nFirefox 146.0");
});
