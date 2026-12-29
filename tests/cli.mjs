// The command line tool, from an npm package to a page in real Chromium.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { links } from "../cli/links.mjs";
import { lint, signatures } from "../cli/lint.mjs";
import { styles } from "../cli/styles.mjs";
import { words } from "../cli/words.mjs";
import { THEME, chooses, dusk, fileOf, fill, hasSite, siteFiles } from "../cli/site.mjs";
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
for (const app of ["todo", "shop", "signup", "site", "pages", "ranking", "kit", "log", "motion", "stream", "files", "connect", "steady", "languages", "offline", "islands", "live_server", "worker", "tasks_api", "tasks", "tasks_server", "board", "office", "draw", "stress", "hostile"]) {
  assert.deepEqual(lint(readFileSync(new URL(`../examples/${app}/${app}.blood`, import.meta.url), "utf8")), [], `examples/${app}`);
}
for (const [name, body] of Object.entries(good)) assert.deepEqual(lint(view(body), known), [], name);
for (const [name, [body, lines]] of Object.entries(bad)) assert.deepEqual(lint(view(body), known).map((f) => f.line), lines, name);
console.log(`ok: lint, ${Object.keys(good).length} good and ${Object.keys(bad).length} bad cases`);

// --- words ---
const said = (files, more = {}) => words({ files: Object.entries(files).map(([code, text]) => ({ path: `/p/words/${code}.json`, text: typeof text === "string" ? text : JSON.stringify(text, null, 1) })), main: "en", space: "a", reserved: new Set(["match"]), ...more });
const telling = (files, more) => said(files, more).found.map((f) => `${f.code.slice(15)}:${f.file.split("/").pop()}:${f.line}`);
const wellSaid = {
  "one language": { en: { a: "A" } },
  "values in any order": { en: { a: "{x} of {y}" }, mr: { a: "{y} पैकी {x}" } },
  "each language's own forms": { en: { a: { one: "{n} thing", other: "{n} things" } }, ar: { a: { zero: "-", one: "-", two: "-", few: "{n}", many: "{n}", other: "{n}" } }, ja: { a: { other: "{n}" } } },
  "braces, quotes and what Blood would read": { en: { a: `{{x}} "q" \\n \${b} $c`, b: "line\nline" } },
};
const illSaid = {
  "not JSON": [{ en: `{\n "a": "A",\n}` }, ["json:en.json:3"]],
  "not an object": [{ en: `["a"]` }, ["json:en.json:1"]],
  "no such language": [{ en: { a: "A" }, english: { a: "A" } }, ["language:english.json:1"]],
  "a name that Blood has": [{ en: { match: "A", b: "B", "c-d": "C" } }, ["name:en.json:2", "name:en.json:4"]],
  "missing": [{ en: { a: "A", b: "B" }, mr: { a: "अ" } }, ["missing:mr.json:1"]],
  "one too many": [{ en: { a: "A" }, mr: { a: "अ", b: "ब" } }, ["extra:mr.json:3"]],
  "a misspelt value": [{ en: { a: "Hi {who}" }, mr: { a: "नमस्कार {hwo}" } }, ["values:mr.json:2"]],
  "a value left out": [{ en: { a: "Hi {who}" }, mr: { a: "नमस्कार" } }, ["values:mr.json:2"]],
  "another kind of value": [{ en: { a: "{x:number}" }, mr: { a: "{x}" } }, ["values:mr.json:2"]],
  "a form that is missing": [{ en: { a: { other: "{n}" } } }, ["plural:en.json:2"]],
  "a form that is never used": [{ en: { a: { one: "{n}", few: "{n}", other: "{n}" } } }, ["plural:en.json:2"]],
  "a brace left open": [{ en: { a: "Hi {who" } }, ["text:en.json:2"]],
  "not a text": [{ en: { a: 3 } }, ["text:en.json:2"]],
  "not used": [{ en: { a: "A", b: "B" } }, ["unused:en.json:3"], { used: (k) => k === "a" }],
};
for (const [name, files] of Object.entries(wellSaid)) assert.deepEqual(telling(files), [], name);
for (const [name, [files, want, more]] of Object.entries(illSaid)) assert.deepEqual(telling(files, more), want, name);
console.log(`ok: words, ${Object.keys(wellSaid).length} good and ${Object.keys(illSaid).length} bad cases`);

