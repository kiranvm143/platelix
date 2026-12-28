// Known ways of turning text into running script, tried in every place an app can put text: built
// by the browser, printed by a server, written by a build, and sent back in a form. The pages run under a policy that would
// report any inline script, and again with no policy, where a script that ran would be seen.
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { siteFiles } from "../cli/site.mjs";
import { serve } from "../examples/live_server/serve.mjs";
import { store } from "../examples/tasks_server/dev.mjs";
import { forNode, worker } from "../js/platelix-server.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const ATTACKS = [
  `<script>top.hacked=1</script>`, `<img src=x onerror="top.hacked=1">`, `"><svg onload="top.hacked=1">`, `' onmouseover='top.hacked=1' x='`,
  `</textarea><script>top.hacked=1</script>`, `</style><script>top.hacked=1</script>`, `</script><script>top.hacked=1</script>`, `<!--<script>`,
  `]]><script>top.hacked=1</script>`, `\u0000<script>top.hacked=1</script>`, `javascript:top.hacked=1`, `JaVaScRiPt:top.hacked=1`, ` \u0001javascript:top.hacked=1`,
  `java\nscript:top.hacked=1`, `java\tscript:top.hacked=1`, `javascript&colon;top.hacked=1`, `vbscript:top.hacked=1`,
  `data:text/html,<script>top.hacked=1</script>`, `data:text/html;base64,PHNjcmlwdD50b3AuaGFja2VkPTE8L3NjcmlwdD4=`,
  `data:application/xhtml+xml,<html xmlns="http://www.w3.org/1999/xhtml"><script>top.hacked=1</script></html>`,
  `data:text/xml,<x:script xmlns:x="http://www.w3.org/1999/xhtml">top.hacked=1</x:script>`,
  `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><script>top.hacked=1</script></svg>`, `x;javascript:top.hacked=1`,
  `&lt;script&gt;top.hacked=1&lt;/script&gt;`, `\u2028<b>`, `"&quot;'&amp;\\u003c`,
  // For the places that take HTML.
  `<a href="javascript:top.hacked=1">x</a>`, `<a href="java&#10;script:top.hacked=1">x</a>`, `<a href="&#x6a;avascript&colon;top.hacked=1">x</a>`, `<p title="a>b" onclick=top.hacked=1>x</p>`,
  `<img/src=x/onerror=top.hacked=1>`, `<a href='x' / onclick="top.hacked=1" href="javascript:top.hacked=1">x</a>`, `<svg><a><animate attributeName=href values=javascript:top.hacked=1 /><text>x</text></a></svg>`,
  `<svg><script href="data:text/javascript,top.hacked=1"></script></svg>`, `<svg><use href="data:image/svg+xml,<svg id=x xmlns='http://www.w3.org/2000/svg'><script>top.hacked=1</script></svg>#x"></use></svg>`,
  `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=top.hacked=1&gt;">`, `<noscript><p title="</noscript><img src=x onerror=top.hacked=1>">`,
  `<form action="javascript:top.hacked=1"><button>x</button></form>`, `<iframe srcdoc="<script>top.hacked=1</script>"></iframe>`, `<iframe src="javascript:top.hacked=1"></iframe>`,
  `<template><img src=x onerror=top.hacked=1></template>`, `<meta http-equiv=refresh content="0;url=javascript:top.hacked=1">`, `<base href="https://example.com/">`,
  `<title><p title="</title><img src=x onerror=top.hacked=1>">`, `<xmp><p title="</xmp><img src=x onerror=top.hacked=1>">`, `<p id=x <img src=x onerror=top.hacked=1>`, `<b <script>top.hacked=1</script>`,
  `<a href="//example.com/" ping="javascript:top.hacked=1">x</a>`, `<style>@import "javascript:top.hacked=1";</style>`, `<object data="data:text/html,<script>top.hacked=1</script>"></object>`,
];
const file = join(mkdtempSync(join(tmpdir(), "platelix-")), "attack.json");
const plain = `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title></head><body><div id="app"></div><script type="module" src="/start.js"></script></body></html>`;
const server = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname === "/platelix.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(at("js/platelix.js")));
  if (u.pathname === "/platelix-browser.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(at("js/platelix-browser.js")));
  if (u.pathname === "/start.js" || u.pathname === "/form.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(`import { mount } from "/platelix.js"; window.app = await mount(document.getElementById("app"), "${u.pathname === "/form.js" ? "/signup.wasm" : "/hostile.wasm"}");`);
  if (/^\/(hostile|signup)\.wasm$/.test(u.pathname)) return r.writeHead(200, { "content-type": "application/wasm" }).end(readFileSync(at(`dist${u.pathname}`)));
  if (u.pathname !== "/page") return r.writeHead(404).end();
  const text = ATTACKS[u.searchParams.get("n")] ?? "";
  writeFileSync(file, JSON.stringify(text));
  const head = { "content-type": "text/html; charset=utf-8" };
  if (u.searchParams.has("policy")) head["content-security-policy"] = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'unsafe-inline'";
  if (u.searchParams.has("build")) {
    const site = JSON.parse(execFileSync(at("dist/hostile_server"), [file, "build"], { encoding: "utf8" }));
    // A build refuses an island on a page that runs as a whole. Here its HTML is what matters.
    for (const page of site.pages) page.islands = false;
    return r.writeHead(200, head).end(siteFiles(site, plain).files.get("index.html"));
  }
  if (u.searchParams.has("form")) {
    // The password is too short, so the page comes back with what was typed.
    writeFileSync(file, new URLSearchParams({ email: text, password: "x" }).toString());
    const [status, , ...page] = execFileSync(at("dist/signup_server"), ["/signup", "same-origin", "", "", file], { encoding: "utf8" }).split("\n");
    assert.equal(status, "422");
    return r.writeHead(200, head).end(`<!doctype html><meta charset=utf-8><title>t</title>${page.join("\n")}<script type="module" src="/form.js"></script>`);
  }
  const html = u.searchParams.has("server") ? execFileSync(at("dist/hostile_server"), [file], { encoding: "utf8" })
    : `<div id="app"></div><script type="application/json" id="platelix-data">${JSON.stringify(text).replaceAll("<", "\\u003c")}</script>`;
  r.writeHead(200, head).end(`<!doctype html><meta charset=utf-8><title>t</title>${html}<script type="module" src="/start.js"></script>`);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const failed = [];
let tried = 0;
try {
  const page = await browser.newPage();
  page.on("dialog", (d) => d.dismiss());
  for (const policy of ["", "&policy"]) for (const from of ["", "&server", "&build", "&form"]) for (let n = 0; n < ATTACKS.length; n++) {
    tried++;
    const errors = [], blocked = [];
    const onError = (e) => errors.push(e.message), onLog = (m) => { if (/refused to (execute|run)|inline (script|event)/i.test(m.text())) blocked.push(m.text()); };
    page.on("pageerror", onError); page.on("console", onLog);
    const fail = (why) => failed.push(`${why} [${from || "browser"}${policy}] ${JSON.stringify(ATTACKS[n])}`);
    await page.goto(`${base}/page?n=${n}${from}${policy}`);
    try { await page.waitForFunction("window.app", null, { timeout: 5000 }); } catch { fail("did not start"); }
    if (page.url().includes("/page?")) {
      // Change it once more, so that updates are tried as well as first builds.
      const seen = await page.evaluate(async (text) => {
        const box = document.querySelector("#in");
        await import("/platelix-browser.js");
        // Sending a form to this site is no attack either.
        addEventListener("submit", (e) => { if (/^http/.test(e.target.action)) e.preventDefault(); });
        if (box) { box.value = "calm"; box.dispatchEvent(new Event("input", { bubbles: true })); }
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        if (box) { setter.call(box, text); box.dispatchEvent(new Event("input", { bubbles: true })); }
        // Following an ordinary link is no attack; anything else is left to run if it can.
        addEventListener("click", (e) => {
          const raw = e.target.getAttribute("href") ?? e.target.getAttribute("xlink:href") ?? "";
          let kind = "http:";
          try { kind = new URL(raw, location.href).protocol; } catch {}
          if (/^http/.test(kind)) e.preventDefault();
        });
        for (const a of document.querySelectorAll("#app a, #app button")) {
          a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        }
        await new Promise((ok) => setTimeout(ok, 30));
        const bad = [];
        for (const e of document.querySelectorAll("#app *")) {
          if (e.localName === "script") bad.push("script element");
          for (const at of e.attributes) {
            if (/^on/i.test(at.name) || at.name === "srcdoc") bad.push(at.name);
            if (/^\s*(javascript|vbscript):/i.test(at.value.replace(/[\u0000-\u0020]/g, "")) && !["class", "title", "value", "lang", "data-lang", "data-with", "data-text"].includes(at.name)) bad.push(`${e.localName} ${at.name}`);
          }
        }
        return { hacked: window.hacked, bad, count: document.querySelectorAll("#app *").length };
      }, ATTACKS[n]).catch(() => ({ moved: true, bad: [] }));
      if (seen.hacked) fail("script ran");
      if (seen.moved) fail("page navigated away");
      if (seen.bad.length) fail(`left in place: ${[...new Set(seen.bad)].join(", ")}`);
    } else fail("page navigated away");
    if (blocked.length) fail("only the browser's policy stopped it");
    if (errors.length) fail(`error: ${errors[0]}`);
    page.off("pageerror", onError); page.off("console", onLog);
  }

  // --- an app on the server, and a page from a Worker: every attack at once ---
  const files = { "/start.js": "examples/worker/public/start.js", "/style.css": "examples/worker/public/style.css", "/platelix.js": "js/platelix.js", "/app.wasm": "dist/signup.wasm" };
  const TYPES = { js: "text/javascript", css: "text/css", wasm: "application/wasm" };
  for (const policy of [true, false]) {
    const guest = serve(), it = worker(new WebAssembly.Module(readFileSync(at("dist/worker.wasm"))), {
      files: (q) => { const f = files[new URL(q.url).pathname]; return f && new Response(readFileSync(at(f)), { headers: { "content-type": TYPES[f.split(".").pop()] } }); },
    });
    const work = http.createServer(forNode((q) => it.fetch(q, {}))), sites = [];
    for (const s of [guest.server, work]) {
      if (!policy) s.prependListener("request", (_, r) => { const head = r.writeHead; r.writeHead = (status, all) => head.call(r, status, all?.map((v, i) => (all[i - 1] === "content-security-policy" ? "" : v))); });
      await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
      sites.push(`http://127.0.0.1:${s.address().port}`);
    }
    const context = await browser.newContext(), page = await context.newPage(), wrong = [];
    page.on("pageerror", (e) => wrong.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/favicon|422/.test(m.text() + m.location().url)) wrong.push(m.text()); });
    const look = async (where) => {
      tried++;
      const seen = await page.evaluate(() => ({ hacked: window.hacked, bad: document.querySelectorAll("#app script, #app img, #app svg, #app iframe, [onload], [onerror], [onmouseover]").length }));
      if (seen.hacked || seen.bad || wrong.length) failed.push(`${where}, policy ${policy}: ${JSON.stringify(seen)} ${wrong[0] ?? ""}`);
      wrong.length = 0;
    };
    const ready = async () => { for (let i = 0; i < 200; i++) { if (await page.evaluate("window.app?.tookOver") !== undefined) return; await page.waitForTimeout(25); } throw new Error("the page did not start"); };
    // In the first HTML, then in what arrives over the open connection.
    ATTACKS.forEach((text, i) => guest.book.push({ id: 100 + i, name: text, text }));
    await page.goto(`${sites[0]}/?q=${encodeURIComponent(ATTACKS[0])}`);
    await ready();
    await look("guest book, first page");
    ATTACKS.forEach((text, i) => guest.guests.tell("entry", JSON.stringify({ id: 1000 + i, name: text, text })));
    await page.waitForFunction((n) => document.querySelectorAll("li").length > n, 2 * ATTACKS.length).catch(() => page.waitForTimeout(500));
    assert.ok(await page.locator("li").count() > 2 * ATTACKS.length, "every message arrived");
    await look("guest book, told");
    // Sent back by the Worker in the field it came from, and in the page's data.
    for (const text of ATTACKS) {
      await page.goto(`${sites[1]}/?q=${encodeURIComponent(text)}`);
      await page.evaluate((email) => {
        const f = document.createElement("form");
        Object.assign(f, { method: "post", action: "/signup" });
        for (const [name, value] of Object.entries({ email, password: "short" })) f.append(Object.assign(document.createElement("textarea"), { name, value }));
        document.body.append(f);
        return void setTimeout(() => f.submit());
      }, text);
      await page.waitForURL("**/signup");
      await ready();
      await look(`worker, ${JSON.stringify(text)}`);
    }
    await context.close();
    guest.guests.close();
    for (const s of [guest.server, work]) { s.close(); s.closeAllConnections(); }
  }
} finally { await browser.close(); server.close(); }
if (failed.length) { console.log(failed.join("\n")); console.log(`${failed.length} problems in ${tried} pages`); process.exit(1); }
console.log(`ok: ${ATTACKS.length} attacks in every place, ${tried} pages, nothing ran`);

