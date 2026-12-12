import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const gate = join(root, "scripts", "ui-slop-gate.sh");
const fixtures = "tests/fixtures/ui-slop";

const hasBash = spawnSync("bash", ["--version"]).status === 0;
const engines = ["grep", ...(spawnSync("rg", ["--version"]).status === 0 ? ["rg"] : [])];

function runGate(engine, args) {
  const result = spawnSync("bash", [gate, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, UI_SLOP_GATE_ENGINE: engine },
  });
  const findings = result.stdout.split("\n").filter((line) => /^\S.*:\d+: \[[a-z-]+\]/.test(line));
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, findings };
}

// Each fixture must fail on its own rule, the expected number of times, and on no other rule.
const failing = [
  ["inline-style.html", "inline-style", 2],
  ["inline-style-template.js", "inline-style", 2],
  ["inline-style-property.js", "inline-style", 1],
  ["black-white.css", "black-white", 4],
  ["banned-font.css", "banned-font", 3],
  ["cursor-none.css", "cursor-none", 1],
  ["reduced-motion.css", "reduced-motion", 1],
];

for (const engine of engines) {
  for (const [file, rule, count] of failing) {
    test(`ui slop gate (${engine}) fails ${file} on ${rule}`, { skip: !hasBash }, () => {
      const run = runGate(engine, ["--no-baseline", `${fixtures}/${file}`]);
      assert.equal(run.status, 1, run.stdout + run.stderr);
      assert.equal(run.findings.length, count, run.stdout);
      for (const line of run.findings) {
        assert.match(line, new RegExp(`^${fixtures}/${file.replace(".", "\\.")}:\\d+: \\[${rule}\\]`));
      }
    });
  }

  test(`ui slop gate (${engine}) passes the near-miss fixtures`, { skip: !hasBash }, () => {
    const run = runGate(engine, [
      "--no-baseline",
      `${fixtures}/clean.css`,
      `${fixtures}/clean.html`,
      `${fixtures}/clean.js`,
    ]);
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.deepEqual(run.findings, []);
  });

  test(`ui slop gate (${engine}) baseline absorbs moved lines but not new findings`, { skip: !hasBash }, () => {
    const dir = mkdtempSync(join(tmpdir(), "ui-slop-gate-"));
    try {
      const css = join(dir, "page.css");
      const baseline = join(dir, "baseline.txt");
      writeFileSync(css, ".a { color: #ffffff; }\n");
      assert.equal(runGate(engine, ["--baseline", baseline, "--update-baseline", css]).status, 0);
      assert.match(readFileSync(baseline, "utf8"), /black-white\t.*page\.css\t\.a \{ color: #ffffff; \}/);

      writeFileSync(css, "/* moved down */\n\n.a { color: #ffffff; }\n");
      assert.equal(runGate(engine, ["--baseline", baseline, css]).status, 0);

      writeFileSync(css, "\n.a { color: #ffffff; }\n.b { color: #000; }\n");
      const run = runGate(engine, ["--baseline", baseline, css]);
      assert.equal(run.status, 1, run.stdout);
      assert.equal(run.findings.length, 1, run.stdout);
      assert.match(run.findings[0], /page\.css:3: \[black-white\]/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("ui slop gate report-only mode lists findings but exits 0", { skip: !hasBash }, () => {
  const run = runGate("grep", ["--no-baseline", "--report-only", `${fixtures}/cursor-none.css`]);
  assert.equal(run.status, 0);
  assert.equal(run.findings.length, 1);
});
