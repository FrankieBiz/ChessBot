import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
/** Every text block under a heading, up to the next heading of the same level or above. */
function blocks(markdown, heading) {
  const level = heading.match(/^#+/)[0].length;
  const lines = markdown.split("\n");
  const start = lines.indexOf(heading);
  assert.ok(start >= 0, `no "${heading}" heading`);
  let inside = false;
  const end = lines.findIndex((line, index) => {
    if (index <= start) return false;
    if (line.startsWith("```")) inside = !inside;
    return !inside && new RegExp(`^#{1,${level}} `).test(line);
  });
  return [...lines.slice(start + 1, end < 0 ? undefined : end).join("\n").matchAll(/```text\n([\s\S]*?)\n```/g)].map(([, text]) => text);
}

const BROWSERS = /\b(?:google )?chrome\b|chromium|firefox|mozilla|safari|\bopera\b|\bbrave\b|vivaldi/i;
const count = (text, word) => text.match(new RegExp(word, "gi"))?.length ?? 0;
const kits = Object.fromEntries(["chrome", "firefox", "edge"].map((store) => [store, read(`store/${store}.md`)]));
const translations = readdirSync(new URL("../store/translations/", import.meta.url)).filter((name) => name !== "README.md");
const descriptions = [
  ...Object.entries(kits).map(([store, kit]) => [store, blocks(kit, "## Description")[0]]),
  ...translations.map((name) => [name, blocks(read(`store/translations/${name}`), "## Description")[0]]),
];
const { extensionName, extensionDescription } = JSON.parse(read("_locales/en/messages.json"));

for (const [name, text] of descriptions) {
  test(`${name}: the description fits every store's rules`, () => {
    // Edge has the narrowest range.
    assert.ok(text.length >= 250 && text.length <= 10000, `${text.length} characters`);
    // Chrome names more than five repeats of a keyword as spam.
    for (const word of ["Chess\\.com", "Lichess", "Stockfish"]) assert.ok(count(text, word) <= 5, `${word}: ${count(text, word)}`);
    assert.doesNotMatch(text, /game review/i);
    assert.doesNotMatch(text, /\b(?:best|number one|#1)\b|\d+ (?:users|players)|rating points|CAPS2/i);
    // Edge: say what a translated listing doesn't translate.
    if (["chrome", "firefox", "edge"].includes(name)) assert.match(text, /in English/);
    assert.ok(text.includes("https://frankiebiz.github.io/ChessBot/"));
    // Every text ends by saying that neither site is behind it.
    const last = text.trim().split("\n").at(-1);
    assert.match(last, /^ChessBot|^O ChessBot/);
    assert.match(last, /Chess\.com/);
    assert.match(last, /Lichess/);
  });
}

test("there is a description for every language in the package", () => {
  const locales = readdirSync(new URL("../_locales/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);
  assert.deepEqual(translations.map((name) => name.replace(".md", "")).sort(), locales.filter((locale) => locale !== "en").sort());
});

test("texts for Edge, and translations used there, name no other browser", () => {
  for (const heading of ["## Name and short description", "## Description", "## Search terms", "## Privacy"]) {
    for (const text of blocks(kits.edge, heading)) assert.doesNotMatch(text, BROWSERS, heading);
  }
  for (const [name, text] of descriptions.filter(([key]) => key.endsWith(".md"))) assert.doesNotMatch(text, BROWSERS, name);
  // Edge's policy asks the same of the privacy policy a listing links to.
  assert.doesNotMatch(read("PRIVACY.md"), BROWSERS);
});

test("the name and summary in each kit are the ones in the package", () => {
  const headings = { chrome: "## Name and summary", firefox: "## Name, summary and address", edge: "## Name and short description" };
  for (const [store, heading] of Object.entries(headings)) {
    const [name, summary] = blocks(kits[store], heading);
    assert.equal(name, extensionName.message, store);
    if (store === "firefox") assert.ok(summary.length <= 250, `${summary.length} characters`);
    else assert.equal(summary, extensionDescription.message, store);
  }
});

test("Edge's search terms fit its limits", () => {
  const terms = blocks(kits.edge, "## Search terms")[0].split("\n");
  assert.ok(terms.length <= 7);
  assert.ok(terms.every((term) => term.length <= 30));
  assert.ok(terms.join(" ").split(/\s+/).length <= 21);
});

test("every permission in the manifests has a justification in every kit", () => {
  for (const [store, browser] of [["chrome", "chrome"], ["edge", "chrome"], ["firefox", "firefox"]]) {
    const { permissions, host_permissions: hosts, optional_host_permissions: optional } = JSON.parse(read(`browsers/${browser}/manifest.json`));
    for (const permission of [...permissions, ...hosts, ...optional]) assert.ok(kits[store].includes(`\`${permission}\``), `${store}: ${permission}`);
  }
});
