// What `platelix build` writes, on a strict host that knows nothing but the files and `_headers`: at
// the top of a site and in a folder, with a reload on a nested page, without a connection, and in a
// tab from before a newer release.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { baseOf, headers, moved, scripted, settle, sizeOf } from "../cli/host.mjs";
import { dev } from "../cli/dev.mjs";
import { settled } from "../js/platelix-server.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const repo = fileURLToPath(new URL("..", import.meta.url)), cli = join(repo, "cli", "platelix.mjs");
const tmp = mkdtempSync(join(tmpdir(), "platelix-host-"));

// --- addresses, without a browser ---
for (const [given, want] of [["/", ""], ["/shop", "/shop"], ["/shop/", "/shop"], ["/a/b-1.x/", "/a/b-1.x"]]) assert.equal(baseOf(given), want);
for (const bad of ["shop", "", undefined, "https://a.b/shop/", "//evil", "/a//b/", "/../x/", "/a/../b/", "/a b/", "/a?b/", "/%2e/", "/\"/", "/.git/"]) assert.throws(() => baseOf(bad), /--base/, String(bad));
assert.deepEqual([sizeOf("60kb"), sizeOf("1.5MB")], [60000, 1.5e6]);
for (const bad of ["60", "kb", "-1kb", undefined]) assert.throws(() => sizeOf(bad), /--most/);
const names = { "/app.css": "/app.0123456789.css", "/start.js": "/start.js?v=1" };
for (const [from, to] of [
  [`<a href="/x?a=1&amp;b#c">`, `<a href="/shop/x?a=1&amp;b#c">`],
  [`<a href='/'>`, `<a href='/shop/'>`],
  [`<a href=/x>`, `<a href=/shop/x>`],
  [`<a href="//other.org/x">`, `<a href="//other.org/x">`],
  [`<a href="https://a.org/x"><a href="#x"><a href="?q"><a href="x">`, `<a href="https://a.org/x"><a href="#x"><a href="?q"><a href="x">`],
  [`<link href="/app.css">`, `<link href="/shop/app.0123456789.css">`],
  [`<link href="../app.css">`, `<link href="/shop/app.0123456789.css">`],
  [`<script src="/start.js#a"></script>`, `<script src="/shop/start.js?v=1#a"></script>`],
  [`<script src="/start.js?mine"></script>`, `<script src="/shop/start.js?mine"></script>`],
  [`<img srcset="/a.png 1x, /b.png 2x" title="say href='/x' > y">`, `<img srcset="/shop/a.png 1x, /shop/b.png 2x" title="say href='/x' > y">`],
  [`<form action="/add"><b data="/x">&lt;a href="/x"></b>`, `<form action="/shop/add"><b data="/x">&lt;a href="/x"></b>`],
  [`<!-- <a href="/x"> --><textarea><a href="/x"></textarea>`, `<!-- <a href="/x"> --><textarea><a href="/x"></textarea>`],
  [`<script type="application/json">{"a":"<a href=\\"/x\\">"}</script>`, `<script type="application/json">{"a":"<a href=\\"/x\\">"}</script>`],
]) assert.equal(settled(from, "/shop", names, { here: "/about/index.html" }), to);
assert.equal(scripted(`import { a } from "./app.css"; import "/lib/x.js"; f("/app.css", "/x", '//y')`, "/shop", names), `import { a } from "./app.0123456789.css"; import "/shop/lib/x.js"; f("/shop/app.0123456789.css", "/x", '//y')`);
assert.equal(moved(`a { b: url(/x.png) url("/y") url(z) url(//h/q) url(data:x) }`, "/a.css", "/shop"), `a { b: url(/shop/x.png) url("/shop/y") url(z) url(//h/q) url(data:x) }`);

