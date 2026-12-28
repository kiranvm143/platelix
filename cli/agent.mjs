// The running app for an agent: see the page as text or as a picture, press, type, go, and ask why
// something ran. `platelix dev` holds a page of its own for this, in a browser without a window, so
// the person's tab is left alone. Only this computer can ask, and only with the key that `dev`
// writes to .platelix/dev.json, which nobody else can read.
import { readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { findBrowser, openBrowser } from "./browser.mjs";
import { Stop, home } from "./project.mjs";

const NAME = "platelix-agent", CARD = join(".platelix", "dev.json");

// In the page, before anything else: it counts what the app still waits for.
function waits() {
  if (window !== top) return;
  const get = window.fetch, it = (window.__platelixWaits = { busy: 0, since: performance.now() });
  window.fetch = async (...a) => {
    const own = String(a[0]?.url ?? a[0]).startsWith("/__platelix/");
    if (!own) it.busy++;
    try { return await get(...a); } finally { if (!own) { it.busy--; it.since = performance.now(); } }
  };
  it.still = async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), end = performance.now() + 5000, app = document.getElementById("app");
    await wait(30);
    while (performance.now() < end && ((app && !app.childElementCount) || it.busy || performance.now() - it.since < 120)) await wait(30);
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  };
}
/** Get the one thing called `what` ready to be used. Answers where it is, or why it cannot be used. */
function reach(what, press, near) {
  const { el, why } = __platelixTools.find(what, press, near);
  if (!el) return { why };
  let at = el, r = el.getBoundingClientRect();
  if ((r.width < 3 || r.height < 3 || getComputedStyle(el).opacity === "0") && el.labels?.[0]) at = el.labels[0];
  at.scrollIntoView({ block: "center", behavior: "instant" });
  r = at.getClientRects()[0] ?? at.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
  if (press && hit && !at.contains(hit) && !hit.contains(at) && !el.labels?.[0]?.contains(hit)) return { why: `"${what}" cannot be pressed: <${hit.localName}>${__platelixTools.name(hit).slice(0, 40) ? ` "${__platelixTools.name(hit).slice(0, 40)}"` : ""} lies over it.` };
  if (!press) { el.focus(); globalThis.__platelixField = el; }
  return { x, y, kind: el.localName === "select" ? "select" : el.localName === "textarea" ? "text" : el.type };
}
function put(text) {
  const el = globalThis.__platelixField;
  if (el.readOnly) return { why: "It can only be read." };
  if (el.localName === "select") {
    const o = [...el.options].find((o) => __platelixTools.clean(o.textContent) === text);
    if (!o) return { why: `It has no option "${text}". It has: ${[...el.options].map((o) => `"${__platelixTools.clean(o.textContent)}"`).join(", ")}.` };
    el.value = o.value;
  } else {
    el.value = text;
    if (el.value !== text) return { why: `A field of the kind "${el.type}" does not take "${text}".` };
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return {};
}

/** The page that `dev` holds. `app` has `url`, and `ready()`, which waits for a build and answers what is wrong. */
export function holder(app) {
  let browser = null, tab = null, line = Promise.resolve(), shown = 0;
  const call = (f, ...args) => tab.run(`(${f})(${args.map((a) => JSON.stringify(a) ?? "undefined").join(", ")})`);
  async function still() {
    // A page that is leaving takes the question with it.
    for (let i = 0; i < 40; i++) {
      try { await tab.run("__platelixWaits.still()"); return; } catch (e) { if (browser.closed) throw e; await new Promise((ok) => setTimeout(ok, 100)); }
    }
  }
  async function opened() {
    if (tab && !browser.closed) return;
    const file = findBrowser();
    if (!file) throw new Stop("This needs Chrome, Edge or Chromium, and none was found. Install one, or set PLATELIX_BROWSER to its path. Without one, a test can show the page: dbg(p.outline()).");
    browser = await openBrowser(file);
    tab = await browser.open({ width: 1100, height: 760, name: NAME, scripts: [`(${waits})()`, await readFile(join(home, "cli", "page-tools.js"), "utf8")] });
    shown = 0;
    await tab.go(app.url);
  }
  async function page(more = "") {
    await still();
    const fresh = tab.errors.slice(shown);
    shown = tab.errors.length;
    return `${more}${await tab.run("__platelixTools.outline()")}${fresh.length ? `\nThe browser reports:\n${[...new Set(fresh)].map((e) => `  ${e}`).join("\n")}\n` : ""}`;
  }
  const acts = {
    async see({ picture }) {
      const text = await page();
      return picture ? { text, picture: (await tab.picture(1600)).toString("base64") } : { text };
    },
    async press({ name, near }) {
      const at = await call(reach, name, true, near);
      if (at.why) throw new Stop(`${at.why}\n\nThe page:\n${await page()}`);
      await tab.press(at.x, at.y);
      return { text: await page() };
    },
    async type({ label, text, enter }) {
      const at = await call(reach, label, false);
      if (at.why) throw new Stop(`${at.why}\n\nThe page:\n${await page()}`);
      if (at.kind === "file") throw new Stop(`"${label}" takes a file, and this cannot choose one.`);
      if (text !== "" && ["text", "search", "email", "password", "tel", "url"].includes(at.kind)) {
        await tab.run("__platelixField.select()");
        await tab.say("Input.insertText", { text });
      } else {
        const { why } = await call(put, text);
        if (why) throw new Stop(why);
      }
      if (enter) await tab.key("Enter", "Enter", 13);
      return { text: await page() };
    },
    async go({ address }) {
      if (typeof address !== "string" || !/^\/(?![/\\])/.test(address)) throw new Stop(`Give an address of the app, such as /about, not ${JSON.stringify(address)}.`);
      await tab.go(new URL(address, app.url).href);
      return { text: await page() };
    },
    async why() {
      await still();
      const notes = await tab.run("(globalThis.__platelix?.notes ?? []).slice(-5).map((n) => n.text)");
      return { text: notes.length ? notes.join("\n") : "Nothing has happened on the page since it was opened. Press or type something first.\n" };
    },
  };
  return {
    /** One thing at a time, in the order asked. */
    do(what, given = {}) {
      const next = line.then(async () => {
        if (!Object.hasOwn(acts, what)) throw new Stop(`There is no "${what}" to do.`);
        // An edit that was saved just now counts.
        await new Promise((ok) => setTimeout(ok, 150));
        const wrong = await app.ready();
        if (wrong) throw new Stop(`The app does not build:\n\n${wrong}`);
        await opened();
        await still();
        return acts[what](given);
      });
      line = next.catch(() => {});
      return next;
    },
    close() { browser?.close(); browser = tab = null; },
  };
}

/** What `dev` needs to be asked by an agent: `take(req, res)`, and `close()`. */
export async function door(root, app) {
  const key = randomUUID() + randomUUID(), held = holder(app), card = join(root, CARD);
  mkdirSync(join(root, ".platelix"), { recursive: true });
  await rm(card, { force: true });
  await writeFile(card, JSON.stringify({ port: app.port, key }), { mode: 0o600 });
  return {
    async take(req, res) {
      const say = (code, it) => res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(it));
      // No page in a browser has a reason to ask, whatever it knows.
      if (req.method !== "POST" || req.headers.origin !== undefined || req.headers["x-platelix-key"] !== key) return say(403, { why: "Only the platelix command can ask." });
      let text = "";
      for await (const d of req) if ((text += d).length > 1e6) return say(413, { why: "Too long." });
      let q;
      try { q = JSON.parse(text); } catch { return say(400, { why: "Not JSON." }); }
      try { say(200, await held.do(q?.do, q)); } catch (e) { say(200, { why: e instanceof Stop ? e.message : `The page could not be used: ${e.message}` }); }
    },
    close() {
      held.close();
      // At once, as the command may be about to end.
      try { if (JSON.parse(readFileSync(card, "utf8")).key === key) rmSync(card); } catch {}
    },
  };
}

/** Ask the `platelix dev` that runs for this project. Answers null if there is none. */
export async function ask(root, what, given = {}) {
  let card;
  try { card = JSON.parse(await readFile(join(root, CARD), "utf8")); } catch { return null; }
  let res;
  try { res = await fetch(`http://127.0.0.1:${card.port}/__platelix/agent`, { method: "POST", headers: { "x-platelix-key": card.key }, body: JSON.stringify({ ...given, do: what }) }); } catch { return null; }
  if (!res.ok) return null;
  const said = await res.json();
  if (said.why) throw new Stop(said.why);
  return said;
}
