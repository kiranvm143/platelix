// Motion in real Chromium: parts that leave finish first, and are out of reach meanwhile.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("motion");
const browser = await chromium.launch();
try {
  const url = `http://localhost:${server.address().port}`;
  const open = async (options) => {
    const page = await browser.newPage(options), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await page.getByRole("heading", { name: "Queue" }).waitFor();
    // Wait for what a person sees when nothing moves any more.
    page.still = () => page.evaluate(() => Promise.allSettled(document.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => new Promise(requestAnimationFrame)));
    page.press = (name) => page.getByRole("button", { name, exact: true }).click();
    page.names = () => page.locator("li").evaluateAll((all) => all.map((n) => n.firstChild.data));
    await page.still();
    return [page, errors];
  };
  const [page, errors] = await open();

  // --- a row that leaves ---
  const midway = await page.evaluate(async () => {
    const row = document.querySelectorAll("li")[1], button = row.querySelector("button:last-child"), below = document.querySelectorAll("li")[2];
    button.focus();
    button.click();
    const start = { there: row.isConnected, leaving: row.hasAttribute("data-leaving"), inert: row.inert, held: row.contains(document.activeElement) };
    await new Promise((ok) => setTimeout(ok, 80));
    const box = row.getBoundingClientRect(), hit = document.elementFromPoint(box.x + 5, box.y + 5);
    start.fading = Number(getComputedStyle(row).opacity);
    start.pressed = row.contains(hit);
    const was = below.getBoundingClientRect().top;
    while (row.isConnected) await new Promise(requestAnimationFrame);
    // The gap closes by sliding, not at once.
    start.slides = was - below.getBoundingClientRect().top;
    start.gap = box.height;
    return start;
  });
  assert.equal(midway.there && midway.leaving && midway.inert, true);
  assert.equal(midway.held, false, "the cursor is not left in it");
  assert.ok(midway.fading > 0 && midway.fading < 1, `opacity ${midway.fading}`);
  assert.equal(midway.pressed, false);
  assert.ok(midway.slides < midway.gap / 2, `closed ${midway.slides} of ${midway.gap} at once`);
  await page.still();
  assert.deepEqual(await page.names(), ["Monsoon", "Paper boats", "Low tide"]);

  // --- moving, also when interrupted ---
  await page.evaluate(() => { for (const n of [1, 2]) document.querySelectorAll("li")[n].mark = n; });
  await page.press("Raise Low tide");
  const moving = await page.locator("li").nth(1).evaluate((n) => [n.mark, n.getAnimations().length]);
  // WebKit counts what moves in a way of its own.
  assert.ok(moving[0] === 2 && moving[1] >= 1, `the same element, on its way: ${moving}`);
  await page.press("Raise Low tide");
  await page.still();
  assert.deepEqual(await page.names(), ["Low tide", "Monsoon", "Paper boats"]);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("li")].every((n) => getComputedStyle(n).transform === "none")), true);

  // --- in and out faster than the animation ---
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((n) => n.textContent === "Help"); for (let i = 0; i < 7; i++) b.click(); });
  assert.equal(await page.evaluate(() => document.querySelectorAll("#help").length), 1, "ids stay unique");
  assert.equal(await page.evaluate(() => document.getElementById("help").hasAttribute("data-leaving")), false);
  await page.still();
  await page.still();
  assert.equal(await page.getByText("Raise a song to hear it sooner.").count(), 1);

  // --- a dialog closes at once for the person, and fades for the eye ---
  await page.press("Clear");
  await page.still();
  await page.press("Yes, clear it");
  const gone = await page.evaluate(() => ({ modal: !!document.querySelector("dialog:modal"), there: !!document.querySelector("dialog"), focus: document.activeElement.textContent }));
  // Only Chromium fades it. Others take it away at once.
  assert.deepEqual(gone, { modal: false, there: browser.browserType().name() === "chromium", focus: "Clear" });
  await page.still();
  await page.still();
  assert.equal(await page.locator("dialog").count(), 0);
  assert.equal(await page.locator("li").count(), 0);

  // --- pages cross-fade, and arrive with the cursor where it should be ---
  await page.getByRole("link", { name: "About" }).click();
  await page.waitForFunction(() => document.getAnimations({ subtree: true }).some((a) => a.effect?.pseudoElement?.startsWith("::view-transition")));
  await page.still();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "About");
  await page.goBack();
  await page.getByRole("heading", { name: "Queue" }).waitFor();
  await page.still();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.evaluate(() => { for (const n of document.querySelectorAll("nav a")) n.click(); document.querySelectorAll("nav a")[1].click(); });
  await page.getByRole("heading", { name: "About" }).waitFor();
  assert.deepEqual(errors, [], "one page after another, faster than they fade");

  // --- for those who asked for less motion ---
  const [calm, wrong] = await open({ reducedMotion: "reduce" });
  await calm.press("Remove Monsoon");
  assert.deepEqual(await calm.names(), ["Night train", "Paper boats", "Low tide"], "gone at once");
  await calm.press("Raise Low tide");
  await calm.getByRole("link", { name: "About" }).click();
  assert.equal(await calm.evaluate(() => document.getAnimations({ subtree: true }).length), 0);
  assert.deepEqual(wrong, []);
  console.log("ok: parts fade out first and out of reach, rows slide, pages cross-fade, and nothing moves for those who ask");
} finally { await browser.close(); server.close(); }