// --- static pages ---
const files = { "/": "index.html", "/404": "404.html", "/a": "a/index.html", "/a/": "a/index.html", "/a/b.c": "a/b.c/index.html", "/%E0%A4%A8%20x": "न x/index.html" };
for (const [address, file] of Object.entries(files)) assert.equal(fileOf(address), file);
const outside = ["", "a", "//", "/a//b", "/..", "/../x", "/%2e%2e/x", "/a/%2E%2E/%2e%2e/b", "/..%2fx", "/a%2fb", "/a%5cb", "/a\\b", "/.git/x", "/%00", "/a%0ab", "/%ff", "/%", "/c:x", "/a?b", "/a#b", "/con", "/nul.txt", "/a.", "/a%20", `/${"a".repeat(201)}`];
for (const address of outside) assert.throws(() => fileOf(address), undefined, address);
const shown = (o = {}) => ({ address: "/", plain: false, live: false, html: "<p>$& hi</p>", head: "", attrs: "", script: "<script>D</script>", needs: [], ...o });
const doc = `<!doctype html><html lang="en" class=x><head><title>All</title><meta name="description" content="old"><meta name=viewport content=w><link rel="modulepreload" href="/platelix.js"></head><body><div id="app"></div><script type="module" src="/start.js"></script></body></html>`;
assert.equal(fill(doc, shown({ attrs: ` lang="ar" dir="rtl"`, head: `<title>One</title><meta name="description" content="new">` })),
  `<!doctype html><html class=x lang="ar" dir="rtl"><head><meta name=viewport content=w><link rel="modulepreload" href="/platelix.js"><title>One</title><meta name="description" content="new">\n</head><body><div id="app"><p>$& hi</p></div>\n<script>D</script><script type="module" src="/start.js"></script></body></html>`);
assert.doesNotMatch(fill(doc, shown({ plain: true })), /<script|preload/);
// Light or dark is chosen before the style sheets, and also on the pages that have no app.
assert.ok(dusk(doc).includes(`content=w>${THEME}\n  <link`) && dusk(dusk(doc)) === dusk(doc));
assert.equal(fill(dusk(doc), shown({ plain: true })).split("<script").length, 2);
assert.deepEqual([chooses(["cx.set(mut s.theme, x)"]), chooses(["", "cx.choose_theme(to)"]), chooses(["v.theme_button(\"Dark\")"])], [false, true, true]);
assert.match(fill(`<!doctype html><html><title>x</title><div class=y id=app></div>`, shown({ head: "<title>One</title>" })), /^<!doctype html><html><title>One<\/title>\n<div class=y id=app><p>/);
assert.throws(() => fill("<main id=app></main>", shown()), /needs <div id="app">/);
const site = (pages, more = {}, taken) => siteFiles({ address: "https://a.com", pages: pages.map(shown), ...more }, doc, taken);
assert.match(site([{}, { address: "/404" }, { address: "/a%26'%3C" .replace("%3C", "") }]).files.get("sitemap.xml"), /<loc>https:\/\/a\.com\/<\/loc>[^]*<loc>https:\/\/a\.com\/a%26&apos;\/<\/loc><\/url>\n<\/urlset>/);
assert.equal(site([{}], { address: "" }).files.has("sitemap.xml"), false);
assert.throws(() => site([{ address: "/A" }, { address: "/a" }]), /same file/);
assert.throws(() => site([{ address: "/kit.css" }], {}, (p) => p === "kit.css"), /write over public\/kit\.css/);
for (const address of ["a.com", "javascript:1", "https://a.com/x", "https://u@a.com"]) assert.throws(() => site([{}], { address }), /not the address of a site/, address);
assert.match(site([{ address: "/a", plain: true, live: true }]).notes[0], /plain page/);
assert.match(site([{ address: "/a", needs: ["/api/x"] }]).notes[0], /asks for \/api\/x/);
assert.ok(hasSite(["namespace a\n\npub fn site(content: str) -> platelix.Site {"], "a") && !hasSite(["namespace b\npub fn site(content: str) -> platelix.Site {"], "a") && !hasSite(["namespace a\nfn site() {"], "a"));
console.log(`ok: static pages, ${Object.keys(files).length} addresses and ${outside.length} refused`);

