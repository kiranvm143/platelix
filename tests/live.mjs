// An app that runs on the server, in real Chromium: taken over, kept in order, and brought back
// after the connection is lost. Then what a browser that lies can do. Run after scripts/build.sh.
import net from "node:net";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { serve } from "../examples/live_server/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const until = async (what, f) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error(`timed out: ${what}`); };
const listen = (server) => new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server.address().port)));

const logs = [];
const { guests, server, book } = serve({ log: (s) => logs.push(s), limits: { away: 3000 } });
const port = await listen(server);
// Between the browser and the server, to cut the wire.
const wires = new Set();
let open = true, slow = 0;
const proxy = net.createServer((a) => {
  if (!open) return a.destroy();
  const b = net.connect(port, "127.0.0.1");
  wires.add(a);
  a.on("data", (d) => (slow ? setTimeout(() => b.write(d), slow) : b.write(d)));
  b.on("data", (d) => (slow ? setTimeout(() => a.write(d), slow) : a.write(d)));
  for (const [x, y] of [[a, b], [b, a]]) { x.on("close", () => { wires.delete(a); y.destroy(); }); x.on("error", () => {}); }
});
const site = `http://127.0.0.1:${await listen(proxy)}`;
const cut = () => { open = false; for (const w of wires) w.destroy(); };

