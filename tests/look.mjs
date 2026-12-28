// `platelix look`: the answers it makes up, and the sheet of a small shop with a fault in most states.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { emptied, known, lengthened, sample, teller } from "../cli/answers.mjs";
import { findBrowser } from "../cli/browser.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url));

// --- answers ---
const API = `namespace api
@derive(std.Json)
pub enum Kind { Big, Small(u64) }
@derive(std.Json)
pub struct Task { pub id: u64, pub title: str = "x"
    pub done: bool, pub kind: Kind, pub note: Option<str> }
pub fn mine() -> platelix.ServerFn<platelix.Nothing, Vec<Task>> { .Read("mine") }
`;
const APP = `namespace a
const LIST: str = "/api/tasks"
fn read(t: str) -> Option<Vec<api.Task>> { (try std.json.decode<Vec<api.Task>>(t)).ok() }
fn app(mut v: platelix.View<State>) {
    v.on_data("tasks") { s, cx => cx.received(mut s.tasks) { move t => read(t) } }
    v.derive { s, _, cx => cx.want(mut s.tasks, LIST) }
    v.on_reply("one") { s, cx => if (try std.json.decode<api.Task>(cx.input())) is .Ok(t) { s.t = t } }
    v.on_click { s, cx => cx.fetch("one", "/api/tasks/\${s.id}") }
    v.on_click { s, cx => cx.request("odd", "GET", "/api/odd", "") }
    v.page({ s, r => r.at(s.at, "/task/:id") }) { v => v.text("x") }
}
`;
const TEST = `namespace a
test "x" { let p = platelix.Page.open(init, app, "/task/7")
    p.answer("/api/told", 200, "[{\\"id\\":1}]")
    p.answer("/api/told", 500, "no") }
`;
const found = known([{ path: "api/api.blood", text: API }, { path: "app/a.blood", text: APP }, { path: "app/a_tests.blood", text: TEST }]);
assert.deepEqual([found.patterns, found.addresses], [["/task/:id"], ["/task/7"]]);
const tell = teller(found, { answers: { "/api/own/*": { a: 1 } } }, async (at) => (at === "/real.json" ? "[]" : null));
const tasks = JSON.parse((await tell("GET", "/api/tasks")).text);
assert.deepEqual(tasks[0], { id: 1, title: "Title one", done: false, kind: "Big", note: "A few words about number one." });
assert.equal(tasks.length, 3);
assert.equal((await tell("GET", "/api/tasks/9")).from, "the type api.Task");
assert.equal(JSON.parse((await tell("GET", "/_fn/mine")).text).length, 3);
assert.deepEqual(await tell("GET", "/api/told"), { status: 200, text: `[{"id":1}]`, from: "a test" });
assert.deepEqual(await tell("GET", "/api/own/3"), { status: 200, text: `{"a":1}`, from: "look.json" });
assert.equal((await tell("GET", "/real.json")).from, "the project itself");
assert.match((await tell("GET", "/api/odd")).why, /app\/a\.blood:9 does not say what the answer is read into/);
assert.match((await tell("POST", "/api/nowhere")).why, /nothing in the code names this address/);
assert.throws(() => sample(found.types, "Other", "a"), /not one that this can make/);
assert.deepEqual([emptied({ a: [1], b: { c: [2] } }), emptied({ a: 1 })], [{ a: [], b: { c: [] } }, null]);
const long = lengthened(tasks);
assert.equal(new Set(long.map((t) => t.id)).size, 40);
assert.ok(long[1].title.length > 40 && long.every((t) => t.kind === "Big"), "text grows, and what a program compares does not");
console.log("ok: answers from look.json, tests, the project and types");

