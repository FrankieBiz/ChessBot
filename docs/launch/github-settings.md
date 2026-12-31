# GitHub settings

These are settings of the repository, not files, so the owner has to change them. Do this before the first launch post.

## About box

**Description**

```text
Free chess review for Chess.com, Lichess and PGN games. A checked reason for every mistake, practice from your own errors, and Stockfish 19 on your own computer. Chrome, Firefox and web.
```

**Website:** `https://frankiebiz.github.io/ChessBot/`, once the web version is live.

**Topics** (GitHub allows 20)

```text
chess chess-analysis chess-training chess-puzzles lichess chess-com stockfish nnue pgn webassembly browser-extension chrome-extension firefox-addon manifest-v3 spaced-repetition open-source privacy local-first
```

The topic `game-review` is left out on purpose: Chess.com lists "Game Review" among its feature names.

The same from a terminal:

```bash
gh repo edit FrankieBiz/ChessBot \
  --description "Free chess review for Chess.com, Lichess and PGN games. A checked reason for every mistake, practice from your own errors, and Stockfish 19 on your own computer. Chrome, Firefox and web." \
  --homepage https://frankiebiz.github.io/ChessBot/ \
  --remove-topic game-review \
  --add-topic chess-training,chess-puzzles,lichess,chess-com,manifest-v3,spaced-repetition,open-source,privacy,local-first
```

## Other settings

| Setting | Value | Why |
| :- | :- | :- |
| Pages, source | GitHub Actions | The web version can't go live without it |
| Social preview | [`docs/images/social-preview.png`](../images/social-preview.png), 1280 by 640 | Links to the repository otherwise show GitHub's own picture |
| Discussions | On, with a category for "This explanation is wrong" | A place for players who don't want to file an issue |
| Private vulnerability reporting | On | SECURITY.md and the issue form send people there |
| Rules for tags `v*` | Only you can create them | A tag publishes a release |
| Actions secrets | Only if you want uploads from Actions | See [releasing.md](../releasing.md) |
