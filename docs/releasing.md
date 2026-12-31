# Releasing ChessBot

## Make a release

1. Set the version in `package.json` and run `npm install --package-lock-only` so that the lock file agrees.
2. In [CHANGELOG.md](../CHANGELOG.md), move the entries under **Unreleased** to `## [X.Y.Z] - YYYY-MM-DD`.
3. Check it on your computer: `npm test`, `npm run ui:gate` and `npm run build`. Load the packages in Chrome and Firefox and review one game in each.
4. Merge to `main`. Wait for the **Web version** workflow, and check that https://frankiebiz.github.io/ChessBot/ opens: the release notes and every share link point there. It needs GitHub Pages, which is turned on once under **Settings**, **Pages**, **Source: GitHub Actions**.
5. Tag that commit and push the tag:

   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

[release.yml](../.github/workflows/release.yml) then stops if the tag and `package.json` disagree. Otherwise it tests, builds and publishes a GitHub release with:

- `chessbot-chrome-vX.Y.Z.zip` and `chessbot-firefox-vX.Y.Z.zip`
- `chessbot-web-vX.Y.Z.zip`, the web version's files for anyone who wants to host them. The site itself is published by its own workflow
- `SHA256SUMS.txt`
- the changelog section for that version, with store links above it

If the build fails, nothing is published. Fix the cause on `main`, delete the tag and tag again. A tag with a hyphen, such as `v4.1.0-rc.1`, becomes a pre-release on GitHub only. Browsers don't accept such a version, so don't send it to a store.

To see the notes first: `node scripts/release-notes.mjs X.Y.Z`.

## Send it to the stores

**By hand.** Download the package from the GitHub release and follow [store/chrome.md](../store/chrome.md), [store/firefox.md](../store/firefox.md) or [store/edge.md](../store/edge.md). Do this for 4.0, because its new permissions and new listing text have to be entered in the dashboards. Neither upload below can do that.

**From GitHub Actions**, for later updates to Chrome and Firefox. A tag never does this. It happens only when someone runs the workflow and ticks a store:

1. Open **Actions**, then **Release**, then **Run workflow**, on `main`.
2. Enter a tag that is already released, such as `v4.0.1`, and tick Chrome, Firefox or both.

The workflow downloads the package from the GitHub release, checks it against `SHA256SUMS.txt`, uploads it and submits it for review. The store then reviews it as usual. Without the secrets below, the run stops and names the missing one, and nothing is sent.

> These uploads are tested against a stand-in for each store's API, not against the real stores. Watch the first run, and check the dashboard afterwards.

### Secrets

Add these under **Settings**, **Secrets and variables**, **Actions**. Without them the release itself still works.

| Secret | Where it comes from |
| :- | :- |
| `CHROME_SERVICE_ACCOUNT_KEY` | The whole JSON key file of a Google service account. [Google's steps](https://developer.chrome.com/docs/webstore/service-accounts): turn on the Chrome Web Store API in a Google Cloud project, create a service account and a JSON key, then add the account's email address in the developer dashboard under **Account** |
| `CHROME_PUBLISHER_ID` | The developer dashboard, under **Publisher**, **Settings** |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` | The [API keys page](https://addons.mozilla.org/developers/addon/api/key/) of addons.mozilla.org |

Anyone with these can publish an update to every ChessBot user. Keep them only in GitHub, let only people you trust write to the repository, and replace them if one may have leaked.

Edge has no automatic upload here. Use Partner Center.

## Check a package

Anyone can check that a package was built from its tag:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt   # macOS: shasum -a 256 --check --ignore-missing SHA256SUMS.txt
git clone --branch vX.Y.Z --depth 1 https://github.com/FrankieBiz/ChessBot.git
cd ChessBot && npm ci && npm run build
unzip -q ../chessbot-chrome-vX.Y.Z.zip -d ../released
diff -r ../released dist/chrome && echo identical
```

The files are identical. The zip files are not, because a zip stores the time each file was written.
