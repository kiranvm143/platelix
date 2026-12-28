// The date picker, the tree and the grid in real Chromium, by keyboard and in both directions.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("office");
const browser = await chromium.launch();
const errors = [];
let until;
const open = async (locale) => {
  const page = await (await browser.newContext({ locale, timezoneId: "Asia/Kolkata", viewport: { width: 390, height: 700 } })).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/favicon/.test(m.location().url)) errors.push(m.text()); });
  await page.clock.setFixedTime(new Date("2026-12-28T10:00:00Z"));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByRole("tree").waitFor();
  const at = () => page.evaluate(() => { const n = document.activeElement; return n.getAttribute("aria-label") ?? n.textContent; });
  until = async (want, what) => { for (const end = Date.now() + 3000; Date.now() < end && (await what()) !== want;) await page.waitForTimeout(10); assert.equal(await what(), want); };
  return { page, at, on: (want) => until(want, at), key: (k) => page.keyboard.press(k), button: (name) => page.getByRole("button", { name, exact: true }) };
};
try {
  let { page, at, on, key, button } = await open("en-US");

  // --- tree ---
  const entry = (name) => page.getByRole("treeitem", { name, exact: true });
  await key("Tab");
  await key("Tab");
  assert.equal(await at(), "Pune", "the Tab key goes to the entry in use");
  await key("ArrowRight");
  await entry("Building A").waitFor();
  assert.equal(await entry("Building A").getAttribute("aria-level"), "3");
  assert.equal(await entry("Pune").getAttribute("aria-expanded"), "true");
  await key("ArrowRight");
  await on("Building A");
  await key("Enter");
  await page.getByText("To: Building A").waitFor();
  const down = await page.evaluate(() => scrollY);
  await key("End");
  await on("Warehouse");
  await key("o");
  await on("Offices");
  await key("ArrowLeft");
  await entry("Pune").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => scrollY), down, "the arrow keys move the choice, not the page");
  await key("Tab");
  assert.equal(await page.getByRole("treeitem").evaluateAll((all) => all.includes(document.activeElement)), false, "one Tab leaves the tree");

  // --- grid ---
  const cell = (name) => page.getByRole("gridcell", { name, exact: true });
  await cell("Desk 1").click();
  assert.equal(await page.getByRole("grid", { name: "Items" }).getAttribute("aria-rowcount"), "301");
  assert.ok(await page.locator(".grid tbody tr").count() < 60, "only rows near the visible part exist");
  await key("ArrowRight");
  await on("7");
  await key("Enter");
  await on("Amount");
  await page.keyboard.type("x");
  await key("Enter");
  await page.getByText("Write a whole number.").first().waitFor();
  await on("Amount");
  await page.keyboard.type("12");
  await key("Enter");
  await on("12");
  await page.getByText("Total: 6,097,000").waitFor();
  await key("F2");
  await page.keyboard.type("99");
  await key("Escape");
  await on("12");
  await key("Tab");
  assert.equal(await page.getByRole("gridcell").evaluateAll((all) => all.some((c) => c.contains(document.activeElement))), false, "one Tab leaves the grid");
  // A press elsewhere saves too.
  await cell("12").click();
  await cell("12").click();
  await page.keyboard.type("7");
  await cell("Desk 4").click();
  await page.getByText("Total: 6,092,000").waitFor();
  await on("Desk 4");
  // Far down, where the rows did not exist at first.
  for (let i = 0; i < 12; i++) await key("PageDown");
  await on("Chair 65");
  const seen = () => page.evaluate(() => { const a = document.activeElement.getBoundingClientRect(), b = document.querySelector(".scroll-area").getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; });
  await until(true, seen); // the cell with the cursor can be seen
  // The row with the cursor has been scrolled far away by hand; the next key brings it back.
  await page.locator(".scroll-area").evaluate((n) => { n.scrollTop = 0; });
  await page.waitForTimeout(200);
  await key("ArrowDown");
  await on("Chair 68");
  await until(true, seen);
  // Sorting keeps the cursor on the heading and the cell to come back to.
  await button("Price").click();
  assert.equal(await page.getByRole("columnheader", { name: "Price" }).getAttribute("aria-sort"), "ascending");
  assert.equal(await at(), "Price");

  // --- date picker ---
  const field = page.getByLabel("Deliver on");
  await field.fill("2/3/2027");
  await key("Tab");
  assert.equal(await field.inputValue(), "02/03/2027");
  await key("Enter");
  await on("Wednesday, February 3, 2027");
  const box = await page.locator(".calendar").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 700, "the calendar fits on a phone");
  await key("PageDown");
  await on("Wednesday, March 3, 2027");
  await key("PageDown");
  await on("Sunday, March 28, 2027"); // the last of the 90 days
  await key("PageUp");
  await on("Sunday, February 28, 2027");
  await key("End");
  await on("Saturday, March 6, 2027");
  await key("Escape");
  await on("Choose a date, 02/03/2027");
  assert.equal(await page.locator(".calendar").isVisible(), false);
  await key("Enter");
  await key("ArrowRight");
  await key("Enter");
  assert.equal(await field.inputValue(), "02/04/2027");
  await field.click();
  await button("Choose a date, 02/04/2027").click();
  await button("Next month").click();
  await page.locator(".calendar").getByText("March 2027").waitFor();
  await page.getByRole("heading", { name: "Order desk" }).click();
  await page.locator(".calendar").waitFor({ state: "hidden" });
  await field.fill("12/28/2026");
  await key("Tab");
  await page.getByText("The nearest date is 12/29/2026.").waitFor();
  assert.equal(await field.getAttribute("aria-invalid"), "true");
  await field.fill("");
  await button("Send order").click();
  await page.getByText("Choose a delivery date.").waitFor();
  assert.equal(await field.evaluate((n) => n === document.activeElement), true, "the cursor goes to the error");
  await field.fill("1/5/2027");
  await button("Send order").click();
  await page.getByText("Ordered for January 5, 2027").waitFor();

  // --- from right to left ---
  await page.getByRole("combobox").selectOption("ar");
  assert.equal(await page.locator(".date-line input").inputValue(), "05/01/2027", "a date is written anew in the language");
  await page.locator(".date-line button").click();
  const full = (m, d) => new Intl.DateTimeFormat("ar-u-ca-gregory", { dateStyle: "full", timeZone: "UTC" }).format(Date.UTC(2027, m, d));
  await on(full(0, 5));
  await key("ArrowLeft");
  await on(full(0, 6));
  await key("Home");
  await on(full(0, 2)); // Saturday
  await key("Escape");
  await page.getByRole("treeitem").first().focus();
  await key("ArrowLeft");
  await page.getByRole("treeitem", { name: "بونه" }).waitFor();
  await page.getByRole("gridcell").first().click();
  await key("ArrowLeft");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value.split(" ")[2]), "2");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing sticks out");
  assert.deepEqual(errors, []);
  console.log("ok: date picker, tree and grid in Chromium, in both directions");
} finally {
  await browser.close();
  server.close();
}