// --- links to pages that are not there ---
const PAGES = `v.page({ s, r => r.at(s.at, "/") }) { v => home(mut v) }\nv.page({ s, r => r.at(s.at, "/item/:id") }) { v => item(mut v) }\nv.page({ s, r => r.at(s.at, "/settings/*") }) { v => settings(mut v) }\n`;
const linked = (code, more = [], there = []) => links("/p", [{ path: "/p/app/a.blood", text: view(PAGES + code) }, ...more.map((text, i) => ({ path: `/p/x${i}/b.blood`, text }))], (at) => there.includes(at)).map((f) => f.message);
const leads = {
  "pages that are there": `v.link("/") { v => }\nv.link("/item/3?tab=2#top") { v => }\ncx.go("/settings")\ncx.redirect("/settings/a/b")`,
  "worked out": `v.link("/itm/$id") { v => }\nv.link(path) { v => }\ncx.go("/nowhere/\${x}")`,
  "another site, and inside a page": `v.link("//cdn.example.com/x") { v => }\ncx.go("?q=1")\ncx.go("#top")`,
  "looked at in a handler": `if cx.input() == "/old" { cx.redirect("/item/1") }\nv.link("/old") { v => }`,
  "by how it starts": `if path.starts_with("/docs/") { 1 }\nv.link("/docs/a/b") { v => }`,
  "a pattern inside a text": `v.show { s, r => "/note/\${r.param(s.at, "/note/:id", "id")}" }\nv.link("/note/1") { v => }`,
  "marked": `// platelix: link\nv.link("/elsewhere") { v => }\ncx.go("/elsewhere") // platelix: link`,
  "a link that is not ours": `list.link("/x", 3, 4).go`,
};
for (const [name, code] of Object.entries(leads)) assert.deepEqual(linked(code), [], name);
assert.deepEqual(linked(`v.link("/api/file.csv") { v => }`, [`namespace server\nfn handle() { if req.path == "/api/file.csv" { 1 } }`]), [], "the server's");
assert.deepEqual(linked(`v.link("/terms.html") { v => }`, [], ["/terms.html"]), [], "a file in public/");
assert.deepEqual(linked(`v.page({ s, r => r.at(s.at, path) }) { v => }\nv.link("/lost") { v => }`), [], "with a pattern that is worked out nothing is certain");
assert.deepEqual(links("/p", [{ path: "/p/a.blood", text: view(`v.link("/lost") { v => }`) }], () => false), [], "an app without pages");
const astray = { [`v.link("/itme/3") { v => }`]: / at \/itme\/3\. Did you mean \/item\/3\?/, [`cx.go("/setings")`]: / at \/setings\./, [`cx.redirect("/item/3/more?x=1")`]: / at \/item\/3\/more\?x=1\./, [`v.link("/abuot") { v => v.bind("aria-current") { s, r => r.current(s.at, "/abuot") } }`]: /abuot/ };
for (const [code, want] of Object.entries(astray)) { const [one, ...rest] = linked(code); assert.match(one ?? "", want, code); assert.equal(rest.length, 0); }
console.log(`ok: links, ${Object.keys(leads).length + 4} good and ${Object.keys(astray).length} lost`);

