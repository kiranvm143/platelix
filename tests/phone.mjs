// Every example on the screen of a small phone, with a finger: nothing is wider than the screen,
// what can be pressed is large enough, and a tap does what a click does.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const browser = await chromium.launch();
const firefox = browser.browserType().name() === "firefox";
const phone = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, ...(firefox ? {} : { isMobile: true }) };
const wrong = [];
let seen = 0;
try {
  for (const app of ["todo", "shop", "signup", "pages", "ranking", "kit", "gallery", "log", "motion", "files", "connect", "steady", "languages", "draw", "board", "office", "offline"]) {
    const server = await serve(app), context = await browser.newContext(phone), page = await context.newPage();
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(() => document.querySelectorAll("button, a, input").length > 0, null, { timeout: 15000 });
      await page.waitForTimeout(300);
      seen++;
      const over = await page.evaluate(() => {
        const wide = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= wide + 1) return null;
        const el = [...document.body.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > wide + 1).at(-1);
        return `${document.documentElement.scrollWidth} px wide, because of <${el?.localName} class="${el?.className}"> ${el?.textContent.slice(0, 30)}`;
      });
      if (over) wrong.push(`${app}: ${over}`);
      // 24 px is what WCAG 2.2 asks for; links inside a sentence are excepted there too.
      const small = await page.evaluate(() => [...document.querySelectorAll("button, select, [role=button], [role=tab], input:not([type=hidden])")].filter((e) => {
        const b = (e.closest("label") ?? e).getBoundingClientRect(), own = e.getBoundingClientRect();
        return own.width > 0 && e.checkVisibility() && Math.min(Math.max(b.width, own.width), Math.max(b.height, own.height)) < 24;
      }).map((e) => `<${e.localName}> ${(e.getAttribute("aria-label") ?? e.textContent).slice(0, 30)}`));
      if (small.length) wrong.push(`${app}: too small for a finger: ${small.join(", ")}`);
    } catch (e) { wrong.push(`${app}: ${e.message.split("\n")[0]}`); }
    finally { await context.close(); server.close(); }
  }
  // The component kit, for a finger: 44 pixels to press, and text to type in of 16 pixels or more, as an
  // iPhone zooms into the page for anything smaller. Firefox without a window has no finger to offer.
  for (const [app, open] of firefox ? [] : [["kit", ".menu > button"], ["office", ".date-line button"]]) {
    // Safari gives the cursor to a pressed button only if its tabindex is written out. So does this page.
    const server = await serve(app), context = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 } }), page = await context.newPage();
    await page.addInitScript(() => addEventListener("mousedown", (e) => {
      const n = e.target.closest?.("button:not([tabindex])"), up = n?.parentElement.closest("[tabindex]");
      if (n) { e.preventDefault(); if (up) up.focus(); else document.activeElement?.blur(); }
    }));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const button = page.locator(open).first(), box = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
    await button.tap();
    await box.waitFor();
    const bad = await page.evaluate(() => [...document.querySelectorAll(".menu button, .tabs button, .tree button, .sortable button, .date-line :is(input, button), .calendar-top button, .combobox input, .toast button")].filter((e) => {
      const b = e.getBoundingClientRect();
      return e.checkVisibility() && (b.height < 43.5 || (e.localName === "input" && parseFloat(getComputedStyle(e).fontSize) < 16));
    }).map((e) => `<${e.localName}> ${(e.getAttribute("aria-label") ?? e.textContent).slice(0, 30)}`));
    assert.deepEqual(bad, [], `${app}: for a finger`);
    const place = await box.boundingBox();
    assert.ok(place.x >= 0 && place.x + place.width <= 320, `${app}: what opens fits a screen of 320 (${JSON.stringify(place)})`);
    await button.tap();
    await box.waitFor({ state: "hidden" });
    await page.waitForTimeout(100);
    assert.equal(await box.isVisible(), false, `${app}: the button that opens it closes it too`);
    await context.close(); server.close();
  }
  // A tap is a click, also twice in a row.
  const server = await serve("todo"), context = await browser.newContext(phone), page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByPlaceholder("What needs doing?").tap();
  await page.keyboard.type("Buy milk");
  await page.getByRole("button", { name: "Add" }).tap();
  await page.getByRole("checkbox", { name: "Buy milk" }).tap();
  assert.ok(await page.getByRole("checkbox", { name: "Buy milk" }).isChecked(), "a tap ticks it");
  await context.close(); server.close();
} finally { await browser.close(); }
assert.deepEqual(wrong, []);
console.log(`ok: ${seen} examples on a phone of 360 by 640`);
