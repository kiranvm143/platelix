// Sorting a table in real Chromium: the cursor stays on what was pressed while its row moves.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("ranking");
const browser = await chromium.launch();
try {
  // The second round is for browsers without moveBefore.
  for (const old of [false, true]) {
    const page = await browser.newPage(), errors = [];
    if (old) await page.addInitScript(() => { delete Element.prototype.moveBefore; });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/`);
    const names = () => page.locator("tbody td:first-child").allTextContents();
    const points = page.getByRole("button", { name: "Points" });
    await points.click();
    assert.deepEqual(await names(), ["Zoya", "Meera", "Arjun", "Dev"]);
    assert.equal(await page.locator("[aria-sort]").count(), 1);
    await points.press("Enter");
    assert.equal(new URL(page.url()).search, "?by=points&dir=desc");
    assert.equal(await page.getByRole("columnheader", { name: "Points" }).getAttribute("aria-sort"), "descending");
    assert.equal(await points.evaluate((b) => b === document.activeElement), true);
    await page.getByRole("button", { name: "Player" }).click();
    assert.equal(await page.locator("[aria-sort]").count(), 1);
    await points.click();
    // By keyboard only, up and down the table: each press lands on the same button.
    const add = page.getByRole("button", { name: "Add 5 to Zoya" });
    await add.focus();
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Enter");
      assert.equal(await add.evaluate((b) => b === document.activeElement), true, `press ${i + 1}, ${old ? "insertBefore" : "moveBefore"}`);
    }
    assert.equal((await names()).at(-1), "Zoya");
    // A timer that is called off does not run.
    const zoya = page.locator("tbody tr", { hasText: "Zoya" }).locator("td").nth(1);
    await page.getByRole("button", { name: "Start the game" }).click();
    await page.waitForFunction(() => /Zoya(19|2\d)/.test(document.body.textContent));
    await page.getByRole("button", { name: "Stop the game" }).click();
    const stopped = await zoya.textContent();
    await page.waitForTimeout(500);
    assert.equal(await zoya.textContent(), stopped);
    await page.reload();
    await page.locator("tbody tr").first().waitFor();
    assert.equal((await names()).length, 4);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("ok: sorting keeps the cursor, with and without moveBefore");
} finally { await browser.close(); server.close(); }
