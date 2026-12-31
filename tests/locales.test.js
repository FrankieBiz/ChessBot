import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { TARGETS, targetFiles } from "../scripts/lib/source-files.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const manifests = ["chrome", "firefox"].map((browser) => [browser, JSON.parse(read(`browsers/${browser}/manifest.json`))]);
const locales = readdirSync(new URL("../_locales/", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map(({ name }) => name).sort();
const messages = (locale) => JSON.parse(read(`_locales/${locale}/messages.json`));
const en = messages("en");

// Firefox's validator stops at 45 characters for the name; Chrome shows 132 characters of the summary.
const NAME_LIMIT = 45;
const SUMMARY_LIMIT = 132;
// Other people's names, and "Game Review", which Chess.com lists among its feature names in its rules for extensions.
const NOT_IN_A_NAME = /chess\.?com|lichess|stockfish|game review|chrome|firefox|mozilla|edge|microsoft|google/i;

test("the store name and summary exist in every planned language", () => {
  assert.deepEqual(locales, ["de", "en", "es", "fr", "hi", "id", "it", "ja", "ko", "pl", "pt_BR", "ru", "tr", "uk", "vi", "zh_CN"]);
});

for (const locale of locales) {
  test(`${locale}: every key is there and fits both stores`, () => {
    const texts = messages(locale);
    assert.deepEqual(Object.keys(texts), Object.keys(en));
    for (const [key, { message }] of Object.entries(texts)) {
      assert.equal(typeof message, "string", key);
      assert.equal(message, message.trim().normalize("NFC"), key);
      assert.ok(message.length > 0, key);
      // A dollar sign starts a placeholder in messages.json.
      assert.doesNotMatch(message, /[$\n<>]/, key);
    }
    const { extensionName: { message: name }, extensionDescription: { message: summary }, actionTitle: { message: action } } = texts;
    assert.ok(name.length <= NAME_LIMIT, `name is ${name.length} characters`);
    assert.ok(summary.length <= SUMMARY_LIMIT, `summary is ${summary.length} characters`);
    assert.match(name, /^ChessBot\b/);
    assert.match(action, /ChessBot/);
    assert.doesNotMatch(name, NOT_IN_A_NAME);
    // The two sites are named once each, to say where games come from.
    assert.equal(summary.match(/Chess\.com/g)?.length, 1);
    assert.equal(summary.match(/Lichess/g)?.length, 1);
    if (locale !== "en") {
      assert.notEqual(name, en.extensionName.message);
      assert.notEqual(summary, en.extensionDescription.message);
    }
  });
}

test("both manifests take the same texts from the locale files", () => {
  for (const [browser, manifest] of manifests) {
    assert.equal(manifest.default_locale, "en", browser);
    assert.equal(manifest.name, "__MSG_extensionName__", browser);
    assert.equal(manifest.description, "__MSG_extensionDescription__", browser);
    assert.equal(manifest.action.default_title, "__MSG_actionTitle__", browser);
    for (const [, key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+?)__/g)) assert.ok(en[key], `${browser}: ${key}`);
  }
});

test("the build puts every locale in the packages", async () => {
  // A manifest with default_locale and no _locales folder doesn't install.
  for (const name of ["chrome", "firefox"]) {
    const packaged = (await targetFiles(TARGETS[name])).filter((path) => path.startsWith("_locales/"));
    assert.equal(packaged.length, locales.length, name);
  }
});