// --- a project ---
const SHOP = `namespace shop

@derive(std.Json)
pub struct Item { pub id: u64, pub name: str }

const ITEMS: str = "/api/items"

pub struct State { pub at: platelix.Route, pub items: platelix.Cache<Vec<Item>> }

pub fn init(mut cx: platelix.Cx) -> State { State { at: cx.route("/"), items: cx.cache("items") } }

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.on_data("items") { s, cx => cx.received(mut s.items) { move t => (try std.json.decode<Vec<Item>>(t)).ok() } }
        v.page({ s, r => r.at(s.at, "/") }) { v => list(mut v) }
        v.page({ s, r => r.at(s.at, "/item/:id") }) { v => v.h1 { v => v.show { s, r => "Item \${r.param(s.at, "/item/:id", "id")}" } } }
        v.page({ s, r => r.at(s.at, "/about") }) { v =>
            v.h1 { v => v.text("About us") }
            v.div { v =>
                v.class("wide")
                v.text("We sell tea.")
            }
            v.button { v => v.on_click { s, cx => cx.go("/") } }
            v.p { v =>
                v.strong { v => v.text("Green") }
                v.em { v => v.text("tea") }
            }
            v.p { v =>
                v.class("cut")
                v.text("These words do not fit in their box.")
            }
            v.p { v => v.text("Under") }
            v.p { v =>
                v.class("up")
                v.text("Over it")
            }
        }
    }
}

fn list(mut v: platelix.View<State>) {
    v.derive { s, _, cx => cx.want(mut s.items, ITEMS) }
    v.h1 { v => v.text("Tea") }
    v.when({ s, r => r.waiting(s.items, ITEMS) || r.failed(s.items, ITEMS) }) { v => v.p { v => v.text("One moment...") } }
    v.ul { v =>
        v.each({ s, r => r.data(s.items, ITEMS, [], { all => [i.id for i in all] }) }) { v, id =>
            v.li { v => v.link("/item/$id") { v => v.show { s, r => r.data(s.items, ITEMS, "", { all =>
                let name = ""
                for i in all { if i.id == id { name = i.name.clone() } }
                name
            }) } } }
        }
    }
}
`;
const tmp = mkdtempSync(join(tmpdir(), "platelix-look-")), root = join(tmp, "shop"), all = join(root, ".platelix", "look.html");
const run = (args, env = {}) => spawnSync(process.execPath, [cli, "look", ...args], { cwd: root, encoding: "utf8", env: { ...process.env, ...env } });
let browser, child;
try {
  execFileSync(process.execPath, [cli, "new", "shop"], { cwd: tmp });
  writeFileSync(join(root, "app/shop.blood"), SHOP);
  writeFileSync(join(root, "app/shop.css"), ".wide { width: 700px; }\n.cut { width: 5rem; height: 1.5rem; overflow: hidden; }\n.up { margin-top: -2.4rem; }\n");
  // The looks of a new project break long words. This one has looks of its own that do not.
  writeFileSync(join(root, "public/style.css"), ":root { color-scheme: light dark; } body { font: 18px/1.5 system-ui; margin: 1rem; }");
  rmSync(join(root, "app/shop_tests.blood"));
  assert.ok(findBrowser(), "this test needs Chrome");
  const got = run(["--json"]);
  assert.equal(got.status, 0, got.stderr);
  const seen = JSON.parse(got.stdout), page = (at) => seen.pages.find((p) => p.address === at), wrong = (at, id) => page(at).states.find((s) => s.id === id).wrong.map((w) => `${w.what} ${w.place}`).join("\n");
  assert.deepEqual(seen.pages.map((p) => p.address), ["/", "/item/1", "/about"]);
  assert.deepEqual(page("/").states.map((s) => s.id), ["filled", "loading", "empty", "failed", "long", "phone", "long_phone", "dark", "rtl"]);
  assert.equal(wrong("/", "filled") + wrong("/", "loading") + wrong("/", "phone") + wrong("/", "dark") + wrong("/", "rtl"), "");
  assert.match(wrong("/", "empty"), /Nothing says that it is empty/);
  assert.match(wrong("/", "failed"), /the same as while it loads, so nobody learns/);
  assert.match(wrong("/", "long_phone"), /Wider than the screen by \d+ pixels, because of <a> .*app\/shop\.blood:\d+/);
  assert.deepEqual(page("/about").states.map((s) => s.id), ["filled", "phone", "dark", "rtl"]);
  assert.match(page("/about").note, /shows nothing that a server says/);
  assert.match(wrong("/about", "filled"), /to press has no name: <button>\. app\/shop\.blood:\d+/);
  assert.match(wrong("/about", "filled"), /Text is cut off: "These words do not/);
  assert.match(wrong("/about", "filled"), /Two words run together: "Green" and "tea".* app\/shop\.blood:\d+/);
  assert.match(wrong("/about", "filled"), /"(Under|Over it)" lies over "(Under|Over it)"/);
  assert.match(wrong("/about", "phone"), /Wider than the screen/);
  assert.equal(readFileSync(join(root, page("/").states[0].picture)).subarray(0, 2).toString("hex"), "ffd8", "a JPEG");
  assert.deepEqual([seen.answers, seen.not_made], [[{ asked: "GET /api/items", from: "the type Vec<Item>" }], []]);
  assert.doesNotMatch(readFileSync(all, "utf8"), /<script|src="http/);
  console.log("ok: pages, states and what is wrong in each");

  // Without a browser: the pages live, in one's own.
  assert.match(run(["--json"], { PLATELIX_BROWSER: "none" }).stderr, /Pictures need a browser/);
  child = spawn(process.execPath, [cli, "look"], { cwd: root, env: { ...process.env, PLATELIX_BROWSER: "none" } });
  const url = await new Promise((ok) => { let out = ""; child.stdout.on("data", (d) => { out += d; const m = /http:\S+/.exec(out); if (m) ok(m[0]); }); });
  browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 1200, height: 5000 } });
  await tab.goto(url);
  await tab.locator("#0-failed .wrong li, [id='1-filled'] iframe").first().waitFor();
  const frame = tab.frameLocator("[id='0-filled'] iframe");
  await frame.getByRole("link", { name: "Name one" }).waitFor();
  await tab.frameLocator("[id='0-loading'] iframe").getByText("One moment...").waitFor();
  await tab.locator("figure .wrong li", { hasText: "Wider than the screen" }).first().waitFor();
  console.log("ok: live pages where there is no browser to take pictures with");

  writeFileSync(join(root, "look.json"), "{ no");
  assert.match(run([]).stderr, /look\.json cannot be read/);
  rmSync(join(root, "look.json"));
  writeFileSync(join(root, "app/shop.blood"), SHOP.replace("v.main", "v.mian"));
  assert.match(run([]).stderr, /Put this right first/);
  assert.ok(existsSync(all));
} finally {
  child?.kill();
  await browser?.close();
  rmSync(tmp, { recursive: true, force: true });
}
console.log("ok: what it cannot do, it says");
