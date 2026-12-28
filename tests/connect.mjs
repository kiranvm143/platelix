// JavaScript widgets, request headers, storage, the clipboard and WebSockets, in real Chromium
// under a strict content policy. Run after scripts/build.sh.
import http from "node:http";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const types = { html: "text/html; charset=utf-8", js: "text/javascript", wasm: "application/wasm", css: "text/css" };
const nasty = `<img src=x onerror="window.hacked=1">`;
const until = async (f, why) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail(why); };

// Widgets that write down what happens to them. `spark` loads for as long as the test likes.
const LAB = `import { mount } from "/js/platelix.js";
window.log = []; window.gates = []; window.apis = {};
const watched = (name, n, api) => {
  apis[name] = api;
  log.push([name, "made", n.isConnected && n.offsetWidth > 0]);
  return { update(t) { log.push([name, "update", t]); if (window.spoil === name) throw new Error("spoiled update"); api.send("from " + name); }, destroy() { log.push([name, "destroy"]); } };
};
const all = {
  bars: (n, api) => { if (window.spoil === "making") throw new Error("spoiled making"); return watched("bars", n, api); },
  async spark(n, api) { const nth = gates.length; await new Promise((ok) => gates.push(ok)); return watched("spark" + nth, n, api); },
};
if (location.hash === "#none") delete all.spark;
if (location.hash === "#spoil") window.spoil = "making";
window.app = await mount(document.getElementById("app"), "/dist/connect.wasm", { widgets: all });`;

let sales, asked, turn, posts, partner = "", rates, partnerTurn, strays;
const reset = () => { sales = [{ name: "Monday", sold: 3 }, { name: nasty, sold: 8 }]; asked = []; turn = null; posts = []; rates = []; partnerTurn = null; strays = []; };
reset();
const data = join(mkdtempSync(join(tmpdir(), "platelix-")), "start.json");
const server = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x");
  const policy = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'${u.pathname === "/partner" ? `; connect-src 'self' ${partner} ${stray}` : ""}`;
  const send = (type, body, status = 200) => r.writeHead(status, { "content-type": type, "content-security-policy": policy }).end(body);
  if (u.pathname === "/api/sales" || u.pathname === "/api/moved") {
    asked.push({ path: u.pathname, key: q.headers.authorization });
    const to = u.pathname === "/api/sales" && turn?.();
    if (to) return typeof to === "number" ? r.writeHead(to).end() : r.writeHead(302, { location: to }).end();
    return send("application/json", JSON.stringify(sales));
  }
  if (u.pathname === "/lab.js") return send(types.js, LAB);
  const page = (inside, script) => send(types.html, `<!doctype html><html lang="en"><title>t</title><link rel="stylesheet" href="/examples/connect/public/style.css">${inside}<script type="module" src="${script}"></script>`);
  if (u.pathname === "/lab") return page(`<div id="app"></div>`, "/lab.js");
  const json = JSON.stringify({ partner });
  if (u.pathname === "/partner") return page(`<div id="app"></div><script type="application/json" id="platelix-data">${json}</script>`, "/examples/connect/start.js");
  if (u.pathname === "/server") { writeFileSync(data, "{\"partner\":\"\"}"); return page(execFileSync(at("dist/connect_server"), [data], { encoding: "utf8" }), "/examples/connect/start.js"); }
  const file = u.pathname === "/" ? "examples/connect/index.html" : u.pathname.slice(1);
  if (!/^(examples\/connect\/(public\/)?[a-z]+\.(html|js|css)|js\/platelix\.js|dist\/connect\.wasm)$/.test(file)) return r.writeHead(404).end();
  send(types[file.split(".").pop()], readFileSync(at(file)));
});

