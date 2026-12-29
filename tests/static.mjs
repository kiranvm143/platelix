// Pages written as HTML by a build, and a form that is sent without JavaScript, in real Chromium
// with JavaScript off and on. Run after scripts/build.sh.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const cli = at("cli/platelix.mjs"), base = mkdtempSync(join(tmpdir(), "platelix-static-"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".xml": "application/xml" };
const POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'";
const servers = [];
const listen = async (answer) => {
  const s = http.createServer(answer);
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  servers.push(s);
  return `http://127.0.0.1:${s.address().port}`;
};
let browser, dev;
try {
  // --- a site, in a new project ---
  execFileSync(process.execPath, [cli, "new", "site"], { cwd: base });
  const root = join(base, "site"), dist = join(root, "dist");
  for (const f of ["site.blood", "site_tests.blood", "content.json"]) cpSync(at(`examples/site/${f}`), join(root, "app", f));
  rmSync(join(root, "app", "site.css"));
  const said = execFileSync(process.execPath, [cli, "build", "--plain-names"], { cwd: root, encoding: "utf8" });
  assert.match(said, /^6 pages as HTML\n[^]*\nWrote dist\/\n$/);
  const read = (f) => readFileSync(join(dist, f), "utf8");
  for (const f of ["about/index.html", "404.html"]) assert.doesNotMatch(read(f), /<script(?! data-head)/i, f);
  assert.match(read("index.html"), /<script type="module" src="\/start\.js">/);
  assert.match(read("sitemap.xml"), /<loc>https:\/\/example\.org\/notes\/first-rain\/<\/loc>/);
  assert.doesNotMatch(read("sitemap.xml"), /404/);
  assert.equal(read("robots.txt"), "User-agent: *\nAllow: /\nSitemap: https://example.org/sitemap.xml\n");

  // A plain file server: folders have an index.html, and an address without its slash is sent on.
  const asked = [];
  const site = await listen((q, r) => {
    const path = decodeURIComponent(new URL(q.url, "http://x").pathname);
    asked.push(path);
    let file = join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith("/")) return r.writeHead(301, { location: `${encodeURI(path)}/` }).end();
      file = join(file, "index.html");
    }
    const found = existsSync(file);
    if (!found) file = join(dist, "404.html");
    r.writeHead(found ? 200 : 404, { "content-type": TYPES[extname(file)], "content-security-policy": POLICY }).end(readFileSync(file));
  });

  browser = await chromium.launch();
  const errors = [], logs = [];
  const open = async (options) => {
    const page = await (await browser.newContext(options)).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() !== "info" && !/^\[JavaScript Warning/.test(m.text()) && !/40[34]|422|favicon/.test(m.text() + m.location().url)) logs.push(m.text()); });
    return page;
  };
  const off = await open({ javaScriptEnabled: false }), on = await open();
  const told = async (page) => [await page.title(), await page.locator("html").getAttribute("lang"), await page.locator("html").getAttribute("dir"), await page.locator("meta[name=description]").getAttribute("content"), await page.locator("h1").textContent()];
  const pages = {
    "/": ["Notes", "en", "ltr", "Notes from the hills.", "Notes"],
    "/notes/first-rain/": ["First rain", "en", "ltr", "The hills turned green within a week.\nWe walked up on Sunday.", "First rain"],
    "/notes/%E0%A4%AA%E0%A4%B9%E0%A4%BF%E0%A4%B2%E0%A4%BE-%E0%A4%AA%E0%A4%BE%E0%A4%8A%E0%A4%B8/": ["पहिला पाऊस", "mr", "ltr", "एका आठवड्यात डोंगर हिरवे झाले.", "पहिला पाऊस"],
    "/about": ["About", "en", "ltr", "Notes from the hills.", "About"],
    "/nowhere/at/all": ["No such page", "en", "ltr", "Notes from the hills.", "No such page"],
  };
  for (const [path, want] of Object.entries(pages)) {
    const answer = await off.goto(site + path);
    assert.equal(answer.status(), path === "/nowhere/at/all" ? 404 : 200);
    assert.deepEqual(await told(off), want, path);
    assert.equal(await off.locator("title").count(), 1);
    assert.equal(JSON.parse(await off.locator("script[type='application/ld+json']").textContent()).name, "Notes from the hills", "facts are in the file, also of a page without scripts");
  }
  await off.goto(site);
  await off.getByRole("link", { name: "पहिला पाऊस" }).click();
  await off.getByText("एका आठवड्यात").waitFor();
  assert.equal(asked.some((p) => /wasm|platelix\.js/.test(p)), false, "nothing is loaded for a page that runs nothing");

  // With JavaScript the page stays as it stands and comes alive.
  writeFileSync(join(dist, "start.js"), `window.before = [...document.querySelectorAll("#app, #app *")];\nimport("/platelix.js").then(async ({ mount }) => { window.done = await mount(document.getElementById("app"), "/app.wasm"); });`);
  for (const path of ["/", "/notes/first-rain/", Object.keys(pages)[2]]) {
    await on.goto(site + path);
    await until("the start", () => on.evaluate(() => !!window.done));
    assert.equal(await on.evaluate(() => { const now = [...document.querySelectorAll("#app, #app *")]; return done.tookOver && now.length === before.length && now.every((n, i) => n === before[i]); }), true, `${path} is taken over as it stands`);
    assert.deepEqual(await told(on), pages[path]);
    assert.equal(await on.locator("script[type='application/ld+json']").count(), 1);
  }
  await on.getByRole("button").click();
  await on.getByText("Clap (1)").waitFor();
  asked.length = 0;
  await on.goto(`${site}/about/`);
  assert.equal(asked.some((p) => /\.js|wasm/.test(p)), false, "a plain page loads no script");
  async function until(what, test) {
    for (const end = Date.now() + 60000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 30)); }
    assert.fail(`${what} did not happen`);
  }
  assert.deepEqual([errors, logs], [[], []]);
  console.log("ok: a site as HTML, with JavaScript off and on");

  // --- the same pages while working on them ---
  dev = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
  let log = "";
  for (const s of [dev.stdout, dev.stderr]) s.on("data", (d) => { log += d; });
  await until("the first build", () => /Built in/.test(log));
  const local = `http://localhost:${/localhost:(\d+)/.exec(log)[1]}`;
  await off.goto(`${local}/notes/tea-at-five/`);
  assert.equal(await off.locator("h1").textContent(), "Tea at five");
  assert.equal((await off.goto(`${local}/nowhere`)).status(), 404);
  assert.equal(await off.locator("h1").textContent(), "No such page");
  await on.goto(`${local}/notes/tea-at-five/`);
  await on.getByRole("button").click();
  await on.getByText("Clap (1)").waitFor();
  const content = join(root, "app", "content.json");
  writeFileSync(content, readFileSync(content, "utf8").replace("Ginger,", "Lemongrass,"));
  await on.getByText("Lemongrass,").waitFor({ timeout: 60000 });
  for (const p of [off, on]) await p.goto("about:blank");
  dev.kill();
  writeFileSync(join(root, "app", "site.blood"), readFileSync(at("examples/site/site.blood"), "utf8").replace('site.plain_page("/about", "")', 'site.plain_page("/../../out", "")'));
  assert.throws(() => execFileSync(process.execPath, [cli, "build", "--plain-names"], { cwd: root, stdio: "pipe" }), /"\/\.\.\/\.\.\/out" has the part "\.\.", which cannot be the name of a file/);
  assert.equal(existsSync(join(base, "out")), false);
  errors.length = logs.length = 0;
  console.log("ok: the same pages in the dev server, and none outside dist/");

  // --- a form without JavaScript ---
  let script = "";
  const run = (...args) => {
    const [status, to, ...html] = execFileSync(at("dist/signup_server"), args, { encoding: "utf8" }).split("\n");
    return [Number(status), to, html.join("\n")];
  };
  const box = await listen((q, r) => {
    if (/^\/(js|dist)\/[\w.]+$/.test(q.url)) return r.writeHead(200, { "content-type": TYPES[extname(q.url)] }).end(readFileSync(at(q.url.slice(1))));
    let body = "";
    q.setEncoding("utf8").on("data", (d) => { body += d; }).on("end", () => {
      const file = join(base, "body");
      writeFileSync(file, body);
      const h = q.headers;
      const [status, to, html] = q.method === "POST" ? run(q.url, h["sec-fetch-site"] ?? "", h.origin ?? "", h.host, file) : run(q.url);
      const head = { "content-type": "text/html; charset=utf-8", ...(to ? { location: to } : {}) };
      r.writeHead(status, head).end(`<!doctype html><html lang=en><meta charset=utf-8><title>Sign up</title>${html}${script}`);
    });
  });
  const start = `<script type=module>window.before = [...document.querySelectorAll("#app *")]; const { mount } = await import("/js/platelix.js"); window.done = await mount(document.getElementById("app"), "/dist/signup.wasm");</script>`;
  const wrong = (page) => page.locator("[aria-invalid=true]").evaluateAll((all) => all.map((n) => `${n.name}: ${document.getElementById(n.getAttribute("aria-describedby")).textContent}`));
  const email = (page) => page.getByLabel("Email"), password = (page) => page.getByLabel("Password"), send = (page) => page.getByRole("button", { name: "Sign up" }).click();
  await off.goto(`${box}/signup`);
  assert.deepEqual(await off.locator("[aria-invalid=true]").count(), 0, "nobody is told off before they have had a go");
  await email(off).fill(`"><b>x</b>&`);
  await password(off).fill("short");
  await send(off);
  const errorOf = (page, name) => page.locator(`[name=${name}]`).getAttribute("aria-describedby").then((id) => page.locator(`[id="${id}"]`).textContent());
  assert.equal(await errorOf(off, "email"), "An email address has an @ in it.");
  assert.equal(await errorOf(off, "password"), "Use at least 8 characters.");
  assert.equal(await email(off).getAttribute("value"), `"><b>x</b>&`);
  assert.equal(await password(off).getAttribute("value") ?? "", "");
  assert.doesNotMatch(await off.content(), /short/);
  await email(off).fill("taken@example.com");
  await password(off).fill("correct horse");
  await send(off);
  assert.equal(await errorOf(off, "email"), "That address already has an account.");
  assert.equal(await errorOf(off, "password"), "", "a good password that has to be typed again is no error");
  assert.doesNotMatch(await off.content(), /correct horse/);
  await email(off).fill("slow@example.com");
  await password(off).fill("correct horse");
  await send(off);
  assert.equal(await off.getByRole("alert").textContent(), "We could not reach the server. Try again.");
  await email(off).fill("kiran@example.com");
  await password(off).fill("correct horse");
  await send(off);
  assert.equal(new URL(off.url()).pathname, "/welcome");
  await off.getByText("Welcome.").waitFor();

  // Sent before the script arrived, and then taken over with its errors.
  await on.goto(`${box}/signup`);
  await email(on).fill("taken@example.com");
  await password(on).fill("correct horse");
  script = start;
  await send(on);
  await until("the start", () => on.evaluate(() => !!window.done).catch(() => false));
  assert.equal(await on.evaluate(() => done.tookOver && before.every((n) => n.isConnected)), true);
  assert.deepEqual(await wrong(on), ["email: That address already has an account."]);
  await email(on).fill("other");
  assert.deepEqual(await wrong(on), [], "the error goes when the text changes");
  await password(on).focus();
  assert.deepEqual(await wrong(on), ["email: An email address has an @ in it."]);

  // From another site.
  const evil = await listen((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(`<form method=post action="${box}/signup"><input name=email value=a@b.c><input name=password value=12345678><button>Win</button></form>`));
  await off.goto(evil.replace("127.0.0.1", "localhost"));
  await off.getByRole("button").click();
  await off.getByText("This form was sent from another site.").waitFor();
  const post = async (body, headers = {}) => (await fetch(`${box}/signup`, { method: "POST", body, redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin", ...headers } })).status;
  assert.equal(await post("email=a%40b.c&password=12345678"), 303);
  assert.equal(await post("email=a%40b.c&password=12345678", { "sec-fetch-site": "cross-site" }), 403);
  assert.equal(await post("email=%ff&password=12345678"), 400);
  assert.equal(await post(`email=${"a".repeat(20000)}`), 400);
  assert.equal(await post("a=1&".repeat(201)), 400);
  assert.deepEqual([errors, logs], [[], []]);
  console.log("ok: a form without JavaScript, taken over with its errors, and refused from another site");
} finally {
  dev?.kill();
  await browser?.close();
  for (const s of servers) { s.close(); s.closeAllConnections(); }
  rmSync(base, { recursive: true, force: true });
}
