// The server prints a page and the browser takes it over. Run after scripts/build.sh.
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const products = JSON.parse(readFileSync(at("examples/shop/api/products.json"), "utf8"));
products.push({ id: 4, name: `</script><script>window.hacked=1</script>`, price: 1, about: `"><img src=x onerror="window.hacked=1">` });
const list = join(mkdtempSync(join(tmpdir(), "platelix-")), "products.json");
writeFileSync(list, JSON.stringify(products));

let spoil = (html) => html, release;
let held = Promise.resolve(), kind = "application/wasm";
const server = http.createServer(async (q, r) => {
  const path = decodeURIComponent(q.url);
  if (path === "/platelix.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(at("js/platelix.js")));
  if (path === "/shop.wasm") { await held; return r.writeHead(200, { "content-type": kind }).end(readFileSync(at("dist/shop.wasm"))); }
  if (path.includes(".")) return r.writeHead(404).end();
  const html = spoil(execFileSync(at("dist/shop_server"), [path, list], { encoding: "utf8" }));
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Shop</title>${html}
<script>window.before = [...document.querySelectorAll("#app *")];</script>
<script type="module">import { mount } from "/platelix.js"; window.app = await mount(document.getElementById("app"), "/shop.wasm");</script>`);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [], logs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => logs.push(m.text()));
  page.on("request", (r) => assert(!r.url().endsWith("products.json"), "the browser asked for data the page already had"));
  const open = async (path) => { await page.goto(base + path); await page.waitForFunction("window.app?.tookOver !== undefined"); };
  const kept = () => page.evaluate(() => {
    const now = [...document.querySelectorAll("#app *")];
    return app.tookOver && now.length === before.length && now.every((n, i) => n === before[i]);
  });

  for (const path of ["/", "/item/2", "/item/4", "/nowhere"]) {
    await open(path);
    assert(await kept(), `${path} was not taken over as it stood`);
  }
  assert.equal(await page.evaluate(() => window.hacked), undefined);

  // The page that was taken over is alive.
  await open("/item/2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  assert.equal(await page.getByRole("status").textContent(), "1 in cart");
  await page.getByRole("link", { name: "Corner Shop" }).click();
  assert.equal(await page.locator("li").count(), 4);

  // Typing before the app arrives is kept and acted on, with the cursor still in the field.
  held = new Promise((ok) => { release = ok; });
  await page.goto(base + "/", { waitUntil: "commit" });
  const search = page.getByLabel("Search products");
  await search.pressSequentially("steel");
  release();
  await page.waitForFunction("window.app?.tookOver !== undefined");
  assert.equal(await search.inputValue(), "steel");
  assert.deepEqual(await page.locator("li a").allTextContents(), ["Steel tumbler"]);
  assert(await search.evaluate((n) => n === document.activeElement));

  // Presses, too: each is done once, when the app can.
  held = new Promise((ok) => { release = ok; });
  await page.goto(base + "/item/2", { waitUntil: "commit" });
  const buy = page.getByRole("button", { name: "Add to cart" });
  await page.waitForFunction("performance.getEntriesByType('resource').some((r) => r.name.endsWith('/platelix.js'))");
  await page.waitForTimeout(100);
  await buy.click();
  await buy.click();
  release();
  await page.getByText("2 in cart").waitFor();
  await buy.click();
  await page.getByText("3 in cart").waitFor();

  // A server that does not say what the file is only makes it slower.
  held = Promise.resolve();
  const ways = () => page.evaluate(() => window.ways);
  await page.addInitScript(() => { window.ways = []; for (const k of ["instantiate", "instantiateStreaming"]) { const real = WebAssembly[k]; WebAssembly[k] = (...a) => { ways.push(k); return real.apply(WebAssembly, a); }; } });
  await open("/item/2");
  assert.deepEqual(await ways(), ["instantiateStreaming"]);
  kind = "application/octet-stream";
  await open("/item/2");
  assert.deepEqual(await ways(), ["instantiate"]);
  kind = "application/wasm";

  // HTML that does not match is replaced, with a warning, and works.
  assert.deepEqual(logs, []);
  for (const change of [(h) => h.replace("Jaggery</a>", "Other</a>"), (h) => h.replace("<li>", "<li><i>extra</i>"), (h) => h.replace("<ul>", "")]) {
    spoil = change;
    logs.length = 0;
    await open("/");
    assert.equal(await page.evaluate(() => app.tookOver), false);
    assert.equal(logs.length, 1);
    assert.deepEqual((await page.locator("li a").allTextContents()).slice(0, 3), ["Filter coffee", "Jaggery", "Steel tumbler"]);
    await page.getByRole("link", { name: "Jaggery" }).click();
    await page.getByRole("heading", { name: "Jaggery" }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("ok: server pages taken over in Chromium");
} finally { await browser.close(); server.close(); }
