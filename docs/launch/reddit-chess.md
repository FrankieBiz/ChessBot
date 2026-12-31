# r/chess

**Check first:** https://www.reddit.com/r/chess/wiki/rules. Rule 6 was about self-promotion when this was written: don't use the community mainly to promote your own things, and an account with no history there may not promote anything. If you aren't sure, ask the moderators before you post. This text of the rules came from a copy of the page, not from Reddit itself.

**Format:** a text post, with an image of each position. Link in the last paragraph, not in the title.

---

**Title:** The knight on f3 is pinned to your queen. When can it move anyway?

Same pin, two results. White to move in both.

**1.** Italian Game, after 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.d3 Be7 5.O-O O-O 6.Re1 d6 7.c3 Bg4 8.h3 Bh5 9.Nbd2 Nd7.

`r2q1rk1/pppnbppp/2np4/4p2b/2B1P3/2PP1N1P/PP1N1PP1/R1BQR1K1 w - - 3 10`

10.Ng5 looks active: the knight hits f7 and h7. But the bishop on h5 was looking at d1 the whole time. 10...Bxd1 and the queen is gone. Stockfish goes from about +1 to −9. 10.g4 first would have ended the pin.

**2.** After 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6.

`rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5`

Here 5.Nxe5! is the best move. If 5...Bxd1, then 6.Bxf7+ Ke7 7.Nd5 is mate. If Black takes the knight instead, 6.Qxg4 wins back the piece and White is a pawn up.

So the question isn't "is it pinned?" but "what do I get if they take the queen?" In the second position the answer is mate. In the first it is nothing.

What made me post this: an engine shows you both moves with a number, and the number doesn't tell you why. For 5.Nxe5 it looks as if the engine wants you to give your queen away.

I'm the developer of a tool that tries to answer that, so take this with the usual salt. ChessBot is a free, open source reviewer for finished Chess.com and Lichess games. It checks each reason on the board before it shows it, and for a move like 5.Nxe5 you can ask "what if they take?" and it plays the line. It then gives you your own mistakes back as puzzles. The engine runs on your computer, and there is no account and no limit.

You can try it without installing anything: https://frankiebiz.github.io/ChessBot/ (that version uses a smaller engine than the extension). It is in English only for now, and its accuracy number is an estimate that won't match your site's exactly.

I'd like to know where its explanations are wrong or useless. If you have a game where the review told you nothing, paste it below and I'll look at it.

---

**In the comments**

- *Is this cheating?* It only offers a review once the game is over.
- *Why not use the free review on Lichess?* It is very good, and free. ChessBot adds the reason in words and practice from your mistakes across games.
- *Where is the code?* https://github.com/FrankieBiz/ChessBot
