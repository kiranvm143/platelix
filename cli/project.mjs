// What a project is, and the steps that `check`, `build` and `dev` share.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { copies, fonts, photos } from "./pictures.mjs";
import { links } from "./links.mjs";
import { lint, shown, signatures } from "./lint.mjs";
import { allowed, headers, placed, settle, sizes } from "./host.mjs";
import { installable, keeper, wanted as wantsOffline } from "./offline.mjs";
import { PLAYER, buildInstrument, instrumentOf } from "./instrument.mjs";
import { needed, shorter, split } from "./parts.mjs";
import { chooses, dusk, hasSite, runSite, siteFiles } from "./site.mjs";
import { beside, styles } from "./styles.mjs";
import { makeWords } from "./words.mjs";

export const home = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set(["node_modules", "dist", "target", "vendor"]);

/** An error to show as it is, without a stack. */
export class Stop extends Error {}

/** The nearest folder up from `from` that holds a workspace, or a lone package. */
export function findRoot(from = process.cwd()) {
  let lone = null;
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "workspace.blood"))) return dir;
    if (!lone && existsSync(join(dir, "package.blood"))) lone = dir;
    if (dirname(dir) === dir) break;
  }
  if (lone) return lone;
  throw new Stop("No Platelix project here. Start one with: platelix new NAME");
}

/** The app in a project made by `platelix new`. */
export function findApp(root) {
  let text = "";
  try { text = readFileSync(join(root, "app", "package.blood"), "utf8"); } catch {}
  const entry = /\bentry:\s*"([A-Za-z_][\w.]*)"/.exec(text)?.[1];
  if (!entry || !existsSync(join(root, "public", "index.html"))) {
    throw new Stop("This command needs a project with app/package.blood, naming an entry, and public/index.html. Start one with: platelix new NAME");
  }
  return entry;
}

function bloodPath() {
  if (process.env.BLOOD) return process.env.BLOOD;
  const exe = process.platform === "win32" ? "blood.exe" : "blood";
  for (const dir of [...(process.env.PATH ?? "").split(delimiter).filter(Boolean), join(homedir(), ".blood", "bin")]) {
    const file = join(dir, exe);
    try { accessSync(file, constants.X_OK); return file; } catch {}
  }
  throw new Stop("Blood is not installed, or not on your PATH. See https://github.com/anomalyco/blood");
}

/** Run Blood in `cwd`. Arguments go straight to it, never through a shell. Of two that work on the
 *  same project it stops the older one, as when `platelix test` runs beside `platelix dev`. That says
 *  nothing of the code, so the one that was stopped waits for the other to end and tries again. */
export async function blood(args, cwd) {
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (const end = Date.now() + 120_000; ;) {
    const r = await once(args, cwd), other = Number(/^(?:blood: )?error: source was superseded by a newer owner \(pid (\d+)/m.exec(r.out)?.[1]);
    if (r.ok || !other || Date.now() > end) return r;
    // Starting at once would stop that one, which would then stop this one, and so on.
    do await pause(100); while (Date.now() < end && alive(other));
  }
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } }

function once(args, cwd) {
  const file = bloodPath();
  return new Promise((done, fail) => {
    const child = spawn(file, ["--no-color", ...args], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (s) => { out += s; });
    child.stderr.setEncoding("utf8").on("data", (s) => { out += s; });
    child.on("error", (e) => fail(new Stop(`Could not run ${file}: ${e.message}`)));
    child.on("close", (code) => done({ ok: code === 0, out: out.replaceAll("\r\n", "\n").trim() }));
  });
}

/** Files of one kind in this workspace, not of another one nested in it. */
async function sources(dir, kind = ".blood", list = [], top = true) {
  if (!top && existsSync(join(dir, "workspace.blood"))) return list;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || SKIP.has(e.name)) continue;
    const path = join(dir, e.name);
    if (e.isDirectory()) await sources(path, kind, list, false);
    else if (e.isFile() && e.name.endsWith(kind)) list.push(path);
  }
  return list;
}

/**
 * Everything wrong with the project, as `{ code, file, line, message, fix }`. The codes are
 * Blood's own (such as `type_mismatch`), and `platelix_shape` for a view that can change its shape.
 */
