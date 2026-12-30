// The VS Code extension in editors/vscode: it reads what `platelix check --json` says, its menu
// matches what it registers, and its snippets make an app that checks and passes its tests.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const here = (p) => fileURLToPath(new URL(`../editors/vscode/${p}`, import.meta.url));
const { HOSTS, findingsByFile, line, marker } = require(here("src/findings.js"));

// What check says, made ready for the editor.
assert.equal(marker("Use v.when. If it never changes, put // platelix: fixed on the line above."), "// platelix: fixed");
assert.equal(marker("Correct the name."), null);
assert.equal(findingsByFile("/p", "not json"), null);
const sample = findingsByFile("/p", JSON.stringify({ ok: false, findings: [
  { code: "platelix_link_lost", file: "app/a.blood", line: 3, message: "no page is at /x.", fix: "Correct it. If it is right, put // platelix: link on the line above." },
  { code: "blood", file: "", line: 0, message: "blood check failed.", fix: "" },
] }));
assert.deepEqual(sample.get("/p/app/a.blood"), [{ file: "/p/app/a.blood", line: 2, code: "platelix_link_lost", message: "no page is at /x.\nCorrect it. If it is right, put // platelix: link on the line above.", marker: "// platelix: link" }]);
assert.equal(sample.get("/p")[0].line, 0, "a finding with no file goes on the project, on the first line");
assert.equal(line("platelix", ["deploy", "netlify"]), "platelix deploy netlify");
assert.equal(line("/Users/a b/platelix", ["dev"]), '"/Users/a b/platelix" dev');