// Just enough of a WebSocket server for short texts.
const sockets = new Set(), heard = [], calls = [];
let refuse = false;
server.on("upgrade", (q, s) => {
  calls.push(performance.now());
  if (refuse || q.url !== "/api/chat") return s.destroy();
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(q.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64")}\r\n\r\n`);
  sockets.add(s);
  s.on("close", () => sockets.delete(s)).on("error", () => {});
  s.on("data", (d) => {
    if ((d[0] & 15) === 8) return s.end();
    const n = d[1] & 127, mask = d.subarray(2, 6);
    heard.push(Buffer.from(d.subarray(6, 6 + n).map((b, i) => b ^ mask[i % 4])).toString());
  });
});
const say = (text, kind = 1) => { const b = Buffer.from(text); for (const s of sockets) s.write(Buffer.concat([Buffer.from([128 | kind, b.length]), b])); };

// Two more origins: one the app knows, and one it must never talk to with its headers.
const other = (seen, how) => http.createServer((q, r) => {
  seen().push({ method: q.method, key: q.headers["x-partner-key"], auth: q.headers.authorization, wants: q.headers["access-control-request-headers"] });
  r.setHeader("access-control-allow-origin", "*");
  r.setHeader("access-control-allow-headers", "authorization, x-partner-key");
  how(q, r);
});
const partnerServer = other(() => rates, (q, r) => (partnerTurn && q.method === "GET" ? r.writeHead(302, { location: partnerTurn }).end() : r.end("1.25")));
const strayServer = other(() => strays, (q, r) => r.end("[]"));
const start = async (s) => { await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return `http://127.0.0.1:${s.address().port}`; };
const base = await start(server), stray = await start(strayServer);
partner = await start(partnerServer);

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const errors = [], logs = [];
  const open = async (path, on = context) => {
    const page = await on.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => logs.push(m.text()));
    await page.goto(base + path);
    await page.waitForFunction("window.app");
    return page;
  };
  const says = (page, text) => page.getByText(text, { exact: true }).waitFor();
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const calm = () => { assert.deepEqual(errors.splice(0), []); assert.deepEqual(logs.splice(0).filter((l) => /content security|refused to/i.test(l)), []); };

  // --- widgets ---
  let page = await open("/");
  await page.getByRole("button", { name: "Monday: 3" }).waitFor();
  assert.deepEqual(await page.locator(".chart button").allTextContents(), ["Monday: 3", `${nasty}: 8`]);
  assert.equal(await page.locator(".chart img").count(), 0);
  await page.locator(".chart button").nth(1).click();
  await says(page, `You pressed ${nasty}.`);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  // Moved rows keep the element that the library draws in.
  await page.locator(".spark svg").nth(2).waitFor();
  await page.evaluate(() => { window.kept = [...document.querySelectorAll(".spark")]; });
  await press(page, "Reverse");
  assert(await page.evaluate(() => { const now = [...document.querySelectorAll(".spark")]; return now.every((n, i) => n === kept[2 - i] && n.firstChild.localName === "svg"); }));
  calm();
  await page.close();

  // The library's side: made once it is on the page, told the newest text, and taken down once.
  page = await open("/lab");
  const log = (name) => page.evaluate((name) => window.log.filter((l) => l[0] === name).map((l) => l.slice(1)), name);
  await says(page, "Sales by day");
  await until(async () => (await log("bars")).length === 3, "bars was not told of the answer");
  assert.deepEqual(await log("bars"), [["made", true], ["update", "[]"], ["update", JSON.stringify(sales)]]);
  await says(page, "You pressed from bars.");
  assert.equal(await page.evaluate(() => gates.length), 3);
  await page.evaluate(() => apis.bars.send("Friday"));
  await says(page, "You pressed Friday.");
  // Only the newest text reaches one that was still loading.
  await page.evaluate(() => gates[0]());
  await until(async () => (await log("spark0")).length === 2, "spark did not start");
  assert.deepEqual(await log("spark0"), [["made", true], ["update", "1 Friday"]]);
  // Nobody listens to a spark, so what it sends goes nowhere.
  assert.equal(await page.getByText("You pressed Friday.").count(), 1);
  // Removed while loading: taken down as soon as it is there, and never told anything.
  await press(page, "Remove shop 2");
  await page.evaluate(() => gates[1]());
  await until(async () => (await log("spark1")).length === 2, "a removed widget was not taken down");
  assert.deepEqual(await log("spark1"), [["made", false], ["destroy"]]);
  await page.evaluate(() => apis.spark1.send("ghost"));
  await press(page, "Remove shop 1");
  await page.evaluate(() => apis.bars.send("Sunday"));
  await says(page, "You pressed Sunday.");
  assert.deepEqual((await log("spark0")).slice(2), [["destroy"]]);
  calm();
  // A library that throws is reported and stops nothing.
  await page.evaluate(() => { window.spoil = "spark2"; gates[2](); });
  await until(() => errors.length, "the error was not reported");
  assert.deepEqual(errors.splice(0).map((e) => e.replace(/^Error: /, "")), ["spoiled update"]);
  await press(page, "Reverse");
  await press(page, "Remove shop 3");
  await until(async () => (await log("spark2")).at(-1)[0] === "destroy", "not taken down after an error");
  assert.equal(await page.locator(".spark").count(), 0);
  await page.close();
  for (const [hash, why] of [["#spoil", /spoiled making/], ["#none", /no widget spark/]]) {
    page = await open("/lab" + hash);
    await until(() => errors.length, "nothing was reported");
    assert(errors.splice(0).every((e) => why.test(e)), hash);
    await press(page, "Remove shop 1");
    await page.waitForTimeout(50);
    assert.equal(await page.locator(".spark").count(), 2);
    assert(errors.splice(0).every((e) => why.test(e)));
    await page.close();
  }

  // The server's page is taken over as it stands, and then drawn in.
  const plain = await browser.newContext({ javaScriptEnabled: false }), bare = await plain.newPage();
  await bare.goto(base + "/server");
  assert.equal(await bare.locator(".chart").innerHTML(), "");
  await plain.close();
  page = await open("/server");
  assert.equal(await page.evaluate(() => app.tookOver), true);
  await page.getByRole("button", { name: "Monday: 3" }).click();
  await says(page, "You pressed Monday.");
  calm();

  // --- storage and headers ---
  reset();
  await page.getByLabel("Access key").fill("k1");
  await press(page, "Use it");
  await until(() => asked.length === 1, "did not ask again");
  await page.getByLabel("Note").fill("call Asha");
  await page.reload();
  await until(() => asked.length === 2, "did not ask");
  assert.deepEqual(asked.map((a) => a.key), ["Bearer k1", "Bearer k1"]);
  await until(async () => (await page.getByLabel("Note").inputValue()) === "call Asha", "the note is gone");
  assert.equal(await page.getByLabel("Access key").inputValue(), "k1");

  // Another tab, both ways, and one that removes everything.
  const second = await open("/");
  await second.getByLabel("Note").fill(nasty);
  await until(async () => (await page.getByLabel("Note").inputValue()) === nasty, "the other tab was not followed");
  await page.getByLabel("Note").fill("mine");
  await until(async () => (await second.getByLabel("Note").inputValue()) === "mine", "the first tab was not followed");
  await second.evaluate(() => localStorage.clear());
  await until(async () => (await page.getByLabel("Note").inputValue()) === "", "removal was not followed");
  await second.close();

  // On this origin a redirect keeps the header; to another one it is not followed.
  await page.getByLabel("Access key").fill("k2");
  await press(page, "Use it");
  await says(page, "Sales by day");
  reset();
  turn = () => "/api/moved";
  await press(page, "Use it");
  await until(() => asked.length === 2, "the redirect was not followed");
  assert.deepEqual(asked.map((a) => [a.path, a.key]), [["/api/sales", "Bearer k2"], ["/api/moved", "Bearer k2"]]);
  await page.close();

  page = await open("/partner");
  await says(page, "Sales by day");
  reset();
  turn = () => stray + "/taken";
  await press(page, "Use it");
  await says(page, "The sales could not be loaded.");
  assert.deepEqual(strays, []);
  // Without a header the same redirect is an ordinary one.
  await page.getByLabel("Access key").fill("");
  await press(page, "Use it");
  await until(() => strays.length === 1, "a plain request was held back");
  assert.equal(strays[0].auth, undefined);
  // The partner gets nothing until the app says so, and then only what is meant for it.
  reset();
  await page.getByLabel("Access key").fill("k3");
  await press(page, "Use it");
  await press(page, "Ask the partner");
  await says(page, "Rate: 1.25");
  assert.deepEqual(rates.map((q) => [q.method, q.key, q.auth, q.wants]), [["GET", undefined, undefined, undefined]]);
  rates = [];
  await press(page, "Ask with the partner's key");
  await until(() => rates.length === 2, "the partner was not asked");
  assert.deepEqual(rates.map((q) => [q.method, q.key, q.auth, q.wants]), [["OPTIONS", undefined, undefined, "x-partner-key"], ["GET", "p-1", undefined, undefined]]);
  await says(page, "Rate: 1.25");
  partnerTurn = stray + "/taken";
  await press(page, "Ask the partner");
  await says(page, "Rate: no answer");
  assert.deepEqual(strays, []);
  assert.deepEqual(errors.splice(0), []);
  await page.close();

  // A try that is repeated carries the same header.
  reset();
  let busy = 2;
  turn = () => (busy-- > 0 ? 503 : null);
  page = await open("/");
  await says(page, "Sales by day");
  assert.deepEqual(asked.map((a) => a.key), ["Bearer k3", "Bearer k3", "Bearer k3"]);

  // Storage that is full, and storage that is not allowed.
  await page.getByLabel("Note").fill("small");
  await page.evaluate(() => { for (let n = 1 << 22; n >= 1; n >>= 1) for (;;) { try { localStorage.setItem("fill" + n, (localStorage.getItem("fill" + n) ?? "") + "x".repeat(n)); } catch { break; } } });
  logs.length = 0;
  await page.getByLabel("Note").fill("a note that is longer than what is left");
  assert.equal(await page.evaluate(() => localStorage.getItem("board:note")), "small");
  await until(() => logs.some((l) => /quota/i.test(l)), "a full storage was not mentioned");
  await press(page, "Reverse");
  await page.evaluate(() => localStorage.clear());
  await page.close();
  const closed = await browser.newContext();
  await closed.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("not allowed", "SecurityError"); } }); Object.defineProperty(navigator, "clipboard", { value: undefined }); });
  page = await open("/", closed);
  await says(page, "Sales by day");
  await page.getByLabel("Note").fill("x");
  await page.getByLabel("Access key").fill("k9");
  await press(page, "Use it");
  await until(() => asked.at(-1).key === "Bearer k9", "the app stopped");

  // --- the clipboard: missing, refused, allowed ---
  await press(page, "Copy the day");
  await says(page, "Your browser did not allow that.");
  await closed.close();
  const readable = browser.browserType().name() === "chromium";
  if (readable) await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  page = await open("/");
  await page.getByRole("button", { name: "Monday: 3" }).click();
  await press(page, "Copy the day");
  await says(page, "Copied.");
  if (readable) assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Best day: Monday");
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
  await press(page, "Copy the day");
  await says(page, "Your browser did not allow that.");
  calm();

  // --- WebSockets ---
  const field = page.getByLabel("Message"), status = page.locator("section [role=status]");
  const is = (text) => until(async () => (await status.textContent()) === text, `not ${text}`);
  refuse = true;
  await press(page, "Join the chat");
  await until(() => calls.length >= 3, "did not try again");
  assert(calls[1] - calls[0] >= 450 && calls[2] - calls[1] >= 950, `waits: ${calls}`);
  await is("Connecting");
  await field.fill("too soon");
  await press(page, "Send");
  await page.waitForTimeout(50);
  assert.equal(await field.inputValue(), "too soon");
  refuse = false;
  await is("Connected");
  await press(page, "Send");
  await until(() => heard.length === 1, "nothing was sent");
  assert.deepEqual(heard, ["too soon"]);
  assert.equal(await field.inputValue(), "");
  say(nasty); say("\u0001\u0002", 2); say("नमस्ते"); say("");
  await until(async () => (await page.locator("ol li").count()) === 3, "messages are missing");
  assert.deepEqual(await page.locator("ol li").allTextContents(), [nasty, "नमस्ते", ""]);
  for (const s of sockets) s.destroy();
  await is("Connecting");
  await is("Connected");
  await press(page, "Leave the chat");
  await until(() => sockets.size === 0, "still connected after its element left");
  // Leaving while it waits to try again ends the trying.
  refuse = true;
  await press(page, "Join the chat");
  const before = calls.length;
  await until(() => calls.length > before, "did not try");
  await is("Connecting");
  await press(page, "Leave the chat");
  const after = calls.length;
  await page.waitForTimeout(1600);
  assert.equal(calls.length, after);
  assert.deepEqual(errors, []);
  console.log("ok: widgets, headers, storage, clipboard and WebSockets in Chromium");
} finally { await browser.close(); for (const s of [server, partnerServer, strayServer]) { s.closeAllConnections(); s.close(); } for (const s of sockets) s.destroy(); }
