// Answers that a server keeps: that nobody gets what belongs to another, whatever the handler does
// or a visitor sends; that a change is seen; and what it saves. In Node, and in workerd if
// miniflare can be found (see tests/worker.mjs). Run after scripts/build.sh.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dev } from "../cli/dev.mjs";
import { create, findings } from "../cli/project.mjs";
import { review } from "../cli/review.mjs";
import { forNode, worker } from "../js/platelix-server.js";
const at = (p) => new URL("../" + p, import.meta.url), wasm = (n) => new WebAssembly.Module(readFileSync(at(`dist/${n}.wasm`)));
const hostile = wasm("kept_server"), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The handlers of examples/kept_server, and how often they had something made. */
function open(options = {}) {
  const log = [], it = { made: 0, slow: 0, status: 200, log };
  const COUNT = { fetch: async (request) => { const n = ++it.made; if (it.slow) await pause(it.slow); return new Response(`#${n} ${new URL(request.url).pathname}`, { status: it.status }); } };
  const site = worker(hostile, { services: ["COUNT"], files: () => new Response("a file"), tell: true, log: (m) => log.push(m), ...options });
  it.get = async (path, headers = {}, init = {}) => {
    const { host = "a.example", ...rest } = headers;
    const r = await site.fetch(new Request(`http://${host}${path}`, { headers: { host, ...rest }, redirect: "manual", ...init }), { COUNT });
    return { status: r.status, text: await r.text(), headers: r.headers, how: r.headers.get("x-platelix-kept") };
  };
  return it;
}
const ann = { cookie: "who=ann" }, bob = { cookie: "who=bob" };