// `_headers`: what the project says itself wins, and what is inside a page is allowed by its hash.
const plain = join(tmp, "plain");
mkdirSync(plain);
writeFileSync(join(plain, "index.html"), `<meta name="platelix-allow" content="https://api.example.com"><script>1</script><script type="application/json">2</script><script src="/a.js"></script><script src="/b.js"></script>`);
writeFileSync(join(plain, "a.js"), `import "./b.js";`);
writeFileSync(join(plain, "b.js"), "");
writeFileSync(join(plain, "_headers"), "/*\n  Referrer-Policy: no-referrer\n");
const now = await settle(plain, {});
assert.match(readFileSync(join(plain, "index.html"), "utf8"), /"\/a\.js\?v=\w{10}".*"\/b\.js"/, "a file that another script imports has one address");
await headers(plain, { made: now.made });
const rules = readFileSync(join(plain, "_headers"), "utf8");
assert.equal(rules.match(/Referrer-Policy/g).length, 1);
assert.match(rules, /default-src 'self' https:\/\/api\.example\.com; script-src 'self' 'wasm-unsafe-eval' 'sha256-[\w+/=]+'; object/);
// What it says for one page leaves the rest of the site as it was.
writeFileSync(join(plain, "_headers"), "/embed.html\n  Content-Security-Policy: frame-ancestors *\n");
await headers(plain, { made: now.made });
assert.match(readFileSync(join(plain, "_headers"), "utf8"), /\/\*\n  Content-Security-Policy: default-src 'self'/);
console.log("ok: addresses, versions and headers");

