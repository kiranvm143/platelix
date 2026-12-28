// The feed example in a browser: news that stays fresh, and a list that loads as it is scrolled.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");

const types = { ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".html": "text/html", ".png": "image/png" };
let news = "First", asked = 0, fail = false, slow = 0, open = 0, most = 0;
const pages = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/news") { asked++; return res.end(news); }
  if (url.pathname === "/api/posts") {
    pages.push(url.search);
    most = Math.max(most, ++open);
    await new Promise((ok) => setTimeout(ok, slow));
    open--;
    if (fail) return res.writeHead(500).end();
    const q = url.searchParams.get("q") ?? "", from = Number(url.searchParams.get("from") ?? 1), last = q ? 3 : 100;
    const posts = Array.from({ length: Math.min(20, last - from + 1) }, (_, i) => ({ id: from + i, title: `${q || "Post"} ${from + i}` }));
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ posts, next: from + 20 <= last ? from + 20 : 0 }));
  }
  const path = extname(url.pathname) ? url.pathname : "/examples/feed/index.html";
  try { res.writeHead(200, { "content-type": types[extname(path)] }).end(await readFile(new URL(`..${path}`, import.meta.url))); } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 500, height: 800 } }), page = await context.newPage();
const errors = [], tmp = mkdtempSync(join(tmpdir(), "platelix-fresh-"));
page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms), seen = (text) => page.getByText(text, { exact: true }).waitFor({ timeout: 8000 });
const area = page.getByRole("region", { name: "Posts" }), down = () => area.evaluate((n) => { n.scrollTop = n.scrollHeight; });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await seen("First");
  await seen("Post 1");

  // --- fresh ---
  news = "Second";
  await seen("Second");
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await wait(1200);
  const before = asked;
  news = "While away";
  await wait(3500);
  assert.equal(asked, before, "nothing is asked while nobody looks");
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByText("While away").waitFor({ timeout: 700 });
  await context.setOffline(true);
  await wait(2500);
  assert.equal(await page.getByText("While away").count(), 1, "what was there stays");
  news = "Back again";
  await context.setOffline(false);
  await page.getByText("Back again").waitFor({ timeout: 900 });
  console.log("ok: news stays fresh, not while nobody looks, and at once when the tab or the connection is back");

  // --- more ---
  assert.ok(pages.length <= 2, `only what is near: ${pages}`);
  slow = 150;
  for (let i = 0; i < 40 && !await page.getByText("That is all.").count(); i++) { await down(); await wait(100); }
  await seen("Post 100");
  await seen("That is all.");
  assert.deepEqual([most, pages.length, new Set(pages).size], [1, 5, 5], "each page once, one at a time");
  assert.equal(await area.getByRole("listitem").last().getAttribute("aria-setsize"), "100");
  assert.equal(await page.getByRole("button", { name: "Load more" }).count(), 0);

  // --- a search starts over; with the keyboard; and a failure ---
  await page.getByLabel("Search").fill("tea");
  await seen("tea 3");
  assert.equal(await page.getByText("Post 1", { exact: true }).count(), 0);
  fail = true;
  await page.getByLabel("Search").fill("");
  await seen("That did not load.");
  const tries = pages.length;
  await wait(500);
  assert.equal(pages.length, tries, "only the person asks again");
  fail = false;
  await page.getByRole("button", { name: "Try again" }).focus();
  await page.keyboard.press("Enter");
  await seen("Post 1");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Load more", "the cursor stays on the button");
  assert.deepEqual(errors, []);
  console.log("ok: pages come as the list is scrolled, one at a time, and can be tried again");

  // --- pictures and fonts, in a project of its own ---
  const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url)), root = join(tmp, "tea");
  const run = (cwd, args, env = {}) => { const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", env: { ...process.env, ...env } }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
  run(tmp, ["new", "tea"]);
  const code = join(root, "app/tea.blood"), start = readFileSync(code, "utf8");
  const shows = (what) => writeFileSync(code, start.replace(/(v\.h1 \{[^\n]*\n)/, `$1        v.photo(platelix.Photo.new(${what})) { _ => {} }\n        v.img { v =>\n            v.attr("src", "/heavy.png")\n            v.attr("alt", "The same")\n            v.attr("width", "90")\n            v.attr("height", "47")\n        }\n`));
  copyFileSync(new URL("../brand/social-card.png", import.meta.url), join(root, "public/card.png"));
  writeFileSync(join(root, "public/heavy.png"), Buffer.concat([readFileSync(join(root, "public/card.png")), Buffer.alloc(200_000)]));
  shows(`"/cart.png", "A card", 1200, 630).smaller([300, 600], "100vw"`);
  let r = run(root, ["check"]);
  assert.ok(!r.ok && /there is no public\/cart\.png/.test(r.out), r.out);
  shows(`"/\${1}.png", "A card", 1200, 630).smaller([300], "100vw"`);
  assert.match(run(root, ["check"]).out, /cannot tell which picture/);
  shows(`"/card.png", "A card", 1200, 630).smaller([300, 600], "100vw"`);
  writeFileSync(join(root, "public/tea.woff2"), "not a font");
  writeFileSync(join(root, "public/style.css"), `@font-face { font-family: Tea; src: url("/tea.woff2") format("woff2"); }\n${readFileSync(join(root, "public/style.css"), "utf8")}`);
  r = run(root, ["build"], { PLATELIX_NO_IMAGE_TOOL: "1" });
  assert.ok(r.ok, r.out);
  assert.match(r.out, /install ImageMagick/);
  assert.match(r.out, /font Tea stays invisible/);
  const size = (f) => statSync(join(root, "dist", f)).size;
  assert.equal(size("card-300.png"), size("card.png"), "pages name the copy, so there is one");
  assert.match(readFileSync(join(root, "dist/index.html"), "utf8"), /<link rel="preload" href="\/tea\.woff2" as="font" type="font\/woff2" crossorigin>\s*<link rel="stylesheet" href="\/style\.css/);
  const tool = ["magick", "convert"].some((t) => /ImageMagick/.test(spawnSync(t, ["-version"], { encoding: "utf8" }).stdout ?? ""));
  if (tool) {
    r = run(root, ["build"]);
    assert.ok(r.ok && !/ImageMagick/.test(r.out), r.out);
    assert.ok(size("card-300.png") < size("card-600.png") && size("card-600.png") < size("card.png"));
  }
  const dist = readdirSync(join(root, "dist")), host = createServer(async (q, a) => {
    const f = q.url.split("?")[0].slice(1) || "index.html";
    if (!dist.includes(f)) return a.writeHead(404).end();
    a.writeHead(200, { "content-type": types[extname(f)] ?? "font/woff2" }).end(await readFile(join(root, "dist", f)));
  });
  await new Promise((ok) => host.listen(0, "127.0.0.1", ok));
  const phone = await browser.newPage({ viewport: { width: 320, height: 600 } });
  await phone.goto(`http://127.0.0.1:${host.address().port}/`);
  const photo = phone.getByRole("img", { name: "A card" });
  await photo.waitFor();
  await phone.waitForFunction(() => document.images[0].complete && document.images[0].currentSrc);
  assert.match(await photo.evaluate((n) => n.currentSrc), /card-(300|600)\.png$/, "a phone loads a small one");
  const box = await photo.boundingBox();
  assert.ok(box.width <= 320 && Math.abs(box.width / box.height - 1200 / 630) < 0.02, `not squeezed: ${box.width} by ${box.height}`);
  host.close();
  const look = run(root, ["look", "--json"]);
  assert.match(look.out, /A picture is 1\d\d\d pixels wide and shown at 90/);
  console.log(`ok: photos keep their room, phones load small copies${tool ? "" : " (none made: no ImageMagick here)"}, and fonts load early`);
} finally { await browser.close(); server.close(); rmSync(tmp, { recursive: true, force: true }); }
