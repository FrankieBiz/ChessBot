# Show HN

**Check first:** https://news.ycombinator.com/showhn.html. It has to be something people can try, without signing up. Small releases don't count as a Show HN, and a major overhaul probably does. Don't ask anyone to vote or comment.

Expect little. Other chess review tools posted there got few points. Post it last, and link the web version.

---

**Title:** Show HN: ChessBot – chess review that checks its reasons on the board

**URL:** https://frankiebiz.github.io/ChessBot/

**First comment:**

An engine tells you that a move was bad. A language model tells you why, sometimes with pieces that aren't on the board. This is my attempt at the part in between.

ChessBot runs Stockfish 19 in WebAssembly and then derives the explanation without a model. It replays the engine's line, counts the material, looks for the pattern (fork, pin, back-rank mate and so on), and names it only if the line then wins material or mates. If nothing can be verified, it says less. When the better move seems to lose a piece, you can ask "what if they take?" and it plays that line.

Some details that may interest people here:

- The engine with its full network is 99 MB of WebAssembly, so the extension is an 80 MB download. The web version uses the small network.
- A review runs on up to four single-threaded engines. Each search starts from a cleared table, so the result is the same however the work is split.
- There is no server. A share link holds the game in the fragment, compressed, and the page reads it from there.
- It is plain ES modules, without a framework or a bundler.
- Grades and accuracy are measured on held-out games, including what didn't work: https://github.com/FrankieBiz/ChessBot/blob/main/docs/benchmarks.md

It is GPL and free. Its accuracy score is my own estimate of a formula Chess.com doesn't publish, and single games can be more than 10 points apart.

I'd be glad to hear about positions where the reason is wrong.
