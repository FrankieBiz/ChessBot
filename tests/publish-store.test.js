import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { CHROME_ID, credentials, FIREFOX_ID, googleAssertion, mozillaToken, publishChrome, publishFirefox } from "../scripts/publish-store.mjs";

const NOW = Date.UTC(2027, 0, 2);
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = JSON.stringify({ client_email: "bot@example.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
const CHROME = { CHROME_SERVICE_ACCOUNT_KEY: KEY, CHROME_PUBLISHER_ID: "pub-1" };
const AMO = { AMO_JWT_ISSUER: "user:1:2", AMO_JWT_SECRET: "secret" };
const zip = { name: "package.zip", bytes: Buffer.from("zip") };
const source = { name: "source.zip", bytes: Buffer.from("source") };
const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url"));

/** Answers each request in turn and records it. */
function fake(...answers) {
  const calls = [];
  const lines = [];
  return {
    calls, lines,
    fetch: async (url, options = {}) => {
      calls.push({ url: String(url), method: options.method ?? "GET", headers: options.headers ?? {}, body: options.body });
      const next = answers.shift();
      assert.ok(next, `unexpected request to ${url}`);
      return new Response(JSON.stringify(next.body ?? next), { status: next.status ?? 200 });
    },
    now: () => NOW, wait: async () => {}, log: (line) => lines.push(line),
  };
}

test("missing secrets are named, and nothing is sent", async () => {
  assert.throws(() => credentials(["A", "B"], { A: "" }), /Missing A and B/);
  const io = fake();
  await assert.rejects(publishChrome(zip, {}, io), /CHROME_SERVICE_ACCOUNT_KEY and CHROME_PUBLISHER_ID/);
  await assert.rejects(publishFirefox(zip, {}, { source }, io), /AMO_JWT_ISSUER and AMO_JWT_SECRET/);
  assert.equal(io.calls.length, 0);
});

test("a malformed Chrome key is refused without being printed", async () => {
  await assert.rejects(publishChrome(zip, { ...CHROME, CHROME_SERVICE_ACCOUNT_KEY: "top-secret" }, fake()), (error) => !error.message.includes("top-secret"));
});

test("tokens are signed and short-lived", () => {
  const google = googleAssertion(JSON.parse(KEY), () => NOW);
  const [head, body, signature] = google.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(publicKey, signature, "base64url"));
  assert.equal(claims(google).exp - claims(google).iat, 600);
  assert.equal(claims(google).aud, "https://oauth2.googleapis.com/token");

  const mozilla = mozillaToken("user:1:2", "secret", () => NOW);
  const parts = mozilla.split(".");
  assert.equal(parts[2], createHmac("sha256", "secret").update(`${parts[0]}.${parts[1]}`).digest("base64url"));
  assert.ok(claims(mozilla).exp - claims(mozilla).iat <= 300);
  assert.notEqual(claims(mozilla).jti, claims(mozillaToken("user:1:2", "secret", () => NOW)).jti);
});

test("Chrome: sign in, upload, wait for processing, then submit for review", async () => {
  const io = fake({ access_token: "token" }, { uploadState: "IN_PROGRESS" }, { lastAsyncUploadState: "IN_PROGRESS" }, { lastAsyncUploadState: "SUCCEEDED" }, { state: "PENDING_REVIEW" });
  await publishChrome(zip, CHROME, io);
  const item = `v2/publishers/pub-1/items/${CHROME_ID}`;
  assert.deepEqual(io.calls.map(({ method, url }) => `${method} ${url}`), [
    "POST https://oauth2.googleapis.com/token",
    `POST https://chromewebstore.googleapis.com/upload/${item}:upload`,
    `GET https://chromewebstore.googleapis.com/${item}:fetchStatus`,
    `GET https://chromewebstore.googleapis.com/${item}:fetchStatus`,
    `POST https://chromewebstore.googleapis.com/${item}:publish`,
  ]);
  assert.equal(io.calls[1].body, zip.bytes);
  assert.equal(io.calls[1].headers.Authorization, "Bearer token");
});

test("Chrome: a refused upload is never submitted", async () => {
  const failed = fake({ access_token: "token" }, { uploadState: "FAILED" });
  await assert.rejects(publishChrome(zip, CHROME, failed), /didn't accept the package \(FAILED\)/);
  assert.equal(failed.calls.length, 2);
  const denied = fake({ access_token: "token" }, { status: 400, body: { error: "version not increased" } });
  await assert.rejects(publishChrome(zip, CHROME, denied), /HTTP 400.*version not increased/);
});

test("Firefox: upload, wait for the validator, submit with source, then add the notes", async () => {
  const io = fake({ uuid: "u1" }, { processed: false }, { processed: true, valid: true }, { id: 7, version: "4.0.0" }, { id: 7 });
  await publishFirefox(zip, AMO, { source, notes: "New", approvalNotes: "Build" }, io);
  const addon = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(FIREFOX_ID)}/versions/`;
  assert.deepEqual(io.calls.map(({ method, url }) => `${method} ${url}`), [
    "POST https://addons.mozilla.org/api/v5/addons/upload/",
    "GET https://addons.mozilla.org/api/v5/addons/upload/u1/",
    "GET https://addons.mozilla.org/api/v5/addons/upload/u1/",
    `POST ${addon}`,
    `PATCH ${addon}7/`,
  ]);
  assert.equal(io.calls[0].body.get("channel"), "listed");
  assert.equal(io.calls[0].body.get("upload").name, "package.zip");
  assert.equal(io.calls[3].body.get("upload"), "u1");
  assert.equal(await io.calls[3].body.get("source").text(), "source");
  assert.deepEqual(JSON.parse(io.calls[4].body), { release_notes: { "en-US": "New" }, approval_notes: "Build" });
  for (const { headers } of io.calls) assert.match(headers.Authorization, /^JWT /);
  assert.equal(new Set(io.calls.map(({ headers }) => headers.Authorization)).size, 5, "each request needs its own token");
});

test("Firefox: the validator's errors are shown and nothing is submitted", async () => {
  const io = fake({ uuid: "u1" }, { processed: true, valid: false, validation: { messages: [{ type: "warning", message: "w" }, { type: "error", message: "Duplicate version" }] } });
  await assert.rejects(publishFirefox(zip, AMO, { source }, io), /refused the package: Duplicate version$/);
  assert.equal(io.calls.length, 2);
});
