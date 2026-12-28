// The looks that a new project starts with (css/start.css), on plain elements and on the component
// kit: readable in light and dark, nothing wider than a phone, and an app's own rules win.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const require = createRequire(import.meta.url), { chromium } = require("playwright");

const css = readFileSync(new URL("../css/start.css", import.meta.url), "utf8"), axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const browser = await chromium.launch();
let seen = 0;
try {
  for (const app of ["kit", "signup", "ranking", "todo", "files", "shop"]) for (const colorScheme of ["light", "dark"]) {
    const server = await serve(app), page = await browser.newPage({ viewport: { width: 360, height: 700 }, colorScheme });
    await page.route("**/*", async (r) => {
      if (r.request().resourceType() !== "document") return r.continue();
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace(/<style>[^]*?<\/style>/, () => `<style>${css}</style>`) });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => document.querySelector("button, input"));
    await page.waitForTimeout(300);
    await page.evaluate(axe);
    const wrong = await page.evaluate(() => axe.run({ runOnly: ["color-contrast", "target-size"], rules: { "target-size": { enabled: true } } }));
    assert.deepEqual(wrong.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 80)).join(", ")}`), [], `${app}, ${colorScheme}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${app} is wider than a phone`);
    seen++;
    await page.close(); server.close();
  }
  const page = await browser.newPage();
  await page.setContent(`<style>${css}</style><style>button { background: rgb(1, 2, 3) }</style><form><button>Go</button></form>`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("button")).backgroundColor), "rgb(1, 2, 3)");
} finally { await browser.close(); }
console.log(`ok: the looks of a new project, ${seen} times readable and no wider than a phone`);
