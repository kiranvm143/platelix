// Failures, unsaved work, changes that show at once and the page's head, in real Chromium. The
// failures are real ones: WebAssembly traps. Everything runs under a strict content policy.
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const TWO = [{ id: 1, name: "Tea", done: false }, { id: 2, name: "Milk", done: false }];
const KINDS = { js: "text/javascript", wasm: "application/wasm", css: "text/css" };
let head = "", spoil = "";
const held = []; // changes sent, each to be answered by the test
const server = http.createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  if (path === "/api/tasks") return r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(TWO));
  if (path.startsWith("/api/")) { held.push({ is: `${q.method} ${path}`, answer: (code) => r.writeHead(code).end() }); return; }
  if (path === "/start.js") return r.writeHead(200, { "content-type": KINDS.js }).end(`${spoil}
    import { mount } from "/js/platelix.js"; window.app = await mount(document.getElementById("app"), "/dist/steady.wasm");`);
  if (path === "/css/report.css") return r.writeHead(200, { "content-type": KINDS.css }).end("h1 { letter-spacing: 3px }");
  if (path === "/away") return r.writeHead(200, { "content-type": "text/html" }).end("<title>Away</title>");
  if (/^\/(js|dist|css)\/[\w.]+$/.test(path)) return r.writeHead(200, { "content-type": KINDS[path.split(".").pop()] }).end(readFileSync(at(path)));
  r.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'" })
    .end(`<!doctype html><html lang=en><head><meta charset=utf-8>${head}<link rel=stylesheet href=/css/kit.css></head><body><div id=app></div><script type=module src=/start.js></script></body></html>`);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  let errors = [], asked = [], accept = true;
  const blocked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (/content security policy/i.test(m.text())) blocked.push(m.text()); });
  page.on("dialog", (d) => { asked.push(`${d.type()}: ${d.message()}`); return accept ? d.accept() : d.dismiss(); });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true }).waitFor();
  const path = () => new URL(page.url()).pathname;
  const until = async (what, test) => {
    for (const end = Date.now() + 5000; Date.now() < end;) { if (await test()) return; await page.waitForTimeout(10); }
    assert.fail(`${what} did not happen`);
  };
  const box = (name) => page.getByRole("checkbox", { name });
  const items = () => page.locator("main li label").allTextContents();
  const sent = async (n) => { await until(`request ${n}`, () => held.length === n); return held.map((h) => h.is); };

  // --- a trap undoes its event, and the rest of the page goes on ---
  await page.goto(base + "/report");
  await heading("Report");
  await page.evaluate(() => { document.querySelector("h1").mark = "same"; });
  await page.getByLabel("Numbers").fill("4 6");
  await button("Work out").click();
  await page.getByText("Average: 5").waitFor();
  await page.getByLabel("Numbers").fill(" ");
  await button("Work out").click();
  await page.getByText("That did not work. Nothing has changed.").waitFor();
  assert.equal(errors.length, 1);
  assert.match(errors[0], /the app failed, and the last event was undone/);
  assert.equal(await page.getByText("Average: 5").count(), 1);
  assert.equal(await page.evaluate(() => document.querySelector("h1").mark), "same", "the page was not built again");
  await page.getByLabel("Numbers").fill("1 3 5");
  await button("Work out").click();
  await page.getByText("Average: 3").waitFor();
  // One the app foresaw stays in its part.
  await page.getByLabel("Numbers").fill("1 x");
  await button("Work out").click();
  await page.getByRole("alert").getByText('"x" is not a number.').waitFor();
  assert.equal(await page.getByText("Average").count(), 0);
  await page.getByLabel("Numbers").fill("1 3");
  await button("Try again").click();
  await page.getByText("Average: 2").waitFor();
  assert(await page.evaluate(() => document.activeElement.id.startsWith("guard-")), "the cursor stays with the part");
  assert.equal(errors.length, 1);

  // A page that cannot be drawn: the person stays where they were, address and history included.
  await link("All tasks").click();
  await heading("Tasks");
  await until("the list", async () => (await items()).length === 2);
  const steps = await page.evaluate(() => history.length);
  await link("Broken page").click();
  await until("the address coming back", () => path() === "/");
  await heading("Tasks");
  assert.equal(errors.length, 2);
  assert.equal(await page.evaluate(() => history.length), steps + 1);
  // Forward leads to it again, and the same happens.
  await page.goForward();
  await until("the second failure", () => errors.length === 3);
  await until("the address coming back", () => path() === "/");
  await link("Report").click();
  await heading("Report");
  await page.goBack();
  await heading("Tasks");
  assert.equal(path(), "/");
  await page.goBack();
  await heading("Report");
  // As the first address there is nothing to go back to: the app opens at its start and says so.
  await page.goto(base + "/broken");
  await page.getByText("That did not work.").waitFor();
  await heading("Tasks");
  errors = [];

  // Many in a row, before and after the memory has been copied, with all of the state still there.
  await page.goto(base + "/report");
  const numbers = page.getByLabel("Numbers");
  await numbers.waitFor();
  const type = (from, to, fail) => page.evaluate(([from, to, fail]) => {
    const f = document.querySelector("input"), b = [...document.querySelectorAll("button")].find((b) => b.textContent === "Work out");
    const put = (text) => { f.value = text; f.dispatchEvent(new Event("input", { bubbles: true })); b.click(); };
    for (let i = from; i < to; i++) { put(String(i)); if (fail) put(""); }
  }, [from, to, fail]);
  await type(0, 20, true);
  await page.getByText("Average: 19").waitFor();
  await type(20, 500, false);
  await type(500, 520, true);
  await page.getByText("Average: 519").waitFor();
  // WebKit tells of the same failure once.
  assert.equal(errors.length, browser.browserType().name() === "webkit" ? 1 : 40);

  // --- changes that show at once ---
  await page.goto(base + "/");
  await until("the list", async () => (await items()).length === 2);
  await box("Tea").check();
  await page.getByText("Saving").waitFor();
  await page.getByRole("listitem").filter({ hasText: "Milk" }).getByRole("button").click();
  assert.deepEqual(await items(), ["Tea"]);
  assert.deepEqual(await sent(2), ["PUT /api/tasks/1", "DELETE /api/tasks/2"]);
  held[1].answer(200);
  await page.waitForTimeout(50);
  assert.deepEqual(await items(), ["Tea"]);
  held[0].answer(409);
  await page.getByText("Could not save that change. It is as it was.").waitFor();
  assert.equal(await box("Tea").isChecked(), false);
  assert.deepEqual(await items(), ["Tea"]);
  await page.getByText("Saved", { exact: true }).waitFor();
  held.length = 0;

  // --- unsaved work ---
  errors = [];
  await link("New task").click();
  await heading("New task");
  const name = page.getByLabel("Name"), dialog = page.getByRole("dialog", { name: "Leave without saving?" });
  assert.equal(await dialog.count(), 0);
  await name.fill("Bread");
  await link("Report").click();
  await dialog.waitFor();
  assert.equal(path(), "/new");
  assert(await button("Stay").evaluate((n) => n === document.activeElement));
  await button("Stay").click();
  await dialog.waitFor({ state: "hidden" });
  assert(await link("Report").evaluate((n) => n === document.activeElement), "the cursor goes back");
  assert.equal(path(), "/new");
  // Back, twice, with the browser's own Escape the first time.
  await page.goBack();
  await dialog.waitFor();
  assert.equal(path(), "/new");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await name.inputValue(), "Bread");
  await page.goBack();
  await dialog.waitFor();
  await page.goBack(); // once more while it asks
  await page.waitForTimeout(100);
  assert.equal(path(), "/new");
  await button("Leave").click();
  await heading("Tasks");
  assert.equal(path(), "/");
  // The history is whole: Forward goes to the form, now empty, and nothing asks.
  await page.goForward();
  await heading("New task");
  assert.equal(await name.inputValue(), "");
  await link("Report").click();
  await heading("Report");
  // Two steps back at once, over an entry, and refused.
  await page.goBack();
  await heading("New task");
  await name.fill("Rice");
  await page.evaluate(() => history.go(1));
  await dialog.waitFor();
  assert.equal(path(), "/new");
  await button("Leave").click();
  await heading("Report");
  // Two steps back at once, refused and then allowed: it lands where it was going.
  await link("All tasks").click();
  await heading("Tasks");
  await link("Report").click();
  await heading("Report");
  await link("New task").click();
  await name.fill("Oil");
  await page.evaluate(() => history.go(-2));
  await dialog.waitFor();
  assert.equal(path(), "/new");
  await button("Stay").click();
  await page.evaluate(() => history.go(-2));
  await dialog.waitFor();
  await button("Leave").click();
  await heading("Tasks");
  await page.goForward();
  await heading("Report");
  // A reload and another site: the browser asks, in its own words.
  await link("New task").click();
  await name.fill("Salt");
  asked = []; accept = false;
  await page.evaluate(() => { location.href = "/away"; });
  await until("the browser's question", () => asked.length === 1);
  assert.match(asked[0], /^beforeunload/);
  assert.equal(await name.inputValue(), "Salt");
  await page.evaluate(() => location.reload());
  await until("the browser's question", () => asked.length === 2);
  assert.equal(await name.inputValue(), "Salt");
  // Saved: no more questions, and the new task is there before the server has said so.
  await button("Add").click();
  await heading("Tasks");
  assert.deepEqual(await items(), ["Tea", "Bread", "Salt"].filter((n) => n !== "Bread"));
  (await sent(1), held[0]).answer(200);
  await page.getByText("Saved", { exact: true }).waitFor();
  accept = true;
  await page.reload();
  await heading("Tasks");
  assert.equal(asked.length, 2);
  assert.deepEqual(errors, []);

  // --- the head ---
  const says = () => page.evaluate(() => Object.fromEntries([...document.head.querySelectorAll("meta[name],meta[property],link[rel=canonical]")].map((n) => [n.getAttribute("name") ?? n.getAttribute("property") ?? n.rel, n.content ?? n.getAttribute("href")])));
  head = `<title>Tasks</title><meta name=description content="From the server"><link rel=canonical href=https://tasks.example/>`;
  await page.goto(base + "/");
  await heading("Tasks");
  assert.deepEqual(await says(), { description: "What is left to do.", "og:title": "Tasks", canonical: "https://tasks.example/" });
  assert.equal(await page.locator("head meta[name=description]").count(), 1);
  assert.equal(await page.locator("head link[rel=canonical]").count(), 1);
  await link("Report").click();
  await heading("Report");
  assert.deepEqual(await says(), { "og:title": "Report", canonical: "https://tasks.example/report" });
  const more = () => page.evaluate(() => [...document.head.querySelectorAll("[data-head]")].map((n) => [n.localName, n.dataset.head, n.rel ?? JSON.parse(n.textContent).name, n.getAttribute("as") ?? n.type, n.getAttribute("href")]));
  assert.deepEqual(await more(), [["script", "app", "Report", "application/ld+json", null], ["link", "report", "stylesheet", "", "/css/report.css"]]);
  const spread = () => page.evaluate(() => getComputedStyle(document.querySelector("h1")).letterSpacing);
  await until("the report's own style", async () => (await spread()) === "3px");
  await link("All tasks").click();
  await heading("Tasks");
  assert.equal(await spread(), "normal");
  assert.deepEqual(await more(), [["script", "app", "Tasks", "application/ld+json", null], ["link", "report soon", "preload", "style", "/css/report.css"]]);

  // --- when even a new start fails, the page says so once and offers to load again ---
  spoil = "const I = WebAssembly.Instance; window.spoil = () => { WebAssembly.Instance = function () { throw new RangeError('no memory'); }; };";
  await page.goto(base + "/report");
  await heading("Report");
  await page.evaluate("spoil()");
  asked = []; accept = false; errors = [];
  await button("Work out").click();
  await until("the question", () => asked.length === 1);
  assert.equal(asked[0], "confirm: This page has stopped working. Load it again?");
  assert.match(errors[0], /the app stopped/);
  await button("Work out").click();
  await page.waitForTimeout(100);
  assert.equal(asked.length, 1);
  await page.reload();
  await heading("Report");
  await page.evaluate("spoil()");
  asked = []; accept = true;
  // The page itself loads again: waited for as a load, which every browser tells in the same way.
  const loaded = page.waitForEvent("load");
  await button("Work out").click();
  await until("the question again", () => asked.length === 1);
  await loaded;
  await heading("Report");
  assert.equal(await page.evaluate(() => WebAssembly.Instance.toString().includes("native") && !document.querySelector(".toast")), true, "a new page");
  assert.equal(path(), "/report");
  await numbers.fill("8");
  await button("Work out").click();
  await page.getByText("Average: 8").waitFor();
  assert.deepEqual(blocked, []);
  console.log("ok: failures, unsaved work and early changes in Chromium");
} finally { await browser.close(); server.close(); }
