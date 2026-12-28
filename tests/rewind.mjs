// Going back in time, and from an element to its line, in `platelix dev` and real Chromium.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { makers, marked, placeOf } from "../cli/places.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axe = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const repo = fileURLToPath(new URL("..", import.meta.url)), cli = join(repo, "cli", "platelix.mjs");

// --- marks ---
const names = makers(readFileSync(join(repo, "pkg/platelix/html.blood"), "utf8"));
const mark = (s) => marked(s, "a.blood", names);
assert.equal(mark(`v.p { v => v.text("v.p { v => }") }`), `v.p { v => v.attr("data-platelix-line", "a.blood:1:1"); v.text("v.p { v => }") }`);
assert.equal(mark(`// v.p { v => }\n  v.el("dialog") { w =>\n}`), `// v.p { v => }\n  v.el("dialog") { w => w.attr("data-platelix-line", "a.blood:2:3");\n}`);
for (const same of [`v.br { _ => }`, `v.menu("A", ["B"], { s, r => r.x }) { s, cx => 1 }`, `v.when({ s, r => true }) { v => v.text("x") }`, `card(mut v) { v => v.text("x") }`]) assert.equal(mark(same), same);
assert.equal(await placeOf("/", "../../etc/passwd:1:1", false, [], new Set(["app/a.blood"])), null);

const NOTES = `namespace notes

pub struct State {
    pub at: platelix.Route
    pub items: platelix.Signal<str>
    pub draft: platelix.Signal<str>
    pub list: platelix.Signal<Vec<str>>
    pub saved: platelix.Signal<str>
    pub more: platelix.Picker
}

pub fn init(mut cx: platelix.Cx) -> State {
    cx.fetch("items", "/api/items")
    cx.listen("news", "/api/news")
    State { at: cx.route("/"), items: cx.signal("loading"), draft: cx.signal(""), list: cx.signal([]), saved: cx.signal(""), more: cx.picker("") }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.on_reply("items") { s, cx => cx.set(mut s.items, if cx.ok() { cx.input() } else { "failed" }) }
        v.on_reply("news") { s, cx => {} }
        v.on_reply("save") { s, cx => cx.set(mut s.saved, if cx.ok() { "Saved" } else { "Not saved" }) }
        v.h1 { v => v.text("Notes") }
        v.p { v => v.show { s, r => "Items: \${r.get(s.items)}" } }
        v.label { v =>
            v.text("Note")
            v.input { v =>
                v.value { s, r => r.get(s.draft) }
                v.on_input { s, cx => cx.set(mut s.draft, cx.input()) }
            }
        }
        v.button { v =>
            v.on_click { s, cx =>
                let text = cx.peek(s.draft)
                cx.update(mut s.list) { l => l.push(text.clone()) }
                cx.set(mut s.draft, "")
                cx.request("save", "POST", "/api/save", text)
            }
            v.text("Add")
        }
        v.p { v => v.show { s, r => "\${r.with(s.list) { l => std.text.join(l, ", ") }}." } }
        v.p { v => v.show { s, r => r.get(s.saved) } }
        v.menu("More", ["Rename"], { s, r => r.picker(s.more) }) { s, cx => let _ = cx.pick(mut s.more) }
        v.link("/about") { v => v.text("About") }
        v.page({ s, r => r.at(s.at, "/about") }) { v => v.section { v => v.h2 { v => v.text("About this") } } }
    }
}
`;

