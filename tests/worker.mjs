// A handler as a Cloudflare Worker: in workerd, which is what Cloudflare runs, if miniflare can be
// found, and always in Node behind the same `fetch`. Nothing is sent to Cloudflare. Run after
// scripts/build.sh. For workerd: npm install miniflare@4 somewhere, and MINIFLARE=that/folder.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { worker, forNode } from "../js/platelix-server.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("..", import.meta.url).pathname, at = (p) => readFile(root + p);
const settings = { SHOP: "https://shop.example", RATES: "https://rates.example", RATES_KEY: "k-123" };
const files = {
  "/start.js": ["text/javascript", await at("examples/worker/public/start.js")], "/style.css": ["text/css", await at("examples/worker/public/style.css")],
  "/platelix.js": ["text/javascript", await at("js/platelix.js")], "/app.wasm": ["application/wasm", await at("dist/signup.wasm")],
};
const file = (request) => { const f = files[new URL(request.url).pathname]; return f ? new Response(f[1], { headers: { "content-type": f[0] } }) : new Response("Not found", { status: 404 }); };

// The other servers, and what they were sent.
let sent = [], down = false;
const other = async (request) => {
  const url = new URL(request.url);
  sent.push({ url: request.url, method: request.method, headers: Object.fromEntries(request.headers), body: await request.text() });
  if (down) return new Response("no", { status: 503 });
  if (url.host === "rates.example") return Response.json({ eur: 1.1 });
  return new Response(`shop ${url.search}`, { status: 201, headers: { "x-shop": "yes" } });
};

const hosts = [];
{
  const real = globalThis.fetch, wasm = await WebAssembly.compile(await at("dist/worker.wasm"));
  const it = worker(wasm, { settings: Object.keys(settings) });
  globalThis.fetch = (url, init) => (/^https:\/\/(shop|rates)\.example/.test(url) ? other(new Request(url, init)) : real(url, init));
  const server = http.createServer(forNode((r) => it.fetch(r, { ...settings, SECRET: "never passed on", ASSETS: { fetch: async (q) => file(q) } })));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  hosts.push({ name: "Node", site: `http://127.0.0.1:${server.address().port}`, end: () => { server.close(); server.closeAllConnections(); } });
}
let Miniflare;
for (const from of [process.env.MINIFLARE && process.env.MINIFLARE + "/x.js", import.meta.url]) try { if (from && !Miniflare) ({ Miniflare } = createRequire(from)("miniflare")); } catch {}
if (Miniflare) {
  const text = async (p) => (await at(p)).toString();
  const mf = new Miniflare({
    port: 0,
    modules: [
      { type: "ESModule", path: "worker.mjs", contents: await text("examples/worker/worker.mjs") },
      { type: "ESModule", path: "platelix-server.js", contents: await text("js/platelix-server.js") },
      { type: "CompiledWasm", path: "worker.wasm", contents: await at("dist/worker.wasm") },
    ],
    modulesRoot: ".", compatibilityDate: "2026-06-01", bindings: settings,
    serviceBindings: { ASSETS: async (q) => file(q) },
    outboundService: other,
  });
  hosts.push({ name: "workerd", site: String(await mf.ready).replace(/\/$/, ""), end: () => mf.dispose() });
}

