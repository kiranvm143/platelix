// An app made with `platelix build` in real Chromium, on a connection that comes and goes: it opens
// without one, changes wait and go once each, and an update never mixes two versions.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const repo = fileURLToPath(new URL("..", import.meta.url)), cli = join(repo, "cli", "platelix.mjs");
const base = mkdtempSync(join(tmpdir(), "platelix-offline-")), root = join(base, "todos"), dist = join(root, "dist");
const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: args[0] === "new" ? base : root, encoding: "utf8", stdio: "pipe" });
run("new", "todos");
const app = join(root, "app", "todos.blood");
writeFileSync(app, readFileSync(join(repo, "examples/offline/offline.blood"), "utf8").replace("namespace offline", "namespace todos"));
for (const f of ["todos_tests.blood", "todos.css"]) rmSync(join(root, "app", f));
const start = join(root, "public", "start.js");
const text = (more = "") => `import { mount } from "/platelix.js";\nimport { offline } from "/offline.js";\nwindow.platelix = await mount(document.getElementById("app"), "/app.wasm", { offline });\n${more}`;
writeFileSync(start, text());
run("build", "--plain-names");

const made = readdirSync(dist);
for (const f of ["sw.js", "offline.js", "app.webmanifest"]) assert.ok(made.includes(f), f);
const manifest = JSON.parse(readFileSync(join(dist, "app.webmanifest"), "utf8"));
assert.deepEqual([manifest.name, manifest.display, manifest.start_url], ["todos", "standalone", "/"]);
const first = readFileSync(join(dist, "sw.js"), "utf8");
// Several times: what the first part holds once depended on chance and on how busy the machine was.
for (let i = 0; i < 4; i++) {
  run("build", "--plain-names");
  assert.equal(readFileSync(join(dist, "sw.js"), "utf8"), first, "the same files are the same version");
}

