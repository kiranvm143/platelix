// Slow answers that follow the page down the same connection, in real Chromium under a strict
// content policy. Run after scripts/build.sh.
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));

const files = {
  "/start.js": ["text/javascript", `import { mount } from "/platelix.js"; window.app = await mount(document.getElementById("app"), "/app.wasm"); window.ready = performance.now();`],
  "/platelix.js": ["text/javascript", readFileSync(at("js/platelix.js"))],
  "/app.wasm": ["application/wasm", readFileSync(at("dist/stream.wasm"))],
};
let pause = 0, change = (part) => part, asked = [];
const server = http.createServer((q, r) => {
  const policy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'";
  if (files[q.url]) return r.writeHead(200, { "content-type": files[q.url][0] }).end(files[q.url][1]);
  if (q.url.startsWith("/api/")) { asked.push(q.url); return r.writeHead(200).end(`[{"name":"Asked","value":"again"}]`); }
  if (q.url !== "/") return r.writeHead(404).end();
  r.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": policy });
  const page = spawn(at("dist/stream_server"), ["Corner Shop", String(pause)]);
  page.stdout.setEncoding("utf8").on("data", (part) => { for (const one of [change(part)].flat()) r.write(one); });
  page.on("close", () => r.end());
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage(), errors = [], logs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => logs.push(m.text()));

  // --- the first content does not wait, and neither does the app ---
  pause = 700;
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now(), since = () => Math.round(performance.now() - start);
    await page.goto(base, { waitUntil: "commit" });
    await page.getByRole("heading", { name: "Corner Shop" }).waitFor();
    const shown = since();
    await page.getByRole("button", { name: "Pressed 0 times" }).waitFor();
    while (!await page.evaluate(() => window.ready)) await page.waitForTimeout(5);
    const alive = since();
    await page.getByRole("button").click();
    await page.getByRole("button", { name: "Pressed 1 times" }).waitFor();
    assert.equal(await page.getByText("Loading Sales").isVisible(), true, "it works while both reports are still coming");
    await page.getByText("Today: ₹12,400").waitFor();
    const first = since();
    assert.equal(await page.getByText("Loading Reviews").isVisible(), true, "each report shows when it is in, not when all are");
    await page.getByText("Asha: Good tea").waitFor();
    times.push({ shown, alive, "first report": first, "second report": since() });
    assert.equal(await page.evaluate(() => app.tookOver), true);
  }
  if (process.env.SHOW) console.table(times);
  for (const t of times) assert.ok(t.shown < pause && t.alive < pause, JSON.stringify(t));
  assert.deepEqual(asked, [], "the browser asked for nothing");
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.equal(await page.getByText("</script><script>window.hacked=1</script>: <!--").count(), 1);

  // --- a part that comes in two halves ---
  pause = 50;
  change = (part) => part.includes("data-answer") ? [part.slice(0, 90), part.slice(90)] : part;
  await page.goto(base);
  await page.getByText("Asha: Good tea").waitFor();
  assert.deepEqual(asked, []);

  // --- an answer that was promised and never came is asked for ---
  change = (part) => part.includes("/api/reviews\">") ? "" : part;
  await page.goto(base);
  await page.getByText("Asked: again").waitFor();
  assert.deepEqual(asked, ["/api/reviews"]);
  assert.deepEqual(errors, []);
  assert.deepEqual(logs, []);
  console.log("ok: the page comes first and works, and slow answers follow it");
} finally { await browser.close(); server.close(); }
