// How much sooner the first page of an example is there when its app comes in parts. Everything is
// sent with gzip, over a connection slowed down by Chromium itself. Build the examples first.
// Usage: node scripts/parts.mjs [example...]
import http from "node:http";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { apart } from "../tests/apart.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const gz = (b) => gzipSync(b, { level: 9 });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css" };
const LINES = { "slow 4G": [1.6e6, 150, 4], "slow 3G": [4e5, 400, 4], "4G": [9e6, 60, 1] }, TIMES = Number(process.env.TIMES ?? 5);
const middle = (all) => all.sort((a, b) => a - b)[all.length >> 1];

const browser = await chromium.launch();
for (const app of process.argv.length > 2 ? process.argv.slice(2) : ["todo", "kit", "tasks", "office"]) {
  const to = join(tmpdir(), "platelix-speed", app);
  await apart(app, to);
  const size = async (...f) => (gz(await readFile(join(to, ...f))).length / 1000).toFixed(1);
  console.log(`${app}: whole ${await size("whole", "app.wasm")} KB, parts ${await size("parts", "app.wasm")} + ${await size("parts", "app-rest.wasm")} KB`);
  for (const [line, [bits, delay, slow]] of Object.entries(LINES)) {
    const times = { whole: [], parts: [] }, full = { whole: [], parts: [] };
    for (let i = 0; i < TIMES * 2; i++) {
      const form = i % 2 ? "parts" : "whole";
      const server = http.createServer(async (q, r) => {
        const path = new URL(q.url, "http://x").pathname;
        try {
          const body = gz(await readFile(join(to, form, extname(path) ? path : "index.html")));
          r.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html", "content-encoding": "gzip", "content-length": body.length }).end(body);
        } catch { r.writeHead(404).end(); }
      });
      await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
      const page = await (await browser.newContext()).newPage(), cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: delay, downloadThroughput: bits / 8, uploadThroughput: bits / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
      await page.addInitScript(() => new MutationObserver((_, o) => { if (document.getElementById("app")?.childElementCount) { window.there = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }));
      await page.goto(`http://localhost:${server.address().port}/`);
      await page.waitForFunction(() => window.there);
      times[form].push(await page.evaluate(() => window.there));
      await page.waitForFunction((n) => performance.getEntriesByType("resource").filter((e) => /wasm$/.test(e.name) && e.responseEnd).length === n, form === "parts" ? 2 : 1);
      full[form].push(await page.evaluate(() => Math.max(...performance.getEntriesByType("resource").filter((e) => /wasm$/.test(e.name)).map((e) => e.responseEnd))));
      await page.context().close();
      server.close();
    }
    const [a, b] = [middle(times.whole), middle(times.parts)];
    console.log(`  ${line.padEnd(8)} first page after ${Math.round(a)} ms, in parts ${Math.round(b)} ms (${Math.round((b / a - 1) * 100)}%); all of it here after ${Math.round(middle(full.whole))} and ${Math.round(middle(full.parts))} ms`);
  }
}
await browser.close();