export async function findings(root) {
  const worded = await makeWords(root, SKIP, RESERVED);
  const read = async (kind) => Promise.all((await sources(root, kind)).map(async (path) => ({ path, text: await readFile(path, "utf8") })));
  const [files, sheets, pages] = await Promise.all([read(".blood"), read(".css"), read(".html")]);
  const known = signatures(files);
  const shape = files.flatMap(({ path, text }) => lint(text, known).map((f) => {
    const cut = f.message.indexOf("shape can change. ") + 17;
    return { code: "platelix_shape", file: shown(root, path), line: f.line, message: f.message.slice(0, cut),
      fix: `${f.message.slice(cut).trim()} If the condition can never change while the page is open, put // platelix: fixed on the line above.` };
  }));
  const isles = new Set(files.flatMap((f) => [...f.text.matchAll(/\w\.add\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1])));
  const lost = files.filter((f) => !/^\s*namespace platelix\b/m.test(f.text) && !f.path.endsWith("_tests.blood")).flatMap(({ path, text }) => [...text.matchAll(/^(?!\s*\/\/).*\bv\.island\(\s*"((?:[^"\\]|\\.)*)"/gm)].filter((m) => !isles.has(m[1])).map((m) => (
    { code: "platelix_island_unknown", file: shown(root, path), line: text.slice(0, m.index).split("\n").length, message: `no island is called "${m[1]}", so the browser could not start it.`, fix: `Add it to the app's islands function: all.add("${m[1]}", ITS_INIT, ITS_VIEW). exports.blood must hand that function to platelix.open_island.` })));
  const types = await blood(["check", "--all-errors"], root);
  const vendor = join(root, "vendor", "platelix"), from = existsSync(vendor) ? vendor : join(home, "pkg", "platelix");
  const framework = await Promise.all((await readdir(from)).filter((f) => f.endsWith(".blood") && !f.endsWith("_tests.blood")).map((f) => readFile(join(from, f), "utf8")));
  const own = files.filter((f) => !/^\s*namespace platelix\b/m.test(f.text));
  return [...worded, ...mixed(root), ...keptTwice(root, own), ...(types.ok ? [] : parse(types.out)), ...shape, ...lost, ...photos(root, own.filter((f) => !f.path.endsWith("_tests.blood")), shown), ...links(root, own.filter((f) => !f.path.endsWith("_tests.blood")), (to) => existsSync(join(root, "public", to))), ...styles(root, { bloods: own, sheets, pages, framework })];
}

/** Blood's report, one finding for each error. What cannot be read is passed on whole. */
function parse(text) {
  const found = [];
  for (const block of text.split(/^(?=\[\w+\] (?:rejected|unsupported) )/m)) {
    const m = /^\[\w+\] (?:rejected|unsupported) ([\w ]+): ([^]*?)(?: \([^()]*\))? at ((?:[A-Za-z]:(?=[\\/]))?[^\s:]+):(\d+):\d+/.exec(block);
    if (!m) continue;
    const hint = /^\s+hint: (.*)$/m.exec(block)?.[1];
    const [, code, , file, line] = m;
    const source = new RegExp(`^\\s*${line} \\| (.*)$`, "m").exec(block)?.[1]?.trim();
    // For an unknown call Blood may give the bare name, so say whose it is.
    const whose = /^\w+$/.test(m[2]) && new RegExp(`\\b(\\w+)\\.${m[2]}\\b`).exec(source ?? "")?.[1];
    const message = whose ? `there is no \`${whose}.${m[2]}\`, or not with these arguments` : m[2];
    found.push({ code: code.replaceAll(" ", "_"), file, line: Number(line), message, ...(source ? { source } : {}), fix: advice(code, message, source ?? "") ?? hint ?? "" });
  }
  // One unreadable file makes every name in it unknown elsewhere.
  if (found.some((f) => f.code === "syntax_error")) return found.filter((f) => f.code !== "unbound_name");
  return found.length ? found : [{ code: "blood", file: "", line: 0, message: text || "blood check failed.", fix: "" }];
}

