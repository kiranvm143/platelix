// Apps that `platelix build` takes apart. First in Chromium: the same thousands of random events for
// a whole app and one in parts, whose second part is late, give the same frames, byte for byte.
// Then a project through `platelix build`: what the visitor sees while the second part is on its
// way, when it does not come, after a newer release, in a folder, and without a connection.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { calls, counting, shorter, split } from "../cli/parts.mjs";
import { apart } from "./apart.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const STEPS = Number(process.env.STEPS ?? 1500), SEED = Number(process.env.SEED ?? 1), tmp = mkdtempSync(join(tmpdir(), "platelix-parts-"));
const KINDS = { ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json" };

/** Serves `dir` below `base`. `late(path)` may answer a promise to wait for, or a status to give. */
async function host(dir, base = "") {
  const it = { dir, late: () => {}, asked: [] };
  const server = http.createServer(async (q, r) => {
    const path = decodeURIComponent(new URL(q.url, "http://x").pathname).slice(base.length);
    it.asked.push(path);
    const status = await it.late(path);
    if (status) return r.writeHead(status, { "content-type": "text/html" }).end("no");
    let file = join(it.dir, path);
    if (path.endsWith("/")) file = join(file, "index.html");
    if (!path.endsWith("/") && existsSync(join(file, "index.html"))) return r.writeHead(301, { location: `${base}${path}/` }).end();
    if (!existsSync(file) && !extname(path)) file = join(it.dir, "index.html");
    if (!existsSync(file)) return r.writeHead(404, { "content-type": "text/html" }).end("no");
    r.writeHead(200, { "content-type": KINDS[extname(file)] ?? "text/plain", "cache-control": "no-cache" }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return Object.assign(it, { server, url: `http://localhost:${server.address().port}${base}/`, close: () => { server.closeAllConnections(); server.close(); } });
}

// --- what is not known stays whole ---
{
  const bytes = readFileSync(new URL("../dist/todo.wasm", import.meta.url));
  assert.ok(WebAssembly.validate(shorter(bytes)) && WebAssembly.validate(counting(bytes)));
  // A module with an import, and one whose only function has an instruction for threads.
  const own = (code) => Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 4, 4, 1, 112, 0, 1, 5, 3, 1, 0, 1, 10, code.length + 4, 1, code.length + 2, 0, ...code, 11]);
  assert.ok(shorter(own([1])));
  for (const code of [[0xfe, 3, 0], [0xd2, 0], [0x12, 0], [0xfc, 8, 0, 0]]) assert.equal(shorter(own(code)), null);
  assert.equal(shorter(Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, 2, 7, 1, 1, 97, 1, 98, 0, 0])), null);
  assert.equal(shorter(bytes.subarray(0, 5000)), null);
  assert.ok(split(own([0xfe, 3, 0]), [], "x.wasm", "x").why);
  const both = split(bytes, [0, 1, 2], "app-rest.wasm", "x"), again = calls(both.first, "app-rest.0123456789.wasm");
  assert.equal(new TextDecoder().decode(WebAssembly.Module.customSections(new WebAssembly.Module(again), "platelix.rest")[0]), "app-rest.0123456789.wasm");
  console.log("ok: a module that holds something unknown stays whole");
}

