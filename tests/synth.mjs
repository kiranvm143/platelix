// An instrument whose samples are made in Blood, in real Chromium under a strict content policy:
// what reaches the loudspeaker, and what is said when it cannot. Run after scripts/build.sh.
import http from "node:http";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const until = async (f, why) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail(why); };
const cli = at("cli/platelix.mjs"), tmp = mkdtempSync(join(tmpdir(), "platelix-synth-"));
const KINDS = { js: "text/javascript", wasm: "application/wasm", css: "text/css", html: "text/html" };
let missing = false, broken = false;
const server = http.createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname, file = path === "/" ? "examples/synth/index.html" : path.slice(1);
  if (missing && path === "/dist/synth_sound.wasm") return r.writeHead(404).end();
  let body;
  try { body = broken && path === "/dist/synth_sound.wasm" ? readFileSync(at("dist/todo.wasm")) : readFileSync(at(file)); } catch { return r.writeHead(404).end(); }
  r.writeHead(200, { "content-type": KINDS[file.split(".").pop()], "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'" }).end(body);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const { port } = server.address();
// What reaches the loudspeaker.
const EARS = `const plain = AudioNode.prototype.connect;
AudioNode.prototype.connect = function (to, ...more) {
  if (to instanceof AudioDestinationNode) { window.ear = this.context.createAnalyser(); ear.fftSize = 16384; plain.call(this, ear); }
  return plain.call(this, to, ...more);
};
window.heard = () => {
  if (!window.ear) return { loud: 0, pitch: 0 };
  const wave = new Float32Array(ear.fftSize), parts = new Float32Array(ear.frequencyBinCount);
  ear.getFloatTimeDomainData(wave); ear.getFloatFrequencyData(parts);
  let top = 0; for (let i = 1; i < parts.length; i++) if (parts[i] > parts[top]) top = i;
  return { loud: Math.max(...wave.map(Math.abs)), high: parts[Math.round(4400 * ear.fftSize / ear.context.sampleRate)], pitch: top * ear.context.sampleRate / ear.fftSize };
};`;
const browser = await chromium.launch({ args: ["--autoplay-policy=user-gesture-required"] });
try {
  const open = async (host = "localhost", without = "") => {
    const page = await browser.newPage(), said = [];
    page.on("console", (m) => { if (m.type() === "error") said.push(m.text()); });
    page.on("pageerror", (e) => said.push(e.message));
    await page.addInitScript(EARS + without);
    await page.goto(`http://${host}:${port}/`);
    await page.waitForFunction("window.app");
    return { page, said, heard: () => page.evaluate("heard()"), press: (name) => page.getByRole("button", { name, exact: true }).click(), status: () => page.getByRole("status").textContent() };
  };
  const a = await open();
  await a.press("Turn on");
  await a.press("A");
  await until(async () => { const h = await a.heard(); return h.loud > 0.02 && Math.abs(h.pitch - 440) < 4; }, "an A of 440 waves a second");
  const soft = (await a.heard()).high;
  await a.page.getByLabel("Brightness").fill("100");
  await until(async () => (await a.heard()).high > soft + 6, "the slider reaches the sound");
  await a.press("A");
  await a.press("C");
  await until(async () => Math.abs((await a.heard()).pitch - 261.63) < 4, "another key");
  // A page that is busy does not make it stutter.
  const gap = await a.page.evaluate(async () => {
    const from = ear.context.currentTime, end = performance.now() + 700;
    while (performance.now() < end);
    const h = heard();
    return { on: ear.context.currentTime - from, loud: h.loud };
  });
  assert.ok(gap.loud > 0.02 && gap.on > 0.5, JSON.stringify(gap));
  await a.press("Turn off");
  await until(async () => (await a.heard()).loud < 0.0001, "silence");
  await a.press("Turn on");
  await a.press("E");
  await until(async () => Math.abs((await a.heard()).pitch - 329.63) < 4, "on again");
  assert.deepEqual(a.said, []);
  await a.page.close();

  // --- where it cannot ---
  missing = true;
  const b = await open();
  await b.press("Turn on");
  await until(async () => /the server said 404/.test(await b.status()), "a missing program is said");
  assert.equal(await b.page.getByRole("button", { name: "Turn on" }).count(), 1);
  missing = false; broken = true;
  const c = await open();
  await c.press("Turn on");
  await until(async () => /cannot play: .*sound_open/.test(await c.status()), "a program that is no instrument is said");
  broken = false;
  const d = await open("localhost", "delete window.AudioWorkletNode;");
  await d.press("Turn on");
  await until(async () => /no AudioWorklet/.test(await d.status()), "an old browser is said");
  for (const x of [b, c, d]) await x.page.close();
  console.log("ok: samples made in Blood, in Chromium");

  // --- a project with a sound/ folder, as `platelix build` writes it, in a folder of a site ---
  const run = (cwd, ...args) => { const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
  run(tmp, "new", "organ");
  const root = join(tmp, "organ"), dist = join(root, "dist"), mend = (file, change) => writeFileSync(join(root, file), change(readFileSync(join(root, file), "utf8")));
  for (const f of ["organ_tests.blood", "organ.css"]) rmSync(join(root, "app", f));
  writeFileSync(join(root, "app/organ.blood"), readFileSync(at("examples/synth/synth.blood"), "utf8").replace("namespace synth", "namespace organ").replace("/dist/synth_sound.wasm", "/sound.wasm"));
  writeFileSync(join(root, "app/organ.css"), ".keys { display: flex; }\n");
  mkdirSync(join(root, "sound"));
  for (const f of ["package", "exports", "synth"]) cpSync(at(`examples/synth_sound/${f}.blood`), join(root, `sound/${f}.blood`));
  mend("workspace.blood", (t) => t.replaceAll('"app"', '"app", "sound"'));
  mend("public/start.js", (t) => `import { sound } from "/platelix-sound.js";\n${t.replace("await mount(", "window.app = await mount(").replace(/"\/app\.wasm"/, '"/app.wasm", { widgets: { ...sound } }')}`);
  run(root, "build", "--base", "/play/");
  const files = readdirSync(dist);
  assert.ok(files.includes("sound.wasm") && files.some((f) => /^platelix-worklet\.\w{10}\.js$/.test(f)), files.join());
  const policy = /Content-Security-Policy: (.*)/.exec(readFileSync(join(dist, "_headers"), "utf8"))[1];
  const host = http.createServer((q, r) => {
    const path = new URL(q.url, "http://x").pathname, file = join(dist, path.slice(6) || "index.html");
    if (!path.startsWith("/play/") || !existsSync(file)) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": KINDS[file.split(".").pop()] ?? "text/plain", "content-security-policy": policy }).end(readFileSync(file));
  });
  await new Promise((ok) => host.listen(0, "127.0.0.1", ok));
  try {
    const e = await browser.newPage(), said = [];
    e.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text() + m.location().url)) said.push(m.text()); });
    await e.addInitScript(EARS);
    await e.goto(`http://localhost:${host.address().port}/play/`);
    await e.getByRole("button", { name: "Turn on" }).click();
    await e.getByRole("button", { name: "G", exact: true }).click();
    await until(async () => Math.abs((await e.evaluate("heard()")).pitch - 392) < 4, "the built one plays: " + said.join());
    assert.deepEqual(said, []);
  } finally { host.close(); }
  console.log("ok: sound/ is built, named and allowed by the policy");
} finally { await browser.close(); server.close(); rmSync(tmp, { recursive: true, force: true }); }
