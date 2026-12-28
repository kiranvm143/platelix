// What `platelix dev` adds to an app so that it can be inspected: a copy of the project with a few
// more exports, a name for each signal, and a store for what the page reports. None of it touches
// the project's own files, and `platelix build` uses none of it.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { makers, marked } from "./places.mjs";
import { compile, home, runtime } from "./project.mjs";

const SKIP = new Set(["node_modules", "dist", "target", "public"]);
/** Notes kept for `/__platelix/why`. */
const NOTES = 50;
const NOTE_BYTES = 4e6;

// --- names for signals ---

/** Blood source with comments, strings and character literals blanked, so that braces can be counted. */
const plain = (s) => s.replace(/\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'/g, (m) => " ".repeat(m.length));

/** Split at commas and line ends that are not inside brackets. */
function fields(body) {
  const out = [""];
  let deep = 0;
  for (const c of body) {
    if ("<([{".includes(c)) deep++;
    if (">)]}".includes(c)) deep--;
    if (!deep && (c === "," || c === "\n")) out.push(""); else out[out.length - 1] += c;
  }
  return out.map((f) => /^\s*(?:(?:pub|priv)\s+)?(\w+)\s*:\s*([^=]+?)\s*(?:=.*)?$/.exec(f)).filter(Boolean).map(([, name, type]) => ({ name, type: type.replace(/\s+/g, "") }));
}

const MADE_HERE = /^platelix\.(Signal<.*>|Choice|Field|Form|Route|Cache<.*>|Picker|Order|Toasts|LongList|More|DatePicker|Tree|Grid|Sounds|Screen|Outbox)$/;

/**
 * Blood code that names every signal that can be reached from `State` in `entry`'s namespace. It is
 * made from the types of the fields, and reads the numbers from the state itself, so a name is
 * never a guess. What it cannot follow (generic types, types of other packages) stays unnamed.
 */
export function namer(files, space) {
  const structs = new Map();
  for (const text of files) {
    const s = plain(text), ns = /^\s*namespace\s+([\w.]+)/m.exec(s)?.[1];
    if (!ns) continue;
    for (const m of s.matchAll(/^(pub |priv )?(?:linear )?struct (\w+)\s*\{/gm)) {
      let end = m.index + m[0].length, deep = 1;
      for (const from = end; deep && end < s.length; end++) deep += s[end] === "{" ? 1 : s[end] === "}" ? -1 : 0;
      structs.set(`${ns}.${m[2]}`, { ns, name: m[2], hidden: m[1] === "priv ", fields: fields(s.slice(m.index + m[0].length, end - 1)) });
    }
  }
  const made = new Map();
  /** Can this type be given to `Names.add`? Also writes the code for the project's own types. */
  const can = (type, ns) => {
    if (MADE_HERE.test(type)) return true;
    const inner = /^(?:Vec|Option|platelix\.Parts)<(.+)>$/.exec(type)?.[1] ?? /^Map<(?:u8|u16|u32|u64|i8|i16|i32|i64|str|bool),(.+)>$/.exec(type)?.[1];
    if (inner) return can(inner, ns);
    const s = structs.get(`${ns}.${type}`) ?? structs.get(type);
    if (!s || (s.hidden && s.ns !== space)) return false;
    const full = `${s.ns}.${s.name}`;
    if (made.has(full)) return made.get(full) !== "";
    // A type that holds itself is worth naming, whatever else it holds.
    made.set(full, "pending");
    const good = s.fields.filter((f) => can(f.type, s.ns));
    made.set(full, good.length ? `impl platelix.Named for ${full} {\n    fn name_in(x: ${full}, mut n: platelix.Names, path: str) {\n${good.map((f) => `        n.add("$path.${f.name}", x.${f.name})\n`).join("")}    }\n}\n` : "");
    return good.length > 0;
  };
  const state = structs.get(`${space}.State`)?.fields.filter((f) => can(f.type, space)) ?? [];
  return `fn platelix_names(${state.length ? "s" : "_s"}: State, mut ${state.length ? "n" : "_n"}: platelix.Names) {\n${state.map((f) => `    n.add("${f.name}", s.${f.name})\n`).join("")}}\n\n${[...made.values()].join("\n")}`;
}

const DOORS = (space, names) => `namespace ${space}

// Made by \`platelix dev\` for the inspector.

@export("platelix_watch_open")
pub fn platelix_watch_open(data: [u8], past: [u8]) -> u64 {
    let x = platelix.Watched.open(init, app, platelix_names, std.text.from_utf8_lossy(data), std.text.from_utf8_lossy(past))
    std.hot.box_new<platelix.Watched<State>>(move x)
}

@export("platelix_watch_begin")
pub fn platelix_watch_begin(handle: u64, scope: u32, slot: u32) {
    let .Some(x) = std.hot.try_box_take<platelix.Watched<State>>(handle) else { return }
    x.begin(scope, slot)
    let _ = std.hot.try_box_put<platelix.Watched<State>>(handle, move x)
}

@export("platelix_watch_event")
pub fn platelix_watch_event(handle: u64, scope: u32, slot: u32, status: u32, input: [u8]) -> u32 {
    let .Some(x) = std.hot.try_box_take<platelix.Watched<State>>(handle) else { return 0 }
    x.event(scope, slot, status, std.text.from_utf8_lossy(input), app)
    let n = x.frame().len().to_u32()
    let _ = std.hot.try_box_put<platelix.Watched<State>>(handle, move x)
    n
}

@export("platelix_watch_frame")
pub fn platelix_watch_frame(handle: u64, mut out: [u8]) -> u32 {
    let .Some(x) = std.hot.try_box_take<platelix.Watched<State>>(handle) else { return 0 }
    let n = x.frame().len()
    if n <= out.len() { let _ = std.slice.copy_bytes(mut out, x.frame().view_of()) }
    let _ = std.hot.try_box_put<platelix.Watched<State>>(handle, move x)
    n.to_u32()
}

@export("platelix_watch_ask")
pub fn platelix_watch_ask(handle: u64, what: [u8]) -> u32 {
    let .Some(x) = std.hot.try_box_take<platelix.Watched<State>>(handle) else { return 0 }
    x.ask(std.text.from_utf8_lossy(what), app, platelix_names)
    let n = x.answer().len().to_u32()
    let _ = std.hot.try_box_put<platelix.Watched<State>>(handle, move x)
    n
}

@export("platelix_watch_answer")
pub fn platelix_watch_answer(handle: u64, mut out: [u8]) {
    let .Some(x) = std.hot.try_box_take<platelix.Watched<State>>(handle) else { return }
    if x.answer().len() <= out.len() { let _ = std.slice.copy_bytes(mut out, std.bytes.of_str(x.answer())) }
    let _ = std.hot.try_box_put<platelix.Watched<State>>(handle, move x)
}

${names}`;

// --- the copy that is compiled ---

async function listed(dir, from = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || (dir === from && SKIP.has(e.name)) || e.name === "node_modules") continue;
    const path = join(dir, e.name);
    if (e.isDirectory()) await listed(path, from, out);
    else if (e.isFile()) out.set(relative(from, path), path);
  }
  return out;
}