const browser = await chromium.launch();
try {
  for (const { name, site } of hosts) {
    sent = [];
    const get = (path, init) => fetch(site + path, { redirect: "manual", ...init });
    const form = (body, headers = {}) => get("/signup", { method: "POST", body: new URLSearchParams(body), headers: { origin: site, "sec-fetch-site": "same-origin", ...headers } });
    const good = { email: "a@example.com", password: "correct horse battery", terms: "on" };

    // --- pages, headers, files ---
    let r = await get("/");
    let html = await r.text();
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
    assert.match(html, /<form/);
    assert.equal((await get("/", { method: "HEAD" })).status, 200);
    r = await get("/style.css");
    assert.equal(r.headers.get("content-type"), "text/css");
    assert.equal(r.headers.get("cache-control"), "public, max-age=3600");
    assert.equal((await get("/nothing")).status, 404);
    r = await get("/old");
    assert.deepEqual([r.status, r.headers.get("location")], [301, "/"]);

    // --- forms ---
    r = await form(good);
    assert.deepEqual([r.status, r.headers.get("location")], [303, "/welcome"], await r.text());
    const one = r.headers.get("set-cookie"), two = (await form(good)).headers.get("set-cookie");
    assert.match(one, /^session=[0-9a-f]{64}; HttpOnly/);
    assert.notEqual(one, two);
    r = await form({ ...good, email: "taken@example.com" });
    html = await r.text();
    assert.equal(r.status, 422);
    assert.match(html, /already has an account/);
    assert.ok(!html.includes(good.password), "a password is never sent back");
    assert.equal((await form({ ...good, email: '"><script>1</script>' })).status, 422);
    assert.equal((await form(good, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await form({ email: "x".repeat(20_000) })).status, 403);
    assert.equal((await get("/signup", { method: "POST", body: "x".repeat(1_100_000) })).status, 413);

    // --- a part that comes later ---
    r = await get("/slow", { headers: { "accept-encoding": "identity" } });
    const parts = [], from = r.body.getReader(), t0 = Date.now();
    for (;;) { const { value, done } = await from.read(); if (done) break; parts.push([new TextDecoder().decode(value), Date.now() - t0]); }
    assert.match(parts[0][0], /First$/);
    assert.match(parts.at(-1)[0], /Last/);
    assert.ok(parts.at(-1)[1] - parts[0][1] > 200, "the first part did not wait");

    // --- other servers ---
    r = await get("/rates");
    assert.deepEqual([r.status, await r.json()], [200, { eur: 1.1 }]);
    assert.equal(sent.at(-1).headers.authorization, "Bearer k-123");
    down = true;
    assert.equal((await get("/rates")).status, 502);
    down = false;
    r = await get("/shop?q=a%20b", { method: "POST", body: "hello", headers: { cookie: "session=secret", authorization: "Basic x" } });
    assert.deepEqual([r.status, r.headers.get("x-shop"), await r.text()], [201, "yes", "shop ?q=a%20b"]);
    assert.deepEqual([sent.at(-1).method, sent.at(-1).body, sent.at(-1).headers.cookie, sent.at(-1).headers.authorization], ["POST", "hello", undefined, undefined]);

    // --- many at once, on one instance ---
    const all = await Promise.all(Array.from({ length: 300 }, (_, i) => get(`/shop?n=${i}`).then((q) => q.text())));
    all.forEach((t, i) => assert.equal(t, `shop ?n=${i}`));

    // --- in a browser, with and without JavaScript ---
    for (const javaScriptEnabled of [true, false]) {
      const page = await (await browser.newContext({ javaScriptEnabled })).newPage(), wrong = [];
      page.on("pageerror", (e) => wrong.push(e.message));
      page.on("console", (m) => { if (m.type() === "error" && !/422|favicon/.test(m.text() + m.location().url)) wrong.push(m.text()); });
      await page.goto(site);
      if (javaScriptEnabled) { let took; for (let i = 0; i < 100 && took === undefined; i++) { await page.waitForTimeout(50); took = await page.evaluate("window.app?.tookOver"); } assert.equal(took, true, wrong.join("\n")); }
      await page.locator("[name=email]").fill("b@example.com");
      await page.locator("[name=password]").fill("correct horse battery");
      const terms = page.locator("[name=terms]");
      if (await terms.count()) await terms.check();
      await page.locator("form button[type=submit], form button:not([type])").first().click();
      await page.locator("form").waitFor({ state: "detached" });
      assert.match(await page.getByRole("status").innerText(), /\S/);
      assert.deepEqual(wrong, []);
      await page.context().close();
    }
    console.log(`ok: ${name}: pages, forms, files, headers, later parts, other servers, a browser with and without JavaScript`);
  }
  if (!Miniflare) console.log("not run in workerd: miniflare is not installed");
} finally {
  await browser.close();
  for (const h of hosts) await h.end();
}
