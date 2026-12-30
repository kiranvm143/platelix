// The inspector and edits that keep the state, in `platelix dev` and real Chromium. And that a
// build holds none of it.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { namer, watchable } from "../cli/inspect.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const repo = fileURLToPath(new URL("..", import.meta.url)), cli = join(repo, "cli", "platelix.mjs");

// --- names, from the types of the state ---
const named = (text, ...more) => [...namer([`namespace a\n${text}`, ...more], "a").matchAll(/n\.add\("([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(named(`pub struct State { pub a: platelix.Signal<Vec<u64>>, b: u64, c: Map<u64, Item> }\nstruct Item {\n    // on: platelix.Signal<bool>\n    pub done: platelix.Signal<bool>\n    title: str = "}"\n}`), ["a", "c", "$path.done"]);
assert.deepEqual(named(`pub struct State {\n    pub f: platelix.Field\n    pub x: Vec<other.Thing>\n    pub y: a.b.Part\n}`, "namespace a.b\npub struct Part { pub n: platelix.Choice, me: Vec<Part> }"), ["f", "y", "$path.n", "$path.me"]);
assert.deepEqual(named("pub struct State { pub a: Pair<u64>, pub b: platelix.Signal<u64> }\nstruct Pair<T> { x: platelix.Signal<T> }"), ["b"], "generic types are left out");
assert.deepEqual(named("pub struct State { pub n: u64 }"), []);
assert.match(watchable("<!doctype html><title>x</title>", "k"), /^<!doctype html><script/);
assert.match(watchable(`<head lang="a"><script>"<head>"</script>`, "k"), /^<head lang="a"><script src/);

const base = mkdtempSync(join(tmpdir(), "platelix-tools-"));
let server, browser;
try {
  const make = (name, from) => {
    execFileSync(process.execPath, [cli, "new", name], { cwd: base });
    const root = join(base, name), code = readFileSync(join(repo, "examples", from), "utf8").replace(/^namespace .*$/m, `namespace ${name}`);
    writeFileSync(join(root, "app", `${name}.blood`), code);
    for (const f of [`${name}.css`, `${name}_tests.blood`]) rmSync(join(root, "app", f));
    return { root, code, app: join(root, "app", `${name}.blood`) };
  };

  // --- a build is free of it, to the byte ---
  const { root: built } = make("built", "cookbook/shelf.blood");
  const wasm = () => { execFileSync(process.execPath, [cli, "build", "--plain-names"], { cwd: built }); return readFileSync(join(built, "dist", "app.wasm")); };
  const whole = wasm();
  const vendor = join(built, "vendor", "platelix");
  // `Page` is for tests, and the only other place that knows of the tools.
  for (const f of ["names", "watch", "replay", "bug", "page", "connect_page", "browser_page", "early_page", "draw_page", "offline_page", "call_page"]) rmSync(join(vendor, `${f}.blood`));
  assert.ok(whole.equals(wasm()), "the app is the same without the tools in the framework");
  assert.ok(readFileSync(join(built, "dist", "platelix.js")).equals(readFileSync(join(repo, "js", "platelix.js"))));
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  for (const f of walk(join(built, "dist"))) assert.doesNotMatch(readFileSync(f, "latin1"), /platelix_watch|__platelix|inspector|did not run/i, f);
  console.log(`ok: a build holds none of it (${whole.length} bytes of WebAssembly)`);

  // --- dev ---
  let log = "";
  const start = async (root) => {
    server?.kill();
    log = "";
    server = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
    for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { log += d; });
    await until("the first build", () => /Built in/.test(log));
    return Number(/localhost:(\d+)/.exec(log)[1]);
  };
  const until = async (what, test) => {
    for (const end = Date.now() + 90000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 50)); }
    assert.fail(`${what} did not happen\n${log}`);
  };
  const { root, code, app } = make("shelf", "cookbook/shelf.blood");
  let port = await start(root);
  assert.doesNotMatch(log, /Without the inspector|could not name/);
  const ask = (method, path, headers = {}, body = "") => new Promise((ok, fail) => http.request({ host: "127.0.0.1", port, method, path, headers: { host: `localhost:${port}`, ...headers } },
    (r) => { let b = ""; r.on("data", (d) => { b += d; }).on("end", () => ok([r.statusCode, b])); }).on("error", fail).end(body));
  const why = async () => JSON.parse((await ask("GET", "/__platelix/why"))[1]);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } }), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${port}/`);
  const add = async (title, pages) => {
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Pages").fill(String(pages));
    await page.getByRole("button", { name: "Add" }).click();
  };
  const panel = page.getByRole("region", { name: "Platelix inspector" }), details = page.getByRole("region", { name: "Details" });
  await page.getByRole("heading", { name: "Shelf" }).waitFor();
  assert.equal(await page.getByRole("button").count(), 1, "nothing is on the page until it is asked for");

  // The same for an agent. Names come from the fields of the state.
  const evil = `<img src=x onerror="window.pwned=1">`;
  await add(evil, 400);
  await add("Emma", 300);
  await page.getByRole("checkbox", { name: "Emma" }).check();
  await until("the note", async () => (await why()).events.at(-1)?.event === "change");
  const last = (await why()).events.at(-1);
  assert.deepEqual(last.changed.map((c) => c.name), ["books[2].read"]);
  assert.match(last.text, /attribute checked of <input> "Emma": "off" became "on"\. Why: books\[2\]\.read, set by the handler/);
  assert.match(last.text, /derived value of total: it set nothing new/);
  assert.match(last.text, /Took [\d.]+ ms in the app/);
  assert.ok(last.took.app >= 0 && last.took.page >= 0);

  // Only the page itself may report, and only local names are answered.
  const [, key] = /data-key="([^"]+)"/.exec((await ask("GET", "/"))[1]);
  const own = `http://localhost:${port}`, fake = JSON.stringify([{ note: { text: "fake" } }]);
  for (const [what, headers] of [["no key", { origin: own }], ["a wrong key", { origin: own, "x-platelix-key": "x" }], ["no origin", { "x-platelix-key": key }], ["another site", { origin: "http://evil.example", "x-platelix-key": key }]]) {
    assert.equal((await ask("POST", "/__platelix/why", headers, fake))[0], 403, what);
  }
  assert.equal((await ask("POST", "/__platelix/why", { host: "evil.example", origin: own, "x-platelix-key": key }, fake))[0], 403);
  assert.equal((await ask("GET", "/__platelix/why", { host: "evil.example" }))[0], 403);
  assert.equal((await ask("POST", "/", { origin: own, "x-platelix-key": key }, fake))[0], 405);
  assert.equal((await ask("POST", "/__platelix/why", { origin: own, "x-platelix-key": key }, "{nonsense"))[0], 400);
  assert.equal((await ask("GET", "/__platelix/../../shelf.blood"))[0], 400);
  assert.ok(!(await why()).events.some((e) => e.text === "fake"));

  // --- the inspector, by keyboard alone ---
  const audit = async (what) => {
    await page.evaluate(axe);
    const found = await page.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })).violations
      .map((v) => `${v.id}: ${v.nodes.map((n) => `${n.html.slice(0, 160)} ${n.failureSummary}`).join("\n    ")}`));
    assert.deepEqual(found, [], what);
  };
  await page.keyboard.press("Alt+Shift+P");
  await panel.waitFor();
  await details.getByText("The handler changed books[2].read.").waitFor();
  await audit("the inspector, with an event");
  // An older event.
  await panel.getByRole("button", { name: /^submit/ }).first().focus();
  await page.keyboard.press("Enter");
  await details.getByText("text of <p> \"700 pages\"").waitFor();
  await details.getByText("Why it ran: total, set by derived value of total").waitFor();
  // Picking: the arrows go through what is bound, Enter takes it.
  await panel.getByRole("button", { name: "Pick an element" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await panel.getByRole("button", { name: "Pick an element" }).getAttribute("aria-pressed"), "true");
  await page.keyboard.press("ArrowUp");
  await panel.getByRole("status").getByText("<p>").waitFor();
  await page.keyboard.press("Enter");
  await details.getByText("Follows total.").waitFor();
  await details.getByText(/Last ran for submit <form>, because of total/).waitFor();
  assert.ok(await details.evaluate((d) => d === d.getRootNode().activeElement), "the cursor goes to what was found");
  await audit("the inspector, with an element");
  await panel.getByRole("button", { name: "Derived values" }).press("Enter");
  await details.getByText("derived value of title.error").waitFor();
  // Out from under the panel, as a person would scroll it.
  const clear = async (n) => { await n.evaluate((e) => e.scrollIntoView({ block: "start" })); return n; };
  // With the mouse, the app does not hear of the click.
  const before = (await why()).events.length;
  await panel.getByRole("button", { name: "Pick an element" }).click();
  await clear(page.getByRole("checkbox", { name: "Emma" })).then((n) => n.click());
  await details.getByText("handler change").waitFor();
  assert.ok(await page.getByRole("checkbox", { name: "Emma" }).isChecked());
  assert.equal((await why()).events.length, before);
  await panel.getByRole("button", { name: "Pick an element" }).press("Enter");
  await page.keyboard.press("Escape");
  assert.ok(await panel.isVisible(), "Escape stops the picking first");
  // What changes is shown on the page, out of the way of the pointer.
  await page.getByLabel("Title").fill("x");
  await page.locator(".box").first().waitFor({ state: "attached" });
  assert.equal(await page.locator(".box").first().evaluate((b) => getComputedStyle(b).pointerEvents), "none");
  await page.getByLabel("Title").fill("");
  // A dialog makes the rest of the page inert, but not the inspector.
  await clear(page.getByRole("button", { name: "Remove" }).last()).then((n) => n.click());
  await panel.getByRole("button", { name: "Derived values" }).click();
  await details.getByText("Follows").first().waitFor();
  await audit("the inspector, over a dialog");
  await panel.getByRole("button", { name: "Move to the top" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await until("the inspector outside again", () => panel.isVisible());
  assert.equal(await page.evaluate(() => window.pwned), undefined, "text from the app is only text");
  await panel.getByRole("button", { name: "Pick an element" }).focus();
  await page.keyboard.press("Escape");
  assert.equal(await panel.count(), 0);

  // --- an edit keeps the state ---
  await page.getByLabel("Title").fill("Half a tit");
  await page.getByLabel("Title").evaluate((n) => n.setSelectionRange(4, 6));
  await page.evaluate(() => { document.body.style.paddingBottom = "3000px"; });
  const edit = async (text, seen) => { writeFileSync(app, text); await seen.waitFor({ timeout: 60000 }); };
  const items = () => page.getByRole("listitem").allTextContents();
  const tall = code.replace('v.h1 { v => v.text("Shelf") }', 'v.h1 { v => v.text("My shelf") }');
  writeFileSync(join(root, "public", "style.css"), "body { padding-bottom: 3000px }");
  await page.waitForLoadState();
  await until("the state after a change of style", async () => (await why()).page?.state === "kept");
  await page.evaluate(() => scrollTo(0, 250));
  await edit(tall, page.getByText("My shelf"));
  const notice = page.locator(".notice");
  await notice.getByText(/State kept: the \d+ events since the start ran again/).waitFor();
  assert.deepEqual(await items(), [`${evil}Remove`, "EmmaRemove"]);
  assert.ok(await page.getByRole("checkbox", { name: "Emma" }).isChecked());
  assert.equal(await page.getByLabel("Title").inputValue(), "Half a tit");
  assert.deepEqual(await page.getByLabel("Title").evaluate((n) => [n === document.activeElement, n.selectionStart, n.selectionEnd]), [true, 4, 6]);
  await until("the place", () => page.evaluate(() => scrollY === 250));
  await audit("the notice");
  // The state is the app's own, and goes on from there.
  await page.getByLabel("Title").fill("Third");
  await page.getByLabel("Pages").fill("50");
  await page.keyboard.press("Enter");
  await page.getByText("750 pages").waitFor();

  // Another name for the only thing of its kind is told, not silent.
  await edit(tall.replace('"${r.get(s.total)} pages"', '"${r.get(s.total)} sheets"').replaceAll('v.text("Remove")', 'v.text("Delete")'), page.getByText("750 sheets"));
  await notice.getByText(/State kept/).waitFor();
  // What has gone cannot be done again: all of it starts afresh, and says so, with the fields as they were.
  await page.getByLabel("Title").fill("Typed");
  await edit(tall.replace('v.on_submit {', 'v.on("reset") {'), notice.getByText(/Started afresh after the edit: step \d+ of \d+, submit on <form> has no place/));
  assert.deepEqual(await items(), []);
  await until("the typed text", async () => (await page.getByLabel("Title").inputValue()) === "Typed");
  assert.equal((await why()).page.state, "lost");
  assert.equal((await why()).events.at(-1).changed[0].name, "title.text", "the app has heard what is in the field");
  // Code that stops while it is done again must not take the page with it.
  await edit(tall, notice.getByText("State kept"));
  await add("Emma", 300);
  await edit(tall.replace("fn add(mut s: State, mut cx: platelix.Cx) {", "fn add(mut s: State, mut cx: platelix.Cx) {\n    assert s.next == 0"), notice.getByText("the new code stopped while it was done again"));
  await page.getByText("0 pages").waitFor();
  // The same code, pressed by a person: the notes say what stopped it.
  await add("Emma", 300);
  await until("the end", async () => (await why()).events.at(-1)?.stopped);
  assert.match((await why()).events.at(-1).text, /The app failed in this event, which was undone: submit on <form>/);
  assert.equal(errors.length, 1);
  assert.match(errors.pop(), /the app failed, and the last event was undone/);
  // It goes on, is still inspected, and what was done since is kept at the next edit.
  assert.equal(await page.getByText("0 pages").count(), 1);
  await edit(code, page.getByRole("heading", { name: "Shelf", exact: true }));
  await notice.getByText("State kept").waitFor();
  await add("Emma", 300);
  assert.equal((await why()).events.at(-1).stopped, undefined);
  // A reload by the person is a fresh start.
  await add("Emma", 300);
  await page.reload();
  await page.getByText("0 pages").waitFor();
  assert.equal(await notice.count(), 0);
  console.log("ok: the inspector, and edits that keep the state");

  // --- addresses, requests and fields the app does not read ---
  const notes = make("notes", "cookbook/notes.blood");
  port = await start(notes.root);
  let asked = 0, saved = 0;
  await page.route("**/api/notes", (r) => {
    if (r.request().method() === "POST") { saved++; return r.fulfill({ status: 201, body: `{"id":${saved + 1},"text":"Call home"}` }); }
    asked++;
    return r.fulfill({ status: 200, body: `[{"id":1,"text":"Buy milk"}]` });
  });
  await page.goto(`http://localhost:${port}/`);
  await page.getByRole("link", { name: "New note" }).click();
  await page.getByLabel("Note").fill("Call home");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("heading", { name: "Call home" }).waitFor();
  const other = notes.code.replaceAll('v.text("All notes")', 'v.text("Every note")');
  writeFileSync(notes.app, other);
  await page.getByRole("link", { name: "Every note" }).waitFor({ timeout: 60000 });
  await notice.getByText(/State kept/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/note/2");
  assert.deepEqual([asked, saved], [1, 1], "nothing was asked for or sent again");
  await page.getByRole("link", { name: "Every note" }).click();
  assert.deepEqual(await items(), ["Buy milk", "Call home"]);
  await page.goBack();
  await page.getByRole("heading", { name: "Call home" }).waitFor();
  await until("a cache by its address", async () => (await why()).events.at(-1)?.changed.some((c) => c.name === "at.path"));

  // --- when it cannot be inspected, the app still runs ---
  const plain = make("plain", "todo/todo.blood"), exportsFile = join(plain.root, "app", "exports.blood");
  writeFileSync(join(plain.root, "app", "plain.css"), ".todo {} .done {} .remove {}");
  writeFileSync(exportsFile, readFileSync(exportsFile, "utf8").replace("pub fn root() -> u32 { 1 }", "pub fn root() -> u32 { 2 }"));
  port = await start(plain.root);
  assert.match(log, /Without the inspector: app\/exports\.blood is not the usual one\./);
  await page.goto(`http://localhost:${port}/`);
  await page.getByLabel("New task").fill("Milk");
  await page.keyboard.press("Enter");
  await page.getByText("1 left").waitFor();
  await page.keyboard.press("Alt+Shift+P");
  await panel.getByText("No app has started on this page").waitFor();
  writeFileSync(plain.app, plain.code.replace("What needs doing?", "What now?"));
  await page.getByPlaceholder("What now?").waitFor({ timeout: 60000 });
  assert.ok(!existsSync(join(plain.root, ".platelix", "inspect")));
  assert.deepEqual(errors, []);
  console.log("ok: addresses, requests, and an app that cannot be inspected");
} finally {
  server?.kill();
  await browser?.close();
  rmSync(base, { recursive: true, force: true });
}
