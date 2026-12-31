# Lichess forum

**Check first:** https://lichess.org/page/forum-etiquette and the pinned topics in the category you choose. **Lichess Feedback** is for Lichess itself, so General Chess Discussion fits better. Ask a moderator if you aren't sure that a tool of your own is welcome. A Lichess blog post is another place for it. Lichess limits the reach of blog posts that are mainly promotion.

**Before you post:** try the ChessBot Review button on a finished Lichess game, with the account you post from.

---

**Title:** "Better was Nxe5." But doesn't that lose the queen?

1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6, White to move:

`rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5`

If you play 5.d3 here, computer analysis will tell you 5.Nxe5 was better. Many of us look at that, see 5...Bxd1, and decide the computer is talking about some other kind of chess.

It is Légal's Mate. After 5...Bxd1 comes 6.Bxf7+ Ke7 7.Nd5#. If Black sees that and plays 5...dxe5, then 6.Qxg4 and White is a pawn up.

That gap, between "this was better" and "but they just take", is what I made a free reviewer for. It uses Stockfish like everyone else, but for each mistake it works out a reason, checks it on the board, and shows it only if it holds up. For a move like 5.Nxe5 it plays the capture and shows you what happens next.

It reads your public Lichess games by name or from a link, reviews them on your own computer, and turns your mistakes into puzzles that come back over the next weeks. If you let it, it also adds a button to finished games on Lichess. It never appears during a game.

It is GPL-licensed, with no account, no ads and nothing to pay, and it doesn't use a language model for the explanations.

- Without installing: https://frankiebiz.github.io/ChessBot/
- Source, and links to the Chrome and Firefox extensions: https://github.com/FrankieBiz/ChessBot

I'm the developer, and ChessBot isn't connected to Lichess. If an explanation is wrong, please send me the game. Those reports help the most.
