// A hundred thousand rows of differing height in real Chromium: how smooth, whether there are
// gaps, whether what is being read stays put, and where the cursor goes.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("log");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 700, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = `http://localhost:${server.address().port}`;
  await page.goto(base);
  const area = page.getByRole("region", { name: "Entries" });
  await area.waitFor();
  await page.evaluate(() => {
    window.frame = () => new Promise(requestAnimationFrame);
    // Every pixel row of the visible part belongs to a row of the list, and rows neither overlap nor gap.
    window.gaps = (area) => {
      const box = area.getBoundingClientRect(), rows = [...area.querySelectorAll("li:not([data-top])")].map((n) => n.getBoundingClientRect());
      let bad = 0;
      for (let i = 1; i < rows.length; i++) if (Math.abs(rows[i].top - rows[i - 1].bottom) > 0.1) bad++;
      if (rows[0].top > box.top + 1 || rows.at(-1).bottom < box.bottom - 1) bad++;
      return bad;
    };
  });
  const first = () => area.evaluate((a) => {
    const top = a.getBoundingClientRect().top;
    const row = [...a.querySelectorAll("li:not([data-top])")].find((n) => n.getBoundingClientRect().bottom > top + 1);
    return [Number(row.dataset.key), row.getBoundingClientRect().top - top];
  });
  const settled = () => page.evaluate(async () => { for (let i = 0; i < 4; i++) await window.frame(); });

  // --- smooth ---
  const run = (step, frames) => area.evaluate(async (a, [step, frames]) => {
    const times = [];
    let gaps = 0, last = await window.frame();
    for (let i = 0; i < frames; i++) {
      a.scrollTop += step;
      const now = await window.frame();
      times.push(now - last);
      last = now;
      // This runs before the list's own turn in the frame, so look at the end of it.
      await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0); });
      gaps += window.gaps(a) ? 1 : 0;
    }
    times.sort((x, y) => x - y);
    return { median: times[frames >> 1], p95: times[Math.floor(frames * 0.95)], worst: times.at(-1), late: times.filter((t) => t > 25).length, gaps, rows: a.querySelectorAll("li").length };
  }, [step, frames]);
  await settled();
  // Only Chromium can be slowed down.
  const chromiumOnly = browser.browserType().name() === "chromium";
  const cpu = chromiumOnly ? await page.context().newCDPSession(page) : { send: async () => {} };
  const runs = {};
  for (const slow of chromiumOnly ? [1, 4] : [1]) {
    await cpu.send("Emulation.setCPUThrottlingRate", { rate: slow });
    for (const [name, step] of [["down 120 px a frame", 120], ["down 400 px a frame", 400], ["up 120 px a frame", -120]]) {
      runs[`${name}${slow > 1 ? `, processor ${slow}x slower` : ""}`] = await run(step, 200);
    }
  }
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (process.env.SHOW) console.table(runs);
  for (const [name, r] of Object.entries(runs)) {
    assert.equal(r.gaps, 0, `${name}: gaps in ${r.gaps} frames`);
    assert.ok(r.rows < 60, `${name}: ${r.rows} rows`);
    // Other work on a shared machine can take a frame or two.
    assert.ok(r.late <= 10, `${name}: ${r.late} of 200 frames were late`);
  }

  // --- the ends ---
  const to = async (y) => { await area.evaluate((a, y) => { a.scrollTop = y; }, y); await settled(); };
  for (let i = 0; i < 3; i++) await to(1e9);
  assert.equal(await area.getByRole("listitem").last().getAttribute("aria-posinset"), "100000");
  assert.equal(await area.evaluate((a) => window.gaps(a)), 0);
  await to(0);
  assert.deepEqual(await first(), [1, 0]);

  // --- what is being read stays put ---
  // Far into rows never seen, then up: each guess above turns out wrong, and nothing may jump.
  // The second round is for browsers that do not anchor scrolling themselves.
  for (const anchor of ["auto", "none"]) {
    await area.evaluate((a, anchor) => { a.style.overflowAnchor = anchor; }, anchor);
    await to(anchor === "auto" ? 3_000_000 : 5_000_000);
    for (let i = 0; i < 40; i++) {
      const [key, y] = await first();
      const now = await area.evaluate(async (a, key) => {
        a.scrollTop -= 30;
        for (let i = 0; i < 3; i++) await window.frame();
        return a.querySelector(`[data-key="${key}"]`).getBoundingClientRect().top - a.getBoundingClientRect().top;
      }, key);
      assert.ok(Math.abs(now - y - 30) <= 1.5, `moved ${now - y} instead of 30 at step ${i}, anchoring ${anchor}`);
    }
    const before = await first();
    await page.getByRole("button", { name: "Add an entry" }).click();
    await settled();
    const after = await first();
    assert.equal(after[0], before[0], "a row added at the top does not push what is being read");
    assert.ok(Math.abs(after[1] - before[1]) <= 1.5, `${before} became ${after}, anchoring ${anchor}`);
  }

  // --- the cursor ---
  await to(0);
  const note = page.getByLabel("Note on entry 2", { exact: true });
  await note.fill("call");
  await to(2_000_000);
  assert.equal(await note.evaluate((n) => n === document.activeElement), true, "a field out of sight keeps the cursor");
  await page.keyboard.type(" back");
  await settled();
  assert.equal(await note.inputValue(), "call back");
  assert.equal(await note.isVisible(), true);
  assert.equal(await note.evaluate((n) => { const b = n.getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight; }), true, "typing brings it back into view, as in any page");
  assert.equal(await area.evaluate((a) => window.gaps(a)), 0);
  for (let i = 0; i < 30; i++) { await page.keyboard.press("Tab"); await page.evaluate(() => window.frame()); }
  await settled();
  assert.match(await page.evaluate(() => document.activeElement.ariaLabel), /Note on entry 17$/, "Tab walks on through rows that did not exist");

  // --- going to a row ---
  await page.getByLabel("Entry", { exact: true }).fill("77777");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await settled();
  const box = await area.locator('[data-key="77777"]').boundingBox(), view = await area.boundingBox();
  assert.ok(box.y >= view.y && box.y + box.height <= view.y + view.height, "the row is in view");
  assert.equal(await area.evaluate((a) => window.gaps(a)), 0);

  // --- a table that scrolls with the page ---
  await page.getByRole("link", { name: "Table" }).click();
  await settled();
  const cell = page.locator("tbody tr").first().locator("td").first();
  const wide = await cell.evaluate((n) => n.offsetWidth);
  await page.evaluate(() => scrollTo(0, 2_000_000));
  await settled();
  const seen = await page.evaluate(() => document.elementFromPoint(100, 350).closest("tr")?.ariaRowIndex);
  assert.ok(Number(seen) > 30000, `row ${seen} is in the middle of the window`);
  assert.ok(await page.locator("tbody tr").count() < 80);
  assert.equal(await cell.evaluate((n) => n.offsetWidth), wide, "columns keep their width");
  assert.deepEqual(errors, []);
  console.log("ok: 100,000 rows scroll without gaps or jumps, and keep the cursor");
} finally { await browser.close(); server.close(); }