const browser = await chromium.launch();
try {
  const errors = [], asked = [];
  const visitor = async (name) => {
    const context = await browser.newContext();
    await context.addCookies([{ name: "name", value: name, url: site }]);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/net::ERR|^Failed to load resource|favicon|404|410/.test(m.text() + m.location().url)) errors.push(m.text()); });
    page.on("request", (r) => asked.push(new URL(r.url()).pathname));
    await page.goto(site);
    await page.waitForFunction("window.app?.tookOver !== undefined");
    return page;
  };
  const a = await visitor("Asha"), b = await visitor("Binu");
  assert.equal(await a.evaluate("app.tookOver"), true, "the server's HTML is taken over");
  assert.ok(!asked.some((p) => p.endsWith(".wasm")), "no app reaches the browser");
  const field = (p) => p.getByRole("textbox"), rows = (p) => p.locator("li").allTextContents();

  // --- between visitors, with the request answered on the server ---
  await field(a).fill("Hello <b>all</b>");
  await a.getByText("184 left").waitFor();
  await field(b).fill("not sent");
  await a.getByRole("button").click();
  await b.getByText("Asha: Hello <b>all</b>").waitFor();
  assert.equal(await field(b).inputValue(), "not sent", "each has a state of their own");
  await until("the field is emptied", async () => (await field(a).inputValue()) === "");
  assert.equal(await b.title(), "Guest book (1 new)");
  assert.ok(!asked.includes("/api/entries"), "the browser never hears of the request");
  await a.getByRole("button").click();
  await a.getByText("Write between 1 and 200 letters.").waitFor();
  console.log("ok: one app for each visitor, taken over from HTML, with no app in the browser");

  // --- typed faster than the wire ---
  slow = 80;
  await field(a).pressSequentially("The quick brown fox jumps over the lazy dog", { delay: 15 });
  assert.equal(await field(a).inputValue(), "The quick brown fox jumps over the lazy dog", "late frames do not undo what is typed");
  await a.getByText("157 left").waitFor();
  assert.equal(await field(a).inputValue(), "The quick brown fox jumps over the lazy dog");
  const box = a.getByRole("checkbox");
  for (let i = 0; i < 3; i++) await box.click();
  await until("newest first", async () => (await rows(a))[0].startsWith("Asha: Hello"));
  assert.equal(await box.isChecked(), true);
  slow = 0;
  console.log("ok: events arrive in order, and typing is never undone, 80 ms away");

  // --- a lost connection ---
  cut();
  await a.locator("[data-live=off]").waitFor();
  await field(a).fill("Written without a connection");
  guests.tell("entry", JSON.stringify({ id: 50, name: "Chitra", text: "While you were away" }));
  open = true;
  await a.locator("[data-live=on]").waitFor();
  await a.getByText("Chitra: While you were away").waitFor();
  await a.getByText("172 left").waitFor();
  assert.equal(await a.evaluate("window.app.tookOver"), true, "the same page");
  assert.equal((await rows(a)).filter((t) => t.startsWith("Chitra")).length, 1, "a frame is applied once");
  // Every answer is lost on its way back, and what was sent is sent again.
  const before = book.length;
  await field(a).press("Enter");
  cut();
  open = true;
  await until("written", () => book.length > before);
  await new Promise((ok) => setTimeout(ok, 1500));
  assert.equal(book.length, before + 1, "an event is done once");
  // Gone for longer than the server keeps the state.
  cut();
  await until("the server lets go", () => { return guests.count() === 0 || (guests.handle(new Request(`${site}/live/x`, { method: "POST", headers: { "content-type": "application/x-platelix", "sec-fetch-site": "same-origin" } })), false); });
  open = true;
  await a.getByRole("status").filter({ hasText: "this page has started again" }).waitFor();
  await a.locator("[data-live=on]").waitFor();
  assert.equal(await field(a).inputValue(), "");
  await a.reload();
  await a.locator("[data-live=on]").waitFor();
  assert.equal(await a.getByText("started again").count(), 0, "it is said once");
  console.log("ok: a lost connection comes back to the same state, or starts afresh and says so");
  assert.deepEqual(errors, []);
  assert.deepEqual(logs, []);

  // --- a browser that lies ---
  const home = `http://127.0.0.1:${port}`, own = { "content-type": "application/x-platelix", origin: home };
  const post = (path, body, headers = {}) => fetch(`${home}/live${path}`, { method: "POST", body, headers: { ...own, ...headers } });
  const u32 = (...all) => { const v = new DataView(new ArrayBuffer(4 * all.length)); all.forEach((n, i) => v.setUint32(4 * i, n, true)); return Buffer.from(v.buffer); };
  const event = (scope, slot, text, status = 0) => Buffer.concat([u32(scope, slot, status, Buffer.byteLength(text)), Buffer.from(text)]);
  const visit = async (headers) => {
    const res = await post("/open", "/", headers), from = res.body.getReader();
    let had = Buffer.alloc(0);
    const parts = async (n) => {
      const all = [];
      while (all.length < n) {
        while (had.length < 13 || had.length < 13 + had.readUInt32LE(0)) { const { value, done } = await from.read(); if (done) return all; had = Buffer.concat([had, value]); }
        const size = had.readUInt32LE(0);
        all.push({ kind: had[4], seq: had.readUInt32LE(5), got: had.readUInt32LE(9), text: had.subarray(13, 13 + size).toString("latin1") });
        had = had.subarray(13 + size);
      }
      return all;
    };
    const [hello, first] = await parts(2);
    return { id: hello.text.split(" ")[0], first, parts, close: () => from.cancel().catch(() => {}), send: async (n, ...events) => (await post("/send", Buffer.concat([Buffer.from(hello.text.split(" ")[0]), u32(0, n), ...events]), headers)).status };
  };
  // From elsewhere, or not from a page at all.
  for (const [why, headers] of Object.entries({ "another site": { origin: "https://evil.example" }, "another port": { origin: "http://127.0.0.1:1" }, "no origin": { origin: "" }, "a sandboxed frame": { origin: "null" }, "a form": { "content-type": "text/plain" }, "what the browser says": { "sec-fetch-site": "cross-site" } })) {
    const h = { ...own, ...headers };
    if (!h.origin) delete h.origin;
    assert.ok([403, 405].includes((await fetch(`${home}/live/open`, { method: "POST", body: "/", headers: h })).status), why);
  }
  assert.equal((await fetch(`${home}/live/open`)).status, 405);
  for (const address of ["", "//evil.example", "/\\evil.example", "https://evil.example"]) assert.equal((await post("/open", address)).status, 400, address);

  const v = await visit({ cookie: "name=Dev" });
  assert.match(v.id, /^[0-9a-f]{64}$/);
  // Every handler of the page: a scope and a slot, and the name of the event or a tag. Then all that are not.
  const names = /[^\w:]((?:told|write)[:\w]*)/g;
  assert.deepEqual([...v.first.text.matchAll(names)].map((m) => m[1]).sort(), ["told:entry", "write"]);
  const at = (name) => { const i = v.first.text.lastIndexOf(name) - 4 - 8; return [v.first.text, i]; };
  const slotOf = (name) => { const [t, i] = at(name), b = Buffer.from(t, "latin1"); return [b.readUInt32LE(i), b.readUInt32LE(i + 4)]; };
  let n = 1;
  const nothing = async (why, ...e) => {
    assert.equal(await v.send(n, event(...e)), 204, why);
    const [p] = await v.parts(1);
    assert.deepEqual([p.kind, p.got], [4, n++], `${why}: nothing has run`);
  };
  await nothing("what only the server may call", ...slotOf("told:entry"), JSON.stringify({ id: 9, name: "Dev", text: "made up" }));
  await nothing("no such scope", 4_000_000_000, 0, "x");
  await nothing("no such slot", 0, 4_294_967_295, "x");
  let ran = 0;
  for (let slot = 0; slot < 40; slot++) { await v.send(n++, event(0, slot, "zz")); if ((await v.parts(1))[0].kind === 2) ran++; }
  assert.ok(ran, "real handlers run");

  // Badly written, too much, too often, or out of turn.
  assert.equal((await post("/send", Buffer.concat([Buffer.from(v.id), u32(0, n), u32(0, 0, 0, 4_000_000_000)]))).status, 410, "not who opened it");
  assert.equal((await post("/send", Buffer.concat([Buffer.from(v.id), u32(0, n), u32(0, 0, 0, 4_000_000_000)]), { cookie: "name=Dev" })).status, 400);
  assert.equal((await post("/send", Buffer.concat([Buffer.from(v.id), u32(999, 0)]), { cookie: "name=Dev" })).status, 400);
  assert.equal(await v.send(n, event(0, 1, Buffer.from([0xff, 0xfe]).toString("latin1").repeat(40_000))), 413);
  // The server may hang up before all of it has been sent.
  assert.equal((await post("/send", Buffer.alloc(5_000_000)).catch(() => ({ status: 413 }))).status, 413);
  for (const id of ["", "0".repeat(64), v.id.slice(0, 63) + "g", "__proto__"]) assert.equal((await post("/again", `${id} 0`)).status, 410);
  assert.equal((await post("/again", `${v.id} 0`, { cookie: "name=Eve" })).status, 410, "a stolen id is of no use to someone else");
  let status;
  for (let i = 0; i < 40 && status !== 429; i++) { status = await v.send(n, ...Array.from({ length: 50 }, () => event(9, 9, ""))); if (status === 204) n += 50; }
  assert.equal(status, 429, "too often");
  assert.equal(await v.send(n + 5, event(0, 1, "")), 410, "a gap ends it");
  assert.equal(await v.send(n, event(0, 1, "")), 410);

  // Too many, too long, too large.
  const small = serve({ log: (s) => logs.push(s), limits: { sessions: 2, idle: 400, away: 60_000 } }), door = await listen(small.server);
  const go = () => fetch(`http://127.0.0.1:${door}/live/open`, { method: "POST", body: "/", headers: { ...own, origin: `http://127.0.0.1:${door}` } });
  const [x, y] = [await go(), await go()];
  assert.equal((await go()).status, 503);
  await x.body.cancel();
  await until("one that left makes room", async () => { const r = await go(); await (r.ok ? r : { body: null }).body?.cancel(); return r.ok; });
  await new Promise((ok) => setTimeout(ok, 500));
  await go();
  let end = "";
  for await (const part of y.body) end += Buffer.from(part).toString("latin1");
  assert.match(end, /idle$/);
  small.guests.close(); small.server.closeAllConnections(); small.server.close();
  assert.deepEqual(logs, []);
  const heavy = serve({ log: (s) => logs.push(s), limits: { memory: 1 } }), gate = await listen(heavy.server);
  const res = await fetch(`http://127.0.0.1:${gate}/live/open`, { method: "POST", body: "/", headers: { ...own, origin: `http://127.0.0.1:${gate}` } });
  assert.match(await res.text(), /failed$/);
  assert.match(logs[0], /too much memory/);
  heavy.guests.close(); heavy.server.close();
  console.log("ok: other sites, stolen and guessed ids, handlers that are not there, and every limit");
} finally {
  await browser.close();
  guests.close();
  proxy.close();
  server.closeAllConnections();
  server.close();
}