/** Is this file the project's own code for the page? */
const ownCode = (f) => f.endsWith(".blood") && !f.endsWith("_tests.blood") && !/^(vendor|server)[\\/]/.test(f) && /^[\w./\\ -]+$/.test(f);
const framework = (root, name) => readFile(join(existsSync(join(root, "vendor", "platelix", name)) ? join(root, "vendor", "platelix") : join(home, "pkg", "platelix"), name), "utf8");
/** By project: the files whose elements carry their line, in the app that runs now. */
export const places = new Map();

/** What was said about each project last, so as not to say it at every edit. */
const told = new Map();
const DOOR = "platelix_inspector.blood";
const words = (s) => s.replace(/^namespace .*$/m, "").replace(/\s+/g, " ").trim();

/** Why this project cannot be inspected, or "". */
async function refuses(root) {
  const own = join(root, "vendor", "platelix");
  if (existsSync(own) && !existsSync(join(own, "replay.blood"))) return "vendor/platelix is from an older Platelix";
  const usual = await readFile(join(home, "examples", "todo", "exports.blood"), "utf8");
  const mine = await readFile(join(root, "app", "exports.blood"), "utf8").catch(() => "");
  return words(mine) === words(usual) ? "" : "app/exports.blood is not the usual one";
}

/**
 * Compile the app to `out` with the inspector's exports. Falls back to the plain app, and says why,
 * so the inspector can never be the reason that an app does not run.
 */
