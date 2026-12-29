// Server functions: the task list in a browser with its server, before and without JavaScript, what
// is in the browser's half, and the same in a project under `platelix dev` and `platelix build`.
// Run after scripts/build.sh.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { dev, forSafari } from "../cli/dev.mjs";
import { build, create, findings } from "../cli/project.mjs";
import { store } from "../examples/tasks_server/dev.mjs";
import { forNode, worker } from "../js/platelix-server.js";
const require = createRequire(import.meta.url), { chromium } = require("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));

// --- the browser's half ---
const SERVER_ONLY = ["Five tasks are enough", "That is on your list already", "You have no such task", "service://STORE", "/sessions/", "HttpOnly", "sec-fetch-site", "platelix_web", "Sign in first", "tasks_server"];
const apart = (app, server) => {
  const [a, b] = [app, server].map((f) => readFileSync(f, "latin1"));
  for (const s of SERVER_ONLY) {
    assert.ok(!a.includes(s), `"${s}" is in what the browser gets`);
    // Otherwise the line above would prove nothing.
    if (s !== "tasks_server") assert.ok(b.includes(s), `"${s}" is not in the server either`);
  }
};
apart(at("dist/tasks.wasm"), at("dist/tasks_server.wasm"));
console.log(`ok: nothing of the server is in the browser's half (${gzipSync(readFileSync(at("dist/tasks.wasm")), { level: 9 }).length} bytes with gzip)`);

{
  const answer = () => new Response("in", { status: 201, headers: [["set-cookie", "a=1; Path=/; Secure; HttpOnly"], ["set-cookie", "b=secure; secure"]] });
  const by = (agent, url = "http://localhost/") => forSafari(new Request(url, { headers: { "user-agent": agent } }), answer()).headers.getSetCookie();
  const safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  assert.deepEqual(by(safari), ["a=1; Path=/; HttpOnly", "b=secure"], "dev lets Safari sign in on http");
  assert.equal(by(safari, "https://localhost/")[0], "a=1; Path=/; Secure; HttpOnly");
  assert.equal(by("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36")[1], "b=secure; secure");
}

// --- in a browser ---
const TYPES = { js: "text/javascript", css: "text/css", wasm: "application/wasm", html: "text/html" };
const files = (request) => {
  const path = new URL(request.url).pathname, file = path === "/app.wasm" ? at("dist/tasks.wasm") : /^\/platelix[\w-]*\.js$/.test(path) ? at("js" + path) : at("examples/tasks/public" + path);
  return existsSync(file) ? new Response(readFileSync(file), { headers: { "content-type": TYPES[file.split(".").pop()] } }) : new Response("Not found", { status: 404 });
};
const log = [], axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const audit = async (page, what) => {
  await page.evaluate(axe);
  assert.deepEqual(await page.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map((v) => `${v.id}: ${v.nodes[0].html}`)), [], what);
};
const env = { STORE: store(), OTHER: { fetch: () => assert.fail("a service that was not named") } }, asked = [];
const site = worker(await WebAssembly.compile(readFileSync(at("dist/tasks_server.wasm"))), { services: ["STORE"], files, log: (m) => log.push(m) });
let down = false;
const handler = forNode((request) => {
  asked.push(`${request.method} ${new URL(request.url).pathname}`);
  return site.fetch(request, down ? { STORE: { fetch: () => { throw new Error("no way to 10.0.0.7"); } } } : env);
});
// Safari's engine keeps the example's `Secure` cookie from https only. Its first visits are to https, as on a real site.
const temp = mkdtempSync(join(tmpdir(), "platelix-functions-")), secure = chromium.name() === "webkit";
if (secure) execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(temp, "key.pem"), "-out", join(temp, "cert.pem")], { stdio: "pipe" });
const server = secure ? https.createServer({ key: readFileSync(join(temp, "key.pem")), cert: readFileSync(join(temp, "cert.pem")) }, handler) : http.createServer(handler), trust = { ignoreHTTPSErrors: secure };
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http${secure ? "s" : ""}://localhost:${server.address().port}/`;
const browser = await chromium.launch();
let running;
const said = (page, text) => page.getByText(text).first().waitFor();
const signIn = async (page, name, password) => {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};
const add = async (page, title) => {
  await page.getByLabel("New task").fill(title);
  await page.getByRole("button", { name: "Add" }).click();
};
try {
  {
    const page = await browser.newPage(trust), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base);
    await audit(page, "signing in");
    await signIn(page, "ann", "milk");
    await said(page, "That name and password do not go together.");
    await signIn(page, "ann", "tea");
    await said(page, "Tasks of ann");
    const [session] = await page.context().cookies();
    assert.ok(session.httpOnly && session.secure && session.sameSite === "Lax" && session.value.length === 64);
    assert.deepEqual(await page.locator("li").allTextContents(), ["Buy milk"]);

    await add(page, "Buy milk");
    await said(page, "That is on your list already.");
    const field = page.getByLabel("New task");
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert.ok(await field.evaluate((e) => e === document.activeElement), "the cursor is in the field that was refused");
    await audit(page, "refused");
    asked.length = 0;
    await add(page, "Bread & <b>jam</b>");
    await said(page, "Bread & <b>jam</b>");
    assert.deepEqual(asked, ["POST /_fn/add"], "one request, and nothing asked for again");
    for (const t of ["Tea", "Rice", "Salt"]) { await add(page, t); await said(page, t); }
    await add(page, "Too much");
    await said(page, "Five tasks are enough for one day.");
    assert.equal(await page.locator("li").count(), 5);

    // Two at once are both answered.
    await page.evaluate(() => { for (const b of [...document.querySelectorAll("li button")].slice(0, 2)) b.click(); });
    await page.locator('li button[aria-pressed="true"]').nth(1).waitFor();
    assert.deepEqual(env.STORE.rows.filter((r) => r.done).length, 2);

    // Nothing is sent twice when the server fails, and the page does not learn why.
    down = true;
    asked.length = log.length = 0;
    await page.getByRole("button", { name: "Tea", exact: true }).click();
    await said(page, "That was not saved. Try again.");
    assert.deepEqual(asked, ["POST /_fn/mark"]);
    down = false;
    await page.reload();
    await said(page, "Tasks of ann");
    assert.deepEqual(errors, []);
    await page.close();
  }

  // --- before JavaScript ---
  {
    const context = await browser.newContext({ javaScriptEnabled: false, ...trust }), page = await context.newPage();
    await page.goto(base);
    await signIn(page, "bob", "tea");
    await said(page, "That name and password do not go together.");
    assert.equal(await page.getByLabel("Name").inputValue(), "bob");
    assert.equal(await page.getByLabel("Password").inputValue(), "");
    await signIn(page, "bob", "milk");
    await page.getByLabel("New task").waitFor();
    assert.equal(page.url(), base);
    await add(page, "Call the bank");
    await said(page, "That is on your list already.");
    await add(page, "Post the letter");
    await page.waitForURL(base);
    assert.equal(env.STORE.rows.at(-1).title, "Post the letter");
    assert.equal(env.STORE.rows.at(-1).owner, "bob");
    await context.close();
  }
  console.log("ok: signing in, adding, being refused and failing, with and without JavaScript");

  // --- a project ---
  const root = await create("tasks", temp);
  const take = (from, to) => cpSync(at(`examples/${from}`), join(root, to), { recursive: true });
  for (const f of ["tasks.blood", "tasks_tests.blood", "tasks.css"]) rmSync(join(root, "app", f), { force: true });
  take("tasks/tasks.blood", "app/tasks.blood");
  take("tasks/package.blood", "app/package.blood");
  take("tasks/public", "public");
  take("tasks_api", "api");
  take("tasks_server", "server");
  writeFileSync(join(root, "workspace.blood"), `Workspace {\n    members: ["app", "api", "server", "vendor/platelix"]\n}\n`);
  log.length = 0;
  running = await dev(root, 0, (m) => log.push(m));
  const mine = `http://localhost:${running.port}/`, page = await browser.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(mine);
  await signIn(page, "ann", "tea");
  await said(page, "Tasks of ann");
  await add(page, "Bread");
  await said(page, "Bread");
  assert.ok(await page.evaluate(() => !!window.__platelix), "the inspector is there too");
  // A change on the server is there without a restart, and the database has kept what it had.
  const file = join(root, "server", "tasks_server.blood"), code = readFileSync(file, "utf8");
  writeFileSync(file, code.replace("Five tasks are enough for one day.", "Two will do.").replace("rows.len() >= 5", "rows.len() >= 2"));
  for (const end = Date.now() + 90_000; log.filter((m) => /^Built in/.test(m)).length < 2;) {
    assert.ok(Date.now() < end, log.join("\n"));
    await new Promise((ok) => setTimeout(ok, 100));
  }
  await page.waitForLoadState();
  await said(page, "Tasks of ann");
  await said(page, "Bread");
  await add(page, "Salt");
  await said(page, "Two will do.");
  assert.deepEqual(errors.filter((e) => !/status of|ERR_/.test(e)), []);
  assert.equal((await fetch(mine + "_fn/add", { method: "POST", body: "{}", headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await fetch(mine + "nothing.txt")).status, 404);
  running.close();
  running = undefined;

  await build(root, () => {}, { hashed: false });
  assert.deepEqual(readdirSync(join(root, "dist-server")).sort(), ["platelix-server.js", "worker.mjs", "worker.wasm"]);
  assert.ok(!readdirSync(join(root, "dist")).some((f) => /server|worker/.test(f)), "nothing of the server is in the public folder");
  assert.ok(readFileSync(join(root, "dist-server", "worker.wasm"), "latin1").includes("Two will do."));
  assert.ok(!readFileSync(join(root, "dist", "app.wasm"), "latin1").includes("Two will do."));

  // An app that is built with its server is refused, also by way of another package.
  const pack = join(root, "api", "package.blood"), was = readFileSync(pack, "utf8");
  writeFileSync(pack, was.replace("deps: [", `deps: [Dep { name: "tasks_server", caps: [], allow_ffi: true }, `));
  assert.equal((await findings(root)).find((f) => f.code === "platelix_server_in_app")?.file, "api/package.blood");
  writeFileSync(pack, was);
  // A type that only one side has changed.
  const shared = join(root, "api", "tasks_api.blood");
  writeFileSync(shared, readFileSync(shared, "utf8").replace("NewTask { pub title: str }", "NewTask { pub title: str, pub urgent: bool }"));
  assert.ok((await findings(root)).some((f) => f.file === "app/tasks.blood"), "the page hears of it at build time");
  console.log("ok: dev runs both halves, build keeps them apart, and check refuses to mix them");
} finally {
  running?.close();
  await browser.close();
  server.close();
  server.closeAllConnections();
  rmSync(temp, { recursive: true, force: true });
}
