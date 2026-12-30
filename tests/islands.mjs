// Islands on plain pages, in real Chromium: what loads and when, presses that come too early, what
// they send each other, and one that fails. Run after scripts/build.sh.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { dev } from "../cli/dev.mjs";
import { THEME } from "../cli/site.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const cli = at("cli/platelix.mjs"), base = mkdtempSync(join(tmpdir(), "platelix-islands-"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
// The hash is for light or dark, as the build writes it in _headers.
const POLICY = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-${createHash("sha256").update(THEME.slice(8, -9)).digest("base64")}'; object-src 'none'; base-uri 'none'`;
let browser, server, running;
try {
  const run = (cwd, ...args) => { try { return execFileSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return e.stdout + e.stderr; } };
  run(base, "new", "islands");
  const root = join(base, "islands"), dist = join(root, "dist");
  for (const f of ["islands.blood", "islands_tests.blood", "exports.blood", "islands.css"]) cpSync(at(`examples/islands/${f}`), join(root, "app", f));
  assert.match(run(root, "build", "--plain-names"), /^2 pages as HTML\n[^]*\nWrote dist\/\n$/);
  const read = (f) => readFileSync(join(dist, f), "utf8");
  assert.doesNotMatch(read("about/index.html").replace(THEME, ""), /<script/i, "nothing but light or dark, as chosen on the front page");
  assert.equal(read("index.html").replace(THEME, "").match(/<script/g).length, 2);
  assert.ok(existsSync(join(dist, "platelix-islands.js")) && existsSync(join(dist, "platelix-plain.js")) && !existsSync(join(dist, "platelix-draw.js")));

  let asked = [], refuse = "", gate = null;
  server = http.createServer(async (q, r) => {
    const path = new URL(q.url, "http://x").pathname;
    asked.push(path);
    let file = join(dist, path);
    if (path.endsWith("/") && existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (path === refuse || !existsSync(file)) return r.writeHead(404).end();
    if (path === "/app.wasm") await gate;
    r.writeHead(200, { "content-type": TYPES[extname(file)], "content-security-policy": POLICY }).end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const errors = [];
  const open = async (path = "/", options = {}) => {
    asked = [];
    const page = await (await browser.newContext({ viewport: { width: 800, height: 260 }, ...options })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (/error|warning/.test(m.type()) && !/404|favicon/.test(m.text())) errors.push(m.text()); });
    await page.goto(url + path, { waitUntil: "load" });
    return page;
  };
  const code = () => asked.filter((p) => /platelix(-browser)?\.js|wasm/.test(p));
  const button = (page, name) => page.getByRole("button", { name, exact: true });

  // --- nothing until it is wanted ---
  let page = await open("/about/");
  assert.deepEqual(asked.filter((p) => p.endsWith(".js") || p.endsWith(".wasm")), []);

  page = await (await browser.newContext()).newPage();
  asked = [];
  await page.route("**/", async (route) => {
    const got = await route.fetch();
    await route.fulfill({ response: got, body: (await got.text()).replaceAll('data-wake="seen"', 'data-wake="touch"') });
  });
  await page.goto(url);
  await page.waitForTimeout(400);
  assert.deepEqual(code(), [], "an island that is not wanted loads nothing");

  // --- a press before anything has come is not lost, and happens once ---
  let free;
  gate = new Promise((ok) => { free = ok; });
  await button(page, "One more Assam").click();
  await button(page, "One more Assam").click();
  await page.waitForTimeout(200);
  assert.ok(await page.getByText("1 for ₹120").isVisible());
  free();
  await page.getByText("3 for ₹360").waitFor();
  await button(page, "One more Assam").click();
  await page.getByText("4 for ₹480").waitFor();
  assert.equal(asked.filter((p) => p === "/app.wasm").length, 1);
  // The keyboard too.
  await button(page, "One more Nilgiri").focus();
  await page.keyboard.press("Enter");
  await page.getByText("2 for ₹280").waitFor();
  assert.equal(asked.filter((p) => p === "/app.wasm").length, 1, "all islands share one file");

  // --- they send each other things, and one that is called starts then ---
  assert.ok(await page.getByText("Your basket is empty.").isVisible());
  await button(page, "Add Assam").click();
  await page.getByText("In your basket: 4 Assam.").waitFor();
  await button(page, "Add Nilgiri").click();
  await page.getByText("In your basket: 4 Assam, 2 Nilgiri.").waitFor();
  const heard = await page.evaluate(() => new Promise((ok) => {
    document.addEventListener("platelix-tell", (e) => ok(e.detail), { once: true });
    document.dispatchEvent(new CustomEvent("platelix-tell", { detail: { to: "basket", text: "1 cup" } }));
  }));
  assert.deepEqual(heard, { to: "basket", text: "1 cup" });
  await page.getByText("2 Nilgiri, 1 cup.").waitFor();
  // What comes in is text, whoever sent it.
  const bad = '<img src=x onerror="window.hit=1">';
  await page.evaluate((text) => document.dispatchEvent(new CustomEvent("platelix-tell", { detail: { to: "", text } })), bad);
  await page.getByText(`1 cup, ${bad}.`).waitFor();
  assert.equal(await page.evaluate(() => window.hit ?? document.images.length), 0);
  const audit = async () => {
    await page.evaluate(readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8"));
    assert.deepEqual(await page.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map((v) => `${v.id}: ${v.nodes[0].html}`)), []);
  };
  await audit();

  // --- text typed and a form sent before the island is there ---
  page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  gate = new Promise((ok) => { free = ok; });
  await page.goto(url);
  await page.getByRole("textbox").fill("Is it hot?");
  await button(page, "Send").click();
  await page.waitForTimeout(100);
  assert.equal(new URL(page.url()).search, "", "the browser did not send it by itself");
  free();
  await page.getByText("Thank you. We answer within a day.").waitFor();
  assert.equal(await page.getByRole("textbox").inputValue(), "Is it hot?");

  // --- in view, idle, at once, and by a media query ---
  const woken = async (wake, act = async () => {}) => {
    const p = await (await browser.newContext({ viewport: { width: 500, height: 300 } })).newPage();
    await p.route("**/", async (route) => {
      const got = await route.fetch();
      await route.fulfill({ response: got, body: (await got.text()).replace(/data-wake="[^"]*"/g, `data-wake="${wake}"`).replace("<h2>Questions", '<div id="gap"></div><h2>Questions') });
    });
    asked = [];
    await p.goto(url);
    await p.waitForTimeout(250);
    const before = code().length;
    await act(p);
    await p.waitForTimeout(250);
    return [before > 0, code().length > 0];
  };
  assert.deepEqual(await woken("load"), [true, true]);
  assert.deepEqual(await woken("idle"), [true, true]);
  assert.deepEqual(await woken("seen"), [true, true]);
  assert.deepEqual(await woken("(min-width: 700px)", (p) => p.setViewportSize({ width: 800, height: 300 })), [false, true]);
  assert.deepEqual(await woken("touch", (p) => p.getByRole("textbox").focus()), [false, true]);
  assert.deepEqual(await woken("called"), [false, false]);
  assert.deepEqual(errors, []);

  // --- one that fails leaves the others, and the page ---
  page = await open("/", { viewport: { width: 800, height: 2000 } });
  await page.waitForTimeout(300);
  errors.length = 0;
  await page.evaluate(() => { document.querySelector("[data-island=tea][data-wake=touch]").dataset.island = "nobody"; });
  await button(page, "One more Assam").click();
  await page.waitForTimeout(200);
  assert.match(errors.join(), /the island nobody did not start/);
  assert.ok(await page.getByText("1 for ₹120").isVisible());
  await button(page, "One more Nilgiri").click();
  await page.getByText("2 for ₹280").waitFor();
  errors.length = 0;
  refuse = "/app.wasm";
  page = await open();
  await page.getByRole("link", { name: "About" }).click();
  await page.getByRole("heading", { name: "About" }).waitFor();
  refuse = "";
  errors.length = 0;

  // --- no island without JavaScript, and still a page ---
  page = await open("/", { javaScriptEnabled: false });
  assert.ok(await page.getByText("1 for ₹140").count());

  // --- tabs, copying and light or dark, with no WebAssembly ---
  page = await open("/", { colorScheme: "light", ...(browser.browserType().name() === "chromium" && { permissions: ["clipboard-read", "clipboard-write"] }) });
  await page.getByRole("tab", { name: "Linux" }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Windows");
  assert.ok(await page.getByText("tea.exe order assam").isVisible());
  assert.equal(await page.getByRole("tabpanel").count(), 1);
  await button(page, "Copy").click();
  await button(page, "Copied").waitFor();
  if (browser.browserType().name() === "chromium") assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "tea.exe order assam");
  await button(page, "Copy").waitFor();
  await button(page, "Light or dark").click();
  const shade = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.documentElement).colorScheme]);
  assert.deepEqual(await shade(), ["dark", "dark"]);
  await page.reload();
  assert.deepEqual(await shade(), ["dark", "dark"]);
  assert.deepEqual(errors, []);
  console.log("ok: islands start when they should, lose no press, talk, and fail alone");

  // --- options from a script of the project's own, dev, and what a build refuses ---
  running = await dev(root, 0, () => {});
  page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${running.port}/`);
  await button(page, "One more Assam").click();
  await page.getByText("2 for ₹240").waitFor();
  running.close();
  running = null;
  assert.deepEqual(errors, []);
  writeFileSync(join(root, "public", "islands.js"), `import { start } from "/platelix-islands.js"; start({ stopped: "Again?" }); window.own = true;`);
  run(root, "build", "--plain-names");
  assert.match(read("index.html"), /src="\/islands\.js"/);
  assert.ok(existsSync(join(dist, "platelix-islands.js")));
  page = await open();
  assert.equal(await page.evaluate(() => window.own), true);
  await button(page, "One more Assam").click();
  await page.getByText("2 for ₹240").waitFor();
  const app = join(root, "app", "islands.blood"), good = readFileSync(app, "utf8");
  writeFileSync(app, good.replace('v.island("ask"', 'v.island("asks"'));
  assert.match(run(root, "check"), /platelix_island_unknown: no island is called "asks"/);
  writeFileSync(app, good);
  writeFileSync(app, readFileSync(app, "utf8").replace('site.plain_page("/", "")', 'site.page("/", "")'));
  assert.match(run(root, "build", "--plain-names"), /the page "\/" has an island, which only a plain page can have/);
  console.log("ok: islands with options, in dev, and refused where an app runs as a whole");
} finally {
  running?.close();
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  rmSync(base, { recursive: true, force: true });
}