/** What to do about errors that Platelix apps meet often, where Blood's own hint is about something else. */
function advice(code, message, source) {
  if (code === "closure" && /\.(kept|keep)\(/.test(source)) return "What is kept goes to everyone, so it cannot use anything from around it. Use the r that it is given, and give what the answer depends on, such as a language, to Keep.per.";
  if (code === "closure" && /captures nothing/.test(message)) return "The closure gives away something it captured. Pass a clone: cx.set(mut s.x, value.clone()).";
  if ((code === "live_view" || code === "call_aliases") && /\bmut r\b/.test(source)) return "r is used twice in one call. Put the inner read in a let first: let id = r.get(s.id), then f(mut r, id).";
  if (code === "call_aliases" || code === "live_view") return "The same thing is changed and read in one call. Put the read in a let on the line before.";
  if (code === "dot_call" && /on `platelix\.Reader`|`r\.\w+`/.test(message)) return "Bindings only read. Change signals in a handler, in init or in v.derive, which have cx.";
  if (code === "dot_call" && /on `platelix\.Cx`|`cx\.\w+`/.test(message)) return "In a handler, read a signal with cx.peek(s.x) and change it with cx.set(mut s.x, value). Search PLATELIX-API.md for what cx can do.";
  if (code === "dot_call" && /on `platelix\.View<|`v\.\w+`/.test(message)) return "Search PLATELIX-API.md for the elements and calls. For another element use v.el(\"tag\") { v => ... }.";
}

export function print(found) {
  return found.map((f) => `${f.file ? `${f.file}:${f.line}: ` : ""}${f.code}: ${f.message}${f.source ? `\n    ${f.source}` : ""}${f.fix ? `\n  fix: ${f.fix}` : ""}`).join("\n\n") + `\n\n${found.length} ${found.length === 1 ? "error" : "errors"}`;
}

/** The packages of this workspace: `{ dir, name, entry, deps, text }`. */
function packages(root) {
  let text = "";
  try { text = readFileSync(join(root, "workspace.blood"), "utf8"); } catch {}
  const plain = (t) => t.replace(/^\s*\/\/.*$/gm, "");
  return [...(/\bmembers:\s*\[([^\]]*)\]/.exec(plain(text))?.[1] ?? "").matchAll(/"([^"]+)"/g)].flatMap(([, dir]) => {
    let own;
    try { own = plain(readFileSync(join(root, dir, "package.blood"), "utf8")); } catch { return []; }
    const deps = [...own.matchAll(/\bDep\s*\{\s*name:\s*"(\w+)"/g)].map((m) => m[1]);
    return [{ dir, name: /^\s*name:\s*"(\w+)"/m.exec(own)?.[1], entry: /\bentry:\s*"([\w.]+)"/.exec(own)?.[1], deps }];
  });
}

/** The folders of this workspace's own code. */
export const folders = (root) => packages(root).map((p) => p.dir).filter((d) => !d.startsWith("vendor"));

/** The package in server/, which answers the requests of the site, or null if there is none. */
export function findServer(root) {
  const it = packages(root).find((p) => p.dir === "server");
  if (it && !it.entry) throw new Stop("server/package.blood names no entry, such as: entry: \"" + it.name + ".root\"");
  return it ?? null;
}

/** The browser gets everything that app/ is built from, so the server may not be among it. */
function mixed(root) {
  const all = packages(root), app = all.find((p) => p.dir === "app"), server = all.find((p) => p.dir === "server"), seen = new Map();
  if (!app || !server) return [];
  for (const next = [[app, []]]; next.length;) {
    const [p, way] = next.shift();
    if (seen.has(p.name)) continue;
    seen.set(p.name, way);
    for (const d of p.deps) { const q = all.find((o) => o.name === d); if (q) next.push([q, [...way, p]]); }
  }
  const way = seen.get(server.name);
  return way ? [{ code: "platelix_server_in_app", file: `${way.at(-1).dir}/package.blood`, line: 1, message: `the app is built with "${server.name}", so the server's code would go to every visitor.`, fix: `Take ${server.name} out of deps. What both sides need, such as the types, goes in a package of its own.` }] : [];
}

/** Two kept answers of one name could be taken for each other, and one of them may be for few. */
function keptTwice(root, own) {
  const seen = new Map(), found = [];
  for (const { path, text } of own) if (!path.endsWith("_tests.blood")) for (const m of text.matchAll(/^(?!\s*\/\/).*?\.(?:kept\(\s*("(?:[^"\\]|\\.)*"|[^,)]*)|keep\(\s*(\w+(?:\.\w+)?\(\)))\s*,/gm)) {
    const line = text.slice(0, m.index + m[0].length).split("\n").length, name = m[1] ?? m[2], at = { file: shown(root, path), line };
    if (m[1] && !/^"[^$]*"$/.test(name)) found.push({ code: "platelix_kept_name", ...at, message: `the name of a kept answer is put together while it runs: ${name}.`, fix: "Write the name as a text in quotes, and give what it depends on to Keep.per." });
    else if (seen.has(name)) found.push({ code: "platelix_kept_twice", ...at, message: `${name} is kept in two places, also in ${seen.get(name)}. Someone could be sent the answer that was made for others.`, fix: m[1] ? "Give each req.kept a name of its own." : "Keep it in one place, and check before that who may ask." });
    else seen.set(name, `${at.file}, line ${line}`);
  }
  return found;
}

/** Other sites that the app asks something of, which the policy in `_headers` would stop. */
function elsewhere(texts, html) {
  const may = allowed(html), found = new Set();
  for (const text of texts) if (!/^\s*namespace platelix\b/m.test(text)) for (const [, at] of text.replace(/^\s*\/\/.*$/gm, "").matchAll(/\b(?:cx\.\w+\((?:[^\n]*?[(,]\s*)?|v\.attr\("(?:src|srcset|poster)",\s*)"((?:https?|wss?):\/\/[\w.-]+(?::\d+)?)/g)) if (!may.includes(at)) found.add(at);
  return found.size ? [`The app names ${[...found].join(", ")}, and the content policy in _headers lets it load only from its own site. If it loads something there, put this in the head of public/index.html: <meta name="platelix-allow" content="${[...found].join(" ")}">`] : [];
}

/** Every place where HTML is taken as it is, for a reviewer: `{ file, line, source }`. */
export async function trusted(root) {
  const out = [];
  for (const path of await sources(root)) {
    const text = await readFile(path, "utf8");
    if (/^\s*namespace platelix\b/m.test(text)) continue;
    text.split("\n").forEach((l, i) => { if (/\btrust_html_dangerously\b/.test(l.replace(/^\s*\/\/.*/, ""))) out.push({ file: shown(root, path), line: i + 1, source: l.trim() }); });
  }
  return out;
}

/** The findings as text; empty when the project is sound. */
export async function check(root, { typing = false } = {}) {
  // Someone who is still writing may not have come to use a style yet.
  const found = (await findings(root)).filter((f) => !typing || f.code !== "platelix_class_unused");
  return found.length ? print(found) : "";
}

/** Run the project's tests, or those whose name contains `only`. */
export async function test(root, only) {
  const wrong = await check(root);
  if (wrong) return { ok: false, out: wrong };
  const files = (await sources(root)).filter((f) => f.endsWith("_tests.blood")).map((f) => relative(root, f));
  if (!files.length) return { ok: false, out: "There are no tests. Put them in a file such as app/NAME_tests.blood; PLATELIX.md shows how." };
  const r = await blood(["test", ...files, ...(only ? ["-k", only] : [])], root);
  // Blood's own frame around a failure says nothing about the app.
  const out = r.out.split("\n").filter((l) => !/^query-v2 test scope|^\s+rerun: |^backtrace:|^\s+#\d+ /.test(l)).join("\n").replace(/blood failure: assert failed in platelix:platelix\.Page\.fail \([^)]*\)\n/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return { ok: r.ok, out };
}

/** Compile to `out`, and take longer over it to make it `small`. Only after [[check]]: the compiler turns refused code into a crash at run time. */
export async function compile(root, entry, out, small = false) {
  await mkdir(dirname(out), { recursive: true });
  const part = `${out}.part`;
  const r = await blood(["build", entry, "-o", part, "--emit", "cdylib", "--target", "wasm32-unknown-unknown", "--opt", "z", ...(small ? ["--lto", "full"] : [])], root);
  if (!r.ok) { await rm(part, { force: true }); return r.out || "blood build failed."; }
  await rename(part, out);
  return "";
}

/** The browser half must match the framework source, so the project's own copy comes first. */
export function runtime(root, name = "platelix.js") {
  const own = join(root, "vendor", "platelix", name);
  return existsSync(own) ? own : join(home, "js", name);
}

/** Browser files that only some apps need. The build adds those that a script or page in public/ names. */
export const PARTS = ["platelix-draw.js", PLAYER, "platelix-sound.js", "platelix-islands.js", "platelix-plain.js"];

async function wanted(pub) {
  let all = "";
  for (const f of await readdir(pub, { recursive: true })) if (/\.(m?js|html)$/i.test(f)) all += await readFile(join(pub, f), "utf8").catch(() => "");
  return PARTS.filter((p) => all.includes(p));
}

/** The same for `offline.js`, which only some apps load. */
export function offlineRuntime(root) { return join(dirname(runtime(root)), "offline.js"); }

/** The style sheets that sit beside Blood files, joined into one. */
export async function sheet(root) {
  const bloods = new Set(await sources(root)), all = (await sources(root, ".css")).filter((p) => beside(p, bloods)).sort((a, b) => (shown(root, a) < shown(root, b) ? -1 : 1));
  return (await Promise.all(all.map(async (p) => `/* ${shown(root, p)} */\n${(await readFile(p, "utf8")).trim()}\n`))).join("\n");
}

const MADE = ["app.wasm", "platelix.js"], REST = "app-rest.wasm";
/** The browser half: the file every app loads, and one for what only some use. */
export const BROWSER = ["platelix.js", "platelix-browser.js"];

/**
 * The HTML of the pages that the app's `site` names, as `{ files, notes }`, or null if it has none.
 * `holds` is the folder whose files it may not write over. Only after [[check]].
 */
export async function pages(root, entry, holds, base = "") {
  const space = entry.replace(/\.\w+$/, "");
  const texts = await Promise.all((await sources(join(root, "app"))).map((f) => readFile(f, "utf8")));
  if (!hasSite(texts, space)) return null;
  const site = await runSite(root, space, blood);
  if (site.error) throw new Stop(site.error);
  const taken = (path, folder) => existsSync(join(holds, path)) && !(folder && statSync(join(holds, path)).isDirectory());
  const page = await readFile(join(root, "public", "index.html"), "utf8");
  try { return siteFiles(site, chooses(texts) ? dusk(page) : page, taken, base); } catch (e) { throw new Stop(e.message); }
}

/**
 * Write a folder any web server can host. `base` is the folder the site will be in, such as "/shop",
 * `hashed` gives each file a name that changes with its contents, and `most` is how many bytes with
 * gzip the front page may need. `whole` keeps the app in one file. `sized` is given what everything
 * weighs.
 */
export async function build(root, log = () => {}, { base = "", hashed = true, most = Infinity, whole = false, sized } = {}) {
  const entry = findApp(root), pub = join(root, "public"), dist = join(root, "dist"), next = join(root, ".platelix", "dist");
  const apart = await wantsOffline(pub);
  for (const name of [...MADE, REST, ...BROWSER, ...PARTS, "app.css", ...(apart ? ["offline.js", "sw.js", "app.webmanifest"] : [])]) if (existsSync(join(pub, name))) throw new Stop(`public/${name} would be overwritten by the build. Rename it.`);
  if (existsSync(dist)) {
    const inside = await readdir(dist);
    if (inside.length && !MADE.every((n) => inside.some((f) => f === n || (f.startsWith(n.replace(/\.\w+$/, ".")) && /^\.[0-9a-f]{10}\.(wasm|js)$/.test(f.slice(n.lastIndexOf("."))))))) throw new Stop("dist/ holds files this command did not put there. Move them away first.");
  }
  const wrong = await check(root);
  if (wrong) throw new Stop(wrong);
  await rm(next, { recursive: true, force: true });
  await cp(pub, next, { recursive: true, dereference: true });
  for (const name of [...BROWSER, ...await wanted(pub)]) await cp(runtime(root, name), join(next, name));
  await writeFile(join(next, "app.css"), await sheet(root));
  const failed = await compile(root, entry, join(next, "app.wasm"), true);
  if (failed) throw new Stop(failed);
  if (instrumentOf(root)) {
    if (existsSync(join(pub, "sound.wasm"))) throw new Stop("public/sound.wasm would be overwritten by the build of sound/. Rename it.");
    await cp(runtime(root, PLAYER), join(next, PLAYER));
    const mute = await buildInstrument(root, join(next, "sound.wasm"), compile, true);
    if (mute) throw new Stop(mute);
  }
  const front = join(next, "index.html");
  if (chooses(await Promise.all((await sources(join(root, "app"))).map((f) => readFile(f, "utf8"))))) await writeFile(front, dusk(await readFile(front, "utf8")));
  const site = await pages(root, entry, next, base);
  for (const [name, text] of site?.files ?? []) {
    await mkdir(dirname(join(next, name)), { recursive: true });
    await writeFile(join(next, name), text);
  }
  for (const name of PARTS) if ([...(site?.files.values() ?? [])].some((t) => t.includes(`src="/${name}`))) await cp(runtime(root, name), join(next, name));
  if (site) log([`${[...site.files.keys()].filter((f) => f.endsWith(".html")).length} pages as HTML`, ...site.notes].join("\n"));
  let size, half;
  try {
    for (const note of [...await copies(next, await Promise.all((await sources(root)).map((f) => readFile(f, "utf8")))), ...await fonts(next)]) log(note);
    if (apart) await installable(next, await readFile(offlineRuntime(root), "utf8"), entry.split(".")[0], base);
    const parted = await inParts(next, site, whole);
    if (parted) log(parted);
    const now = await settle(next, { base, hashed });
    // It lists every file there is.
    if (apart) await keeper(next, base);
    const made = hashed ? now.made : new Set(), also = await headers(next, { base, made });
    for (const note of new Set([...now.notes, ...elsewhere(await Promise.all((await sources(root)).map((f) => readFile(f, "utf8"))), await readFile(join(pub, "index.html"), "utf8")), ...also])) log(note);
    size = await sizes(next, { base, made: now.made });
    half = await buildServer(root, base, now.links);
  } catch (e) { throw e instanceof Stop ? e : new Stop(e.message); }
  log(size.text);
  sized?.(size);
  if (size.first > most) throw new Stop(`The front page needs ${size.kb(size.first)}, and --most allows ${size.kb(most)}. dist/ is as it was.`);
  await rm(dist, { recursive: true, force: true });
  await rename(next, dist);
  if (half) {
    await rm(join(root, SERVED), { recursive: true, force: true });
    await rename(half, join(root, SERVED));
    log(`The server is in ${SERVED}/. Keep it out of the folder that visitors can read.`);
  }
  return dist;
}

/** How much less the first page has to wait for, with gzip, before it is worth a second file. */
const WORTH = 15000, PAGES = 20;

/**
 * Put what the first page does not run in a file of its own, if that is worth it. The first pages
 * of the site are run to find out. Answers what to say about it, if anything.
 */
async function inParts(dir, site, whole) {
  const file = join(dir, "app.wasm"), bytes = await readFile(file), short = shorter(bytes);
  if (short) await writeFile(file, short);
  const weighs = (b) => gzipSync(b, { level: 9 }).length;
  if (whole || !short || weighs(short) < 2 * WORTH) return;
  const pages = [{ path: "/", html: await readFile(join(dir, "index.html"), "utf8") }];
  // Islands start one by one, each with other functions, and an older platelix.js knows no parts.
  if (existsSync(join(dir, "platelix-islands.js")) || !(await readFile(join(dir, "platelix.js"), "utf8")).includes('note("rest")')) return;
  for (const [name, html] of site?.files ?? []) if (/(^|\/)index\.html$/.test(name) && name !== "index.html" && html.includes("<script") && pages.length < PAGES) pages.push({ path: `/${name.slice(0, -10)}`, html });
  const { ran, why } = await needed(dir, pages, bytes), both = why ? { why } : split(bytes, ran, REST, createHash("sha256").update(bytes).digest("hex").slice(0, 16));
  if (both.why) return `The app stays in one file, because of ${both.why}.`;
  if (weighs(short) - weighs(both.first) < WORTH) return;
  await writeFile(file, both.first);
  await writeFile(join(dir, REST), both.rest);
  return `The app comes in two parts, as its first page needs only ${both.kept} of its ${both.kept + both.moved} functions.`;
}

const SERVED = "dist-server", HALVES = ["worker.wasm", "platelix-server.js", "worker.mjs"];

/** Build server/, if there is one, to a folder of its own: what Cloudflare or Node runs. */
async function buildServer(root, base, names) {
  const it = findServer(root), to = join(root, ".platelix", "dist-server"), old = join(root, SERVED);
  if (!it) return null;
  if (existsSync(old) && (await readdir(old)).some((f) => !HALVES.includes(f))) throw new Stop(`${SERVED}/ holds files this command did not put there. Move them away first.`);
  await rm(to, { recursive: true, force: true });
  const failed = await compile(root, it.entry, join(to, HALVES[0]), true);
  if (failed) throw new Stop(failed);
  // Its pages name the files of dist/ as they are called in public/.
  const own = placed(await readFile(runtime(root, HALVES[1]), "utf8"), HALVES[1], base);
  await writeFile(join(to, HALVES[1]), own.replace("const NAMES = {};", () => `const NAMES = ${JSON.stringify(names)};`));
  if (existsSync(join(root, "server", HALVES[2]))) await cp(join(root, "server", HALVES[2]), join(to, HALVES[2]));
  return to;
}

const RESERVED = new Set(["platelix", "std", "blood", "compiler", "core", "app", "pub", "priv", "fn", "let", "mut", "move", "view", "if", "else", "for", "in", "is",
  "while", "loop", "match", "return", "break", "continue", "struct", "enum", "type", "trait", "impl", "test", "const", "namespace", "needs", "fails", "fail",
  "try", "catch", "provide", "service", "layer", "bundle", "defer", "errdefer", "assert", "linear", "extern", "where", "true", "false", "from", "dyn", "fork"]);

/** Make a project folder called `name` in `parent`. */
export async function create(name, parent = process.cwd()) {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(name ?? "")) throw new Stop("Use a name of lowercase letters, digits and _, starting with a letter.");
  if (RESERVED.has(name)) throw new Stop(`"${name}" already means something in Blood or Platelix. Pick another name.`);
  const root = join(parent, name);
  if (existsSync(root)) throw new Stop(`${name} already exists here.`);

  const exports = await readFile(join(home, "examples", "todo", "exports.blood"), "utf8");
  const files = {
    "workspace.blood": `Workspace {\n    members: ["app", "vendor/platelix"]\n}\n`,
    "app/package.blood": PACKAGE(name),
    [`app/${name}.blood`]: APP(name),
    [`app/${name}_tests.blood`]: TEST(name),
    [`app/${name}.css`]: SHEET,
    "app/exports.blood": exports.replace(/^namespace todo$/m, `namespace ${name}`),
    "public/index.html": PAGE(name),
    "public/start.js": START,
    "public/style.css": await readFile(join(home, "css", "start.css"), "utf8"),
    ".gitignore": "dist/\ndist-server/\n.platelix/\n",
    "README.md": README(name),
    "AGENTS.md": AGENTS(name),
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  await bring(root);
  return root;
}

/** The files that a project has from Platelix, `[path in the project, path here]`. */
export async function ours() {
  const from = join(home, "pkg", "platelix"), framework = (await readdir(from)).filter((f) => f.endsWith(".blood") && !f.endsWith("_tests.blood"));
  return [
    ...framework.map((f) => [`vendor/platelix/${f}`, join(from, f)]),
    ...[...BROWSER, ...PARTS, "offline.js", "platelix-server.js"].map((f) => [`vendor/platelix/${f}`, join(home, "js", f)]),
    ...["LICENSE-MIT", "LICENSE-APACHE"].map((f) => [`vendor/platelix/${f}`, join(home, f)]),
    ["public/kit.css", join(home, "css", "kit.css")], ["PLATELIX.md", join(home, "docs", "PLATELIX.md")], ["PLATELIX-API.md", join(home, "docs", "PLATELIX-API.md")],
  ];
}

/** How each file was when it came, so that `platelix upgrade` can tell what was changed since. */
export const RECORD = "vendor/platelix/platelix.json";
export const hashOf = (data) => createHash("sha256").update(String(data).replaceAll("\r\n", "\n")).digest("hex").slice(0, 16);
export const version = () => JSON.parse(readFileSync(join(home, "package.json"), "utf8")).version;

/** Copy Platelix into the project, all but the paths in `leave`. */
export async function bring(root, leave = new Set()) {
  const files = {};
  for (const [path, from] of await ours()) {
    const data = await readFile(from);
    files[path] = hashOf(data);
    if (leave.has(path)) continue;
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
  }
  await writeFile(join(root, RECORD), `${JSON.stringify({ version: version(), files }, null, 1)}\n`);
}

const PACKAGE = (name) => `Package {
    name: "${name}"
    src: "."
    entry: "${name}.root"
    // Platelix is the copy in vendor/platelix. To follow a Git release instead, delete the
    // package.blood in that folder and its line in workspace.blood, and give this dependency:
    //   source: .Git { url: "https://github.com/kiranvm143/platelix", tag: "vX.Y.Z", path: "pkg/platelix" }
    // Take platelix.js from the same release: the two must match.
    deps: [Dep { name: "platelix", caps: [] }]
    caps: []
    test_caps: []
    ffi: Ffi { symbols: ["platelix_*"] }
}
`;

const APP = (name) => `namespace ${name}

pub struct State {
    pub count: platelix.Signal<u64>
}

pub fn init(mut cx: platelix.Cx) -> State {
    State { count: cx.signal(0) }
}

pub fn app(mut v: platelix.View<State>) {
    v.main { v =>
        v.h1 { v => v.text("${name}") }
        v.button { v =>
            v.attr("type", "button")
            v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
            v.show { s, r => "Clicked \${r.get(s.count)} times" }
        }
    }
}
`;

const PAGE = (name) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name}</title>
  <link rel="stylesheet" href="/kit.css">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/app.css">
</head>
<body>
  <div id="app"></div>
  <script type="module" src="/start.js"></script>
</body>
</html>
`;

// A file of its own, so the page works under a policy that forbids inline scripts.
const START = `import { mount } from "/platelix.js";
await mount(document.getElementById("app"), "/app.wasm");
`;

const SHEET = `/* Styles for the Blood file of the same name. Plain elements get theirs from public/style.css. */
`;

const TEST = (name) => `namespace ${name}

test "the button counts" {
    let p = platelix.Page.open(init, app, "/")
    p.press("Clicked 0 times")
    p.expect("Clicked 1 times")
}
`;

const README = (name) => `# ${name}

A web app in Blood with Platelix.

- \`platelix dev\` runs the app and reloads it when you save.
- \`platelix check\` finds type errors and view calls that can change the view's shape.
- \`platelix test\` runs the tests in \`app/${name}_tests.blood\`, without a browser.
- \`platelix look\` shows every page on one sheet: loading, empty, failed, on a phone.
- \`platelix review\` names what a change adds that a person should look at.
- \`platelix build\` writes \`dist/\`, ready for any web server, and says how large it is. If the app has pages, have the server answer unknown paths with \`index.html\`.
- Netlify and Cloudflare read the headers in \`dist/_headers\`. Have any other server send them too: the content policy and what browsers may keep.

The app is \`app/${name}.blood\`. **\`PLATELIX.md\` explains the framework**: the rules, and complete apps to copy from. \`PLATELIX-API.md\` lists every function. Styles for one Blood file go in a \`.css\` file of the same name beside it, and \`platelix check\` compares the class names. Styles for the whole page go in \`public/style.css\`. Files in \`public/\` are served as they are.
`;

const AGENTS = (name) => `# For coding agents

1. Read \`PLATELIX.md\` before writing code. Search \`PLATELIX-API.md\` for any function it does not show. There is no need to read \`vendor/\`.
2. Write the app in \`app/${name}.blood\`. Leave \`app/exports.blood\` and \`vendor/\` alone.
3. Write a test in \`app/${name}_tests.blood\` for each thing the app must do, using the names a person sees.
4. Run \`platelix check\`, then \`platelix test\`. Each error has a line that says how to fix it. \`platelix check --json\` gives the same as JSON.
5. Try the app as a person would. With \`platelix dev\` running in the background, \`platelix see\` prints the page, and \`platelix do press "Add"\` or \`platelix do type "Name" "Ann"\` uses it. \`platelix why\` says what changed and why. If you take tools by MCP, the command \`platelix mcp\`, run in this folder, gives the same.
6. Run \`platelix look\`: it shows each page while it loads, empty, failed, with very long words and on a phone, and names what looks wrong.
7. Finish with \`platelix build\`.

A person will review this. Keep the view in small functions named after what they show, and the tests in the words of the request.
`;
