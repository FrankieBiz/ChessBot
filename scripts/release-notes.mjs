// Release notes for a GitHub release, taken from CHANGELOG.md.
//
//   node scripts/release-notes.mjs 4.0.0 > notes.md
//   node scripts/release-notes.mjs 4.0.0 --store > notes.md   (short enough for a store's version notes)
//
// Prints one version's section with install links above it. Relative links are pointed at the tagged files, because
// a release page isn't inside the repository's file tree.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const REPOSITORY = "https://github.com/FrankieBiz/ChessBot";
export const STORES = {
  chrome: "https://chromewebstore.google.com/detail/lhdcjllimijihbohcnpebnlaiaedmone",
  firefox: "https://addons.mozilla.org/firefox/addon/chess-com-local-game-review/",
  web: "https://frankiebiz.github.io/ChessBot/",
};

/** The text under `## [version]`, without the heading. Throws when the section is missing or empty. */
export function changelogSection(changelog, version) {
  const lines = String(changelog).split("\n");
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start < 0) throw new Error(`CHANGELOG.md has no section for ${version}. Move the Unreleased entries under it first.`);
  const length = lines.slice(start + 1).findIndex((line) => line.startsWith("## "));
  const section = lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join("\n").trim();
  if (!section) throw new Error(`The CHANGELOG.md section for ${version} is empty.`);
  return section;
}

/** Links to files in the repository, made absolute. Links with a scheme and links within the page are left alone. */
export function absoluteLinks(markdown, version) {
  return markdown.replace(/\]\((?![a-z][a-z\d+.-]*:|#|\/)(?:\.\/)?([^)\s]+)/gi, `](${REPOSITORY}/blob/v${version}/$1`);
}

export function releaseNotes(changelog, version) {
  return [
    `**Get ChessBot:** [Chrome Web Store](${STORES.chrome}) · [Firefox Add-ons](${STORES.firefox}) · [Try it in your browser](${STORES.web}). A store shows a new version once it has reviewed it.`,
    absoluteLinks(changelogSection(changelog, version), version),
    "The packages below are the files `npm run build` makes from this tag. `SHA256SUMS.txt` lists their checksums.",
  ].join("\n\n") + "\n";
}

/** The section cut to whole lines within Firefox Add-ons' 3,000 characters, ending in a link to the full notes. */
export function storeNotes(changelog, version, limit = 3000) {
  const section = absoluteLinks(changelogSection(changelog, version), version);
  if (section.length <= limit) return `${section}\n`;
  const more = `\n\nThe full list is at ${REPOSITORY}/releases/tag/v${version}\n`;
  const lines = section.slice(0, limit - more.length + 1).split("\n").slice(0, -1);
  // A heading with nothing left under it would be the last thing read.
  while (lines.length && (!lines.at(-1).trim() || lines.at(-1).startsWith("#"))) lines.pop();
  return lines.join("\n") + more;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const version = String(process.argv[2] ?? "").replace(/^v/, "");
  if (!version) throw new Error("Usage: node scripts/release-notes.mjs VERSION");
  const write = process.argv.includes("--store") ? storeNotes : releaseNotes;
  process.stdout.write(write(await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8"), version));
}
