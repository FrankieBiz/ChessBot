import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { absoluteLinks, changelogSection, releaseNotes, STORES, storeNotes } from "../scripts/release-notes.mjs";

const CHANGELOG = `# Changelog

## [Unreleased]

## [4.0.0] - 2027-01-02

Players first.

### Added

- **Lichess.** See [privacy](PRIVACY.md) and [the issue](https://example.com/1).

## [3.14.0] - 2026-12-16

Older.
`;

test("one version's section is taken without its heading or its neighbours", () => {
  const section = changelogSection(CHANGELOG, "4.0.0");
  assert.match(section, /^Players first\./);
  assert.match(section, /example\.com\/1\)\.$/);
  assert.doesNotMatch(section, /3\.14\.0|Older/);
  assert.equal(changelogSection(CHANGELOG, "3.14.0"), "Older.");
});

test("a missing or empty section stops the release", () => {
  assert.throws(() => changelogSection(CHANGELOG, "9.9.9"), /no section for 9\.9\.9/);
  assert.throws(() => changelogSection(CHANGELOG, "4.0"), /no section for 4\.0/);
  assert.throws(() => changelogSection(CHANGELOG, "Unreleased"), /is empty/);
});

test("repository links point at the tag, and other links are untouched", () => {
  assert.equal(absoluteLinks("[a](docs/x.md#y) ![b](./c.png)", "4.0.0"),
    "[a](https://github.com/FrankieBiz/ChessBot/blob/v4.0.0/docs/x.md#y) ![b](https://github.com/FrankieBiz/ChessBot/blob/v4.0.0/c.png)");
  const kept = "[a](https://example.com/) [b](#part) [c](mailto:x@example.com)";
  assert.equal(absoluteLinks(kept, "4.0.0"), kept);
});

test("the notes open with the store links", () => {
  const notes = releaseNotes(CHANGELOG, "4.0.0");
  for (const link of Object.values(STORES)) assert.ok(notes.split("\n")[0].includes(link), link);
  assert.match(notes, /blob\/v4\.0\.0\/PRIVACY\.md/);
});

test("store notes keep whole lines, end in the full list and never on a bare heading", () => {
  assert.equal(storeNotes(CHANGELOG, "4.0.0"), `${absoluteLinks(changelogSection(CHANGELOG, "4.0.0"), "4.0.0")}\n`);
  const long = `## [1.0.0]\n\nIntro.\n\n### Added\n\n${"- a line of text\n".repeat(400)}\n### Fixed\n\n- end\n`;
  for (const limit of [120, 128, 500, 3000]) {
    const notes = storeNotes(long, "1.0.0", limit);
    assert.ok(notes.length <= limit, `${notes.length} > ${limit}`);
    const body = notes.split("\n\nThe full list is at ")[0];
    assert.match(body, /(Intro\.|- a line of text)$/);
  }
});

test("every released version in this changelog can be turned into notes", () => {
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const versions = [...changelog.matchAll(/^## \[(\d[^\]]*)\]/gm)].map(([, version]) => version);
  assert.ok(versions.length > 5);
  for (const version of versions) {
    assert.ok(changelogSection(changelog, version));
    assert.ok(storeNotes(changelog, version).length <= 3000, version);
  }
});