// --- server functions: requests that no page of the site would send ---
{
  const STORE = store(), lines = [];
  const it = worker(new WebAssembly.Module(readFileSync(at("dist/tasks_server.wasm"))), { services: ["STORE"], files: () => new Response("a file"), log: (m) => lines.push(m) });
  STORE.rows.push({ id: 3, owner: "bob", title: "Secret of bob", done: false });
  const call = async (path, { method = "POST", body, headers = {}, env = { STORE } } = {}) => {
    const r = await it.fetch(new Request(`https://a.example${path}`, { method, body, headers: { host: "a.example", "sec-fetch-site": "same-origin", ...headers } }), env);
    return { status: r.status, text: await r.text(), headers: r.headers };
  };
  const json = (given) => ({ body: JSON.stringify(given) });
  const login = async (name, password) => (await call("/_fn/sign_in", json({ name, password }))).headers.get("set-cookie").split(";")[0];
  const cookie = await login("ann", "tea"), before = JSON.stringify(STORE.rows);
  let n = 0;
  const no = async (what, want, path, o = {}) => {
    n++;
    const r = await call(path, { ...o, headers: { cookie, ...o.headers } });
    assert.equal(r.status, want, `${what}: ${r.status} ${r.text}`);
    assert.doesNotMatch(r.text, /bob|store|blood|wasm|json|stack|decode/i, what);
    assert.equal(r.headers.get("access-control-allow-origin"), null);
    assert.equal(JSON.stringify(STORE.rows), before, `${what} changed something`);
    return r;
  };
  const good = json({ title: "Forged" });
  // Forged by another site, with the visitor's cookie.
  for (const from of ["cross-site", "same-site", "none", "Same-Origin", "same-origin, cross-site"]) await no(`from ${from}`, 403, "/_fn/add", { ...good, headers: { "sec-fetch-site": from, origin: "https://a.example" } });
  for (const origin of ["", "null", "https://evil.example", "https://a.example.evil.example", "https://a.example:444"]) await no(`from "${origin}"`, 403, "/_fn/add", { ...good, headers: { "sec-fetch-site": "", origin } });
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) await no(`a form as ${type}`, 403, "/_fn/add", { ...good, headers: { "sec-fetch-site": "cross-site", "content-type": type } });
  await no("the plain form", 403, "/add", { body: "title=Forged", headers: { "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" } });
  await no("a read from elsewhere", 403, "/_fn/mine", { method: "GET", headers: { "sec-fetch-site": "cross-site" } });
  // A change by GET, as an image could ask for.
  await no("a change by GET", 404, `/_fn/add?q=${encodeURIComponent(good.body)}`, { method: "GET" });
  for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) await no(`by ${method}`, 404, "/_fn/add", { method });
  // Not offered.
  for (const name of ["", "drop", "calls", "who", "kept", "Add", "add/", "add%00", "%61dd", "__proto__", "constructor"]) await no(`"${name}"`, 404, `/_fn/${name}`, good);
  // Wrong types, and what is not JSON.
  for (const body of ["", "null", "[]", "{}", "{", `{"title":1}`, `{"title":null}`, `{"title":["x"]}`, `{"title":{"a":1}}`, `{"title":"x"}{"title":"y"}`, `{"title":"\\ud800"}x`, "\u0000", "[".repeat(9000)]) await no(`the body ${body.slice(0, 30)}`, 400, "/_fn/add", { body });
  await no("not UTF-8", 400, "/_fn/add", { body: new Uint8Array([0xff, 0xfe, 0x7b]) });
  for (const id of ["-1", "1.5", `"1"`, "1e400", "99999999999999999999"]) await no(`the id ${id}`, 400, "/_fn/mark", { body: `{"id":${id},"done":true}` });
  // Too large, for the function and for the server.
  await no("20 KB", 413, "/_fn/add", json({ title: "x".repeat(20_000) }));
  await no("2 MB", 413, "/_fn/add", json({ title: "x".repeat(2_000_000) }));
  await no("a long address", 413, `/_fn/mine?q=${"x".repeat(20_000)}`, { method: "GET" });
  // Another person's data, by any way of saying who one is.
  const theirs = await no("a task of bob", 422, "/_fn/mark", json({ id: 3, done: true })), none = await no("no such task", 422, "/_fn/mark", json({ id: 999, done: true }));
  assert.equal(theirs.text, none.text, "nobody learns that it exists");
  await no("an owner that is sent along", 422, "/_fn/mark", json({ id: 3, done: true, owner: "ann", who: "bob", name: "bob" }));
  const mine = await no("a name in the address", 200, "/_fn/mine?who=bob&q=%7B%22name%22%3A%22bob%22%7D", { method: "GET", headers: { "x-who": "bob", authorization: "bob" } });
  assert.match(mine.text, /^\{"name":"ann","tasks":\[\{"id":1,[^{}]*\}\]\}$/);
  assert.equal(mine.headers.get("cache-control"), "private, no-store");
  // Nobody, and a cookie that tries to be an address or a step.
  for (const c of ["", "session=", "session=x", "session=../tasks/3", "session=rows bob", "session=who", "session=a%2Fb", "Session=" + cookie.slice(8)]) await no(`the cookie "${c}"`, 422, "/_fn/mine", { method: "GET", headers: { cookie: c } });
  // The database is gone.
  lines.length = 0;
  const broken = await no("no database", 500, "/_fn/add", { ...good, env: { STORE: { fetch() { throw new Error("password for 10.0.0.7 refused"); } } } });
  assert.equal(broken.text, "{}");
  assert.equal((await call("/_fn/mine", { method: "GET", env: {}, headers: { cookie } })).text, "{}");
  console.log(`ok: ${n} requests that no page would send, none did anything`);
}
