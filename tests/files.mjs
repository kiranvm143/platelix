// Shared requests, retries, uploads and live updates against a real server that misbehaves.
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const types = { html: "text/html; charset=utf-8", js: "text/javascript", wasm: "application/wasm" };

let list, asked, posts, trouble, streams, uploads;
const reset = () => { list = [{ id: 1, name: "plan.txt" }]; asked = []; posts = 0; trouble = []; uploads = []; streams?.forEach((s) => s.destroy()); streams = new Set(); };
reset();
const server = http.createServer((q, r) => {
  if (q.url === "/api/files" && q.method === "GET") {
    asked.push(performance.now());
    const t = trouble.shift();
    if (t === "drop") return q.socket.destroy();
    if (t) return r.writeHead(t.status, t.headers).end(t.body ?? "busy");
    return r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(list));
  }
  if (q.url === "/api/files") {
    posts++;
    const parts = [];
    q.on("data", (d) => parts.push(d)).on("end", () => {
      const t = trouble.shift();
      if (t) return r.writeHead(t.status).end();
      const raw = Buffer.concat(parts);
      const head = raw.subarray(0, raw.indexOf("\r\n\r\n")).toString();
      uploads.push({ head, size: raw.length });
      list.push({ id: list.length + 1, name: /filename="(.*)"\r?$/m.exec(head)[1] });
      r.writeHead(201).end("{}");
    });
    return;
  }
  if (q.url === "/api/live") {
    streams.add(r);
    r.on("close", () => streams.delete(r));
    return r.writeHead(200, { "content-type": "text/event-stream" }).write("retry: 50\n\n");
  }
  const file = q.url === "/" ? "examples/files/index.html" : q.url.slice(1);
  if (!/^(examples\/files\/index\.html|js\/platelix\.js|dist\/files\.wasm)$/.test(file)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": types[file.split(".").pop()] }).end(readFileSync(at(file)));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const until = async (f, why) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail(why); };
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const says = (t) => page.getByText(t, { exact: true }).waitFor();

  // Two parts need the list; the server is asked once.
  await page.goto(base);
  await says("Stored: 1"); await says("In all: 1");
  assert.equal(asked.length, 1);

  // A dropped connection is tried again (Chromium may do so once by itself as well).
  reset(); trouble = ["drop", "drop"];
  await page.goto(base);
  await says("Stored: 1");

  // So is a busy server, with a growing wait.
  reset(); trouble = [{ status: 503 }, { status: 503 }];
  await page.goto(base);
  await says("Stored: 1");
  assert.equal(asked.length, 3);
  assert(asked[1] - asked[0] >= 350 && asked[2] - asked[1] >= 750, `waits: ${asked}`);

  // Three failures are enough, and a refusal is not repeated.
  reset(); trouble = [{ status: 503 }, { status: 503 }, { status: 503 }];
  await page.goto(base);
  await says("The list could not be loaded.");
  assert.equal(asked.length, 3);
  for (const t of [{ status: 404 }, { status: 500 }, { status: 200, body: "not json" }, { status: 429, headers: { "retry-after": "3600" } }]) {
    reset(); trouble = [t];
    await page.goto(base);
    await says("The list could not be loaded.");
    assert.equal(asked.length, 1, JSON.stringify(t));
  }

  // An upload: the name is shown as text, it is sent whole, and the list is asked for again.
  reset();
  await page.goto(base);
  await says("Stored: 1");
  const pick = page.locator("input[type=file]"), send = page.getByRole("button", { name: /^Send/ });
  assert(await send.isDisabled());
  const nasty = `<img src=x onerror=window.hacked=1>.txt`;
  await pick.setInputFiles({ name: nasty, mimeType: "text/plain", buffer: Buffer.alloc(3_000_000, 7) });
  assert.equal(await send.textContent(), `Send ${nasty}`);
  await send.click();
  await says("Sent."); await says("Stored: 2");
  assert.deepEqual(await page.locator("li").allTextContents(), ["plan.txt", nasty]);
  assert.equal(await page.locator("li img, button img").count(), 0);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert(uploads[0].size > 3_000_000 && uploads[0].head.includes(`name="file"`));
  assert.equal(await page.locator("progress").getAttribute("value"), "100");
  assert.equal(asked.length, 2);

  // An upload that fails is never sent again by itself.
  trouble = [{ status: 503 }];
  await send.click();
  await says("That did not arrive. Try again.");
  await page.waitForTimeout(600);
  assert.equal(posts, 2);
  await pick.setInputFiles({ name: "मराठी नाव.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  assert.equal(await send.textContent(), "Send मराठी नाव.txt");
  await pick.setInputFiles({ name: "big.bin", mimeType: "", buffer: Buffer.alloc(5_000_001) });
  await send.click();
  await says("big.bin is larger than 5 MB.");
  assert.equal(posts, 2);

  // Live updates: an event refreshes the list, a lost connection comes back, leaving closes it.
  await page.getByRole("button", { name: "Watch" }).click();
  await until(() => streams.size === 1, "did not connect");
  list.push({ id: 9, name: "from elsewhere" });
  for (const s of streams) s.write("data: <b>new</b>\ndata: file\n\n");
  await page.getByText("Latest: <b>new</b>").waitFor();
  await says("from elsewhere");
  for (const s of streams) s.destroy();
  await until(() => streams.size === 1, "did not reconnect");
  await page.getByRole("button", { name: "Stop watching" }).click();
  await until(() => streams.size === 0, "still connected after its element left");
  await page.waitForTimeout(200);
  assert.equal(streams.size, 0);
  assert.deepEqual(errors, []);
  console.log("ok: shared data, uploads and live updates in Chromium");
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