// --- one answer for everyone ---
{
  const s = open();
  const a = await s.get("/plain", ann), b = await s.get("/plain", bob);
  assert.deepEqual([a.how, b.how, a.text, s.made], ["new", "kept", b.text, 1]);
  assert.equal((await s.get("/plain", {}, { method: "HEAD" })).text, "");
  assert.equal(s.made, 1);
  // Everything in the address counts, and so does the host.
  await s.get("/plain?a=1"); await s.get("/plain?a=2"); await s.get("/plain", { host: "b.example" });
  assert.equal(s.made, 4);
  assert.equal((await s.get("/plain", { host: "b.example" })).how, "kept");
}
// --- two people ---
{
  const s = open();
  // The same address says one thing to members and another to guests.
  for (let i = 0; i < 2; i++) {
    assert.equal((await s.get("/two", ann)).text, "for members");
    assert.equal((await s.get("/two", bob)).text, "for guests");
  }
  // Who is turned away stays turned away when the answer is there.
  assert.equal((await s.get("/gate", ann)).status, 200);
  const no = await s.get("/gate", bob);
  assert.deepEqual([no.status, no.text, no.how], [303, "", null]);
  // What the handler adds outside goes to one person.
  const a = await s.get("/dressed", ann), b = await s.get("/dressed", bob);
  assert.equal(b.how, "kept");
  assert.deepEqual([a.headers.get("x-who"), b.headers.get("x-who")], ["who=ann", "who=bob"]);
  assert.notEqual(a.headers.get("set-cookie"), b.headers.get("set-cookie"));
  assert.equal(b.headers.getSetCookie().length, 1);
}
// --- what must not be kept is refused, each time, and the log says what to do ---
{
  const s = open();
  const fixes = { "/cookie": /read "cookie".*Read it before/, "/late": /read "cookie".*Read it before/, "/auth": /read "authorization"/, "/sets": /sets a cookie.*Add the header to what "kept" gives back/, "/file": /only a whole answer/, "/proxy": /only a whole answer/, "/parts": /only a whole answer/, "/more": /sent after it/, "/loose": /something else in Keep\.per each time/, "/trap": /failed/ };
  for (const [path, why] of Object.entries(fixes)) for (const who of [ann, { ...bob, authorization: "Basic x" }]) {
    s.log.length = 0;
    const r = await s.get(path, who);
    assert.deepEqual([r.status, r.text, r.headers.get("set-cookie")], [500, "Something went wrong.", null], path);
    assert.match(s.log.join("\n"), why, path);
    assert.doesNotMatch(s.log.join("\n"), /who=/, path);
  }
  const post = await s.get("/plain", {}, { method: "POST", body: "x" });
  assert.equal(post.status, 500);
  assert.match(s.log.at(-1), /only what is asked for with GET/);
  const call = (path, init = {}) => s.get(path, { "sec-fetch-site": "same-origin" }, init);
  assert.equal((await call("/_fn/wrong", { method: "POST", body: "1" })).status, 500);
  assert.match(s.log.at(-1), /it is a Change.*Use c\.on/);
  assert.equal((await call("/_fn/read?q=2")).status, 500);
  // Refusals and failures of a function are sent and not kept; the rest is, and no browser keeps it.
  for (const [q, status] of [[0, 422], [1, 500]]) for (let i = 0; i < 2; i++) assert.deepEqual([(await call(`/_fn/read?q=${q}`)).status, (await call(`/_fn/read?q=${q}`)).how], [status, "new"]);
  assert.equal((await call("/_fn/read?q=5")).how, "new");
  const kept = await call("/_fn/read?q=5");
  assert.deepEqual([kept.how, kept.headers.get("cache-control")], ["kept", "private, no-store"]);
  assert.equal((await s.get("/_fn/read?q=5", { "sec-fetch-site": "cross-site" })).status, 403, "another site is refused, kept or not");
  assert.equal((await call("/_fn/read?q=x")).status, 400);
}
// --- an error and a redirect ---
{
  const s = open();
  for (const status of [500, 404, 206, 301]) { s.status = status; const n = s.made; await s.get("/status"); const r = await s.get("/status"); assert.deepEqual([r.status, r.how, s.made], [status, "new", n + 2]); }
  s.status = 200;
  await s.get("/status");
  assert.equal((await s.get("/status")).how, "kept");
  const a = await s.get("/redirect"); await pause(5); const b = await s.get("/redirect");
  assert.ok(a.status === 302 && b.how === "new" && a.headers.get("location") !== b.headers.get("location"));
  // The handler decides for one person while it makes the answer for all.
  for (let i = 0; i < 60; i++) { const r = await s.get("/mind", i % 2 ? ann : bob); assert.ok(r.text === "everyone's" || r.text === `mine, ${i % 2 ? "who=ann" : "who=bob"}` || r.status === 500, r.text); }
}
// --- headers ---
{
  const s = open(), say = (l) => s.get("/language", { "accept-language": l });
  await say("mr"); await say("en");
  const [mr, en] = [await say("mr"), await say("en")];
  assert.deepEqual([mr.how, mr.headers.get("x-language"), en.how, en.headers.get("x-language"), s.made], ["kept", "mr", "kept", "en", 2]);
  // Looked at only for what is asked of others.
  for (let i = 0; i < 2; i++) for (const l of ["mr", "en"]) assert.match((await s.get("/asks", { "x-one": l })).text, new RegExp(`/${l}$`));
  const deep = async (one, two) => (await s.get("/deep", { "x-one": one, "x-two": two })).text;
  for (let i = 0; i < 2; i++) assert.deepEqual([await deep("a", "1"), await deep("a", "2"), await deep("b", "1"), await deep("", "2")], ["a 1", "a 2", "other", "other"]);
  assert.match((await s.get("/member", { "x-group": "x" })).text, /^x/);
  assert.match((await s.get("/member", { "x-group": "y" })).text, /^y/);
  assert.match((await s.get("/member", { "x-group": 'x",""' })).text, /^x","/);
}
// --- many at once ---
{
  const s = open();
  s.slow = 80;
  const all = await Promise.all(Array.from({ length: 200 }, (_, i) => s.get("/plain", { cookie: `who=${i}` })));
  assert.deepEqual([s.made, new Set(all.map((r) => r.text)).size], [1, 1]);
  const both = await Promise.all(Array.from({ length: 60 }, (_, i) => s.get("/language", { "accept-language": ["mr", "en", "ar"][i % 3] })));
  both.forEach((r, i) => assert.equal(r.headers.get("x-language"), ["mr", "en", "ar"][i % 3]));
  assert.equal(s.made, 4, "one for each language");
  const guests = await Promise.all([ann, bob, ann, bob].map((w) => s.get("/gate", w)));
  assert.deepEqual(guests.map((r) => r.status), [200, 303, 200, 303]);
}
// --- a change ---
{
  const s = open(), first = await s.get("/plain");
  await s.get("/change?other");
  assert.equal((await s.get("/plain")).text, first.text);
  await s.get("/change?numbers");
  assert.notEqual((await s.get("/plain")).text, first.text, "by what it is about");
  await s.get("/change?plain");
  assert.equal((await s.get("/plain")).how, "new", "by its name");
  // One that was begun before the change must not be there after it.
  s.slow = 80;
  await s.get("/change?plain");
  const early = s.get("/plain");
  await pause(20);
  await s.get("/change?numbers");
  await early;
  assert.equal((await s.get("/plain")).how, "new");
  s.slow = 0;
  await s.get("/change?plain");
  s.slow = 80;
  const before = s.get("/plain");
  await pause(20);
  await s.get("/change?numbers");
  const after = await s.get("/plain");
  assert.notEqual(after.text, (await before).text);
  assert.equal((await s.get("/plain")).text, after.text);
}
// --- old while a new one is made ---
{
  const s = open(), a = await s.get("/short");
  await pause(1050);
  s.slow = 60;
  const [b, c] = await Promise.all([s.get("/short"), s.get("/short")]);
  assert.deepEqual([b.how, b.text, c.how, s.made], ["old", a.text, "old", 2]);
  await pause(120);
  assert.match((await s.get("/short")).text, /#2/);
  // A new one that fails does not take the place of the old.
  await pause(1050);
  s.status = 503;
  await s.get("/short"); await pause(120);
  assert.deepEqual([(await s.get("/short")).status, (await s.get("/short")).how], [200, "old"]);
}
// --- very many keys ---
{
  const s = open({ keep: { most: 2_000_000 } });
  for (let i = 0; i < 20_000; i++) await s.get(`/plain?n=${i}`);
  let left = 0;
  for (let i = 0; i < 20_000; i += 10) { const n = s.made; await s.get(`/plain?n=${19_999 - i}`); if (s.made === n) left++; }
  assert.ok(left > 10 && left < 400, `${left}`);
  for (let i = 0; i < 100; i++) await s.get("/language", { "accept-language": `x${i}` });
  // One that is larger than a quarter of it all is sent and not kept.
  const small = open({ keep: { most: 200_000 } });
  await small.get("/big");
  assert.equal((await small.get("/big")).how, "new");
}
console.log("ok: Node: two people, refusals, failures, headers, many at once, changes, old answers, and a limit");

// --- a real page, over http ---
{
  const db = { cents: 120, asked: 0 }, STORE = { async fetch(r) { if (r.method === "PUT") db.cents = (await r.json()).cents; else { db.asked++; await pause(30); } return Response.json([{ name: "Milk", cents: db.cents }]); } };
  const site = worker(wasm("market_server"), { services: ["STORE"], settings: ["OWNER"], files: () => new Response("", { status: 404 }) });
  const server = http.createServer(forNode((r) => site.fetch(r, { STORE, OWNER: "k1" })));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`, times = { without: [], with: [] };
  const get = async (path, headers) => { const t = performance.now(), r = await fetch(base + path, { headers }); return [await r.text(), performance.now() - t, r]; };
  for (let i = 0; i < 30; i++) times.without.push((await get(`/?n=${i}`))[1]);
  assert.match((await get("/"))[0], /Milk 1\.20/);
  for (let i = 0; i < 30; i++) times.with.push((await get("/"))[1]);
  const middle = (l) => l.sort((a, b) => a - b)[l.length >> 1].toFixed(1), asked = db.asked;
  const change = (cookie) => fetch(`${base}/_fn/set_price`, { method: "POST", body: '{"name":"Milk","cents":130}', headers: { origin: base, "sec-fetch-site": "same-origin", cookie } });
  assert.equal((await change("owner=no")).status, 422);
  assert.match((await get("/"))[0], /Milk 1\.20/);
  assert.equal((await change("owner=k1")).status, 200);
  assert.match((await get("/"))[0], /Milk 1\.30/, "who made the change sees it");
  assert.match((await get("/", { "accept-language": "mr-IN" }))[0], /आजचे भाव/);
  assert.equal(asked, 31);
  // In a folder the page is kept with the addresses that it needs there.
  const there = readFileSync(at("js/platelix-server.js"), "utf8").replace('const BASE = "";', 'const BASE = "/shop";');
  const inside = (await import(`data:text/javascript;base64,${Buffer.from(there).toString("base64")}`)).worker(wasm("market_server"), { services: ["STORE"], tell: true });
  for (const how of ["new", "kept"]) { const r = await inside.fetch(new Request("http://a.example/shop/"), { STORE }); assert.equal(r.headers.get("x-platelix-kept"), how); assert.match(await r.text(), /src="\/shop\/start\.js"/); }
  const t = performance.now();
  await Promise.all(Array.from({ length: 1000 }, () => get("/")));
  console.log(`ok: a page whose database takes 30 ms: ${middle(times.without)} ms when made, ${middle(times.with)} ms when kept; 1000 at once in ${Math.round(performance.now() - t)} ms`);
  server.close(); server.closeAllConnections();
}

// --- in a project: dev says what is kept, check finds what could go wrong, and review shows it ---
{
  const temp = mkdtempSync(join(tmpdir(), "platelix-kept-"));
  let running;
  try {
    const root = await create("market", temp), take = (from, to) => cpSync(fileURLToPath(at(`examples/${from}`)), join(root, to), { recursive: true });
    for (const f of ["market.blood", "market_tests.blood", "market.css"]) rmSync(join(root, "app", f), { force: true });
    take("market", "app"); take("market_server", "server");
    writeFileSync(join(root, "workspace.blood"), `Workspace {\n    members: ["app", "server", "vendor/platelix"]\n}\n`);
    writeFileSync(join(root, "server", "dev.mjs"), `export default { STORE: { fetch: async () => Response.json([{ name: "Milk", cents: 120 }]) } };\n`);
    const git = (...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: root, stdio: "pipe" });
    const file = join(root, "server", "market_server.blood"), code = readFileSync(file, "utf8");
    writeFileSync(file, code.replace(/"\/" => .*\n/, "").replace(/c\.keep\(market\.prices\(\), .*\n/, "\n"));
    git("init", "-q"); git("add", "-A"); git("commit", "-qm", "Start");
    writeFileSync(file, code);
    const said = (await review(root, undefined, { size: false })).items.map((i) => i.title);
    for (const name of ["front", "prices"]) assert.ok(said.includes(`The server now keeps an answer and sends it to everyone: "${name}"`), said.join("\n"));
    assert.deepEqual(await findings(root), []);
    running = await dev(root, 0, () => {});
    const how = async () => (await fetch(`http://localhost:${running.port}/`)).headers.get("x-platelix-kept");
    assert.deepEqual([await how(), await how()], ["new", "kept"]);
    running.close(); running = undefined;
    // One that uses what is around it does not compile, and one name in two places is found.
    writeFileSync(file, code.replace("{ r => front(mut r) },", `{ r => platelix.WebAnswer.html(200, req.header("cookie")) },\n        "/b" => req.kept("front", platelix.Keep.seconds(1)) { r => front(mut r) },\n        "/c" => req.kept(req.path, platelix.Keep.seconds(1)) { r => front(mut r) },`));
    const found = await findings(root);
    assert.match(found.find((f) => f.code === "closure")?.fix ?? JSON.stringify(found), /cannot use anything from around it/);
    assert.match(found.find((f) => f.code === "platelix_kept_twice")?.message, /"front" is kept in two places/);
    assert.ok(found.some((f) => f.code === "platelix_kept_name"));
    console.log("ok: dev tells what is kept, check refuses what is not for everyone, and review shows what is new");
  } finally { running?.close(); rmSync(temp, { recursive: true, force: true }); }
}