// --- class names ---
const styled = (blood, css, { global = "", page = "", card = "", cardCss = "" } = {}) => styles("/p", {
  bloods: [{ path: "/p/app/a.blood", text: `namespace a\nfn f(mut v: platelix.View<S>) {\n${blood}\n}` }, { path: "/p/app/card.blood", text: `namespace a\n${card}` }],
  sheets: [{ path: "/p/app/a.css", text: css }, { path: "/p/app/card.css", text: cardCss }, { path: "/p/public/style.css", text: global }],
  pages: [{ path: "/p/public/index.html", text: `<link href="/app.css"><style>${page}</style>` }],
  framework: [`v.attr("class", "field combobox")`],
}).map((f) => `${f.code.slice(9)}:${f.file.split("/").pop()}:${f.line}`);
const plainly = {
  "literals": [`v.attr("class", "a  b")\nv.class("c")`, `.a {} .b:hover, .c > .a::before {}`],
  "a choice": [`v.bind("class") { s, r => if r.get(s.x) == "z" { "a" } else { "" } }\nv.bind_opt("class") { s, r => if ok(s, "q") { .Some("b") } else { .None } }`, `.a {} .b {}`],
  "a match": [`v.bind("class") { s, _ => match s.kind { .One => "a", .Two(x) => { "b" } } }`, `.a {} .b {}`],
  "a name that is put together": ["v.bind(\"class\") { s, r => \"tag kind-${r.get(s.kind)} ${s.size}-wide\" }", `.tag {} .kind-new {} .kind-old {} .very-wide {}`],
  "a name from a function": [`v.attr("class", tone(x))\n}\nfn tone(x: u64) -> str {\nif x > 1 { "hot" } else { "cold" }`, `.hot {} .cold {}`],
  "nested, at-rules, comments and strings": [`v.attr("class", "a b")`, `/* .no { } */ @media (width > 40rem) { .a { color: red; &:hover { opacity: .5 } .b { transition: opacity .18s } } }\n@keyframes spin { 50.5% { rotate: 1turn } }\n@font-face { src: url("x.woff2") }\n.a::after { content: ".no { }"; }`],
  "the framework's, and the page's": [`v.attr("class", "field wide a")`, `.a .field { margin: 0 } .a.wide {}`, { global: `.wide {}` }],
  "a style in the page itself": [`v.attr("class", "old")`, ``, { page: `.old {}` }],
  "escaped, and other alphabets": [`v.attr("class", "w-1/2 बटन")`, `.w-1\\/2 {} .बटन {}`],
  "the escape": [`// platelix: class\nv.attr("class", "hook")\nv.attr("class", "hook2") // platelix: class`, ``],
  "not a class": [`v.attr("id", "zip")\nv.text("zap")\ns.class("zop".len())`, ``],
  "two files, each with its own": [`v.attr("class", "a")`, `.a {}`, { card: `v.attr("class", "card")`, cardCss: `.card {}` }],
};
const badly = {
  "misspelt": [`v.p {\n v.attr("class", "titel")\n}`, `.title {}\n.titel2 {}`, ["class_unused:a.css:1", "class_unused:a.css:2", "class_unknown:a.blood:4"]],
  "misspelt in a choice": [`v.bind("class") { s, r => if x { "dnoe" } else { "" } }`, ``, ["class_unknown:a.blood:3"]],
  "unused, in a nested rule": [`v.attr("class", "a")`, `.a {\n  .b { color: red }\n}`, ["class_unused:a.css:2"]],
  "another file's": [`v.attr("class", "card")`, ``, ["class_elsewhere:a.blood:3"], { card: `v.attr("class", "card")`, cardCss: `.card {}` }],
  "the same in two files": [`v.attr("class", "x")`, `.x {}`, ["class_twice:card.css:1"], { card: `v.attr("class", "x")`, cardCss: `.x {}` }],
  "for the whole page": [`v.attr("class", "a")`, `@import "x.css";\n.a, li {}\nbody { margin: 0 }`, ["style_global:a.css:1", "style_global:a.css:2", "style_global:a.css:3"]],
  "no such start": ["v.attr(\"class\", \"kind-${x}\")", `.sort-a {}`, ["class_unused:a.css:1", "class_unknown:a.blood:3"]],
};
for (const [name, [blood, css, more]] of Object.entries(plainly)) assert.deepEqual(styled(blood, css, more), [], name);
for (const [name, [blood, css, want, more]] of Object.entries(badly)) assert.deepEqual(styled(blood, css, more).sort(), want.sort(), name);
console.log(`ok: class names, ${Object.keys(plainly).length} good and ${Object.keys(badly).length} bad cases`);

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
  const button = page.locator("#app").getByRole("button"), alert = page.getByRole("alert");
  await button.click();
  assert.equal(await button.textContent(), "Clicked 1 times");

  writeFileSync(app, first.replace("Clicked", "Pressed"));
  await page.getByText("Pressed 1 times").waitFor();
  assert.equal(await alert.count(), 0);

  writeFileSync(app, first.replace('v.text("hello")', 'v.text(<img src=x onerror=alert(1)>)'));
  await alert.waitFor();
  assert.match(await alert.textContent(), /hello\.blood:\d+/);
  assert.equal(await alert.locator("*").count(), 0);
  await button.click();
  assert.equal(await button.textContent(), "Pressed 2 times", "the last good version keeps running");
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
  // A style beside the code arrives too.
  const own = app.replace(".blood", ".css");
  writeFileSync(own, ".count { letter-spacing: 7px; }\n");
  writeFileSync(app, first.replace("Clicked", "Tapped").replace(`v.attr("type", "button")`, `v.attr("type", "button")\n            v.class("count")`));
  await until("the app's own style", () => button.evaluate((b) => getComputedStyle(b).letterSpacing === "7px").catch(() => false));
  // And so does a text in another language, as soon as its file is saved.
  mkdirSync(join(root, "app", "words"));
  writeFileSync(join(root, "app", "words", "en.json"), `{ "hi": "Hello" }`);
  writeFileSync(join(root, "app", "words", "mr.json"), `{ "hi": "नमस्कार" }`);
  writeFileSync(app, first.replace('v.text("hello")', "v.text(words.hi(words.Lang.Mr))"));
  await page.getByText("नमस्कार").waitFor();
  writeFileSync(join(root, "app", "words", "mr.json"), `{ "hi": "नमस्ते" }`);
  await page.getByText("नमस्ते").waitFor();
  writeFileSync(join(root, "app", "words", "mr.json"), `{}`);
  await alert.getByText('"hi" is not translated').waitFor();
  assert.match(run(root, "check").out, /mr\.json:1: platelix_words_missing/);
  writeFileSync(app, first.replace("Clicked", "Tapped"));
  writeFileSync(own, "");
  rmSync(join(root, "app", "words"), { recursive: true });
  rmSync(join(root, "app", "words.blood"));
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
  assert.equal(run(root, "check", "--json").out.replace(/\s/g, ""), `{"ok":true,"findings":[],"trusted_html":[]}`);
  // HTML that is taken as it is, for a reviewer to look at.
  const plainText = readFileSync(source, "utf8");
  writeFileSync(source, plainText.replace("v.main { v =>", 'v.main { v =>\n        v.trusted_html("p") { _, _ => platelix.trust_html_dangerously("<b>x</b>") }'));
  const listed = JSON.parse(run(root, "check", "--json").out);
  assert.deepEqual([listed.ok, listed.trusted_html.length, listed.trusted_html[0]?.file], [true, 1, relative(root, source)]);
  writeFileSync(source, plainText);

  // --- styles ---
  writeFileSync(source, plainText.replace(`v.attr("type", "button")`, `v.attr("type", "button")\n            v.class("count")`));
  const sheet = source.replace(".blood", ".css"), looks = ".count { font-variant-numeric: tabular-nums; }\n";
  writeFileSync(sheet, looks.replaceAll(".count", ".cuont"));
  const wrongClass = JSON.parse(run(root, "check", "--json").out).findings;
  assert.deepEqual(wrongClass.map((f) => f.code).sort(), ["platelix_class_unknown", "platelix_class_unused"]);
  assert.match(wrongClass.find((f) => f.code === "platelix_class_unknown").message, /Did you mean \.cuont\?/);
  assert.match(run(root, "build").out, /platelix_class_unused/);
  writeFileSync(sheet, `${looks}.count { color: rgb(4, 5, 6); }\n`);
  assert.equal(run(root, "check").out, "ok\n");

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
  assert.deepEqual(readdirSync(join(root, "dist")).map((f) => f.replace(/\.[0-9a-f]{10}(?=\.\w+$)/, ".HASH")).sort(), ["_headers", "app.HASH.css", "app.HASH.wasm", "index.html", "kit.css", "platelix-browser.HASH.js", "platelix.HASH.js", "start.js", "style.css"]);
  dist = http.createServer((q, r) => {
    const name = q.url === "/" ? "index.html" : q.url.slice(1).split("?")[0], file = join(root, "dist", name);
    if (!readdirSync(join(root, "dist")).includes(name)) return r.writeHead(404).end();
    r.writeHead(200, { "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'", "content-type": { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm" }[name.split(".").pop()] }).end(readFileSync(file));
  });
  await new Promise((r) => dist.listen(0, "127.0.0.1", r));
  await page.goto(`http://127.0.0.1:${dist.address().port}/`);
  await button.click();
  assert.equal(await button.textContent(), "Tapped 1 times");
  // The browser half of drawing goes along only when a script names it.
  const start = join(root, "public", "start.js"), plain = readFileSync(start, "utf8");
  writeFileSync(start, `import { drawing } from "/platelix-draw.js";\n${plain}`);
  assert.ok(run(root, "build").ok);
  const brought = readdirSync(join(root, "dist")).map((f) => f.replace(/\.[0-9a-f]{10}(?=\.\w+$)/, ""));
  assert.ok(brought.includes("platelix-draw.js") && !brought.includes("platelix-sound.js"));
  writeFileSync(start, plain);
  mkdirSync(join(place, "other"));
  cpSync(root, join(place, "other"), { recursive: true });
  for (const f of readdirSync(join(place, "other", "dist"))) if (f.endsWith(".wasm")) rmSync(join(place, "other", "dist", f));
  assert.match(run(join(place, "other"), "build").out, /did not put there/);
  console.log("ok: new, dev, check and build in Chromium");
} finally {
  server?.kill();
  dist?.close();
  await browser?.close();
  rmSync(base, { recursive: true, force: true });
}
