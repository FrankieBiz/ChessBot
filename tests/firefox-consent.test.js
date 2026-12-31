import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Firefox is told that player names and game IDs leave the browser, and nothing asks for a declared type again", () => {
  const manifest = JSON.parse(read("browsers/firefox/manifest.json"));
  const { data_collection_permissions: declared } = manifest.browser_specific_settings.gecko;
  assert.deepEqual(declared, { required: ["browsingActivity", "websiteContent"] });
  // Mozilla forbids keeping anything from private windows, and ChessBot saves the games it opens.
  assert.equal(manifest.incognito, "not_allowed");
  // Firefox throws when a request names a type that isn't optional, which would break AI Coach.
  assert.doesNotMatch(read("review.js"), /data_collection/);
});