// --- workerd ---
let Miniflare;
for (const from of [process.env.MINIFLARE && process.env.MINIFLARE + "/x.js", import.meta.url]) try { if (from && !Miniflare) ({ Miniflare } = createRequire(from)("miniflare")); } catch {}
if (!Miniflare) console.log("not run in workerd: miniflare is not installed");
else {
  let made = 0;
  const mf = new Miniflare({
    port: 0, modulesRoot: ".", compatibilityDate: "2026-06-01",
    modules: [
      { type: "ESModule", path: "worker.mjs", contents: `import module from "./worker.wasm"; import { worker } from "./platelix-server.js"; export default worker(module, { services: ["COUNT"], tell: true });` },
      { type: "ESModule", path: "platelix-server.js", contents: readFileSync(at("js/platelix-server.js"), "utf8") },
      { type: "CompiledWasm", path: "worker.wasm", contents: readFileSync(at("dist/kept_server.wasm")) },
    ],
    serviceBindings: { COUNT: async (r) => { const n = ++made; await pause(40); return new Response(`#${n} ${new URL(r.url).pathname}`); }, ASSETS: async () => new Response("") },
  });
  try {
    const base = String(await mf.ready).replace(/\/$/, "");
    const get = async (path, headers = {}) => { const r = await fetch(base + path, { headers, redirect: "manual" }); return { status: r.status, text: await r.text(), how: r.headers.get("x-platelix-kept"), language: r.headers.get("x-language") }; };
    const a = await get("/plain", ann), b = await get("/plain", bob);
    assert.deepEqual([a.how, b.how, a.text], ["new", "kept", b.text]);
    assert.equal((await get("/gate", ann)).status, 200);
    assert.equal((await get("/gate", bob)).status, 303);
    assert.equal((await get("/cookie", ann)).status, 500);
    for (let i = 0; i < 2; i++) for (const l of ["mr", "en"]) assert.equal((await get("/language", { "accept-language": l })).language, l);
    assert.equal((await get("/language", { "accept-language": "mr" })).how, "kept");
    await get("/change?numbers");
    assert.notEqual((await get("/plain")).text, a.text);
    const short = await get("/short");
    await pause(1100);
    const old = await get("/short");
    assert.deepEqual([old.how, old.text], ["old", short.text]);
    await pause(200);
    assert.notEqual((await get("/short")).text, short.text);
    const all = await Promise.all(Array.from({ length: 50 }, () => get("/plain?many")));
    assert.ok(all.every((r) => r.status === 200));
    console.log("ok: workerd: kept in its cache, two people, languages, a change, old answers, 50 at once");
  } finally { await mf.dispose(); }
}