const browser = await chromium.launch(), open = [];
try {
  // --- the same frames ---
  const walk = async ([steps, seed, first]) => {
    // Every frame on its way to the page, as one number that depends on all of them.
    let sum = 0, count = 0;
    const seen = [], make = WebAssembly.instantiateStreaming, Plain = WebAssembly.Instance;
    const watch = (exports) => ({ ...exports, platelix_frame(handle, at, room) {
      const n = exports.platelix_frame(handle, at, room) >>> 0;
      if (n && n <= room) { count++; for (const b of new Uint8Array(exports.memory.buffer, at >>> 0, n)) sum = (Math.imul(sum, 31) + b) | 0; }
      return n;
    } });
    WebAssembly.instantiateStreaming = async (...all) => { const { module, instance } = await make(...all); return { module, instance: { exports: watch(instance.exports) } }; };
    WebAssembly.Instance = function (...all) { return { exports: watch(new Plain(...all).exports) }; };
    // Nothing from outside, so that both do the same: no answers, no clock.
    const ask = window.fetch;
    window.fetch = (url, ...more) => /\.wasm$/.test(url.pathname ?? url) ? ask(url, ...more) : new Promise(() => {});
    window.setInterval = () => 0;
    // What the browser tells when it draws comes at once, and not between two events by chance.
    window.requestAnimationFrame = (f) => (queueMicrotask(() => f(0)), 1);
    window.ResizeObserver = class { constructor(f) { this.f = f; } observe() { queueMicrotask(this.f); } disconnect() {} };
    const hear = window.addEventListener;
    window.addEventListener = (type, ...more) => type === "scroll" || hear.call(window, type, ...more);
    const later = window.setTimeout;
    window.setTimeout = (f, ms, ...more) => ms > 100 ? 0 : later(f, ms, ...more);
    Date.now = () => 1.7e12;
    let errors = 0;
    addEventListener("error", () => { errors++; });
    window.confirm = () => false;
    const root = document.getElementById("app"), { mount } = await import("/platelix.js");
    await mount(root, "/app.wasm", window.given);
    let x = seed;
    const rand = (n) => { x = (x * 48271) % 2147483647; return x % n; };
    const words = ["", "a", "tea", "1", "12", "2026-01-05", "ann@example.org", "Müller", "0"];
    // The stress app reads its lists out of one field, and fails halfway if a part is missing.
    const some = (max) => Array.from({ length: max }, (_, i) => i + 1).filter(() => rand(2)).sort((a, b) => (a * 7) % 5 - (b * 7) % 5);
    const word = () => root.querySelector("#out") && rand(8) ? `${some(12)}|${some(8)}|${rand(2)}|${rand(1300)}` : words[rand(words.length)];
    const pick = () => { const all = [...root.querySelectorAll("button,input,select,textarea,a[data-platelix-link],summary,[role=tab],[role=option],[tabindex]")].filter((n) => !n.disabled); return all[rand(all.length || 1)]; };
    const act = (n) => {
      const kind = rand(6);
      if (kind === 0) for (const type of ["keydown", "keyup"]) n.dispatchEvent(new KeyboardEvent(type, { key: ["Enter", "Escape", "ArrowDown", "ArrowUp", "Tab", "a"][rand(6)], bubbles: true }));
      else if (n.localName === "select") { n.selectedIndex = rand(n.options.length); n.dispatchEvent(new Event("change", { bubbles: true })); }
      else if ("value" in n && n.localName !== "button" && !/checkbox|radio|file/.test(n.type)) { n.value = word(); for (const type of ["input", "change"]) n.dispatchEvent(new Event(type, { bubbles: true })); if (kind === 1) n.form?.requestSubmit(); }
      else n.click();
    };
    // Six in a row on the first page, before the second part is there. None may be lost.
    // Not in the office app: what its page tells by itself in between, such as the size of a list, comes
    // after all six when they waited, so the frames are the same but in another order.
    for (const n of Array.from({ length: first }, pick)) if (n) act(n);
    const early = count;
    await new Promise((ok) => later(ok, 1500));
    for (let i = 0; i < steps; i++) {
      const n = pick();
      if (n) act(n);
      for (let was = -1; was !== count;) { was = count; await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0); }); }
      if (i % 50 === 0) seen.push([i, sum, count, errors, location.pathname, root.textContent.length]);
    }
    return { seen, html: root.innerHTML, count, errors, early };
  };
  for (const [app, steps, first = 6] of [["stress", STEPS], ["todo", STEPS], ["kit", STEPS], ["tasks", STEPS], ["office", STEPS, 0]]) {
    await apart(app, join(tmp, app));
    const both = [];
    for (const form of ["whole", "parts"]) {
      const it = await host(join(tmp, app, form)), html = join(it.dir, "index.html");
      open.push(it);
      // The page's own start is left out, so that the test can stand in between.
      const page = await (await browser.newContext({ reducedMotion: "reduce", timezoneId: "UTC" })).newPage();
      writeFileSync(html, readFileSync(html, "utf8").replace(/await mount\([^,]*,[^,)]*(?:,\s*(\{[^]*?\}))?\s*\);\s*<\/script>/, (_, given) => `window.given = ${given ?? "undefined"};</script>`));
      it.late = (path) => path.includes("rest") && new Promise((ok) => setTimeout(ok, 700));
      await page.goto(it.url);
      both.push(await page.evaluate(walk, [steps, SEED, first]));
      if (form === "parts") assert.ok(it.asked.includes("/app-rest.wasm"));
      await page.context().close();
    }
    const [a, b] = both, at = a.seen.findIndex((x, i) => String(x) !== String(b.seen[i]));
    assert.equal(at, -1, `${app}: ${a.seen[at]} and in parts ${b.seen[at]}`);
    assert.equal(a.html, b.html, app);
    assert.ok(a.count > steps / 20, `${app}: only ${a.count} frames`);
    console.log(`ok: ${app}: ${steps} random events, ${a.count} frames, the same whole and in parts${first ? `, where ${a.early - b.early} of the first ones waited` : ""}`);
  }

  // --- a first page that nobody foresaw, such as one for other data ---
  {
    const to = join(tmp, "todo", "parts"), both = split(readFileSync(new URL("../dist/todo.wasm", import.meta.url)), [], "app-rest.wasm", "none");
    writeFileSync(join(to, "app.wasm"), both.first);
    writeFileSync(join(to, "app-rest.wasm"), both.rest);
    const it = await host(to), page = await browser.newPage();
    open.push(it);
    it.late = (path) => path.includes("rest") && new Promise((ok) => setTimeout(ok, 300));
    await page.goto(it.url);
    await page.evaluate(async () => { const { mount } = await import("/platelix.js"); await mount(document.getElementById("app"), "/app.wasm"); });
    await page.getByRole("textbox").fill("tea");
    await page.getByRole("textbox").press("Enter");
    await page.getByText("tea", { exact: true }).waitFor();
    await page.close();
    console.log("ok: a first page that needs more waits for the second part");
  }

  // --- a project ---
  const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url)), root = join(tmp, "kit"), dist = join(root, "dist");
  const run = (...args) => { const r = spawnSync(process.execPath, [cli, ...args], { cwd: args[0] === "new" ? tmp : root, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  rmSync(root, { recursive: true, force: true });
  run("new", "kit");
  rmSync(join(root, "app/kit_tests.blood"));
  const app = readFileSync(new URL("../examples/kit/kit.blood", import.meta.url), "utf8");
  const put = (code) => writeFileSync(join(root, "app/kit.blood"), code
    .replace("pub struct State {", "pub struct State {\n    pub at: platelix.Route")
    .replace("    State {\n", "    State {\n        at: cx.route(cx.start().address)\n")
    .replace("    v.main { v =>\n", `    v.main { v =>
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.link("/about") { v => v.text("About us") }
        v.when({ s, r => r.at(s.at, "/about").is_some() }) { v => v.h1 { v => v.text("Who we are") } }
`) + `
pub fn site(_content: str) -> platelix.Site {
    let site = platelix.Site.new("https://example.org")
    site.page("/", "")
    site.page("/about", "")
    site
}
`);
  put(app);
  const start = join(root, "public/start.js"), plain = readFileSync(start, "utf8");
  writeFileSync(start, plain.replace("await mount(", "window.app = await mount("));
  const says = [];
  const visit = async (it, path = "", options = {}) => {
    const page = await (await browser.newContext(options)).newPage();
    page.on("pageerror", (e) => says.push(e.message));
    page.on("console", (m) => { if (/error|warning/.test(m.type()) && !/404|50\d|ERR_/.test(m.text())) says.push(m.text()); });
    await page.goto(it.url + path);
    await page.waitForFunction(() => window.app);
    return page;
  };
  const rows = (page) => page.getByRole("row").count();
  /** Takes somebody out: the list and the message need the second part. */
  const take = (page) => page.getByRole("button", { name: "Remove Dev" }).click();
  const taken = (page) => page.getByRole("button", { name: "Remove Dev" }).waitFor({ state: "detached" });

  assert.match(run("build"), /The app comes in two parts/);
  const names = readdirSync(dist), rest = names.find((f) => /^app-rest\.[0-9a-f]{10}\.wasm$/.test(f));
  assert.ok(rest);
  assert.match(readFileSync(join(dist, "_headers"), "utf8"), new RegExp(`/${rest}\n +.*immutable`, "i"));
  let it = await host(dist);
  open.push(it);
  let let_go;
  const holds = () => { const gate = new Promise((ok) => { let_go = ok; }); it.late = (path) => path === `/${rest}` && gate.then(() => {}); };
  // The first page is there and works as far as it can; the rest waits and then happens in order.
  holds();
  let page = await visit(it);
  assert.equal(await page.evaluate(() => window.app.tookOver), true);
  assert.equal(await rows(page), 3);
  await take(page);
  await page.getByRole("link", { name: "About us" }).click();
  await page.waitForTimeout(100);
  assert.equal(await rows(page), 3, "it waits");
  let_go();
  await page.getByRole("heading", { name: "Who we are" }).waitFor();
  assert.equal(await rows(page), 2);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Who we are", "the cursor is at the new page");
  // Another page of the site as the first one, before the rest is there.
  holds();
  page = await visit(it, "about");
  assert.equal(await page.evaluate(() => window.app.tookOver), true);
  await page.getByRole("heading", { name: "Who we are" }).waitFor();
  let_go();
  assert.deepEqual(says.splice(0), []);
  console.log("ok: what is done before the second part is there happens when it comes");

  // --- it does not come ---
  let left = 2;
  it.late = (path) => path === `/${rest}` && left-- > 0 && 503;
  page = await visit(it);
  await take(page);
  await taken(page);
  assert.ok(says.splice(0).every((m) => /the rest of the app did not arrive/.test(m)));
  assert.equal(it.asked.filter((p) => p === `/${rest}`).length >= 3, true);
  console.log("ok: a second part that fails is asked for again");

  // --- a tab from before a newer release ---
  const old = join(tmp, "old");
  spawnSync("cp", ["-r", dist, old]);
  put(app.replace('v.text("Team")', 'v.text("Our team")'));
  run("build");
  it.late = (path) => { if (path === `/${rest}`) it.dir = dist; };
  it.dir = old;
  let asked = "";
  page = await (await browser.newContext()).newPage();
  page.on("dialog", (d) => { asked = d.message(); d.accept(); });
  await page.goto(it.url);
  await page.waitForFunction(() => window.app);
  await take(page);
  await page.getByRole("heading", { name: "Our team" }).waitFor();
  assert.match(asked, /Load it again\?/);
  it.late = () => {};
  await page.waitForFunction(() => window.app);
  await take(page);
  await taken(page);
  console.log("ok: an old tab whose second part is gone offers to load again");

  // --- in a folder, without a connection, and whole ---
  writeFileSync(start, `import { mount } from "/platelix.js";\nimport { offline } from "/offline.js";\nwindow.app = await mount(document.getElementById("app"), "/app.wasm", { offline });\n`);
  assert.match(run("build", "--base", "/my/shop"), /two parts/);
  const shop = await host(dist, "/my/shop");
  open.push(shop);
  page = await visit(shop);
  await page.evaluate(() => navigator.serviceWorker.ready);
  shop.close();
  await page.reload();
  await page.waitForFunction(() => window.app);
  await take(page);
  await taken(page);
  assert.ok(shop.asked.every((p) => !p.startsWith("/my")));
  says.splice(0);
  assert.doesNotMatch(run("build", "--whole"), /two parts/);
  assert.ok(!readdirSync(dist).some((f) => f.startsWith("app-rest")));
  run("build", "--plain-names");
  assert.ok(existsSync(join(dist, "app-rest.wasm")) && existsSync(join(dist, "app.wasm")));
  console.log("ok: in a folder, without a connection, and with --whole");
} finally { await browser.close(); for (const s of open) s.close(); rmSync(tmp, { recursive: true, force: true }); }
