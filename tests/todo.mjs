// Drives the to-do app in real Chromium. Run after scripts/build.sh.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("todo");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  const field = page.getByLabel("New task"), add = page.getByRole("button", { name: "Add" });
  await add.waitFor();
  assert.equal(await add.isDisabled(), true);
  assert.equal(await page.getByRole("status").count(), 0);
  for (const t of ["Milk", "<b>bold</b>", "दूध आणा"]) { await field.fill(t); await add.click(); }
  assert.equal(await field.inputValue(), "");
  assert.deepEqual(await page.locator("li span").allTextContents(), ["Milk", "<b>bold</b>", "दूध आणा"]);
  assert.equal(await page.getByRole("status").textContent(), "3 left");
  await page.evaluate(() => { document.querySelectorAll("li")[2].mark = "same"; });
  await page.getByRole("checkbox").nth(1).check();
  assert.equal(await page.getByRole("status").textContent(), "2 left");
  assert.equal(await page.locator("li").nth(1).getAttribute("class"), "done");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.getByRole("button", { name: "Remove" }).first().click();
  assert.equal(await page.locator("li").count(), 2);
  assert.equal(await page.evaluate(() => document.querySelectorAll("li")[1].mark), "same");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Remove" }).first().click();
  assert.equal(await page.getByRole("status").count(), 0);
  assert.deepEqual(errors, []);
  console.log("ok: to-do app in Chromium");
} finally { await browser.close(); server.close(); }
