// `platelix upgrade`: a project gets the new framework, or keeps the old one with nothing lost.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { changes } from "../cli/upgrade.mjs";

const log = "# Release notes\n\n## 0.10.0\n\nTen.\n\n- a\n\n**When you upgrade**: do it.\n\n## 0.9.0\n\nNine.\n\n## 0.8.0\n\nEight.\n";
assert.deepEqual(changes(log, "0.8.0", "0.10.0"), [{ version: "0.10.0", text: "Ten.", care: ["**When you upgrade**: do it."] }, { version: "0.9.0", text: "Nine.", care: [] }]);

const repo = fileURLToPath(new URL("..", import.meta.url)), tmp = mkdtempSync(join(tmpdir(), "platelix-upgrade-")), old = join(tmp, "old"), next = join(tmp, "next"), root = join(tmp, "water");
const P = "vendor/platelix/", at = (f) => join(root, f), text = (f) => readFileSync(at(f), "utf8"), edit = (file, from, to) => { const t = readFileSync(file, "utf8"); assert.ok(t.includes(from), from); writeFileSync(file, t.replace(from, to)); };
const cli = (home, ...args) => spawnSync(process.execPath, [join(home, "cli/platelix.mjs"), ...args], { cwd: tmp, encoding: "utf8" });
const all = () => readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.parentPath.includes(".platelix")).map((e) => join(e.parentPath, e.name)).sort().map((f) => `${f} ${readFileSync(f, "base64")}`);
try {
  // Two copies of Platelix, neither with git, as from a package.
  for (const home of [old, next]) for (const f of ["cli", "js", "css", "pkg", "docs", "examples/todo/exports.blood", "package.json", "CHANGELOG.md", "LICENSE-MIT", "LICENSE-APACHE"]) cpSync(join(repo, f), join(home, f), { recursive: true });
  const now = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;
  for (const f of ["package.json", "pkg/platelix/package.blood"]) edit(join(next, f), now, "9.1.0");
  edit(join(next, "CHANGELOG.md"), "# Release notes\n", "# Release notes\n\n## 9.1.0\n\nRounder buttons.\n\n**When you upgrade**: buttons are round.\n");
  writeFileSync(join(next, "docs/PLATELIX.md"), "New rules.\n");
  writeFileSync(join(next, "css/kit.css"), "/* new */\n");

  execFileSync(process.execPath, [join(old, "cli/platelix.mjs"), "new", "water"], { cwd: tmp });
  assert.match(cli(old, "upgrade", "water").stdout, /already has Platelix/);
  assert.match(cli(old, "upgrade", "nowhere").stderr, /There is no folder nowhere/);

  // An edited framework: stop, and touch nothing.
  const file = at(`${P}html.blood`), was = readFileSync(file, "utf8");
  writeFileSync(file, `${was}\n// mine\n`);
  writeFileSync(at(`${P}extra.blood`), "namespace platelix\n");
  let before = all(), r = cli(next, "upgrade", "water");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /were changed in this project[^]*vendor\/platelix\/extra\.blood[^]*vendor\/platelix\/html\.blood[^]*Nothing has been changed/);
  assert.deepEqual(all(), before);
  // Line ends that git changed on Windows are no edit.
  writeFileSync(file, was.replaceAll("\n", "\r\n"));
  rmSync(at(`${P}extra.blood`));
  console.log("ok: an edited copy is not written over");

  // A project that fails with the new version keeps the old one.
  edit(join(next, "pkg/platelix/html.blood"), "pub fn View.button<", "pub fn View.knob<");
  before = all();
  r = cli(next, "upgrade", "water");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /With Platelix 9\.1\.0 the project does not pass:[^]*v\.button[^]*Everything is back as it was[^]*9\.1\.0: Rounder buttons/);
  assert.deepEqual(all(), before);
  r = cli(next, "upgrade", "water", "--keep");
  assert.match(r.stderr, /The new version is in place/);
  assert.match(text(`${P}package.blood`), /9\.1\.0/);
  assert.ok(existsSync(at(".platelix/before-upgrade/vendor/html.blood")));
  rmSync(at("vendor/platelix"), { recursive: true });
  cpSync(at(".platelix/before-upgrade/vendor"), at("vendor/platelix"), { recursive: true });
  for (const f of ["PLATELIX.md", "PLATELIX-API.md"]) cpSync(join(old, "docs", f), at(f));
  console.log("ok: a version that breaks the project is taken back");

  // One that works. What the person changed stays.
  edit(join(next, "pkg/platelix/html.blood"), "pub fn View.knob<", "pub fn View.button<");
  rmSync(join(next, "js/platelix-sound.js"));
  edit(join(next, "cli/project.mjs"), `"platelix-sound.js", `, "");
  writeFileSync(at("public/kit.css"), "/* my own */\n");
  r = cli(next, "upgrade", "water");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /is now 9\.1\.0, and the project passes its check and tests[^]*Rounder buttons[^]*buttons are round[^]*Left as they are[^]*public\/kit\.css/);
  assert.deepEqual([text("PLATELIX.md"), text("public/kit.css")], ["New rules.\n", "/* my own */\n"]);
  assert.ok(!existsSync(at(`${P}platelix-sound.js`)) && !existsSync(at(".platelix/before-upgrade")));
  assert.equal(JSON.parse(text(`${P}platelix.json`)).version, "9.1.0");
  assert.match(cli(old, "upgrade", "water").stderr, /from the older/);

  writeFileSync(at("app/water_tests.blood"), `namespace water\n\ntest "no" { assert false }\n`);
  edit(at(`${P}package.blood`), "9.1.0", "9.0.0");
  assert.match(cli(next, "upgrade", "water").stderr, /cannot tell whether vendor\/platelix was changed/);
  console.log("ok: an upgrade, with what is new");
} finally { rmSync(tmp, { recursive: true, force: true }); }
