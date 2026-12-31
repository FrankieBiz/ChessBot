// Sends a built package to a store for review. Run by .github/workflows/release.yml, by hand only.
//
//   node scripts/publish-store.mjs chrome  chessbot-chrome-v4.0.0.zip
//   node scripts/publish-store.mjs firefox chessbot-firefox-v4.0.0.zip --source source.zip --notes notes.md
//
// Credentials come from the environment: docs/releasing.md says which. They are sent only to Google or Mozilla and
// never printed. Both stores accept an update to an existing listing only, and neither call changes the listing text.
import { createHmac, createSign, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

export const CHROME_ID = "lhdcjllimijihbohcnpebnlaiaedmone";
export const FIREFOX_ID = "chesscom-local-game-review@addons.local";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const CHROME_API = "https://chromewebstore.googleapis.com";
const CHROME_SCOPE = "https://www.googleapis.com/auth/chromewebstore";
const FIREFOX_API = "https://addons.mozilla.org/api/v5/addons";
const POLL_MS = 5000;
const POLL_LIMIT = 120;

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const seconds = (now) => Math.floor(now() / 1000);

/** Named environment values, or an error that lists every missing one. */
export function credentials(names, env) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing ${missing.join(" and ")}. Add it as a repository secret: see docs/releasing.md.`);
  return names.map((name) => env[name]);
}

/** A signed request for a Google access token (RS256, valid for ten minutes). */
export function googleAssertion({ client_email, private_key }, now = Date.now) {
  const at = seconds(now);
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: client_email, scope: CHROME_SCOPE, aud: GOOGLE_TOKEN, iat: at, exp: at + 600 })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(private_key, "base64url")}`;
}

/** A one-use token for addons.mozilla.org (HS256). Mozilla refuses one that lasts longer than five minutes. */
export function mozillaToken(issuer, secret, now = Date.now) {
  const at = seconds(now);
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: issuer, jti: randomUUID(), iat: at, exp: at + 240 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

/** Parsed JSON, or an error that quotes the store's own message. */
async function answer(response, step) {
  const text = await response.text();
  if (!response.ok) throw new Error(`${step} failed with HTTP ${response.status}: ${text.slice(0, 2000)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${step} answered with something other than JSON.`);
  }
}

async function poll(read, wait) {
  for (let tries = 0; tries < POLL_LIMIT; tries++) {
    const done = await read();
    if (done) return done;
    await wait(POLL_MS);
  }
  throw new Error("The store is still processing the package. Check its dashboard before trying again.");
}

const io = { fetch: globalThis.fetch, now: Date.now, wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), log: console.log };

/** Upload to the Chrome Web Store, then submit for review. */
export async function publishChrome(zip, env, { fetch, now, wait, log } = io) {
  const [key, publisher] = credentials(["CHROME_SERVICE_ACCOUNT_KEY", "CHROME_PUBLISHER_ID"], env);
  let account;
  try {
    account = JSON.parse(key);
  } catch {
    // JSON.parse would quote the start of the key in its message.
    throw new Error("CHROME_SERVICE_ACCOUNT_KEY isn't the JSON key file of a service account.");
  }
  const { access_token: token } = await answer(await fetch(GOOGLE_TOKEN, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: googleAssertion(account, now) }),
  }), "Signing in to Google");
  const headers = { Authorization: `Bearer ${token}` };
  const item = `v2/publishers/${encodeURIComponent(publisher)}/items/${CHROME_ID}`;

  const upload = await answer(await fetch(`${CHROME_API}/upload/${item}:upload`, { method: "POST", headers, body: zip.bytes }), "The upload");
  const state = /IN_PROGRESS$/.test(upload.uploadState) ? await poll(async () => {
    const { lastAsyncUploadState } = await answer(await fetch(`${CHROME_API}/${item}:fetchStatus`, { headers }), "Checking the upload");
    return /IN_PROGRESS$/.test(lastAsyncUploadState) ? null : lastAsyncUploadState;
  }, wait) : upload.uploadState;
  if (!/^SUCCE/.test(state)) throw new Error(`The Chrome Web Store didn't accept the package (${state}). Its dashboard says why.`);
  log(`Uploaded ${zip.name} to the Chrome Web Store.`);

  const published = await answer(await fetch(`${CHROME_API}/${item}:publish`, { method: "POST", headers }), "Submitting for review");
  log(`Submitted for review: ${published.state}.`);
  for (const warning of published.warningInfo?.warnings ?? []) log(`Warning: ${JSON.stringify(warning)}`);
}

/** Upload to addons.mozilla.org, wait for its validator, then submit the version with its source and notes. */
export async function publishFirefox(zip, env, { source, notes = "", approvalNotes = "" }, { fetch, now, wait, log } = io) {
  const [issuer, secret] = credentials(["AMO_JWT_ISSUER", "AMO_JWT_SECRET"], env);
  const send = async (path, step, options = {}) => answer(await fetch(`${FIREFOX_API}/${path}`, {
    ...options, headers: { ...options.headers, Authorization: `JWT ${mozillaToken(issuer, secret, now)}` },
  }), step);
  const form = (fields) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === "string") data.set(name, value);
      else data.set(name, new Blob([value.bytes], { type: "application/zip" }), value.name);
    }
    return data;
  };

  const { uuid } = await send("upload/", "The upload", { method: "POST", body: form({ upload: zip, channel: "listed" }) });
  const checked = await poll(async () => {
    const upload = await send(`upload/${uuid}/`, "Checking the upload");
    return upload.processed ? upload : null;
  }, wait);
  if (!checked.valid) {
    const errors = (checked.validation?.messages ?? []).filter(({ type }) => type === "error").map(({ message }) => message);
    throw new Error(`Mozilla's validator refused the package: ${errors.join("; ") || "no reason given"}`);
  }
  log(`Uploaded ${zip.name} to Firefox Add-ons. Mozilla's validator accepted it.`);

  const addon = `addon/${encodeURIComponent(FIREFOX_ID)}/versions/`;
  const version = await send(addon, "Submitting the version", { method: "POST", body: form({ upload: uuid, source }) });
  log(`Submitted version ${version.version} for review.`);
  // Notes are translated fields, which Mozilla accepts as JSON only, and a file can't be sent as JSON.
  await send(`${addon}${version.id}/`, "Adding the release notes", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ release_notes: notes ? { "en-US": notes } : null, approval_notes: approvalNotes }),
  });
}

const APPROVAL_NOTES = "The attached source is the tagged commit from https://github.com/FrankieBiz/ChessBot. To rebuild: Node.js 24 or later and zip, then npm ci && npm run build. Compare dist/firefox with the unpacked package. Third-party code comes unmodified from the npm packages pinned in package-lock.json. More detail: store/firefox.md.";

async function main() {
  const { positionals: [store, path], values } = parseArgs({ allowPositionals: true, options: { source: { type: "string" }, notes: { type: "string" } } });
  const load = async (file) => ({ name: basename(file), bytes: await readFile(file) });
  if (store === "chrome" && path) return publishChrome(await load(path), process.env);
  if (store === "firefox" && path && values.source) {
    return publishFirefox(await load(path), process.env, {
      source: await load(values.source), notes: values.notes ? await readFile(values.notes, "utf8") : "", approvalNotes: APPROVAL_NOTES,
    });
  }
  throw new Error("Usage: node scripts/publish-store.mjs chrome PACKAGE | firefox PACKAGE --source SOURCE [--notes FILE]");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
