// Compares the entry with the reference one, step by step, in Chromium. JSFB is a checkout of
// github.com/krausest/js-framework-benchmark with this entry in frameworks/keyed/platelix, and its
// server runs (`npm start`). Their own checks: `npm run rebuild-ci keyed/platelix`.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = process.env.JSFB_URL ?? "http://localhost:8080";
const browser = await chromium.launch();
try {
  const open = async (name) => {
    const page = await browser.newPage();
    page.on("pageerror", (e) => { throw e; });
    await page.goto(`${at}/frameworks/keyed/${name}/index.html`);
    await page.locator("#add").waitFor();
    return page;
  };
  const pages = [await open("vanillajs"), await open("platelix")];
  // The words are drawn by chance, the name of the entry differs, and space between tags says nothing.
  const look = (page) => page.evaluate(() => {
    const copy = document.querySelector("#main").cloneNode(true);
    copy.querySelector("h1").textContent = "";
    for (const a of copy.querySelectorAll("td.col-md-4 a")) a.textContent = a.textContent.replace(/^\S+ \S+ \S+?(?=( !!!)*$)/, "words");
    const tell = (n) => n.nodeType === 3 ? n.data.trim() : n.nodeType === 8 ? "" : `<${n.localName}${[...n.attributes].filter((x) => x.value || x.name !== "class").map((x) => ` ${x.name}="${x.value}"`).sort().join("")}>${[...n.childNodes].map(tell).join("")}</>`;
    return tell(copy);
  });
  const row = (n, what) => `#tbody tr:nth-child(${n}) ${what}`;
  const steps = ["#run", "#update", row(2, "td:nth-child(2) a"), row(5, "td:nth-child(2) a"), "#swaprows", row(4, "td:nth-child(3) a span"), "#add", "#update", "#run", "#runlots", "#swaprows", row(9000, "td:nth-child(3) a span"), "#clear", "#add"];
  assert.equal(await look(pages[1]), await look(pages[0]), "at the start");
  for (const step of steps) {
    for (const page of pages) await page.evaluate((s) => document.querySelector(s).click(), step);
    const [want, got] = [await look(pages[0]), await look(pages[1])];
    let i = 0;
    while (i < want.length && want[i] === got[i]) i++;
    assert.ok(want === got, `after ${step}: ${got.slice(i - 80, i + 80)}\nand not ${want.slice(i - 80, i + 80)}`);
  }
  console.log(`ok: the same page as vanillajs after all ${steps.length} steps`);
} finally { await browser.close(); }
