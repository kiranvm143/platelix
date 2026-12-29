// The parts of the kit that examples/gallery shows, in real Chromium: by keyboard, by pointer, with
// a finger, from right to left, and against axe-core's rules in light and dark.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const require = createRequire(import.meta.url), { chromium } = require("playwright");
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const server = await serve("gallery"), browser = await chromium.launch(), errors = [];
const open = async (options) => {
  const page = await browser.newPage(options);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/favicon/.test(m.location().url)) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByRole("heading", { name: "Component gallery" }).waitFor();
  return page;
};
const audit = async (page, what) => {
  await page.evaluate(() => Promise.allSettled(document.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === 1).map((a) => a.finished)));
  await page.addStyleTag({ content: ".kit-skeleton, .kit-spinner::before { animation: none !important }" });
  await page.evaluate(axe);
  const found = await page.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => n.html.slice(0, 140)).join("\n   ")}`));
  assert.deepEqual(found, [], what);
};
try {
  const page = await open({ viewport: { width: 1000, height: 800 } });
  const key = (k) => page.keyboard.press(k), button = (name) => page.getByRole("button", { name, exact: true });
  const at = () => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent);
  await audit(page, "light");

  // --- on or off ---
  const alerts = page.getByRole("switch", { name: "Notifications" });
  await alerts.focus();
  await key("Space");
  assert.equal(await alerts.isChecked(), false);
  await page.getByText("Notifications", { exact: true }).click();
  assert.equal(await alerts.isChecked(), true, "its label works too");
  await page.getByRole("radio", { name: "Week" }).focus();
  await key("ArrowRight");
  assert.equal(await page.getByRole("radio", { name: "Month" }).isChecked(), true);

  // --- numbers ---
  const volume = page.getByRole("slider", { name: "Volume" });
  await volume.focus();
  await key("ArrowRight");
  await page.locator("output", { hasText: "45" }).waitFor();
  await key("End");
  assert.equal(await volume.inputValue(), "100");
  const seats = page.getByRole("spinbutton", { name: "Seats" });
  await page.locator(".kit-number button").last().click();
  assert.equal(await seats.inputValue(), "3");
  await seats.fill("50");
  await key("Tab");
  assert.equal(await seats.inputValue(), "8", "brought down to the most");
  await seats.fill("50");
  await key("Tab");
  assert.equal(await seats.inputValue(), "8", "also when the number stays the same");

  // --- chips ---
  const tags = page.getByRole("textbox", { name: "Tags" }), chips = () => page.locator(".kit-chip").evaluateAll((all) => all.map((n) => n.firstChild.data));
  await tags.pressSequentially("hot,cold");
  assert.deepEqual(await chips(), ["tea", "green", "hot"]);
  assert.equal(await tags.inputValue(), "cold");
  await key("Enter");
  await key("Backspace");
  await key("Backspace");
  assert.deepEqual(await chips(), ["tea", "green"]);
  await button("Remove: tea").click();
  assert.deepEqual(await chips(), ["green"]);
  assert.equal(await tags.evaluate((n) => n === document.activeElement), true, "the cursor is not lost with the button");

  // --- files ---
  await page.getByLabel("Photos", { exact: true }).first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await page.getByText("a.png", { exact: true }).waitFor();
  await page.locator(".kit-files").evaluate((n) => {
    const d = new DataTransfer();
    d.items.add(new File(["x"], "b.png"));
    n.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  });
  await page.getByText("b.png", { exact: true }).waitFor();

  // --- tooltip ---
  const copy = button("Copy"), tip = page.locator(".kit-tip");
  assert.equal(await tip.isVisible(), false);
  await copy.hover();
  await tip.waitFor();
  const a = await copy.boundingBox(), b = await tip.boundingBox();
  assert.ok(b.y + b.height <= a.y + 1 && b.x < a.x + a.width && b.x + b.width > a.x, "above its button");
  assert.equal(await copy.evaluate((n) => document.getElementById(n.getAttribute("aria-describedby")).textContent), "Copies the address of this page");
  await page.mouse.move(2, 2);
  await tip.waitFor({ state: "hidden" });
  await copy.focus();
  await tip.waitFor();
  await key("Escape");
  await tip.waitFor({ state: "hidden" });

  // --- pages ---
  const pages = page.getByRole("navigation", { name: "Orders" }), shown = async () => (await pages.locator("li").allTextContents()).join(" ");
  assert.equal(await shown(), "1 … 5 6 7 … 12");
  await pages.getByRole("button", { name: "12" }).click();
  assert.equal(await shown(), "1 … 8 9 10 11 12");
  assert.equal(await pages.locator("[aria-current=page]").textContent(), "12");
  await pages.getByRole("button", { name: "Next" }).click({ force: true });
  assert.equal(await pages.locator("[aria-current=page]").textContent(), "12", "there is no page after the last");
  await pages.getByRole("button", { name: "Previous" }).click();
  assert.equal(await pages.locator("[aria-current=page]").textContent(), "11");

  // --- over the page ---
  await button("Delete the list").click();
  const ask = page.getByRole("alertdialog", { name: "Delete this list?" });
  await ask.waitFor();
  assert.equal(await at(), "Keep it", "the cursor starts on the safe answer");
  await audit(page, "a question");
  await key("Escape");
  await ask.waitFor({ state: "detached" });
  assert.equal(await at(), "Delete the list");
  assert.equal(await page.getByText("Deleted", { exact: true }).count(), 0);
  await key("Enter");
  await ask.getByRole("button", { name: "Delete" }).click();
  await page.getByText("Deleted", { exact: true }).waitFor();
  await button("Open the basket").click();
  const drawer = page.getByRole("dialog", { name: "Basket" });
  await drawer.evaluate((n) => Promise.all(n.getAnimations().map((x) => x.finished)));
  const box = await drawer.boundingBox();
  assert.ok(Math.abs(box.x + box.width - 1000) < 2 && box.height === 800, `at the side, from top to bottom: ${JSON.stringify(box)}`);
  await key("Escape");
  await drawer.waitFor({ state: "detached" });
  await page.getByText("How long does delivery take?", { exact: true }).click();
  await page.getByText("Can I send it back?", { exact: true }).click();
  assert.deepEqual(await page.locator(".kit-folds details").evaluateAll((all) => all.map((n) => n.open)), [false, true], "one at a time");

  // --- slides ---
  const dots = page.locator(".kit-dots button"), top = async () => page.evaluate(() => scrollY);
  await dots.nth(2).scrollIntoViewIfNeeded();
  const was = await top();
  await dots.nth(2).click();
  await page.locator(".kit-dots button:nth-child(3)[aria-current=true]").waitFor();
  assert.equal(await top(), was, "only the slides move, not the page");
  await page.locator(".kit-slides").focus();
  await key("ArrowLeft");
  await page.locator(".kit-dots button:nth-child(2)[aria-current=true]").waitFor();
  await page.close();

  await audit(await open({ viewport: { width: 1000, height: 800 }, colorScheme: "dark" }), "dark");

  // --- a phone, also from right to left ---
  const phone = await open({ viewport: { width: 360, height: 700 }, hasTouch: true, isMobile: true });
  for (const dir of ["ltr", "rtl"]) {
    await phone.evaluate((d) => { document.documentElement.dir = d; }, dir);
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no wider than a phone, ${dir}`);
    await phone.locator(".kit-dots button").nth(1).tap();
    await phone.locator(".kit-dots button:nth-child(2)[aria-current=true]").waitFor();
    await phone.locator(".kit-dots button").nth(0).tap();
    await phone.locator(".kit-dots button:nth-child(1)[aria-current=true]").waitFor();
  }
  const small = await phone.evaluate(() => [...document.querySelectorAll(".gallery-show :is(button, input, summary)")].filter((n) => {
    const own = n.getBoundingClientRect(), b = (n.closest("label") ?? n).getBoundingClientRect();
    return n.checkVisibility() && own.width > 0 && Math.max(own.height, b.height) < 43.5;
  }).map((n) => n.outerHTML.slice(0, 90)));
  assert.deepEqual(small, [], "tall enough for a finger");
  assert.deepEqual(errors, []);
  console.log("ok: the rest of the kit in Chromium, by keyboard, pointer and finger, in light and dark");
} finally { await browser.close(); server.close(); }
