// Pages, links, history, loading and failed requests in real Chromium.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("shop");
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let fail = true;
  await page.route("**/products.json", (r) => fail ? r.fulfill({ status: 500, body: "no" }) : r.continue());
  await page.goto(base + "/");
  await page.getByRole("alert").waitFor();
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("link", { name: "Jaggery" }).waitFor();
  await page.evaluate(() => { window.same = true; });
  assert.equal(await page.getByRole("alert").count(), 0);
  assert.equal(await page.locator("li").count(), 3);

  const search = page.getByLabel("Search products");
  await search.fill("STEEL");
  assert.deepEqual(await page.locator("li a").allTextContents(), ["Steel tumbler"]);
  await search.fill("");
  assert.deepEqual(await page.locator("li a").allTextContents(), ["Filter coffee", "Jaggery", "Steel tumbler"]);

  await page.getByRole("link", { name: "Jaggery" }).click();
  await page.getByRole("heading", { name: "Jaggery" }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/item/2");
  await page.getByRole("button", { name: "Add to cart" }).click();
  assert.equal(await page.getByRole("status").textContent(), "1 in cart");
  await page.goBack();
  await page.getByRole("link", { name: "Jaggery" }).waitFor();
  assert.deepEqual(await page.getByRole("heading").allTextContents(), ["Products"]);
  assert.equal(await page.getByRole("status").textContent(), "1 in cart");
  assert.equal(await page.evaluate(() => window.same), true, "links must not reload the page");

  await page.goto(base + "/item/3");
  await page.getByRole("heading", { name: "Steel tumbler" }).waitFor();
  await page.goto(base + "/nowhere");
  await page.getByText("There is no such page.").waitFor();
  assert.deepEqual(errors, []);
  console.log("ok: shop in Chromium");
} finally { await browser.close(); server.close(); }
