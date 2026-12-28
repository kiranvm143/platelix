// `platelix see`, `do` and `why`, and the same as an MCP server, on an app that runs.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url));
const APP = `namespace buy

pub struct State {
    pub at: platelix.Route
    pub draft: platelix.Signal<str>
    pub all: platelix.Signal<Vec<str>>
    pub kind: platelix.Signal<str>
    pub loud: platelix.Signal<bool>
}

pub fn init(mut cx: platelix.Cx) -> State { State { at: cx.route("/"), draft: cx.signal(""), all: cx.signal([]), kind: cx.signal("Food"), loud: cx.signal(false) } }

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.on_route { s, cx => cx.arrive(mut s.at) }
        v.page({ s, r => r.at(s.at, "/about") }) { v => v.h1 { v => v.text("About") } }
        v.page({ s, r => r.at(s.at, "/") }) { v => shop(mut v) }
    }
}

fn shop(mut v: platelix.View<State>) {
    v.h1 { v => v.text("Shopping") }
    v.form { v =>
        v.on_submit { s, cx =>
            let x = cx.peek(s.draft)
            cx.update(mut s.all) { all => all.push(x.clone()) }
            cx.set(mut s.draft, "")
        }
        v.label { v =>
            v.text("What to buy")
            v.input { v =>
                v.value { s, r => r.get(s.draft) }
                v.on_input { s, cx => cx.set(mut s.draft, cx.input()) }
            }
        }
        v.button { v =>
            v.flag("disabled") { s, r => r.get(s.draft).is_empty() }
            v.text("Add")
        }
    }
    v.select_field("Kind", ["Food", "Tools"], { s, r => r.get(s.kind) }) { s, cx => cx.set(mut s.kind, cx.input()) }
    v.label { v =>
        v.input { v =>
            v.attr("type", "checkbox")
            v.flag("checked") { s, r => r.get(s.loud) }
            v.on_change { s, cx => cx.set(mut s.loud, cx.input() == "true") }
        }
        v.text("Loud")
    }
    v.p { v => v.show { s, r => "\${r.with(s.all, { all => all.len() })} things, last \${r.with(s.all, { all => if all.is_empty() { "none" } else { all[all.len() - 1].clone() } })}, \${r.get(s.kind)}" } }
    v.link("/about") { v => v.text("About") }
}
`;
const TEST = `namespace buy

test "outline" {
    let p = platelix.Page.open(init, app, "/")
    p.fill("What to buy", "Milk")
    p.press("Loud")
    std.test.fail_msg("OUT\\n\${p.outline()}END")
}
`;
const tmp = mkdtempSync(join(tmpdir(), "platelix-agent-")), root = join(tmp, "buy"), run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
const good = (...args) => { const r = run(...args); assert.equal(r.status, 0, r.stderr); return r.stdout; }, bad = (...args) => { const r = run(...args); assert.equal(r.status, 1, r.stdout); return r.stderr; };
let server, agent;
try {
  execFileSync(process.execPath, [cli, "new", "buy"], { cwd: tmp });
  writeFileSync(join(root, "app/buy.blood"), APP);
  writeFileSync(join(root, "app/buy_tests.blood"), TEST);
  writeFileSync(join(root, "app/buy.css"), "");
  assert.match(bad("see"), /`platelix dev` is not running/);
  let port = 0;
  server = spawn(process.execPath, [cli, "dev", "0"], { cwd: root });
  await new Promise((ok) => { let out = ""; server.stdout.on("data", (d) => { out += d; if (/Built in/.test(out)) { port = /localhost:(\d+)/.exec(out)[1]; ok(); } }); });

  assert.match(good("see"), /^address \/\nmain\n {2}heading "Shopping"\n[^]*button "Add" \(disabled\)/);
  assert.match(bad("do", "press", "Add"), /"Add" is disabled/);
  good("do", "type", "What to buy", "Milk");
  const seen = good("do", "press", "Loud"), told = /OUT\n([^]*?)END/.exec(bad("test") + run("test").stdout)?.[1];
  assert.equal(seen, told, "the same outline as in a test");
  assert.match(good("do", "press", "Add"), /textbox "What to buy" = ""[^]*1 things, last Milk, Food/);
  assert.match(good("why"), /submit on <form>[^]*The handler changed/);
  assert.match(good("do", "type", "Kind", "Tools"), /Milk, Tools/);
  assert.match(bad("do", "type", "Kind", "Toys"), /no option "Toys"\. It has: "Food", "Tools"/);
  assert.match(good("do", "type", "What to buy", "Tea", "--enter"), /2 things, last Tea/);
  assert.match(bad("do", "press", "Remove"), /no button, link, checkbox or radio button called "Remove"\. There is: [^]*"About"[^]*The page:/);
  assert.match(good("do", "press", "About"), /^address \/about/);
  assert.match(good("do", "go", "/"), /0 things/);
  for (const at of ["https://example.com", "//example.com", "/\\example.com"]) assert.match(bad("do", "go", at), /Give an address of the app/);
  assert.match(bad("do", "dance"), /Say what to do/);
  assert.match(good("see", "--picture"), /Picture: .*see\.jpg/);
  assert.equal(readFileSync(join(root, ".platelix/see.jpg")).subarray(0, 2).toString("hex"), "ffd8");
  console.log("ok: seen as in a test, pressed and typed as by a person");

  // The person's own notes are left alone, and nobody without the key can ask.
  assert.equal((await (await fetch(`http://localhost:${port}/__platelix/why`)).json()).events.length, 0);
  const { key } = JSON.parse(readFileSync(join(root, ".platelix/dev.json"), "utf8")), post = (headers, method = "POST") => fetch(`http://localhost:${port}/__platelix/agent`, { method, headers, ...(method === "POST" && { body: `{"do":"see"}` }) }).then((r) => r.status);
  if (process.platform !== "win32") assert.equal(statSync(join(root, ".platelix/dev.json")).mode & 0o777, 0o600);
  assert.deepEqual([await post({ "x-platelix-key": key }), await post({}), await post({ "x-platelix-key": "x" }), await post({ "x-platelix-key": key, origin: "https://evil.example" }), await post({ "x-platelix-key": key, origin: `http://localhost:${port}` }), await post({ "x-platelix-key": key }, "GET")], [200, 403, 403, 403, 403, 403]);
  assert.doesNotMatch(await (await fetch(`http://localhost:${port}/`)).text(), new RegExp(key));

  // An edit counts at once, also one that does not build.
  writeFileSync(join(root, "app/buy.blood"), APP.replace(`v.text("Shopping")`, `v.text("Things to buy")`));
  assert.match(good("see"), /heading "Things to buy"/);
  writeFileSync(join(root, "app/buy.blood"), APP.replace("v.h1", "v.h11"));
  assert.match(bad("see"), /The app does not build:[^]*h11/);
  writeFileSync(join(root, "app/buy.blood"), APP);
  assert.match(good("see"), /heading "Shopping"/);
  console.log("ok: only the command can ask, and it sees the newest code");

  // --- as an MCP server ---
  const start = () => {
    agent = spawn(process.execPath, [cli, "mcp"], { cwd: root });
    const waiting = new Map();
    let id = 0;
    createInterface({ input: agent.stdout }).on("line", (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
    const ask = (method, params) => new Promise((ok) => { waiting.set(++id, ok); agent.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`); });
    return { ask, call: async (name, given) => (await ask("tools/call", { name, arguments: given })).result };
  };
  let m = start();
  const hello = (await m.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result;
  assert.deepEqual([hello.protocolVersion, hello.serverInfo.name, hello.capabilities], ["2025-06-18", "platelix", { tools: {} }]);
  agent.stdin.write(`{"jsonrpc":"2.0","method":"notifications/initialized"}\n`);
  assert.deepEqual((await m.ask("tools/list")).result.tools.map((t) => t.name), ["see", "press", "type", "go", "why", "check", "test", "review"]);
  assert.equal((await m.ask("resources/list")).error.code, -32601);
  assert.match((await m.call("type", { label: "What to buy", text: "Rice", enter: true })).content[0].text, /last Rice/);
  assert.deepEqual((await m.call("see", { picture: true })).content.map((c) => c.type), ["text", "image"]);
  assert.equal((await m.call("check")).content[0].text, "ok");
  const failed = await m.call("test", { only: "outline" });
  assert.ok(failed.isError && /OUT/.test(failed.content[0].text));
  for (const [name, given] of [["press", {}], ["press", { name: 1 }], ["see", { x: 1 }], ["rm", {}], ["test", { only: "--help" }]]) assert.ok((await m.call(name, given)).isError, name);
  assert.match((await m.call("review")).content[0].text, /not in git yet/);
  agent.stdin.end();
  await new Promise((ok) => agent.on("exit", ok));

  // Without a `dev` it starts one, and takes it away again.
  server.kill("SIGTERM");
  await new Promise((ok) => server.on("exit", ok));
  assert.ok(!existsSync(join(root, ".platelix/dev.json")));
  m = start();
  assert.match((await m.call("see")).content[0].text, /heading "Shopping"/);
  agent.stdin.end();
  assert.equal(await new Promise((ok) => agent.on("exit", ok)), 0);
  assert.ok(!existsSync(join(root, ".platelix/dev.json")));
  console.log("ok: eight tools as an MCP server, with a dev server of its own if there is none");
} finally {
  server?.kill(); agent?.kill();
  rmSync(tmp, { recursive: true, force: true });
}