const base = mkdtempSync(join(tmpdir(), "platelix-rewind-"));
let server, browser, log = "";
const until = async (what, test) => {
  for (const end = Date.now() + 90000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 50)); }
  assert.fail(`${what} did not happen\n${log}`);
};
try {
  execFileSync(process.execPath, [cli, "new", "notes"], { cwd: base });
  const root = join(base, "notes"), app = join(root, "app/notes.blood");
  writeFileSync(app, NOTES);
  for (const f of ["notes_tests.blood", "notes.css"]) rmSync(join(root, "app", f));
  server = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
  for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { log += d; });
  await until("the first build", () => /Built in|error|fix:/.test(log));
  assert.doesNotMatch(log, /Without the inspector|could not/);
  const port = Number(/localhost:(\d+)/.exec(log)[1]);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } }), errors = [], asked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let slow = null;
  await page.route("**/api/**", async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    asked.push(`${q.method()} ${path}`);
    if (path === "/api/news") return;
    if (path === "/api/save") { if (q.postData() === "slow") await new Promise((ok) => { slow = ok; }); return r.fulfill({ body: "ok" }).catch(() => {}); }
    await r.fulfill({ body: "three" });
  });
  await page.goto(`http://localhost:${port}/`);
  const see = (text, where = page) => where.getByText(text, { exact: true }).waitFor();
  await see("Items: three");
  for (const t of ["one", "two"]) { await page.getByLabel("Note").pressSequentially(t); await page.getByRole("button", { name: "Add" }).click(); await see("Saved"); }
  await see("one, two.");
  await page.getByRole("link", { name: "About" }).click();
  await see("About this");
  const before = asked.length;

  // --- going back ---
  await page.keyboard.press("Alt+Shift+P");
  const details = page.getByRole("region", { name: "Details" });
  await page.getByRole("button", { name: "Go back in time" }).click();
  const steps = await details.getByRole("list", { name: /Steps/ }).getByRole("button").allTextContents();
  assert.equal(steps[0], "0. The start");
  assert.deepEqual(steps.filter((s) => /Typed|Pressed|Opened/.test(s)).map((s) => s.replace(/^\d+\. /, "")), [`Typed "one" in "Note"`, `Pressed "Add"`, `Typed "two" in "Note"`, `Pressed "Add"`, `Opened /about`]);
  assert.ok(steps.some((s) => /The answer to GET \/api\/items came/.test(s)), steps.join("\n"));
  const audit = async (what) => {
    await page.evaluate(axe);
    const { violations } = await page.evaluate(() => axe.run(document, { rules: { "page-has-heading-one": { enabled: false } } }));
    assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`), [], what);
  };
  await audit("going back");
  const slider = page.getByRole("slider", { name: "Step" });
  assert.ok(await slider.evaluate((n) => n.getRootNode().activeElement === n), "the slider has the cursor");
  const at = (text) => steps.findIndex((s) => s.includes(text));
  const picture = page.frameLocator("iframe.picture:not(.next)");
  await details.getByRole("button", { name: steps[at(`Pressed "Add"`)] }).click();
  await see("one.", picture);
  await page.getByText(/You are looking at a picture/).waitFor();
  assert.equal(await picture.getByRole("heading", { name: "About this" }).count(), 0);
  await picture.getByRole("button", { name: "Add" }).click({ force: true });
  await picture.getByRole("link", { name: "About" }).click({ force: true });
  await slider.focus();
  await page.keyboard.press("Home");
  await see("Items: loading", picture);
  assert.equal(await slider.getAttribute("aria-valuetext"), "0. The start");
  await page.keyboard.press("End");
  await until("the page itself again", async () => await page.locator("iframe").count() === 0);
  await see("About this");
  assert.equal(asked.length, before, "a picture asks no server");

  // --- and on from there ---
  const second = steps.findIndex((s, i) => s.includes(`Typed "two"`) && i > 0);
  await details.getByRole("button", { name: steps[second] }).click();
  await see("one.", picture);
  await details.getByRole("button", { name: "Go on from here" }).click();
  await page.getByText(new RegExp(`You are now at step ${second} of ${steps.length - 1}\\. No server was asked`)).waitFor();
  await page.getByText(/Live updates from \/api\/news are off/).waitFor();
  assert.equal(await page.getByLabel("Note").inputValue(), "two");
  await see("one.");
  assert.equal(new URL(page.url()).pathname, "/");
  assert.equal(asked.length, before, "going on asks no server");
  await page.getByRole("button", { name: "Add" }).click();
  await see("one, two.");
  await until("what a person does is sent", () => asked.length === before + 1);

  // --- an answer on its way is the one that came; one that never came counts as failed ---
  await page.getByRole("button", { name: "Go back in time" }).click();
  await details.getByRole("list", { name: /Steps/ }).getByRole("button", { name: "0. The start" }).click();
  await see("Items: loading", picture);
  await details.getByRole("button", { name: "Go on from here" }).click();
  await page.getByText(/You are now at step 0/).waitFor();
  await see("Items: three");
  await page.getByLabel("Note").fill("slow");
  await page.getByRole("button", { name: "Add" }).click();
  await until("the slow one is on its way", () => slow);
  await page.getByLabel("Note").fill("x");
  await page.getByRole("button", { name: "Go back in time" }).click();
  await slider.press("ArrowLeft");
  await see("slow.", picture);
  const sent = asked.length;
  await details.getByRole("button", { name: "Go on from here" }).click();
  await page.getByText(/no answer yet, and count as failed: POST \/api\/save/).waitFor();
  await see("Not saved");
  assert.equal(asked.length, sent);
  console.log("ok: going back, and on from there, without asking a server");

  // --- from an element to its line ---
  await page.evaluate(() => { globalThis.copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } } }); });
  const line = (text) => NOTES.slice(0, NOTES.indexOf(text)).split("\n").length;
  await page.getByRole("button", { name: "Pick an element" }).click();
  await page.getByRole("button", { name: "Add" }).click();
  await details.getByText(`app/notes.blood, line ${line("v.button {")}`).waitFor();
  await audit("the place in the code");
  await details.getByLabel("What should change?").fill("Make it green");
  await details.getByRole("button", { name: "Copy for my agent" }).click();
  await page.getByText("Copied. Paste it to your agent.").waitFor();
  const [text] = await page.evaluate(() => copied);
  assert.match(text, /<button> Add/);
  assert.match(text, new RegExp(`It is made at app/notes\\.blood, line ${line("v.button {")}:\n\n    v\\.button \\{ v =>\n        v\\.on_click`));
  assert.match(text, /What I want: Make it green\n$/);
  // One that a ready-made part has made has the line of that part.
  await page.getByRole("button", { name: "Pick an element" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await details.getByText(`app/notes.blood, line ${line("v.menu(")}`).waitFor();
  assert.equal((await page.request.get(`http://localhost:${port}/__platelix/place?at=app/notes.blood:1:1`)).status(), 403);
  console.log("ok: from an element to its line, and words for an agent");

  // --- a build knows nothing of it ---
  execFileSync(process.execPath, [cli, "build", "--plain-names"], { cwd: root });
  assert.doesNotMatch(readFileSync(join(root, "dist/app.wasm"), "latin1"), /data-platelix-line|notes\.blood/);
  assert.deepEqual(errors, []);
  console.log("ok: a build has no lines in it");
} finally {
  server?.kill();
  await browser?.close();
  rmSync(base, { recursive: true, force: true });
}
