// The teas example in a browser: data that is fetched just before the click, a header for one
// request, and light or dark before the page is first drawn, also under the policy that a build writes.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { THEME } from "../cli/site.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const types = { ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".html": "text/html" };
let asked = [], slow = 0, version = 1, bad = 0;
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://x"), id = /^\/api\/teas\/(\d+)$/.exec(pathname)?.[1];
  if (id) {
    asked.push([req.method, id, req.headers["if-match"]]);
    if (req.method === "POST") {
      const ok = req.headers["if-match"] === `v${version}`;
      if (ok) version++;
      return res.writeHead(ok ? 204 : 412).end();
    }
    if (bad-- > 0) return res.writeHead(500).end();
    await new Promise((ok) => setTimeout(ok, slow));
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: Number(id), name: `Tea number ${id}`, left: 10 - version, version: `v${version}` }));
  }
  const path = extname(pathname) ? pathname : "/examples/teas/index.html";
  try { res.writeHead(200, { "content-type": types[extname(path)] }).end(await readFile(new URL(`..${path}`, import.meta.url))); } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const at = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), tmp = mkdtempSync(join(tmpdir(), "platelix-early-"));
const errors = [], open = async (address, options = {}, script) => {
  const page = await browser.newPage(options);
  page.on("pageerror", (e) => errors.push(e.message)); if (process.env.SAY) page.on("console", (m) => console.log(m.text(), m.location().url));
  if (script) await page.addInitScript(script);
  await page.goto(at + address);
  await page.getByRole("heading", { level: 1 }).waitFor();
  asked = [];
  return page;
};
const link = (page, id) => page.getByRole("link", { name: `Tea ${id}`, exact: true });
const until = async (test, what) => { for (let i = 0; !test(); i++) { assert.ok(i < 100, what); await new Promise((ok) => setTimeout(ok, 20)); } };
const gets = () => asked.filter(([m]) => m === "GET").map(([, id]) => id).join(" ");
try {
  // --- before the click ---
  let page = await open("/");
  await link(page, 1).hover();
  await until(() => gets() === "1", "resting on a link asks");
  await page.waitForTimeout(100);
  // The heading as it is first drawn on the new page.
  const drawn = await page.evaluate(() => new Promise((ok) => {
    document.querySelector('a[href="/tea/1"]').click();
    requestAnimationFrame(() => requestAnimationFrame(() => ok(document.querySelector("h1").textContent)));
  }));
  assert.equal(drawn, "Tea number 1", "it is there at once");
  assert.equal(gets(), "1", "and was asked for once");

  slow = 400;
  await link(page, 2).hover();
  await until(() => gets() === "1 2", "the second too");
  await link(page, 2).click();
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "Loading");
  await page.getByText("Tea number 2").waitFor();
  assert.equal(gets(), "1 2", "one that was still on its way is not asked for again");
  slow = 0;
  await link(page, 1).hover();
  await page.waitForTimeout(200);
  assert.equal(gets(), "1 2", "what is here is not fetched");

  // Passing over is not resting.
  await page.mouse.move(0, 600);
  await page.evaluate(() => { const n = document.querySelector('a[href="/tea/3"]'); n.dispatchEvent(new PointerEvent("pointerenter")); n.dispatchEvent(new PointerEvent("pointerleave")); });
  await page.waitForTimeout(150);
  assert.equal(gets(), "1 2");
  // The keyboard.
  await link(page, 3).focus();
  await until(() => gets() === "1 2 3", "the cursor asks");
  await page.keyboard.press("Enter");
  await page.getByText("Tea number 3").waitFor();
  assert.equal(gets(), "1 2 3");
  // Too old to use.
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + (window.later ?? 0); });
  await link(page, 4).hover();
  await until(() => gets() === "1 2 3 4", "the fourth");
  await page.evaluate(() => { window.later = 31000; });
  await page.evaluate(() => document.querySelector('a[href="/tea/4"]').click());
  await page.getByText("Tea number 4").waitFor();
  assert.equal(gets(), "1 2 3 4 4", "after half a minute it is asked for again");
  // One that failed on the way is asked for by the page as if nothing had been.
  await page.route("**/api/teas/5", (r) => r.abort());
  await link(page, 5).hover();
  await page.waitForTimeout(200);
  await page.unroute("**/api/teas/5");
  await link(page, 5).click();
  await page.getByText("Tea number 5").waitFor();
  assert.equal(gets(), "1 2 3 4 4 5");
  await page.close();

  page = await open("/", { hasTouch: true, isMobile: true });
  await link(page, 1).tap();
  await page.getByText("Tea number 1").waitFor();
  assert.equal(gets(), "1", "a finger: once");
  await page.close();
  page = await open("/", {}, () => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  await link(page, 1).hover();
  await page.waitForTimeout(250);
  assert.equal(gets(), "", "nothing for someone who saves data");
  await page.close();
  // While the second part of an app is on its way, the app is not asked: that would hold up everything.
  page = await open("/");
  const order = await page.evaluate(async () => {
    const { open } = await import("/js/platelix-browser.js"), n = document.createElement("a"), said = [];
    let come;
    const it = open({ at: () => n, root: n, send: () => said.push("app"), whole: () => { said.push("hurry"); return new Promise((ok) => { come = ok; }); } });
    it.listen(n, 1, 0, 0, "+soon");
    n.dispatchEvent(new PointerEvent("pointerdown"));
    await new Promise((ok) => setTimeout(ok, 50));
    said.push("rest");
    come();
    await new Promise((ok) => setTimeout(ok, 10));
    return said.join(" ");
  });
  assert.equal(order, "hurry rest app");
  await page.close();
  console.log("ok: what a page needs is on its way before the click, once, and not for someone who saves data");

  // --- a header for one request; a change ends what was fetched before it ---
  page = await open("/tea/2");
  await page.getByText("Tea number 2").waitFor();
  await link(page, 3).hover();
  await until(() => gets().includes("3"), "the third");
  await page.getByRole("button", { name: "Sell one" }).click();
  await page.getByText("Sold").waitFor();
  assert.deepEqual(asked.filter(([m]) => m === "POST"), [["POST", "2", "v1"]]);
  assert.ok(asked.filter(([m]) => m === "GET").every(([, , match]) => !match), "no other request has it");
  await page.getByText("8 left").waitFor();
  await page.evaluate(() => document.querySelector('a[href="/tea/3"]').click());
  await page.getByText("Tea number 3").waitFor();
  assert.ok(await page.getByText("8 left").isVisible(), "not from before the sale");
  version++;
  await page.getByRole("button", { name: "Sell one" }).click();
  await page.getByText("Someone was faster").waitFor();
  await page.close();
  console.log("ok: a header goes with one request alone, and a change ends what was fetched before it");

  // --- light or dark, in a project of its own ---
  const code = THEME.slice(8, -9), blood = readFileSync(new URL("../pkg/platelix/browser.blood", import.meta.url), "utf8");
  assert.ok(blood.includes(code.replaceAll('"', '\\"').replaceAll("$", "$$$$")), "theme_script says the same as cli/site.mjs");
  assert.ok(blood.includes(`'sha256-${createHash("sha256").update(code).digest("base64")}'`), "theme_policy fits it");
  assert.ok(readFileSync(new URL("../examples/teas/index.html", import.meta.url), "utf8").includes(THEME));
  const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url)), root = join(tmp, "dusk");
  const run = (cwd, ...args) => { const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  run(tmp, "new", "dusk");
  const file = join(root, "app/dusk.blood");
  writeFileSync(file, readFileSync(file, "utf8").replace(/(v\.h1 \{[^\n]*\n)/, `$1        v.button { v =>\n            v.on_click { _, cx => cx.choose_theme("dark") }\n            v.text("Dark")\n        }\n        v.button { v =>\n            v.on_click { _, cx => cx.choose_theme("") }\n            v.text("As the system")\n        }\n`));
  run(root, "build");
  const dist = readdirSync(join(root, "dist")), policy = /Content-Security-Policy: (.*)/.exec(readFileSync(join(root, "dist/_headers"), "utf8"))[1];
  assert.ok(!policy.includes("unsafe-inline"));
  let gate = Promise.resolve();
  const host = createServer(async (q, a) => {
    const f = q.url.split("?")[0].slice(1) || "index.html";
    if (!dist.includes(f)) return a.writeHead(404).end();
    if (f.endsWith(".wasm")) await gate;
    a.writeHead(200, { "content-type": types[extname(f)] ?? "text/plain", "content-security-policy": policy }).end(await readFile(join(root, "dist", f)));
  });
  await new Promise((ok) => host.listen(0, "127.0.0.1", ok));
  const home = `http://127.0.0.1:${host.address().port}/`, seen = () => page.evaluate(() => [document.documentElement.dataset.theme ?? "", getComputedStyle(document.body).backgroundColor]);
  const said = [];
  page = await browser.newPage({ colorScheme: "light" });
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|404/.test(m.text())) said.push(m.text()); });
  await page.goto(home);
  const [, light] = await seen();
  await page.getByRole("button", { name: "Dark" }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  const [, dark] = await seen();
  assert.notEqual(light, dark);
  let go;
  gate = new Promise((ok) => { go = ok; });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => performance.getEntriesByType("resource").some((r) => /style\.css/.test(r.name)));
  assert.equal(await page.getByRole("button").count(), 0, "the app is not there yet");
  assert.deepEqual(await seen(), ["dark", dark], "and the page is dark");
  go();
  await page.getByRole("button", { name: "As the system" }).click();
  await page.waitForFunction(() => !("theme" in document.documentElement.dataset));
  assert.deepEqual(await seen(), ["", light]);
  await page.reload();
  assert.deepEqual(await seen(), ["", light], "forgotten");
  assert.deepEqual(said, [], "the policy refuses nothing");
  host.close();
  assert.deepEqual(errors, []);
  console.log("ok: light or dark is set before the first drawing, under the policy that the build writes");
} finally { await browser.close(); server.close(); rmSync(tmp, { recursive: true, force: true }); }