// --- a project ---
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: args[0] === "new" ? tmp : root, encoding: "utf8" });
const root = join(tmp, "notes"), dist = join(root, "dist");
run("new", "notes");
writeFileSync(join(root, "app/notes.blood"), `namespace notes

pub struct State { pub at: platelix.Route, pub said: platelix.Signal<str> }

pub fn init(mut cx: platelix.Cx) -> State { State { at: cx.route(cx.start().address), said: cx.signal("nothing") } }

pub fn site(_content: str) -> platelix.Site {
    let site = platelix.Site.new("https://example.org")
    site.page("/", "")
    site.page("/note/1", "")
    site.plain_page("/about", "")
    site
}

fn place(s: State, mut r: platelix.Reader) -> str {
    if r.at(s.at, "/").is_some() { return "/" }
    if r.at(s.at, "/about").is_some() { return "/about" }
    "/note/\${r.param(s.at, "/note/:id", "id")}"
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.title { s, r => "At \${place(s, mut r)}" }
        v.h1 { v => v.show { s, r => "At \${place(s, mut r)}" } }
        v.link("/") { v => v.text("Home") }
        v.link("/note/1") { v => v.text("First") }
        v.link("/note/2?x=1") { v => v.text("Second") }
        v.a { v => v.attr("href", "/about/"); v.text("About") }
        v.img { v => v.attr("src", "/logo.svg"); v.attr("alt", "Logo") }
        v.p { v => v.attr("id", "said"); v.show { s, r => r.get(s.said) } }
        v.button { v => v.on_click { _, cx => cx.request("got", "GET", "/data.txt", "") }; v.text("Ask") }
        v.on_reply("got") { s, cx => cx.set(mut s.said, "\${cx.status()} \${cx.input()}") }
        v.button { v => v.on_click { _, cx => cx.measure("size", "said") }; v.text("Measure") }
        v.on_reply("size") { s, cx => cx.set(mut s.said, if cx.ok() { "measured" } else { "gone" }) }
        v.button { v => v.on_click { _, cx => cx.go("/note/3") }; v.text("Go") }
        v.when({ s, r => r.get(s.said) == "measured" }) { v =>
            v.trusted_html("section") { _, _ => platelix.clean_html("<a href=\\"/note/1\\">x</a>") }
        }
    }
}
`);
for (const f of ["notes_tests.blood", "notes.css"]) rmSync(join(root, "app", f));
writeFileSync(join(root, "app/notes_tests.blood"), `namespace notes

test "addresses know no folder" {
    let p = platelix.Page.open(init, app, "/note/9")
    p.expect("At /note/9")
}
`);
writeFileSync(join(root, "public/logo.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>`);
writeFileSync(join(root, "public/data.txt"), "tea");
writeFileSync(join(root, "public/style.css"), `body { background-image: url("/logo.svg"); }\n`);
const start = join(root, "public/start.js"), first = readFileSync(start, "utf8");
writeFileSync(start, first.replace("await mount(", "window.app = await mount("));

const KINDS = { ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".txt": "text/plain", ".webmanifest": "application/manifest+json", ".xml": "text/xml" };
/** Files of `dir` below `base`, with the headers that its `_headers` asks for, joined as Cloudflare does. */
async function host(base) {
  const it = { dir: dist, asked: [], fallback: false };
  const rules = () => { const out = []; for (const l of readFileSync(join(it.dir, "_headers"), "utf8").split("\n")) if (/^\//.test(l)) out.push([l.trim(), []]); else if (/^\s+\S/.test(l)) { const at = l.indexOf(":"); out.at(-1)[1].push([l.slice(0, at).trim().toLowerCase(), l.slice(at + 1).trim()]); } return out; };
  const server = http.createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, "http://x").pathname), head = {};
    it.asked.push(path);
    if (!path.startsWith(base + "/")) return r.writeHead(404).end("outside");
    let file = join(it.dir, path.slice(base.length)), status = 200;
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith("/")) return r.writeHead(301, { location: path + "/" }).end();
      file = join(file, "index.html");
    }
    if (!existsSync(file) || file.endsWith("_headers")) { if (extname(path) && !it.fallback) return r.writeHead(404).end(); file = join(it.dir, "index.html"); }
    for (const [at, lines] of rules()) if (at === path || (at.endsWith("*") && path.startsWith(at.slice(0, -1)))) for (const [k, v] of lines) head[k] = head[k] ? `${head[k]}, ${v}` : v;
    r.writeHead(status, { "content-type": KINDS[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=0, must-revalidate", ...head }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return Object.assign(it, { server, url: `http://localhost:${server.address().port}${base}/`, port: server.address().port });
}

const browser = await chromium.launch(), open = [];
let running;
try {
  const errors = [];
  const visit = async (url, options = {}) => {
    const page = await (await browser.newContext(options)).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (/error|warning/.test(m.type()) && !/404|ERR_/.test(m.text())) errors.push(m.text()); });
    await page.goto(url);
    return page;
  };
  const press = (page, name) => page.getByRole("button", { name }).click();
  const at = async (page, path, base) => {
    await page.getByRole("heading", { name: `At ${path}`, exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname.replace(/(.)\/$/, "$1"), (base + path).replace(/(.)\/$/, "$1"));
  };
  const walk = async (it, base) => {
    const page = await visit(it.url);
    await page.waitForFunction(() => window.app);
    assert.equal(await page.evaluate(() => window.app.tookOver), true, "the page's HTML is taken over");
    await at(page, "/", base);
    await page.getByRole("link", { name: "Second" }).click();
    await at(page, "/note/2", base);
    await page.reload();
    await page.waitForFunction(() => window.app);
    await at(page, "/note/2", base);
    await page.goBack();
    await at(page, "/", base);
    await press(page, "Go");
    await at(page, "/note/3", base);
    await press(page, "Ask");
    await page.getByText("200 tea").waitFor();
    await press(page, "Measure");
    await page.getByText("measured").waitFor();
    assert.equal(await page.locator("section a").getAttribute("href"), `${base}/note/1`);
    assert.equal(await page.getByRole("link", { name: "First" }).getAttribute("href"), `${base}/note/1`);
    assert.ok(await page.getByAltText("Logo").evaluate((n) => n.naturalWidth === 20));
    await page.goto(it.url + "note/1/");
    await page.waitForFunction(() => window.app);
    assert.equal(await page.evaluate(() => window.app.tookOver), true);
    await page.getByRole("link", { name: "About" }).click();
    await at(page, "/about", base);
    assert.equal(await page.locator("script").count(), 0);
    assert.ok(it.asked.every((p) => p.startsWith(base + "/")), it.asked.join());
    return page;
  };

  // --- at the top ---
  let r = run("build");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /app\.[0-9a-f]{10}\.wasm +\d+\.\d KB +\d+\.\d KB \*/);
  assert.match(r.stdout, /The front page loads \d+\.\d KB with gzip/);
  const top = readdirSync(dist);
  for (const f of ["app.wasm", "platelix.js", "app.css"]) assert.ok(!top.includes(f), f);
  assert.ok(top.includes("start.js") && top.includes("_headers"));
  assert.match(readFileSync(join(dist, "sitemap.xml"), "utf8"), /<loc>https:\/\/example\.org\/note\/1\/</);
  const a = await host("");
  open.push(a);
  await walk(a, "");
  const wasm = top.find((f) => f.endsWith(".wasm")), get = (p) => fetch(a.url + p);
  assert.equal((await get(wasm)).headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal((await get("")).headers.get("cache-control"), "no-cache");
  assert.equal((await get(wasm)).headers.get("x-content-type-options"), "nosniff");
  assert.match((await get("note/1/")).headers.get("content-security-policy"), /^default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'$/);

  // --- a tab from before a newer release ---
  cpSync(dist, join(tmp, "one"), { recursive: true });
  a.dir = join(tmp, "one");
  for (const fallback of [false, true]) {
    a.dir = join(tmp, "one");
    const page = await visit(a.url);
    await page.waitForFunction(() => window.app);
    if (!fallback) {
      const own = join(root, "vendor/platelix/platelix-browser.js"), blood = join(root, "app/notes.blood");
      writeFileSync(own, readFileSync(own, "utf8") + "// newer\n");
      writeFileSync(blood, readFileSync(blood, "utf8").replace('v.text("Ask")', 'v.text("Ask again")'));
      r = run("build");
      assert.equal(r.status, 0, r.stderr);
      assert.notDeepEqual(readdirSync(dist), top);
    }
    a.dir = dist;
    a.fallback = fallback;
    // What has been loaded goes on, and what has not says so and loads the new release.
    await page.getByRole("link", { name: "Second" }).click();
    await at(page, "/note/2", "");
    let asked = "";
    page.once("dialog", (d) => { asked = d.message(); d.accept(); });
    await press(page, "Measure");
    await page.getByRole("button", { name: "Ask again" }).waitFor();
    assert.match(asked, /Load it again\?/);
    await page.waitForFunction(() => window.app);
    await at(page, "/note/2", "");
    await press(page, "Measure");
    await page.getByText("measured").waitFor();
    assert.ok(errors.splice(0).every((e) => /dynamically imported module|module script/.test(e)));
  }
  a.fallback = false;
  console.log("ok: at the top of a site, and a tab that is older than the release");

  // --- the limit, and wrong options ---
  const before = readdirSync(dist);
  r = run("build", "--most", "5kb");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /The front page needs \d+\.\d KB, and --most allows 5\.0 KB/);
  assert.deepEqual(readdirSync(dist), before, "dist/ is as it was");
  r = run("build", "--base", "shop");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^--base is the folder that the site will be in/);
  assert.match(run("check", "--base", "/x/").stderr, /Too many arguments/);
  assert.match(run("test").stdout, /1 pass|ok|passed/i);

  // --- in a folder, and without a connection ---
  writeFileSync(start, `import { mount } from "/platelix.js";\nimport { offline } from "/offline.js";\nimport "/other.js";\nwindow.app = await mount(document.getElementById("app"), "/app.wasm", { offline });\n`);
  writeFileSync(join(root, "public/other.js"), "window.other = 1;\n");
  r = run("build", "--base", "/my/shop", "--most=2mb");
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dist, "sitemap.xml"), "utf8"), /<loc>https:\/\/example\.org\/my\/shop\/note\/1\/</);
  const b = await host("/my/shop");
  open.push(b);
  let page = await walk(b, "/my/shop");
  const web = JSON.parse(readFileSync(join(dist, "app.webmanifest"), "utf8"));
  assert.deepEqual([web.id, web.start_url, web.scope], ["/my/shop/", "/my/shop/", "/my/shop/"]);
  await page.goto(b.url);
  assert.equal(await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.scope)), b.url);
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => r.active?.state === "activated"));
  assert.deepEqual((await page.evaluate(() => caches.keys())).map((k) => k.replace(/\w+$/, "")), ["platelix/my/shop "]);
  b.server.close();
  b.server.closeAllConnections();
  await page.goto(b.url + "note/8");
  await at(page, "/note/8", "/my/shop");
  await page.reload();
  await at(page, "/note/8", "/my/shop");
  await press(page, "Measure");
  await page.getByText("measured").waitFor();
  assert.deepEqual(errors, []);
  console.log("ok: in a folder, with a reload on a nested page, and without a connection");

  // --- dev in a folder ---
  const log = [];
  running = await dev(root, 0, (m) => log.push(m), { base: "/my/shop" });
  const own = `http://localhost:${running.port}`;
  assert.match(log.join("\n"), new RegExp(`${own}/my/shop/`));
  page = await visit(own);
  await page.waitForFunction(() => window.app && window.other);
  await at(page, "/", "/my/shop");
  await page.getByRole("link", { name: "Second" }).click();
  await page.reload();
  await page.waitForFunction(() => window.app);
  await at(page, "/note/2", "/my/shop");
  await press(page, "Ask");
  await page.getByText("200 tea").waitFor();
  await press(page, "Measure");
  await page.getByText("measured").waitFor();
  assert.ok(await page.evaluate(() => !!window.__platelix));
  assert.equal((await fetch(`${own}/elsewhere`)).status, 404);
  assert.deepEqual(errors, []);
  running.close();
  running = undefined;
  console.log("ok: dev in a folder");

  // --- islands, and a page that is older than the release ---
  for (const f of ["notes.blood", "notes_tests.blood"]) rmSync(join(root, "app", f));
  for (const f of ["islands.blood", "exports.blood", "islands.css"]) cpSync(join(repo, "examples/islands", f), join(root, "app", f));
  const pack = join(root, "app/package.blood");
  writeFileSync(pack, readFileSync(pack, "utf8").replaceAll('"notes', '"islands'));
  r = run("build", "--base=/tea/");
  assert.equal(r.status, 0, r.stderr);
  const c = await host("/tea"), old = join(tmp, "tea");
  open.push(c);
  cpSync(dist, old, { recursive: true });
  c.dir = old;
  page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  // So that none has started when the release comes.
  await page.addInitScript(() => { window.IntersectionObserver = class { observe() {} disconnect() {} }; });
  await page.goto(c.url);
  assert.equal(await page.getByRole("link", { name: "About" }).getAttribute("href"), "/tea/about/");
  for (const f of readdirSync(join(root, "vendor/platelix"))) if (/^platelix[\w-]*\.js$/.test(f)) writeFileSync(join(root, "vendor/platelix", f), readFileSync(join(root, "vendor/platelix", f), "utf8") + "// newest\n");
  r = run("build", "--base=/tea/");
  assert.equal(r.status, 0, r.stderr);
  c.dir = dist;
  const loaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Add Assam" }).click();
  await loaded;
  await page.getByRole("button", { name: "Add Assam" }).click();
  await page.getByText("In your basket: 1 Assam.").waitFor();
  assert.deepEqual(errors, []);
  console.log("ok: islands in a folder, and after a newer release");

  // --- with a server of its own ---
  const take = (from, to) => { rmSync(join(root, to), { recursive: true, force: true }); cpSync(join(repo, "examples", from), join(root, to), { recursive: true }); };
  take("tasks", "app"); take("tasks_api", "api"); take("tasks_server", "server");
  rmSync(join(root, "public"), { recursive: true });
  cpSync(join(root, "app/public"), join(root, "public"), { recursive: true });
  rmSync(join(root, "app/public"), { recursive: true });
  writeFileSync(join(root, "workspace.blood"), `Workspace {\n    members: ["app", "api", "server", "vendor/platelix"]\n}\n`);
  r = run("build", "--base", "/shop/");
  assert.equal(r.status, 0, r.stderr);
  const { worker, forNode } = await import(join(root, "dist-server/platelix-server.js"));
  const { store } = await import(join(root, "server/dev.mjs"));
  const files = async (q) => { const f = join(dist, new URL(q.url).pathname); return existsSync(f) && statSync(f).isFile() ? new Response(readFileSync(f), { headers: { "content-type": KINDS[extname(f)] } }) : new Response("", { status: 404 }); };
  const site = worker(await WebAssembly.compile(readFileSync(join(root, "dist-server/worker.wasm"))), { services: ["STORE"], files }), env = { STORE: store() };
  const web2 = http.createServer(forNode((q) => site.fetch(q, env)));
  await new Promise((ok) => web2.listen(0, "127.0.0.1", ok));
  open.push({ server: web2 });
  const shop = `http://localhost:${web2.address().port}/shop`;
  assert.equal((await fetch(shop, { redirect: "manual" })).headers.get("location"), "/shop/");
  assert.equal((await fetch(new URL("/", shop))).status, 404);
  for (const javaScriptEnabled of [true, false]) {
    page = await visit(shop, { javaScriptEnabled });
    if (javaScriptEnabled) await page.waitForFunction(() => window.app);
    assert.ok(await page.evaluate(() => document.styleSheets[0]?.cssRules.length > 0), "the style sheet is there");
    await page.getByLabel("Name").fill("ann");
    await page.getByLabel("Password").fill("tea");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByLabel("New task").fill(`Bread ${javaScriptEnabled}`);
    await page.getByRole("button", { name: "Add" }).click();
    for (const end = Date.now() + 10_000; env.STORE.rows.at(-1).title !== `Bread ${javaScriptEnabled}`;) { assert.ok(Date.now() < end); await new Promise((ok) => setTimeout(ok, 20)); }
    assert.ok(page.url().startsWith(shop + "/"), page.url());
  }
  assert.deepEqual(errors, []);
  console.log("ok: server functions and forms without JavaScript, in a folder");
} finally {
  running?.close();
  await browser.close();
  for (const { server } of open) { server.close(); server.closeAllConnections(); }
  rmSync(tmp, { recursive: true, force: true });
}
