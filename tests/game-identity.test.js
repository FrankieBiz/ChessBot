import assert from "node:assert/strict";
import { test } from "node:test";
import { siteKeyFromHeaders, siteOfHeaders } from "../game-identity.js";

test("a Lichess PGN is known by its Site tag, in today's form and the older one", () => {
  for (const Site of ["https://lichess.org/game/TJxUmbWK", "https://lichess.org/TJxUmbWK", "https://lichess.org/TJxUmbWK/black"]) {
    assert.equal(siteKeyFromHeaders({ Site }), "lichess:TJxUmbWK", Site);
    assert.equal(siteOfHeaders({ Site }), "lichess");
  }
  assert.equal(siteKeyFromHeaders({ Site: "https://lichess.org", GameId: "TJxUmbWK" }), "lichess:TJxUmbWK");
});

test("a Chess.com PGN is known by its Link tag", () => {
  assert.equal(siteKeyFromHeaders({ Site: "Chess.com", Link: "https://www.chess.com/game/live/123456789" }), "chesscom:123456789");
  assert.equal(siteKeyFromHeaders({ Site: "Chess.com", Link: "https://www.chess.com/game/daily/987654321?tab=review" }), "chesscom:987654321");
  assert.equal(siteKeyFromHeaders({ Site: "Chess.com", GameId: "123456789" }), "chesscom:123456789");
  assert.equal(siteOfHeaders({ Site: "Chess.com" }), "chesscom");
  assert.equal(siteOfHeaders({ Site: "https://www.chess.com" }), "chesscom");
});

test("tags that name no single game give no key", () => {
  for (const headers of [
    {}, undefined, { Site: "?" }, { Site: "Chess.com" }, { Site: "https://lichess.org" }, { Site: "https://lichess.org/training" },
    // A study chapter keeps no game's identity, and a bare ID could come from any program.
    { Site: "https://lichess.org/study/abcdefgh/ijklmnop" }, { Site: "Local club", GameId: "TJxUmbWK" }, { GameId: "123456789" },
    { Site: "https://lichess.org.evil.example/TJxUmbWK" }, { Link: "https://example.com/game/live/123456789" },
  ]) assert.equal(siteKeyFromHeaders(headers), null, JSON.stringify(headers));
  assert.equal(siteOfHeaders({ Site: "Reykjavik" }), null);
  assert.equal(siteOfHeaders({ Site: "https://notchess.com" }), null);
});
