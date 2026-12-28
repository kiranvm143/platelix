// Both frameworks handle a click synchronously, so `script` is the time inside one el.click().
// `layout` adds a forced style and layout pass. Neither includes paint.
import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import os from "node:os";
const { chromium } = createRequire(import.meta.url)("playwright");
const SAMPLES = 15, WARMUP = 5, APPS = ["platelets", "web"];
const OPS = {
  create1k: { act: "#create1k" },
  replace1k: { before: ["#create1k"], act: "#create1k" },
  create10k: { act: "#create10k" },
  update10th: { before: ["#create1k"], act: "#update" },
  update10th_of_10k: { before: ["#create10k"], act: "#update" },
  swap: { before: ["#create1k"], act: "#swap" },
  select: { before: ["#create1k", "tbody tr:nth-child(5) .pick"], act: "tbody tr:nth-child(500) .pick" },
  remove: { before: ["#create1k"], act: "tbody tr:nth-child(500) .del" },
  clear1k: { before: ["#create1k"], act: "#clear" },
};
const pageFor = (app) => `<!doctype html><title>${app}</title><div id=app></div><script type=module>
import * as m from "/out/${app}.js";
await (m.mount ? m.mount(document.getElementById("app"), "/out/${app}.wasm")
  : m.mountWasm("/out/${app}.wasm", document.getElementById("app")));
window.ready = true;</script>`;
const server = http.createServer(async (q, r) => {
  // Cross-origin isolation gives performance.now() 5 µs steps instead of 100 µs.
  const h = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
  const p = q.url.slice(1);
  if (APPS.includes(p)) return r.writeHead(200, { ...h, "content-type": "text/html" }).end(pageFor(p));
  const type = { js: "text/javascript", wasm: "application/wasm" }[p.split(".").pop()];
  if (!type || !p.startsWith("out/")) return r.writeHead(404).end();
  r.writeHead(200, { ...h, "content-type": type }).end(await readFile(new URL(p, import.meta.url)));
}).listen(0);
await new Promise((r) => server.once("listening", r));
const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
const open = async (app) => {
  const page = await browser.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto(`http://localhost:${server.address().port}/${app}`);
  await page.waitForFunction("window.ready");
  return page;
};
const rows = (page) => page.evaluate(() => [...document.querySelectorAll("tbody tr")]
  .map((r) => `${r.className}|${[...r.cells].map((c) => c.textContent).join("|")}`));
const click = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
try {
  const pages = {};
  for (const app of APPS) pages[app] = await open(app);
  assert.equal(await pages.platelets.evaluate(() => crossOriginIsolated), true);

  const script = ["#create1k", "#update", "#swap", "tbody tr:nth-child(7) .pick", "tbody tr:nth-child(3) .pick",
    "tbody tr:nth-child(4) .del", "tbody tr:nth-child(3) .del", "#swap", "#update", "#clear", "#create1k",
    "#create10k", "#swap", "#update", "tbody tr:nth-child(9000) .del", "#clear"];
  for (const step of script) {
    for (const app of APPS) await click(pages[app], step);
    const [a, b] = [await rows(pages.platelets), await rows(pages.web)];
    assert.deepEqual(a, b, `the apps differ after ${step}`);
    if (step === "#create1k") assert.equal(a.length, 1000);
  }
  console.log(`same rows after all ${script.length} steps`);

  const times = {};
  for (const [name, op] of Object.entries(OPS)) {
    times[name] = { platelets: { script: [], layout: [] }, web: { script: [], layout: [] } };
    for (let i = 0; i < WARMUP + SAMPLES; i++) {
      for (const app of i % 2 ? APPS : [...APPS].reverse()) {
        const page = pages[app];
        await click(page, "#clear");
        for (const s of op.before ?? []) await click(page, s);
        const [s, l] = await page.evaluate(async (sel) => {
          document.body.offsetHeight;
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
          gc();
          const el = document.querySelector(sel);
          const t0 = performance.now();
          el.click();
          const t1 = performance.now();
          document.body.offsetHeight;
          return [t1 - t0, performance.now() - t0];
        }, op.act);
        if (i >= WARMUP) { times[name][app].script.push(s); times[name][app].layout.push(l); }
      }
    }
  }
  const size = async (f) => { const b = await readFile(new URL(`out/${f}`, import.meta.url)); return { raw: b.length, gzip: gzipSync(b, { level: 9 }).length }; };
  const sizes = {};
  for (const a of APPS) sizes[a] = { wasm: await size(`${a}.wasm`), js: await size(`${a}.js`) };
  const ms = {};
  for (const [n, t] of Object.entries(times)) {
    ms[n] = {};
    for (const a of APPS) ms[n][a] = { script: +median(t[a].script).toFixed(3), layout: +median(t[a].layout).toFixed(3) };
  }
  await writeFile(new URL("results.json", import.meta.url), JSON.stringify({
    date: new Date().toISOString(), chromium: browser.version(), cpu: os.cpus()[0].model,
    opt: process.env.OPT || "z", samples: SAMPLES, warmup: WARMUP, sizes, median_ms: ms, samples_ms: times }, null, 1) + "\n");
  console.table(Object.fromEntries(Object.entries(ms).map(([n, v]) => [n, {
    "platelets script": v.platelets.script, "web script": v.web.script, "platelets +layout": v.platelets.layout, "web +layout": v.web.layout }])));
  console.log(JSON.stringify(sizes));
} finally { await browser.close(); server.close(); }
