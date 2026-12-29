// Pointers, keys, sizes, popovers and HTML in real Chromium, under a strict content policy.
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const KINDS = { js: "text/javascript", wasm: "application/wasm", css: "text/css" };
const asked = [];
const server = http.createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  asked.push(path);
  if (path === "/style.css") return r.writeHead(200, { "content-type": KINDS.css }).end(/<style>([^]*)<\/style>/.exec(readFileSync(at("examples/board/index.html"), "utf8"))[1]);
  const start = /^\/start-(\w+)\.js$/.exec(path);
  if (start) return r.writeHead(200, { "content-type": KINDS.js }).end(`import { mount } from "/js/platelix.js"; window.app = await mount(document.getElementById("app"), "/dist/${start[1]}.wasm");`);
  if (/^\/(js|dist|css)\/[\w.-]+$/.test(path)) return r.writeHead(200, { "content-type": KINDS[path.split(".").pop()] }).end(readFileSync(at(path)));
  if (path === "/favicon.ico") return r.writeHead(404).end();
  r.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'" })
    .end(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href=/css/kit.css><link rel=stylesheet href=/style.css><div id=app></div><script type=module src=/start-${path.slice(1) || "board"}.js></script></html>`);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, colorScheme: "light" });
  const page = await context.newPage();
  const errors = [], blocked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (/content security policy/i.test(m.text())) blocked.push(m.text()); });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const until = async (what, test) => {
    for (const end = Date.now() + 5000; Date.now() < end;) { if (await test()) return; await page.waitForTimeout(15); }
    assert.fail(`${what} did not happen`);
  };
  const inside = (name) => page.getByRole("region", { name, exact: true }).getByRole("listitem").allInnerTexts().then((all) => all.map((t) => t.split("\n")[0]));
  const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

  // An app that uses none of this does not load the file.
  await page.goto(base + "/todo");
  await page.getByLabel("New task").waitFor();
  assert.ok(!asked.includes("/js/platelix-browser.js"));

  await page.goto(base);
  await button("Dark colours").waitFor();
  await page.getByText("bold").first().waitFor();

  // --- dragging ---
  const card = page.getByRole("listitem", { name: "Sharpen pencils" });
  const from = [(await card.boundingBox()).x + 12, (await card.boundingBox()).y + 10], done = await middle(page.getByRole("region", { name: "Done" }));
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + done[0]) / 2, done[1], { steps: 4 });
  await page.mouse.move(...done, { steps: 4 });
  await until("the column lights up", () => page.locator(".column.on h2").allTextContents().then((t) => t.join() === "Done"));
  await until("the card follows", async () => Math.abs((await card.boundingBox()).x + 12 - done[0]) < 3);
  await page.mouse.up();
  await until("the card moves over", async () => (await inside("Done")).includes("Sharpen pencils"));
  assert.equal(await page.locator(".column.on, .held").count(), 0);
  // The app's own answer to the other mouse button, and an arrow that does not press its card.
  await page.evaluate(() => { window.told = []; for (const t of ["click", "contextmenu"]) document.addEventListener(t, (e) => told.push(`${t} ${e.defaultPrevented}`)); });
  const cover = page.getByRole("listitem", { name: "Choose a title" });
  await cover.locator("button").last().click();
  await cover.locator("p").click({ button: "right" });
  await until("the card is finished", async () => (await inside("Done")).includes("Choose a title"));
  assert.equal(await page.getByText("Choose a title is in").count(), 0);
  await cover.locator("p").click();
  await page.getByText("Choose a title is in Done.").waitFor();
  assert.deepEqual(await page.evaluate("told"), ["contextmenu true", "click false"], "the arrow's click stayed with it");
  // The browser takes the pointer away: everything goes back.
  const second = page.getByRole("listitem", { name: "Sketch the cover" });
  await second.evaluate((n) => {
    const say = (type, x) => n.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: 200, pointerType: "touch", isPrimary: true }));
    n.setPointerCapture = () => {};
    say("pointerdown", 100); say("pointermove", 700); say("pointercancel", 700);
  });
  await page.waitForTimeout(60);
  assert.deepEqual(await inside("To do"), ["Sketch the cover"]);
  assert.equal(await page.locator(".held").count(), 0);
  // The same by keyboard, and the buttons in a card still work as buttons.
  await button("Move Sketch the cover right").focus();
  await page.keyboard.press("Enter");
  await until("the arrow moves the card", async () => (await inside("Doing")).includes("Sketch the cover"));
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Move Sketch the cover right");

  // --- drawing and the wheel ---
  const drawing = page.locator("#drawing");
  await drawing.scrollIntoViewIfNeeded();
  let box = await drawing.boundingBox();
  await page.mouse.move(box.x + 21, box.y + 21);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) await page.mouse.move(box.x + 21 + i * 5, box.y + 21 + i * 2);
  await page.mouse.up();
  await until("a line", () => page.locator("path").count().then((n) => n === 1));
  const d = await page.locator("path").getAttribute("d");
  // The list above it is a part of a pixel higher in other browsers.
  assert.match(d, /^M20 (19|20) L20 (19|20)/);
  assert.match(d, / L170 (79|80)$/, "the last place is never left out");
  const scroll = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, -500);
  await until("zoom", () => page.locator("g").getAttribute("transform").then((t) => t === "scale(2.00)"));
  assert.equal(await page.evaluate(() => scrollY), scroll, "the page stays where it is");
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+L" : "Control+Shift+L");
  await until("the shortcut", () => page.locator("path").count().then((n) => n === 0));

  // --- sizes, the end, the top ---
  await button("Measure").click();
  box = await drawing.boundingBox();
  await page.getByText(`The drawing is ${Math.round(box.width)} by ${Math.round(box.height)}.`).waitFor();
  assert.equal(await page.getByText("You have seen it all.").count(), 0);
  await page.getByText("The end.").scrollIntoViewIfNeeded();
  await page.getByText("You have seen it all.").waitFor();
  await button("Back to the top").click();
  await until("the top", () => page.evaluate(() => scrollY < 80));

  // --- frames ---
  await button("Start").click();
  await page.getByText("Clock: 1 s").waitFor();
  await page.evaluate(() => { document.body.style.paddingBottom = "4000px"; scrollTo(0, 9000); });
  await page.waitForTimeout(300);
  const away = await page.getByText(/^Clock/).textContent();
  await page.waitForTimeout(1300);
  assert.equal(await page.getByText(/^Clock/).textContent(), away, "it rests while it cannot be seen");
  await page.evaluate(() => { document.body.style.paddingBottom = ""; });
  await button("Stop").click();
  await page.waitForTimeout(60);
  const clock = await page.getByText(/^Clock/).textContent();
  await page.waitForTimeout(1100);
  assert.equal(await page.getByText(/^Clock/).textContent(), clock);

  // --- what the person prefers ---
  await page.evaluate(() => scrollTo(0, 0));
  await page.emulateMedia({ colorScheme: "dark" });
  await button("Light colours").waitFor();
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await button("Light colours").click();
  await button("Dark colours").waitFor();
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), dark);

  // --- a popover, and a key that leaves typing alone ---
  const got = button("Got it");
  await button("Help").click();
  await got.waitFor();
  await page.keyboard.press("Escape");
  await got.waitFor({ state: "hidden" });
  await page.keyboard.press("?");
  await got.waitFor();
  await got.click();
  await got.waitFor({ state: "hidden" });
  const field = page.getByLabel("HTML");
  await field.fill("");
  await field.press("?");
  assert.equal(await field.inputValue(), "?");
  assert.equal(await got.isVisible(), false);

  // --- HTML ---
  await field.fill(`<b>Fine</b><img src=x onerror="window.hacked=1"><a href="javascript:window.hacked=1">link</a>`);
  await page.locator(".preview b", { hasText: "Fine" }).waitFor();
  assert.equal(await page.locator(".preview img, .preview [href]").count(), 0);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.equal(await page.locator("code", { hasText: "<b>bold</b>" }).count(), 1);

  // --- what an element hears ---
  const scroller = page.getByRole("region", { name: "Long text" });
  await scroller.scrollIntoViewIfNeeded();
  await page.getByText(`The box is ${Math.round((await scroller.boundingBox()).width)} wide.`).waitFor();
  await scroller.evaluate((n) => { n.scrollTop = n.scrollHeight; });
  await page.getByText("Read: 100%.").waitFor();
  const spot = page.getByText("Point here");
  await spot.scrollIntoViewIfNeeded();
  const sbox = await spot.boundingBox();
  await page.mouse.move(sbox.x + 22, sbox.y + 12);
  await page.getByText(/Point here: (19|20|21), (9|10|11)$/).waitFor();
  await page.mouse.move(sbox.x + 22, sbox.y - 40);
  await page.getByText("Point here", { exact: true }).waitFor();
  await page.getByLabel("Press a key").press("Control+ArrowLeft");
  await page.getByText("Key: Ctrl+ArrowLeft").waitFor();
  await page.getByText("wider than it is tall").waitFor();
  await page.setViewportSize({ width: 600, height: 900 });
  await page.getByText("taller than it is wide").waitFor();
  await page.setViewportSize({ width: 900, height: 700 });
  await field.fill("abc");
  await button("Select the comment").click();
  await until("the text is selected", () => field.evaluate((n) => document.activeElement === n && n.selectionEnd - n.selectionStart === 3));
  const other = await context.newPage();
  await other.goto(base);
  await other.getByText("bold").first().waitFor();
  await other.getByRole("button", { name: "Greet other tabs" }).click();
  await page.getByText("Another tab says: good morning").waitFor();
  assert.equal(await other.getByText("Another tab says").count(), 0);
  await other.close();

  // --- files from outside ---
  const inbox = page.locator("div.inbox");
  await inbox.evaluate((n) => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "tea list.txt", { type: "text/plain" }));
    n.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data }));
    window.lit = n.hasAttribute("data-over");
    n.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await page.getByText("tea list.txt").waitFor();
  assert.equal(await page.evaluate(() => window.lit), true);

  // --- keys that are held, the window and the page ---
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.down("ArrowLeft");
  await page.getByText("Left is held.").waitFor();
  await page.evaluate(() => dispatchEvent(new Event("blur")));
  await page.getByText("No key is held.").waitFor();
  await page.keyboard.up("ArrowLeft");
  await page.evaluate(() => scrollTo(0, 200));
  await until("the page says that it is scrolled", () => page.evaluate(() => document.documentElement.dataset.scrolled === "yes"));

  // --- what may be missing ---
  await page.evaluate(() => { navigator.share = undefined; });
  await button("Share").click();
  await page.getByText("Not shared.").waitFor();
  await button("Full screen").click();
  await until("full screen, or its refusal", async () => (await page.evaluate(() => document.fullscreenElement?.id)) === "drawing" || (await page.getByText("This browser has no full screen.").count()) === 1);

  // --- touch: a finger drags the card and does not scroll the page. Only Chromium can move a finger ---
  if (browser.browserType().name() === "chromium") {
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true })).newPage();
    phone.on("pageerror", (e) => errors.push(e.message));
    await phone.goto(base);
    await phone.getByText("bold").first().waitFor();
    const small = phone.getByRole("listitem", { name: "Sharpen pencils" }), sb = await small.boundingBox(), sd = await middle(phone.getByRole("region", { name: "Done" }));
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await touch("touchStart", sb.x + 10, sb.y + 8);
    for (let i = 1; i <= 8; i++) await touch("touchMove", sb.x + 10 + ((sd[0] - sb.x - 10) * i) / 8, sb.y + 8 + ((sd[1] - sb.y - 8) * i) / 8);
    await touch("touchEnd");
    await phone.getByRole("region", { name: "Done" }).getByRole("listitem", { name: "Sharpen pencils" }).waitFor();
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing sticks out on a phone");
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  console.log("ok: drag, draw, wheel, keys, frames, sizes, popovers, files and HTML in Chromium, with mouse, finger and keyboard");
} finally {
  await browser.close();
  server.close();
}
