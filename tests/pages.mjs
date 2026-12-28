// Nested pages, search in the address, guards, titles and scroll position, in real Chromium.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const server = await serve("pages");
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const y = () => page.evaluate(() => Math.round(scrollY));
  const heading = (name) => page.getByRole("heading", { name, exact: true }).waitFor();
  const near = async (want, why) => {
    for (let i = 0; i < 40 && Math.abs((await y()) - want) > 2; i++) await page.waitForTimeout(50);
    assert(Math.abs((await y()) - want) <= 2, `${why}: at ${await y()}, wanted ${want}`);
  };

  // Scroll position: a new page starts at the top, Back and Forward and a reload return.
  await page.goto(base + "/");
  await heading("Articles");
  await page.evaluate(() => scrollTo(0, 4000));
  await page.evaluate(() => [...document.querySelectorAll("li a")].find((a) => a.textContent === "article 90").click());
  await heading("Article 90");
  assert.equal(await page.title(), "Article 90");
  await near(0, "a new page starts at the top");
  await page.goBack();
  await heading("Articles");
  assert.equal(await page.title(), "Pages");
  await near(4000, "Back returns to the place");
  await page.reload();
  await heading("Articles");
  await near(4000, "a reload returns to the place");
  await page.goForward();
  await heading("Article 90");
  await near(0, "Forward");

  // The page is still short when Back opens it: the place is reached once the rest arrives.
  await page.goto(base + "/late");
  await page.getByText("Line 200").waitFor();
  await page.evaluate(() => scrollTo(0, 3000));
  await page.evaluate(() => document.querySelector("nav a").click());
  await heading("Articles");
  await page.goBack();
  await heading("Arrives late");
  assert((await y()) < 100);
  await near(3000, "a late page");
  // But not against the person's will.
  await page.evaluate(() => document.querySelector("nav a").click());
  await heading("Articles");
  await page.goBack();
  await heading("Arrives late");
  await page.mouse.wheel(0, 1);
  await page.getByText("Line 200").waitFor();
  await page.waitForTimeout(200);
  assert((await y()) < 200, "the person's own scrolling wins");

  // Search lives in the address and adds no steps.
  await page.goto(base + "/article/5");
  await page.getByRole("link", { name: "Articles" }).click();
  const search = page.getByLabel("Search articles");
  await search.pressSequentially("e 19 & more");
  assert.equal(await page.locator("li").count(), 0);
  await search.fill("e 19");
  assert.equal(await page.locator("li").count(), 11);
  assert.equal(new URL(page.url()).searchParams.get("q"), "e 19");
  await page.reload();
  await search.waitFor();
  assert.equal(await search.inputValue(), "e 19");
  assert.equal(await page.locator("li").count(), 11);
  await page.goBack();
  await heading("Article 5");

  // A guard sends to sign-in, comes back to the page asked for, and leaves no trap in the history.
  await page.getByRole("link", { name: "Settings" }).click();
  await heading("Sign in");
  assert.equal(new URL(page.url()).searchParams.get("next"), "/settings/profile");
  assert.equal(await page.getByText("Your profile").count(), 0);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Your profile").waitFor();
  assert.equal(new URL(page.url()).pathname, "/settings/profile");

  // The frame stays while the page in it changes.
  await page.evaluate(() => { document.querySelector("h1").mark = "same"; });
  await page.getByRole("link", { name: "Alerts" }).click();
  await page.getByText("Your alerts").waitFor();
  assert.equal(await page.evaluate(() => document.querySelector("h1").mark), "same");
  assert.equal(await page.getByRole("link", { name: "Alerts" }).getAttribute("aria-current"), "page");
  assert.equal(await page.getByRole("link", { name: "Profile" }).getAttribute("aria-current"), "false");
  await page.goBack();
  await page.goBack();
  await heading("Article 5");

  // A `next` that leads elsewhere, or is a script, is not followed.
  for (const next of ["https://example.com/", "//example.com/", "javascript:window.hacked=1", "/\\example.com", "http://[bad"]) {
    await page.goto(`${base}/sign-in?next=${encodeURIComponent(next)}`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(50);
    assert.equal(new URL(page.url()).origin, new URL(base).origin, next);
    assert.equal(await page.evaluate(() => window.hacked), undefined);
  }
  // Badly encoded addresses find no page or an empty search; they do not stop the app.
  for (const [odd, name] of [["/%ff", "There is no such page"], ["/article/%ff", "There is no such page"], ["/?q=%ff", "Articles"], ["/?q", "Articles"], ["/?=&&q=e 19", "Articles"]]) {
    await page.evaluate((to) => { history.pushState(null, "", to); dispatchEvent(new PopStateEvent("popstate", { state: null })); }, odd);
    await heading(name);
  }
  await page.goto(base + "/nowhere");
  await heading("There is no such page");
  assert.deepEqual(errors, []);
  console.log("ok: pages in Chromium");
} finally { await browser.close(); server.close(); }