export async function inspected(root, entry, out, log) {
  let why = await refuses(root);
  if (!why) {
    const copy = join(root, ".platelix", "inspect"), space = entry.slice(0, entry.lastIndexOf("."));
    try {
      const want = await listed(root), app = [...want.keys()].filter((f) => f.startsWith("app") && f.endsWith(".blood") && !f.endsWith("_tests.blood"));
      if (want.has(join("app", DOOR))) throw new Error(`app/${DOOR} is the inspector's own name`);
      const have = existsSync(copy) ? await listed(copy) : new Map();
      for (const [f, path] of have) if (!want.has(f) && f !== join("app", DOOR)) await rm(path);
      /** The copy, with the line of each element in it or without. */
      const copied = async (lines) => {
        for (const [f, path] of want) {
          const to = join(copy, f), was = await readFile(path), now = lines?.has(f) ? Buffer.from(lines.get(f)) : was;
          if (have.has(f) && now.equals(await readFile(to))) continue;
          await mkdir(dirname(to), { recursive: true });
          await writeFile(to, now);
          have.set(f, to);
        }
      };
      const lines = new Map(), known = makers(await framework(root, "html.blood"));
      for (const f of want.keys()) if (ownCode(f)) lines.set(f, marked(await readFile(want.get(f), "utf8"), f.split(sep).join("/"), known));
      await copied(lines);
      const names = namer(await Promise.all(app.map((f) => readFile(join(root, f), "utf8"))), space);
      for (const [code, plainly] of [[names, false], [names, true], ["fn platelix_names(_s: State, mut _n: platelix.Names) {}\n", true]]) {
        if (plainly) await copied(null);
        await writeFile(join(copy, "app", DOOR), DOORS(space, code));
        const wrong = await compile(copy, entry, out);
        if (!wrong) {
          places.set(root, new Set(plainly ? [] : lines.keys()));
          if (plainly) log("The inspector could not mark this app's elements, so it does not know their lines.");
          if (code !== names) log("The inspector could not name this app's signals, so it shows their numbers.");
          return "";
        }
        why = wrong.split("\n")[0];
      }
    } catch (e) { why = e.message; }
  }
  if (told.get(root) !== why) log(`Without the inspector: ${why}.`);
  told.set(root, why);
  return compile(root, entry, out);
}

// --- what the server hands out and takes in ---

/** The browser half, with a door for the inspector to find elements by their number. */
export async function openRuntime(root) {
  const text = await readFile(runtime(root), "utf8");
  return text.replace(/\n {2}return \{ tookOver\b/, (m) => `\n  globalThis.__platelix?.mounted(root, () => nodes);${m}`);
}

/** The page with the inspector before any script of its own. */
export function watchable(html, key, before = []) {
  const script = `${before.map((src) => `<script src="${src}"></script>`).join("")}<script src="/__platelix/inspector.js" data-key="${key}"></script>`;
  const m = /<head(?:\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  const at = m ? m.index + m[0].length : 0;
  return html.slice(0, at) + script + html.slice(at);
}

/** Read what a page posts, if it is this server's own page: another site can send here, but knows no key. */
function posted(req, res, port, key, most, then) {
  const say = (code, text) => res.writeHead(code, { "content-type": "text/plain", "cache-control": "no-store" }).end(text);
  const from = req.headers.origin;
  if ((from !== `http://localhost:${port}` && from !== `http://127.0.0.1:${port}`) || req.headers["x-platelix-key"] !== key) return say(403, "Only the page itself can report.");
  const parts = [];
  let size = 0;
  req.on("data", (d) => {
    size += d.length;
    if (size > most) { say(413, "Too long."); req.destroy(); } else parts.push(d);
  }).on("end", () => {
    if (size > most) return;
    let said;
    try { said = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { return say(400, "Not JSON."); }
    Promise.resolve().then(() => then(said, say)).catch(() => { if (!res.headersSent) say(400, "Not a report."); });
  });
}

export const PAGE_SCRIPT = join(home, "cli", "inspector.js");

/** The notes of the page that reported last, for `GET /__platelix/why`. */
export function notebook(key) {
  let notes = [], state = null;
  return {
    /** Takes a report from the page itself. */
    take: (req, res, port) => posted(req, res, port, key, NOTE_BYTES, (said, say) => {
      for (const { start, note } of said) {
        if (start) { notes = []; state = start; }
        if (note) notes = [...notes, note].slice(-NOTES);
      }
      say(204);
    }),
    give: () => JSON.stringify({ page: state, events: notes }, null, 1),
  };
}

/** Takes a failure from the page, with `keep(report)` for the rest. Answers what that says, as JSON. */
export const takeBug = (req, res, port, key, keep) => posted(req, res, port, key, NOTE_BYTES, async (said, say) => {
  const { title, what, why, kind, tests } = said;
  if (![title, what, why].every((t) => typeof t === "string") || !Number.isInteger(kind) || !Array.isArray(tests) || !tests.length || !tests.every((t) => typeof t === "string")) return say(400, "Not a report.");
  const text = JSON.stringify(await keep({ title, what, why, kind, tests }));
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(text);
});