// --- a server ---
const KINDS = { js: "text/javascript", wasm: "application/wasm", css: "text/css", html: "text/html; charset=utf-8", webmanifest: "application/manifest+json" };
const POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'";
let todos = [{ id: 1, title: "Tea", done: false }], spoilt = {}, refuse = 0, mute = false, asks = [];
const seen = new Map(), heard = [];
const server = http.createServer(async (q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  if (path === "/auth/back") return r.writeHead(200, { "content-type": "text/plain" }).end("from the server");
  if (path === "/api/todos") { asks.push(path); return r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(todos)); }
  if (path.startsWith("/api/todos/")) {
    let body = "";
    for await (const d of q) body += d;
    const key = q.headers["idempotency-key"], id = Number(path.split("/").pop());
    heard.push({ key, does: `${q.method} ${body && JSON.parse(body).title}`, again: seen.has(key) });
    if (refuse) return r.writeHead(refuse).end();
    if (!seen.has(key)) {
      seen.set(key, 1);
      const rest = todos.filter((t) => t.id !== id), at = todos.findIndex((t) => t.id === id);
      if (q.method === "DELETE") todos = rest; else if (at < 0) todos.push(JSON.parse(body)); else todos[at] = JSON.parse(body);
    }
    // Done, but the answer is lost.
    if (mute) { mute = false; return q.socket.destroy(); }
    return r.writeHead(204).end();
  }
  const file = path === "/" || !/\.\w+$/.test(path) ? "/index.html" : path;
  try {
    const bytes = spoilt[file] ?? readFileSync(join(dist, file));
    r.writeHead(200, { "content-type": KINDS[file.split(".").pop()], "content-security-policy": POLICY, "cache-control": "max-age=600" }).end(bytes);
  } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const { port } = server.address(), site = `http://localhost:${port}`;
// Stopping the server is the honest way to be offline: the browser itself cannot know at first.
const sockets = new Set();
server.on("connection", (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); });
const down = async () => { const closed = new Promise((ok) => server.close(ok)); for (const s of sockets) s.destroy(); await closed; };
const back = () => new Promise((ok) => server.listen(port, "127.0.0.1", ok));

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage(), errors = [];
  const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (/content security|Platelix/i.test(m.text())) errors.push(m.text()); }); };
  watch(page);
  const until = async (what, test) => {
    for (const end = Date.now() + 20000; Date.now() < end;) { if (await test()) return; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.fail(`${what} did not happen. Status: ${await page.getByRole("status").first().textContent()}`);
  };
  const says = (t, p = page) => until(t, async () => (await p.locator("main > [role=status]").textContent()) === t);
  const list = (p = page) => p.locator("main li label").allTextContents().then((all) => all.map((t) => t.trim()));
  const tick = (name, p = page) => p.getByRole("checkbox", { name });
  const add = async (title, p = page) => { await p.getByLabel("New task").fill(title); await p.getByRole("button", { name: "Add" }).click(); };
  const ready = (p) => p.evaluate(() => navigator.serviceWorker.ready.then((r) => new Promise((ok) => { (function look() { if (r.active?.state === "activated") ok(); else setTimeout(look, 10); })(); })));

  // --- it opens without a connection, at any of its addresses ---
  await page.goto(site);
  await says("Saved");
  await ready(page);
  await down();
  await page.reload();
  await until("the list", async () => (await list()).join() === "Tea");
  await says("No connection.");
  await page.goto(`${site}/some/page?x=1`);
  await until("the list", async () => (await list()).length === 1);

  // --- changes wait, also while the page is closed, and are sent once each and in order ---
  await tick("Tea").check();
  await add("Milk");
  await add("Bread");
  await says("No connection. 3 changes wait.");
  await page.reload();
  await until("the changes", async () => (await list()).join() === "Tea,Milk,Bread");
  assert.equal(await tick("Tea").isChecked(), true);
  await says("No connection. 3 changes wait.");
  await add("Rice");
  mute = true;
  await back();
  await says("Saved");
  assert.deepEqual(todos.map((t) => `${t.title} ${t.done}`), ["Tea true", "Milk false", "Bread false", "Rice false"]);
  assert.deepEqual(heard.map((h) => h.does), ["PUT Tea", "PUT Tea", "PUT Milk", "PUT Bread", "PUT Rice"]);
  assert.deepEqual(heard.map((h) => h.again), [false, true, false, false, false], "the one whose answer was lost has the same key");
  assert.deepEqual(await list(), ["Tea", "Milk", "Bread", "Rice"]);
  await until("nothing left over", () => page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("platelix-out"))));
  console.log("ok: opens without a connection, and changes go once and in order when it is back");

  // --- a refusal, a sign-in, and another tab ---
  refuse = 409;
  await tick("Milk").click();
  await page.getByText("The server refused that change.").waitFor();
  assert.equal(await tick("Milk").isChecked(), false);
  refuse = 401;
  await tick("Milk").check();
  await says("Sign in again to save. 1 change waits.");
  assert.equal(await tick("Milk").isChecked(), true);
  const other = await context.newPage();
  watch(other);
  await other.goto(site);
  await until("the change in the other tab", () => tick("Milk", other).isChecked());
  const before = heard.length;
  refuse = 0;
  await says("Saved");
  await says("Saved", other);
  assert.equal(heard.slice(before).filter((h) => !h.again && seen.has(h.key)).length >= 1, true);
  assert.equal(new Set(heard.filter((h) => h.does === "PUT Milk").slice(-1).map((h) => h.key)).size, 1);
  assert.equal(todos.find((t) => t.title === "Milk").done, true);
  await add("Salt", other);
  await until("what the other tab added", async () => (await list()).includes("Salt"));
  await other.close();
  await says("Saved");

  // --- clearing ---
  await down();
  await add("Secret");
  await says("No connection. 1 change waits.");
  assert.equal(await page.evaluate(() => /authorization/i.test(JSON.stringify({ ...localStorage }))), false);
  await page.getByRole("button", { name: "Clear this browser" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await until("an empty storage", () => page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("platelix-"))));
  await page.reload();
  await page.getByText("there is no copy of it here").waitFor();
  assert.deepEqual(await list(), []);
  await back();
  await until("the list again", async () => (await list()).length === 5);
  console.log("ok: refusals, a lost sign-in, two tabs, and clearing");

  // --- an update ---
  const old = readFileSync(join(dist, "app.wasm"));
  writeFileSync(app, readFileSync(app, "utf8").replace('v.h1 { v => v.text("To do") }', 'v.h1 { v => v.text("To do, second") }'));
  writeFileSync(start, text("window.second = true;\n"));
  run("build", "--plain-names");
  const update = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 1, () => 0));
  const state = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return `${!!r.installing} ${!!r.waiting} ${(await caches.keys()).length}`; });
  // Half of it is on the server so far.
  spoilt = { "/app.wasm": old };
  await update();
  await until("that version to be refused", async () => (await state()) === "false false 1");
  await page.reload();
  await page.getByRole("heading", { name: "To do", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.second), undefined, "all of the old one");
  spoilt = {};
  await update();
  await page.getByText("A new version is ready.").waitFor();
  assert.equal(await page.evaluate(() => fetch("/start.js").then((r) => r.text()).then((t) => t.includes("second"))), false, "an open page keeps its version");
  // With another tab open the old one stays for both.
  const third = await context.newPage();
  await third.goto(site);
  await third.getByRole("heading", { name: "To do", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "To do", exact: true }).waitFor();
  await third.close();
  // On a busy machine the closed tab counts a moment longer. Each load must show one whole version.
  await until("the new version", async () => {
    await page.reload();
    await page.getByRole("heading", { name: /^To do/ }).waitFor();
    return page.getByRole("heading", { name: "To do, second" }).count();
  });
  await until("the app", () => page.evaluate(() => window.second));
  await until("only the new version", async () => (await state()) === "false false 1");
  await down();
  await page.reload();
  await page.getByRole("heading", { name: "To do, second" }).waitFor();
  await back();

  // --- what is the server's own ---
  await page.evaluate(() => fetch("/api/todos").then((r) => r.json()));
  assert.equal(await page.evaluate(() => caches.keys().then((all) => Promise.all(all.map((n) => caches.open(n).then((c) => c.keys())))).then((all) => all.flat().some((r) => r.url.includes("/api/")))), false, "answers are not among the kept files");
  assert.match((await (await page.goto(`${site}/auth/back`)).text()), /To do|app/, "the app's page, until index.html names the path");
  const index = join(root, "public", "index.html");
  writeFileSync(index, readFileSync(index, "utf8").replace("</title>", `</title>\n  <meta name="platelix-server" content="/auth/">`));
  mkdirSync(join(root, "public", "about"));
  writeFileSync(join(root, "public", "about", "index.html"), "<!doctype html><title>About</title><p>About, as a page of its own");
  run("build", "--plain-names");
  await page.goto(site);
  await update();
  await page.getByText("A new version is ready.").waitFor();
  await page.reload();
  // Both versions have this heading, and in Safari's engine the old one shows for a moment.
  await until("the third version", () => state().then((s) => s === "false false 1", () => false));
  await page.getByRole("heading", { name: "To do, second" }).waitFor();
  assert.equal(await (await page.goto(`${site}/auth/back`)).text(), "from the server");
  await down();
  for (const path of ["/about", "/about/"]) assert.match(await (await page.goto(site + path)).text(), /a page of its own/, "a page made by the build is itself, offline too");
  await back();
  assert.deepEqual(errors, []);
  console.log("ok: an update is whole or not at all, and waits for a page that is loaded again");

  // --- dev ---
  const { dev } = await import("../cli/dev.mjs");
  const running = await dev(root, 0, () => {});
  const plain = await (await browser.newContext()).newPage();
  await plain.goto(`http://localhost:${running.port}`);
  await until("the app in dev", () => plain.getByText("To do, second").count());
  assert.equal(await plain.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => all.length)), 0, "dev keeps no files");
  // One that a build left on this address goes.
  await plain.evaluate(() => navigator.serviceWorker.register("/sw.js"));
  await until("its removal", () => plain.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => !all.length)).catch(() => false));
  running.close();
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  rmSync(base, { recursive: true, force: true });
}
