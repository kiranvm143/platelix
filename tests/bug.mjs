// A bug that happens in the page of `platelix dev` becomes a test: written with the names on the
// page, cut to what is needed, failing until the bug is fixed. In real Chromium.
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const repo = fileURLToPath(new URL("..", import.meta.url)), cli = join(repo, "cli", "platelix.mjs");

const base = mkdtempSync(join(tmpdir(), "platelix-bug-")), root = join(base, "broken"), app = join(root, "app", "broken.blood");
const run = (...args) => { try { return execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return `${e.status}\n${e.stdout}${e.stderr}`; } };
let server, browser, log = "";
const until = async (what, test) => {
  for (const end = Date.now() + 90000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 50)); }
  assert.fail(`${what} did not happen\n${log}`);
};
try {
  execFileSync(process.execPath, [cli, "new", "broken"], { cwd: base });
  copyFileSync(join(repo, "tests", "bugs.blood"), app);
  writeFileSync(join(root, "app", "broken.css"), "");
  rmSync(join(root, "app", "broken_tests.blood"));
  assert.match(run("bug"), /^1\n[^]*No bug has been seen yet/);
  // The watcher may still hear of the files above, which would start a second build.
  await new Promise((r) => setTimeout(r, 1000));
  server = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
  for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { log += d; });
  await until("the first build", () => /Built in/.test(log));
  const port = Number(/localhost:(\d+)/.exec(log)[1]), url = `http://localhost:${port}/`;
  const post = (path, headers) => new Promise((ok, fail) => http.request({ host: "127.0.0.1", port, method: "POST", path, headers: { host: `localhost:${port}`, ...headers } }, (r) => { r.resume(); ok(r.statusCode); }).on("error", fail).end("{}"));
  assert.equal(await post("/__platelix/bug", { origin: url.slice(0, -1) }), 403, "only the page knows the key");
  assert.equal(await post("/__platelix/bug", { origin: "http://evil.example" }), 403);

  browser = await chromium.launch();
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] }), page = await context.newPage(), errors = [], away = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!r.url().startsWith(url)) away.push(r.url()); });
  await page.route("**/api/found*", (r) => r.fulfill({ body: "a,b" }));
  const box = page.getByRole("region", { name: "The app failed" }), button = (name) => page.getByRole("button", { name, exact: true });

  /** Make it fail, on a page that has just been opened. */
  async function bug(act) {
    await page.goto(url);
    await page.getByRole("heading", { name: "Broken" }).waitFor();
    await act();
    await box.getByText(/The test (fails|does not|could not)/).waitFor({ timeout: 90000 });
    return { said: await box.innerText(), test: await box.getByLabel("The test").inputValue() };
  }
  const lines = (test) => test.split("\n").slice(1, -1).map((l) => l.trim()).filter((l) => !l.startsWith("//"));
  const opened = `let p = platelix.Page.open(init, app, "/")`;
  const line = (part) => readFileSync(app, "utf8").split("\n").findIndex((l) => l.includes(part)) + 1;

  // --- below zero, with more done than was needed ---
  let got = await bug(async () => {
    await page.getByRole("button", { name: /^Other/ }).click();
    await button("Take one of 2").click();
    await page.getByLabel("Total").fill("12");
    await button("Take one of 1").click();
    await page.getByRole("button", { name: /^Other/ }).click();
    await button("Take one of 0").click();
  });
  assert.deepEqual(lines(got.test), [opened, `p.press("Take one of 2")`, `p.press("Take one of 1")`, `p.press("Take one of 0")`]);
  assert.match(got.said, /You pressed "Take one of 0", and a number became too big, or went below zero\. That step was undone/);
  assert.ok(got.said.includes(`It happened in app/broken.blood:${line("n -= 1 } }")}.`), got.said);
  assert.match(got.said, /The test fails now, as it should/);
  assert.match(got.said, /It holds what was typed on this page, and stays on this computer/);
  assert.match(errors.at(-1), /the app failed, and the last event was undone\. Why: integer overflow\.$/);
  await button("Take one of 0").waitFor();
  await page.evaluate(axe);
  assert.deepEqual((await page.evaluate(() => axe.run(document, { resultTypes: ["violations"], runOnly: ["wcag2a", "wcag2aa"] }))).violations.filter((v) => v.nodes.some((n) => n.target.flat().join().includes("bug"))), []);
  await box.getByRole("button", { name: "Copy as a test" }).click();
  await box.getByText(/^Copied/).waitFor();
  assert.equal((await page.evaluate(() => navigator.clipboard.readText())).trim(), got.test);
  await box.getByRole("button", { name: "Close" }).click();
  assert.equal(await box.count(), 0);

  // --- an item that is not there, from one row of three ---
  got = await bug(async () => { await button("Open").nth(0).click(); await button("Open").nth(2).click(); });
  assert.deepEqual(lines(got.test), [opened, `p.press_in("Tea", "Open")`]);
  assert.match(got.said, /index 4 out of bounds for len 3/);

  // --- an answer from the server, and a timer ---
  got = await bug(async () => { await button("Search").click(); });
  assert.deepEqual(lines(got.test), [opened, `p.press("Search")`, `p.answer("GET /api/found?q=a", 200, "a,b")`]);
  got = await bug(async () => { await button("Start").click(); });
  assert.deepEqual(lines(got.test), [opened, `p.press("Start")`, ...Array(3).fill("p.wait(30)")]);

  // --- a drop-down, typing and a key: all three are needed ---
  got = await bug(async () => {
    await page.getByLabel("Kind").selectOption("Half");
    await page.getByLabel("Word", { exact: true }).pressSequentially("abcd");
    await page.getByLabel("Word", { exact: true }).press("Enter");
  });
  assert.deepEqual(lines(got.test), [opened, `p.choose("Kind", "Half")`, `p.fill("Word", "abcd")`, `p.key("Enter")`]);

  // --- an address ---
  got = await bug(async () => { await page.getByRole("link", { name: "Good thing" }).click(); await page.getByRole("link", { name: "Bad thing" }).click(); });
  assert.deepEqual(lines(got.test), [opened, `p.visit("/thing/9")`]);

  // --- a password is never written down ---
  got = await bug(async () => { await page.getByLabel("Password").fill("hunter22"); await button("Sign in").click(); });
  assert.deepEqual(lines(got.test), [opened, `p.fill("Password", "secret")`, `p.press("Sign in")`]);
  assert.match(got.test, /A password is never written down, so "secret" stands for it\. With that the app does not fail: put in one that shows the bug\./);
  assert.match(got.said, /The test does not fail by itself/);
  assert.ok(!readFileSync(join(root, ".platelix", "bug.json"), "utf8").includes("hunter22") && !(log + run("bug")).includes("hunter22"));

  // --- what has no name is said to be missing ---
  got = await bug(async () => { await page.getByRole("button", { name: /^Other/ }).click(); await page.getByTitle("bare").click(); });
  assert.match(got.test, /Not written down, as there is no line for it: a press on <div> "Bare"\./);
  assert.match(got.said, /The test does not fail by itself/);

  // --- in the terminal: seen, saved once, and passing when the bug is fixed ---
  got = await bug(async () => { await page.getByLabel("Total").fill("120"); await page.getByLabel("People").fill("5"); await page.getByLabel("People").fill("0"); await button(`Share "it" for $1`).click(); });
  assert.equal(lines(got.test).at(-1), `p.press(r#"Share "it" for $1"#)`);
  const told = run("bug");
  assert.ok(told.includes(got.test) && /a number was divided by zero/.test(told) && /In: app\/broken\.blood:\d+/.test(told), told);
  assert.ok(!existsSync(join(root, "app", "bugs_tests.blood")));
  assert.match(run("bug", "--save"), /Saved in app\/bugs_tests\.blood, as "sending the form works"[^]*It fails now, as it should/);
  assert.match(run("bug", "--save"), /already in app\/bugs_tests\.blood/);
  assert.match(readFileSync(join(root, "app", "bugs_tests.blood"), "utf8"), /^namespace broken\n/);
  assert.match(run("test"), /^1\n[^]*division_by_zero/);
  writeFileSync(app, readFileSync(app, "utf8").replace("fn share(total: str, people: str) -> u64 { (std", "fn share(total: str, people: str) -> u64 {\n    if (std.num.parse_u64(people) ?? 0) == 0 { return 0 }\n    (std"));
  assert.match(run("test"), /passed=1 failed=0/);
  assert.deepEqual(away, [], "nothing was sent anywhere else");
  console.log("ok: nine bugs as tests by name, one saved and fixed, and no password in any");
} finally {
  await browser?.close();
  server?.kill();
  rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}
