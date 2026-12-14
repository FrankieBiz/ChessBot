// A seeded legal game that never reaches mate, stalemate, insufficient material, a fivefold repetition or the
// 75-move rule, so it stays a valid review input. Usage: node scripts/make-legal-game.mjs <repo> <out.pgn> <plies> [quietShare]
import { writeFileSync } from "node:fs";

const [repo, out, plies = "538", quietShare = "0.9"] = process.argv.slice(2);
const { Chess } = await import(`${repo}/vendor/chess.js/chess.js`);
let seed = 538;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const key = (game) => game.fen().split(" ").slice(0, 4).join(" ");

for (let tries = 0; tries < 500; tries++) {
  const game = new Chess();
  const seen = new Map([[key(game), 1]]);
  let ok = true;
  for (let ply = 0; ply < Number(plies); ply++) {
    const moves = game.moves({ verbose: true });
    const clock = Number(game.fen().split(" ")[4]);
    // Keep material, but reset the 75-move clock well before it runs out.
    const resetting = moves.filter((m) => m.piece === "p" || m.captured);
    const quiet = moves.filter((m) => !m.captured);
    const pool = clock > 80 && resetting.length ? resetting : quiet.length && rand() < Number(quietShare) ? quiet : moves;
    let played = false;
    for (const move of pool.slice().sort(() => rand() - 0.5)) {
      game.move(move);
      const k = key(game);
      if (!game.isGameOver() && !game.isInsufficientMaterial() && (seen.get(k) ?? 0) < 2) {
        seen.set(k, (seen.get(k) ?? 0) + 1);
        played = true;
        break;
      }
      game.undo();
    }
    if (!played) { ok = false; break; }
  }
  if (!ok) continue;
  const sans = game.history();
  const body = sans.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(" ");
  writeFileSync(out, `[Event "Generated long game"]\n[White "White"]\n[Black "Black"]\n[Result "*"]\n\n${body} *\n`);
  console.log(JSON.stringify({ out, plies: sans.length, tries }));
  process.exit(0);
}
console.log("could not build a game");
process.exit(1);
