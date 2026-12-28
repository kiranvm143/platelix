// The command line tool, from an npm package to a page in real Chromium.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { lint, signatures } from "../cli/lint.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const repo = fileURLToPath(new URL("..", import.meta.url));

// --- the lint ---
const view = (body, more = "") => `namespace t\n${more}\npub fn app(mut v: platelix.View<State>) {\n${body}\n}\n`;
const good = {
  "if in a binding": `v.p { v => v.bind("class") { s, r => if r.get(s.on) { "a" } else { "b" } } }`,
  "match in a binding, reusing the view's name": `v.show { s, _ => match s.x { .Some(v) => v.clone(), .None => "" } }`,
  "when and each": `v.when({ s, r => r.get(s.on) }) { v => v.p { v => v.text("x") } }\nv.each({ s, r => if r.get(s.on) { [1] } else { [] } }) { w, id => w.li { w => w.text("$id") } }`,
  "handlers": `v.button { v => v.on_click { s, cx => for i in 0..3 { cx.push(i) } } }`,
  "a derived value and a field": `v.derive { s, r, cx => for id in s.ids { s.items.push(id) } }\nv.field("A", { s, r => if x { s.a.clone() } else { "" } }, { s, cx => if x { s.a.clear() } }) { _ => {} }\nv.page({ s, r => if x { s.a.path() } else { .None } }) { v => v.text("x") }`,
  "a handler that comes last": `v.menu("A", ["B"], { s, r => r.picker(s.a) }) { s, cx => if cx.pick(mut s.a) is .Some(x) { s.log.push(x) } }\nv.tabs("A", ["B"], { s, r => r.get(s.a) }) { s, cx => if x { s.a.clear() } }`,
  "comments and strings": `// if x { v.p { v => } }\nv.text("if x { v.p() } \${if a { "}" } else { "{" }}")\nv.text(r#"for "x" { v.p"#)\nlet c: u8 = '{'\nv.text("end")`,
  "a condition that only makes a value": `let label = if x { "a" } else { "b" }\nfor i in 0..3 { log(i) }\nv.text(label)`,
  "the escape": `// platelix: fixed\nif debug {\n    v.p { v => v.text("x") }\n}\nif debug { v.text("x") } // platelix: fixed`,
  "a pattern that shadows the view": `let n = match x { .Some(v) => v.len(), .None => 0 }\nfor v in xs { v.push(1) }\nv.text("$n")`,
  "reading state": `if v.state().ready { log(1) }`,
  "a component with a binding": `field(mut v, { s, r => if r.get(s.on) { s.a.clone() } else { "" } })`,
};
const bad = {
  "if": [`if x {\n    v.p { v => v.text("x") }\n}`, [5]],
  "else and else if": [`if x { log(1) } else if y {\n    v.text("x")\n} else {\n    v.text("y")\n}`, [5, 7]],
  "in the last closure of a field": [`v.field("A", { s, r => "" }, { s, cx => {} }) { v =>\n    if x { v.text("x") }\n}`, [5]],
  "in the body of a component": [`v.component({ s, cx, me => {} }) { v, me =>\n    if x { v.text("x") }\n}`, [5]],
  "for": [`v.ul { v =>\n    for i in xs {\n        v.li { v => v.text("x") }\n    }\n}`, [6]],
  "while": [`while x {\n    v.text("x")\n}`, [5]],
  "match": [`match x {\n    .A => v.text("a"),\n    .B => { v.text("b") }\n}`, [5]],
  "renamed and nested": [`v.div { outer =>\n    outer.p { q =>\n        if x { q.text("x") }\n    }\n}`, [6]],
  "a component": [`if x { card(mut v) }`, [4]],
  "inside a component's closure": [`card(mut v) { w =>\n    if x { w.text("x") }\n}`, [5]],
  "a loop by method": [`xs.for_each { x =>\n    v.text(x)\n}`, [5]],
  "a comprehension": [`let _ = [v.text(x) for x in xs]`, [4]],
  "leaving early": [`if x { return }\nv.text("x")`, [4]],
  "leaving early by let else": [`let .Some(a) = x else { return }\nv.text("x")`, [4]],
  "after a string with braces": [`v.text("}}{{ \${f("}")}")\nif x { v.text("x") }`, [5]],
};
const card = `fn card(mut v: platelix.View<State>, body: (mut platelix.View<State>) -> ()) { v.div(body) }
fn field(mut v: platelix.View<State>, read: (State, mut platelix.Reader) -> str) { v.show(read) }`;
const known = signatures([{ text: card }]);
for (const app of ["todo", "shop", "signup", "pages", "ranking", "kit", "log", "motion", "files", "stress", "hostile"]) {
  assert.deepEqual(lint(readFileSync(new URL(`../examples/${app}/${app}.blood`, import.meta.url), "utf8")), [], `examples/${app}`);
}
for (const [name, body] of Object.entries(good)) assert.deepEqual(lint(view(body), known), [], name);
for (const [name, [body, lines]] of Object.entries(bad)) assert.deepEqual(lint(view(body), known).map((f) => f.line), lines, name);
console.log(`ok: lint, ${Object.keys(good).length} good and ${Object.keys(bad).length} bad cases`);