// The menu: every command it shows is one it registers, and the other way round.
const manifest = JSON.parse(readFileSync(here("package.json"), "utf8"));
const source = readFileSync(here("src/extension.js"), "utf8");
const shown = manifest.contributes.commands.map((c) => c.command).sort();
const registered = [...source.matchAll(/registerCommand\("(platelix\.\w+)"/g)].map((m) => m[1]);
const run = [...source.slice(source.indexOf("const RUN = {"), source.indexOf("};", source.indexOf("const RUN = {"))).matchAll(/"(platelix\.\w+)":/g)].map((m) => m[1]);
assert.deepEqual([...registered, ...run].sort(), shown);
assert.deepEqual(HOSTS.map((h) => h.host).sort(), ["cloudflare", "github", "netlify", "vercel"], "the hosts are the ones platelix deploy knows");
const ignored = readFileSync(here(".vscodeignore"), "utf8");
for (const kept of [manifest.main.replace("./", ""), manifest.icon, "snippets/**", "language-configuration.json"]) assert.ok(ignored.includes(`!${kept.startsWith("src/") ? "src/**" : kept}`), `${kept} goes in the package`);

/** A snippet body as VS Code would put it in with every placeholder left as it is. */
function expand(body) {
  const text = body.join("\n"), values = new Map();
  let i = 0;
  function until(stop) {
    const parts = [];
    while (i < text.length && !(stop && text[i] === "}")) {
      if (text[i] === "\\" && "$}\\".includes(text[i + 1])) { parts.push(text[i + 1]); i += 2; continue; }
      let m = /^\$\{(\d+):/.exec(text.slice(i));
      if (m) { i += m[0].length; const inner = until(true); i++; values.set(m[1], inner); parts.push({ n: m[1] }); continue; }
      m = /^\$\{?(\d+)\}?/.exec(text.slice(i));
      if (m) { i += m[0].length; parts.push({ n: m[1] }); continue; }
      parts.push(text[i++]);
    }
    return parts;
  }
  const parts = until(false);
  const out = (list) => list.map((p) => (typeof p === "string" ? p : p.n === "0" ? "$0" : out(values.get(p.n) ?? []))).join("");
  return out(parts);
}
const snippets = JSON.parse(readFileSync(here("snippets/blood.json"), "utf8"));
const by = Object.fromEntries(Object.values(snippets).map((s) => [s.prefix, s]));
for (const s of Object.values(snippets)) assert.ok(s.prefix.startsWith("pl") && s.description && Array.isArray(s.body), `${s.prefix} is a whole snippet`);
const fill = (prefix, inside = "", indent = "") => expand(by[prefix].body).replace("$0", inside).split("\n").map((l, n) => (n ? indent + l : l)).join("\n");

// The snippets, put together the way someone would, make an app that checks and passes its tests.
const tmp = mkdtempSync(join(tmpdir(), "platelix-editor-")), cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url));
const platelix = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
try {
  assert.equal(platelix(tmp, "new", "snips").status, 0);
  const root = join(tmp, "snips"), app = join(root, "app", "snips.blood"), tests = join(root, "app", "snips_tests.blood");

  // Run the registered commands with two real project folders and a stand-in for VS Code.
  assert.equal(platelix(tmp, "new", "other").status, 0);
  const other = join(tmp, "other"), commands = new Map(), sent = [];
  let host = "github";
  const vscode = {
    commands: { registerCommand: (id, fn) => commands.set(id, fn) },
    languages: { createDiagnosticCollection() {}, registerCodeActionsProvider() {} },
    StatusBarAlignment: { Left: 1 }, CodeActionKind: { QuickFix: "quickfix" },
    workspace: { onDidSaveTextDocument() {}, getConfiguration: () => ({ get() {} }) },
    window: {
      createStatusBarItem: () => ({}),
      showQuickPick: async (items) => items.find((item) => item.host === host),
      createTerminal: ({ cwd }) => ({ cwd, show() {}, sendText(text) {
        sent.push([this.cwd, text]);
        this.cwd = tmp; // The user changes folders after the command.
      } }),
    },
  };
  const extension = {}, load = createRequire(here("src/extension.js"));
  compileFunction(source, ["module", "require"])(extension, (id) => id === "vscode" ? vscode : load(id));
  extension.exports.activate({ subscriptions: [] });
  const uri = (fsPath) => ({ fsPath, scheme: "file" });
  vscode.workspace.workspaceFolders = [root, other].map((dir) => ({ uri: uri(dir) }));
  const select = (file) => { vscode.window.activeTextEditor = { document: { uri: uri(file) } }; };
  select(app);
  commands.get("platelix.build")();
  select(join(other, "app", "other.blood"));
  await commands.get("platelix.deploy")();
  await commands.get("platelix.deploy")();
  commands.get("platelix.build")();
  select(app);
  await commands.get("platelix.deploy")();
  host = undefined;
  await commands.get("platelix.deploy")();
  assert.deepEqual(sent, [
    [root, "platelix build"], [other, "platelix deploy github"], [other, "platelix deploy github"],
    [other, "platelix build"], [root, "platelix deploy github"],
  ], "each command runs in the active project and cancelling deploy sends nothing");

  const body = ["plshow", "plbutton", "pleach", "plinput", "plform", "plwhen", "plpage"].map((p) => fill(p, `v.text("${p}")`, "        ")).join("\n        ");
  let code = fill("plapp", body).replace("namespace my_app", "namespace snips");
  code = code.replace("    pub count: platelix.Signal<u64>\n", ["count: platelix.Signal<u64>", "open: platelix.Signal<bool>", "order: platelix.Signal<Vec<u64>>", "name: platelix.Signal<str>", "route: platelix.Route"].map((f) => `    pub ${f}\n`).join(""))
    .replace("State { count: cx.signal(0) }", 'let route = cx.route("/")\n    State { count: cx.signal(0), open: cx.signal(true), order: cx.signal([1u64, 2u64]), name: cx.signal(""), route }');
  assert.match(code, /pub fn init/, "the app snippet keeps its shape");
  writeFileSync(app, `${code}\n\nfn save(mut s: State, mut cx: platelix.Cx) {\n    cx.set(mut s.name, "")\n}\n`);
  writeFileSync(tests, `namespace snips\n\n${fill("pltest")}\n`);
  let r = platelix(root, "check", "--json");
  assert.equal(r.status, 0, `the snippets check:\n${readFileSync(app, "utf8")}\n${r.stdout}${r.stderr}`);
  assert.deepEqual(JSON.parse(r.stdout).findings, []);
  r = platelix(root, "test");
  assert.equal(r.status, 0, `the snippet's test passes:\n${r.stdout}${r.stderr}`);

  // What check finds in a broken file comes to the editor on the right line, with its one-click fix.
  const lines = readFileSync(app, "utf8").split("\n"), at = lines.findIndex((l) => l.includes('v.text("Hello")')) + 1;
  lines.splice(at, 0, '        if 1u64 > 0u64 { v.p { v => v.text("x") } }');
  writeFileSync(app, lines.join("\n"));
  r = platelix(root, "check", "--json");
  assert.equal(r.status, 1);
  const shape = findingsByFile(root, r.stdout).get(app).find((f) => f.code === "platelix_shape");
  assert.ok(shape, r.stdout);
  assert.equal(shape.line, at);
  assert.equal(shape.marker, "// platelix: fixed");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log("ok: the editor extension reads check's findings, its menu matches its commands, and its snippets make an app that works");
