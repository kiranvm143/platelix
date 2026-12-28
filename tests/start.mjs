// docs/start.md, followed step by step as a new person would.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url));
const lesson = readFileSync(new URL("../docs/start.md", import.meta.url), "utf8");
const [app, test, ...more] = [...lesson.matchAll(/```blood\n([^]*?)```/g)].map((m) => m[1]);
assert.equal(more.length, 0, "the lesson has an app and its test");
const tmp = mkdtempSync(join(tmpdir(), "platelix-start-")), root = join(tmp, "water");
const run = (cwd, ...args) => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `platelix ${args.join(" ")}\n${r.stdout}${r.stderr}`);
  return r.stdout + r.stderr;
};
try {
  run(tmp, "new", "water");
  writeFileSync(join(root, "app/water.blood"), app);
  writeFileSync(join(root, "app/water_tests.blood"), test);
  run(root, "check");
  assert.match(run(root, "test"), /passed=1 failed=0/);
  assert.match(run(root, "build"), /Wrote dist\//);
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log("ok: the first lesson works as it is written");