// --- the package, installed somewhere else ---
const base = mkdtempSync(join(tmpdir(), "platelix-cli-"));
let server, browser, dist;
try {
  execFileSync("npm", ["pack", "--silent", "--pack-destination", base], { cwd: repo });
  const tar = readdirSync(base).find((f) => f.endsWith(".tgz"));
  execFileSync("tar", ["xzf", join(base, tar), "-C", base]);
  const cli = join(base, "package", "cli", "platelix.mjs");
  const place = join(base, "my projects");
  mkdirSync(place);
  const run = (cwd, ...args) => {
    try { return { ok: true, out: execFileSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", stdio: "pipe" }) }; }
    catch (e) { return { ok: false, out: `${e.stdout}${e.stderr}` }; }
  };
  assert.equal(run(repo, "check").out, "ok\n", "this repository's own examples");
  for (const name of ["../x", "Bad", "platelix", "a b", ""]) assert.equal(run(place, "new", name).ok, false, name);
  assert.ok(run(place, "new", "hello").ok);
  assert.match(run(place, "new", "hello").out, /already exists/);
  const root = join(place, "hello"), app = join(root, "app", "hello.blood"), first = readFileSync(app, "utf8");
  assert.equal(run(join(root, "app"), "check").out, "ok\n");

  // --- dev ---
  writeFileSync(join(base, "secret.txt"), "secret");
  symlinkSync(join(base, "secret.txt"), join(root, "public", "leak.txt"));
  server = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
  let log = "";
  server.stdout.on("data", (d) => { log += d; });
  server.stderr.on("data", (d) => { log += d; });
  const until = async (what, test) => {
    for (const end = Date.now() + 60000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 50)); }
    assert.fail(`${what} did not happen\n${log}`);
  };
  await until("the first build", () => /Built in/.test(log));
  const port = Number(/localhost:(\d+)/.exec(log)[1]);
  const ask = (path, host = "localhost") => new Promise((ok, fail) =>
    http.get({ host: "127.0.0.1", port, path, headers: { host } }, (r) => { let b = ""; r.on("data", (d) => { b += d; }).on("end", () => ok([r.statusCode, b])); }).on("error", fail));
  for (const path of ["/../../secret.txt", "/%2e%2e/%2e%2e/secret.txt", "/..%2f..%2fsecret.txt", "/..%5c..%5csecret.txt", "/%2e%2e/app/hello.blood", "/leak.txt", "/%00", "/%ff"]) {
    const [code, body] = await ask(path);
    assert.ok(code >= 400 && !body.includes("secret"), `${path} answered ${code}`);
  }
  assert.equal((await ask("/", "evil.example"))[0], 403);
  assert.equal((await ask("/missing.png"))[0], 404);

  browser = await chromium.launch();
  const page = await browser.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${port}/some/page`);
  const button = page.getByRole("button"), alert = page.getByRole("alert");
  await button.click();
  assert.equal(await button.textContent(), "Clicked 1 times");

  writeFileSync(app, first.replace("Clicked", "Pressed"));
  await page.getByText("Pressed 0 times").waitFor();
  assert.equal(await alert.count(), 0);

  writeFileSync(app, first.replace('v.text("hello")', 'v.text(<img src=x onerror=alert(1)>)'));
  await alert.waitFor();
  assert.match(await alert.textContent(), /hello\.blood:\d+/);
  assert.equal(await alert.locator("*").count(), 0);
  await button.click();
  assert.equal(await button.textContent(), "Pressed 1 times", "the last good version keeps running");
  await page.reload();
  await alert.waitFor();
  await page.getByText("Pressed 0 times").waitFor();

  const wrong = first.replace("    v.main {", '    let on = true\n    if on { v.p { v => v.text("x") } }\n    v.main {');
  writeFileSync(app, wrong);
  await alert.getByText("is inside an if").waitFor();
  assert.match(await alert.textContent(), /app[/\\]hello\.blood:13: platelix_shape: v\.p is inside an if/);
  assert.match(run(root, "check").out, /hello\.blood:13/);
  assert.match(run(root, "build").out, /hello\.blood:13/);
  assert.equal(existsSync(join(root, "dist")), false);

  writeFileSync(app, first.replace("Clicked", "Tapped"));
  await page.getByText("Tapped 0 times").waitFor();
  assert.equal(await alert.count(), 0);
  writeFileSync(join(root, "public", "style.css"), "button { color: rgb(1, 2, 3) }");
  await until("the new style", () => button.evaluate((b) => getComputedStyle(b).color === "rgb(1, 2, 3)").catch(() => false));
  assert.deepEqual(errors, []);
  server.kill();

  // --- errors an agent can act on ---
  const source = join(root, "app", `${basename(root)}.blood`), sound = readFileSync(source, "utf8");
  const say = (bad) => {
    writeFileSync(source, bad);
    const r = JSON.parse(run(root, "check", "--json").out);
    assert.equal(r.ok, false);
    for (const f of r.findings) assert(f.code && f.file && f.line && f.message, JSON.stringify(f));
    return r.findings;
  };
  const inView = (line) => sound.replace(/(        v\.button \{)/, `        ${line}\n$1`);
  for (const [line, code, fix] of [
    [`v.p { v => v.show { s, r => r.set(mut s.count, 1) } }`, "dot_call", /Bindings only read/],
    [`v.p { v => v.on_click { s, cx => cx.get(s.count) } }`, "dot_call", /cx\.peek/],
    [`v.paragraph { v => v.text("x") }`, "dot_call", /v\.el/],
    [`if true { v.p { v => v.text("x") } }`, "platelix_shape", /v\.when/],
  ]) {
    const found = say(inView(line)).find((f) => f.code === code);
    assert(found, `${line} gave no ${code}`);
    assert.match(found.fix, fix);
    assert.equal(found.file, relative(root, source));
  }
  assert.deepEqual(say(sound + "\npub fn broken( {\n").map((f) => f.code), ["syntax_error"]);
  writeFileSync(source, sound);
  assert.equal(run(root, "check", "--json").out.replace(/\s/g, ""), `{"ok":true,"findings":[]}`);

  // --- tests, without a browser ---
  const spec = source.replace(".blood", "_tests.blood");
  const label = /"(Clicked|Tapped) /.exec(sound)[1];
  writeFileSync(spec, readFileSync(spec, "utf8").replaceAll("Clicked", label));
  assert(run(root, "test").ok);
  writeFileSync(spec, readFileSync(spec, "utf8").replace("Clicked 0", "Pressed 0").replace(`${label} 0`, "Pressed 0"));
  const lost = run(root, "test");
  assert.equal(lost.ok, false);
  assert.match(lost.out, /There is no button, link, checkbox or radio button called "Pressed 0 times"/);
  assert.match(lost.out, /The page:/);
  assert.doesNotMatch(lost.out, /backtrace|rerun/);

  // --- build ---
  rmSync(join(root, "public", "leak.txt"));
  assert.ok(run(root, "build").ok);
  assert.ok(run(root, "build").ok, "a second build replaces the first");
  assert.deepEqual(readdirSync(join(root, "dist")).sort(), ["app.wasm", "index.html", "kit.css", "platelix.js", "start.js", "style.css"]);
  dist = http.createServer((q, r) => {
    const name = q.url === "/" ? "index.html" : q.url.slice(1), file = join(root, "dist", name);
    if (!readdirSync(join(root, "dist")).includes(name)) return r.writeHead(404).end();
    r.writeHead(200, { "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'", "content-type": { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm" }[name.split(".").pop()] }).end(readFileSync(file));
  });
  await new Promise((r) => dist.listen(0, "127.0.0.1", r));
  await page.goto(`http://127.0.0.1:${dist.address().port}/`);
  await button.click();
  assert.equal(await button.textContent(), "Tapped 1 times");
  mkdirSync(join(place, "other"));
  cpSync(root, join(place, "other"), { recursive: true });
  rmSync(join(place, "other", "dist", "app.wasm"));
  assert.match(run(join(place, "other"), "build").out, /did not put there/);
  console.log("ok: new, dev, check and build in Chromium");
} finally {
  server?.kill();
  dist?.close();
  await browser?.close();
  rmSync(base, { recursive: true, force: true });
}
