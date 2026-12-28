// The component kit in real Chromium, mostly by keyboard. What a native test cannot see: where
// the browser itself puts the cursor, whether the page scrolls, and what is really visible.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("kit");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 420 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const item = (name) => page.getByRole("menuitem", { name });
  const at = () => page.evaluate(() => document.activeElement.textContent);
  const key = (k) => page.keyboard.press(k);
  const names = () => page.locator("tbody td:first-child").allTextContents();

  // --- menu ---
  const more = button("More");
  await more.focus();
  const top = await page.evaluate(() => scrollY);
  await key("ArrowDown");
  assert.equal(await at(), "Copy names");
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  const box = await page.getByRole("menu").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, "the menu fits on a phone");
  await key("ArrowUp");
  assert.equal(await at(), "Remove everyone");
  assert.equal(await page.evaluate(() => scrollY), top, "the arrow keys move the choice, not the page");
  await key("c");
  assert.equal(await at(), "Copy names");
  await key("Escape");
  assert.equal(await at(), "More");
  assert.equal(await item("Copy names").isVisible(), false);
  await key("Enter");
  await key("Tab");
  assert.equal(await item("Copy names").isVisible(), false, "leaving with Tab closes it");
  await more.click();
  assert.equal(await item("Copy names").isVisible(), true);
  await page.getByRole("heading", { name: "Team" }).click();
  assert.equal(await item("Copy names").isVisible(), false, "pressing elsewhere closes it");
  await more.click();
  await more.click();
  assert.equal(await item("Copy names").isVisible(), false, "its own button closes it");
  await more.click();
  await item("Remove everyone").click();
  await page.getByRole("dialog").waitFor();
  await key("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await at(), "More", "after the dialog, back to the menu's button");

  // --- combobox ---
  const person = page.getByRole("combobox", { name: "Person" });
  await person.pressSequentially("a");
  assert.equal(await page.getByRole("option").count(), 8);
  for (let i = 0; i < 8; i++) await key("ArrowDown");
  const active = page.locator('[role=option][aria-selected="true"]');
  assert.equal(await active.textContent(), "Zoya");
  assert.equal(await person.getAttribute("aria-activedescendant"), await active.getAttribute("id"));
  assert.equal(await active.evaluate((n) => { const a = n.getBoundingClientRect(), b = n.parentNode.getBoundingClientRect(); return a.bottom <= b.bottom + 1; }), true, "scrolled into view");
  assert.equal(await person.evaluate((n) => n === document.activeElement), true);
  await key("Enter");
  assert.equal(await person.inputValue(), "Zoya");
  assert.deepEqual(await names(), ["Dev", "Priya"], "Enter picked, and did not send the form");
  await key("Enter");
  assert.deepEqual(await names(), ["Dev", "Priya", "Zoya"]);
  await person.fill("mee");
  await page.getByRole("option", { name: "Meera" }).click();
  assert.equal(await person.inputValue(), "Meera");
  assert.equal(await person.evaluate((n) => n === document.activeElement), true);
  await person.fill("e");
  await key("Tab");
  assert.equal(await page.getByRole("option").first().isVisible(), false);
  // A letter still being composed, as with Hindi or Japanese keyboards, is left alone.
  await person.fill("dev");
  await key("ArrowDown");
  await person.evaluate((n) => n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true })));
  assert.equal(await person.inputValue(), "dev");
  await key("Escape");

  // --- tabs ---
  const tab = (name) => page.getByRole("tab", { name });
  await tab("Members").focus();
  await key("ArrowRight");
  assert.equal(await at(), "About");
  assert.equal(await page.getByRole("tabpanel", { name: "About" }).textContent(), "Owners can add and remove people.");
  await key("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.role), "tabpanel");
  await key("Shift+Tab");
  assert.equal(await at(), "About", "one stop for the whole row");
  await key("Home");
  assert.equal(await tab("Members").getAttribute("aria-selected"), "true");

  // --- sorting ---
  await button("Name").focus();
  await key("Enter");
  assert.deepEqual(await names(), ["Zoya", "Priya", "Dev"]);
  assert.equal(await page.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort"), "descending");

  // --- toasts ---
  await button("Remove Dev").click();
  const toast = page.getByRole("region", { name: "Notifications" });
  assert.equal(await toast.getByText("Removed Dev").isVisible(), true);
  await toast.getByRole("button", { name: "Undo" }).click();
  assert.deepEqual(await names(), ["Zoya", "Priya", "Dev"]);
  assert.equal(await toast.evaluate((n) => n === document.activeElement), true, "the cursor is not lost with the button");
  await page.clock.install();
  await more.click();
  await item("Copy names").click();
  const copied = toast.getByText("Copied");
  await copied.waitFor();
  await page.clock.runFor(5000);
  await copied.hover();
  await page.clock.runFor(20000);
  assert.equal(await copied.isVisible(), true, "it waits under the pointer");
  await page.mouse.move(5, 5);
  await page.clock.runFor(5000);
  assert.equal(await copied.isVisible(), true);
  // The oldest goes first, "Added Zoya", and the next two seconds later.
  await page.clock.runFor(1500);
  await toast.getByText("Added Zoya").waitFor({ state: "detached" });
  assert.equal(await copied.isVisible(), true);
  await page.clock.runFor(2000);
  await copied.waitFor({ state: "detached" });
  if (process.env.SHOT) {
    await button("Remove Dev").click();
    await more.click();
    await page.screenshot({ path: process.env.SHOT });
  }
  assert.deepEqual(errors, []);
  console.log("ok: menu, combobox, tabs, sorting and toasts in Chromium");
} finally { await browser.close(); server.close(); }
