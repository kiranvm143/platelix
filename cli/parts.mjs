// Loading in parts: takes the finished app.wasm apart into what the first page runs and the rest,
// which the page brings right after it. A linked module names its functions by number, so moving
// one means changing the numbers in the code. Whatever this file does not know makes it give up,
// and then the app stays in one piece.
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { filesIn } from "./host.mjs";

const text = new TextEncoder(), said = new TextDecoder();
const u = (n) => { const out = []; do { const b = n & 127; n = Math.floor(n / 128); out.push(n ? b | 128 : b); } while (n); return out; };
const s = (v) => { const out = []; for (;;) { const b = Number(v & 127n); v >>= 7n; if ((v === 0n && !(b & 64)) || (v === -1n && b & 64)) return out.push(b), out; out.push(b | 128); } };
const named = (str) => { const b = text.encode(str); return [...u(b.length), ...b]; };

class Unknown extends Error {}
const unknown = (what) => { throw new Unknown(what); };

function reader(bytes, at = 0) {
  const r = {
    at,
    byte: () => r.at < bytes.length ? bytes[r.at++] : unknown("the end came too soon"),
    u: () => { let n = 0, by = 1, b; do { b = r.byte(); n += (b & 127) * by; by *= 128; } while (b & 128); return n > 0xffffffff ? unknown("a number that is too large") : n; },
    s: () => { let n = 0n, by = 0n, b; do { b = r.byte(); n |= BigInt(b & 127) << by; by += 7n; } while (b & 128); return b & 64 ? n - (1n << by) : n; },
    take: (n) => { if (r.at + n > bytes.length) unknown("the end came too soon"); r.at += n; return bytes.subarray(r.at - n, r.at); },
    name: () => said.decode(r.take(r.u())),
    many: (read) => Array.from({ length: r.u() }, read),
  };
  return r;
}

const VALUES = new Set([0x7f, 0x7e, 0x7d, 0x7c, 0x7b]);
const value = (r) => { const t = r.byte(); return VALUES.has(t) ? t : unknown(`a value of kind ${t}`); };
const limits = (r) => { const kind = r.byte(); return kind > 1 ? unknown(`limits of kind ${kind}`) : { min: r.u(), max: kind ? r.u() : undefined }; };
const asLimits = ({ min, max }) => max === undefined ? [0, ...u(min)] : [1, ...u(min), ...u(max)];
/** The start of a segment: a constant, as the linker has given everything its place. */
const place = (r) => { if (r.byte() !== 0x41) unknown("a segment without a fixed place"); const n = r.s(); return r.byte() === 0x0b ? Number(n) : unknown("a segment without a fixed place"); };

/** Reads one instruction and gives it back written as short as it can be. `call` writes a call. */
function step(r, put, call) {
  const op = r.byte();
  const same = () => put(op, ...u(r.u()));
  if (op <= 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || (op >= 0x45 && op <= 0xc4)) put(op);
  else if (op >= 0x02 && op <= 0x04) put(op, ...s(r.s()));                       // block, loop, if
  else if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x24)) same();      // br, br_if, locals, globals
  else if (op === 0x0e) { const to = r.many(r.u); put(op, ...u(to.length), ...to.flatMap(u), ...u(r.u())); }
  else if (op === 0x10) call(r.u());
  else if (op === 0x11) { put(op, ...u(r.u())); if (r.u()) unknown("a second table"); put(0); }
  else if (op >= 0x28 && op <= 0x3e) { const align = r.u(); if (align > 4) unknown("a second memory"); put(op, ...u(align), ...u(r.u())); }
  else if (op === 0x3f || op === 0x40) { if (r.byte()) unknown("a second memory"); put(op, 0); }
  else if (op === 0x41 || op === 0x42) put(op, ...s(r.s()));
  else if (op === 0x43) put(op, ...r.take(4));
  else if (op === 0x44) put(op, ...r.take(8));
  else if (op === 0xfc) {
    const sub = r.u();
    if (sub <= 7) put(op, sub);                                                    // to whole numbers
    else if (sub === 10) { if (r.byte() || r.byte()) unknown("a second memory"); put(op, sub, 0, 0); }
    else if (sub === 11) { if (r.byte()) unknown("a second memory"); put(op, sub, 0); }
    else unknown(`instruction fc ${sub}`);
  } else if (op === 0xfd) {                                                          // sixteen bytes at once
    const sub = r.u();
    put(op, ...u(sub));
    if (sub <= 11 || (sub >= 84 && sub <= 93)) {
      const align = r.u();
      if (align > 4) unknown("a second memory");
      put(...u(align), ...u(r.u()));
      if (sub >= 84 && sub <= 91) put(r.byte());
    } else if (sub === 12 || sub === 13) put(...r.take(16));
    else if (sub >= 21 && sub <= 34) put(r.byte());
    else if (sub > 255) unknown(`instruction fd ${sub}`);
  } else unknown(`instruction ${op.toString(16)}`);
  return op;
}

/** Everything in the module, or an `Unknown`. */
function read(bytes) {
  const r = reader(bytes);
  if (said.decode(r.take(4)) !== "\0asm" || r.byte() !== 1 || r.byte() || r.byte() || r.byte()) unknown("this file");
  const m = { types: [], functions: [], globals: [], exports: [], tables: [], memories: [], elements: [], code: [], data: [], custom: [] };
  while (r.at < bytes.length) {
    const id = r.byte(), body = r.take(r.u()), b = reader(body);
    const all = (read) => { const out = b.many(read); if (b.at !== body.length) unknown(`the end of section ${id}`); return out; };
    if (id === 0) m.custom.push([b.name(), body.subarray(b.at)]);
    else if (id === 1) m.types = all(() => b.byte() === 0x60 ? { from: b.many(() => value(b)), to: b.many(() => value(b)) } : unknown("a kind of type"));
    else if (id === 3) m.functions = all(b.u);
    else if (id === 4) m.tables = all(() => b.byte() === 0x70 ? limits(b) : unknown("a table of something else"));
    else if (id === 5) m.memories = all(() => limits(b));
    else if (id === 6) m.globals = all(() => {
      const type = value(b), change = b.byte();
      if (type !== 0x7f) unknown("a global of another kind");
      return { type, change, start: place(b) };
    });
    else if (id === 7) m.exports = all(() => ({ name: b.name(), kind: b.byte(), at: b.u() }));
    else if (id === 9) m.elements = all(() => b.u() ? unknown("a kind of table segment") : { at: place(b), functions: b.many(b.u) });
    else if (id === 10) m.code = all(() => b.take(b.u()));
    else if (id === 11) m.data = all(() => b.u() ? unknown("a kind of data") : { at: place(b), bytes: b.take(b.u()) });
    else if (id !== 12) unknown(`section ${id}`);
  }
  if (m.tables.length !== 1 || m.memories.length !== 1 || m.code.length !== m.functions.length) unknown("this kind of module");
  return m;
}

/** One function's code again, with its calls written by `call(number, put)`, after `before`. */
function rewrite(code, call, before = []) {
  const r = reader(code), out = [];
  const put = (...b) => { for (const x of b) out.push(x); };
  const locals = r.many(() => [...u(r.u()), value(r)]);
  put(...u(locals.length), ...locals.flat(), ...before);
  let deep = 1;
  while (deep) { const op = step(r, put, (n) => call(n, put)); if (op >= 2 && op <= 4) deep++; else if (op === 0x0b) deep--; }
  if (r.at !== code.length) unknown("code after the end of a function");
  return out;
}

const plain = (n, put) => put(0x10, ...u(n));

/** A module out of its sections: `[number, items]`, where each item is its bytes. */
function write(sections) {
  const parts = [Uint8Array.of(0, 0x61, 0x73, 0x6d, 1, 0, 0, 0)];
  for (const [id, items, bare] of sections) {
    if (!items.length) continue;
    const head = bare ? [] : u(items.length), size = items.reduce((n, x) => n + x.length, head.length);
    parts.push(Uint8Array.from([id, ...u(size), ...head]), ...items.map((x) => x instanceof Uint8Array ? x : Uint8Array.from(x)));
  }
  return new Uint8Array(Buffer.concat(parts));
}
const sized = (body) => [...u(body.length), ...body];
const at = (n) => [0x41, ...s(BigInt(n)), 0x0b];
const TYPE = ({ from, to }) => [0x60, ...u(from.length), ...from, ...u(to.length), ...to];
const GLOBAL = (g) => [g.type, g.change, ...at(g.start)];
const ELEMENT = (e) => [0, ...at(e.at), ...u(e.functions.length), ...e.functions.flatMap(u)];
const DATA = (d) => Buffer.concat([Uint8Array.from([0, ...at(d.at), ...u(d.bytes.length)]), d.bytes]);
const EXPORT = (e) => [...named(e.name), e.kind, ...u(e.at)];
const note = (name, body) => [0, [Uint8Array.from(named(name)), body], true];

const whole = (m, code, more = {}) => write([
  [1, m.types.map(TYPE)], [3, m.functions.map(u)], [4, m.tables.map((t) => [0x70, ...asLimits(t)])], [5, m.memories.map(asLimits)],
  [6, [...m.globals.map(GLOBAL), ...(more.globals ?? [])]], [7, [...m.exports.map(EXPORT), ...(more.exports ?? [])]],
  [9, m.elements.map(ELEMENT)], [10, code.map(sized)], [11, m.data.map(DATA)], ...m.custom.map(([name, body]) => note(name, body)),
]);

/** The same module with every number written as short as it can be, or `null`. */
export function shorter(bytes) {
  try { const m = read(bytes); return whole(m, m.code.map((c) => rewrite(c, plain))); } catch (e) { if (e instanceof Unknown) return null; throw e; }
}

/** A copy that notes which functions have run: function `n` sets the global exported as `ran n`. */
export function counting(bytes) {
  const m = read(bytes), first = m.globals.length;
  return whole(m, m.code.map((c, i) => rewrite(c, plain, [0x41, 1, 0x24, ...u(first + i)])), {
    globals: m.code.map(() => [0x7f, 1, 0x41, 0, 0x0b]), exports: m.code.map((_, i) => EXPORT({ name: `ran ${i}`, kind: 3, at: first + i })),
  });
}

/** Where the first part says what the other is called. `platelix.js` reads it. */
const NOTE = "platelix.rest", MARK = "platelix.whole";

/**
 * Takes a module apart: `ran` holds the numbers of the functions that the first part needs. The
 * second part uses the memory, table and functions of the first. Calls the other way go through
 * places in the table that stay empty until the second part fills them, so a call that comes too
 * soon stops the app there and then, and `platelix.js` does that event again. `mark` is in both,
 * so that parts of two builds are never put together. `{ first, rest }`, or why not.
 */
export function split(bytes, ran, name, mark) {
  try {
    const m = read(bytes), count = m.functions.length, table = m.tables[0];
    const stays = new Set(ran);
    for (const e of m.exports) if (e.kind === 0) stays.add(e.at);
    const kept = [], moved = [];
    for (let i = 0; i < count; i++) (stays.has(i) ? kept : moved).push(i);
    if (!moved.length) unknown("a first page that uses everything");
    const inFirst = new Map(kept.map((n, i) => [n, i]));

    // Places for the moved functions that the first part calls. One in the table already is used.
    const place = new Map(), added = [];
    for (const e of m.elements) e.functions.forEach((f, i) => { if (!inFirst.has(f) && !place.has(f)) place.set(f, e.at + i); });
    const placed = (f) => { if (!place.has(f)) { place.set(f, table.min + added.length); added.push(f); } return place.get(f); };
    const firstCode = kept.map((n) => rewrite(m.code[n], (f, put) => {
      if (inFirst.has(f)) return plain(inFirst.get(f), put);
      put(0x41, ...s(BigInt(placed(f))), 0x11, ...u(m.functions[f]), 0);
    }));

    // The second part brings in what it calls of the first: those come first in its numbers.
    const called = new Set();
    for (const n of moved) rewrite(m.code[n], (f) => { if (inFirst.has(f)) called.add(f); });
    const brought = [...called].sort((a, b) => a - b), inRest = new Map([...brought, ...moved].map((n, i) => [n, i]));
    const restCode = moved.map((n) => rewrite(m.code[n], (f, put) => plain(inRest.get(f), put)));

    // Neighbours in the table that are in the same part stay one segment.
    const segments = (which) => {
      const out = [];
      const add = (at, f) => { if (!which.has(f)) return; const last = out.at(-1); if (last && last.at + last.functions.length === at) last.functions.push(which.get(f)); else out.push({ at, functions: [which.get(f)] }); };
      for (const e of m.elements) e.functions.forEach((f, i) => add(e.at + i, f));
      added.forEach((f, i) => add(table.min + i, f));
      return out;
    };
    const larger = { min: table.min + added.length, max: table.max === undefined ? undefined : table.max + added.length };
    const taken = new Set(m.exports.map((e) => e.name)), short = (kind, n) => { const name = kind + n.toString(36); return taken.has(name) ? unknown("an export with our name") : name; };
    const lent = [{ name: short("t", 0), kind: 1, at: 0 }, { name: short("m", 0), kind: 2, at: 0 }, ...m.globals.map((_, i) => ({ name: short("g", i), kind: 3, at: i })), ...brought.map((f, i) => ({ name: short("f", i), kind: 0, at: inFirst.get(f) }))];

    const first = write([
      [1, m.types.map(TYPE)], [3, kept.map((n) => u(m.functions[n]))], [4, [[0x70, ...asLimits(larger)]]], [5, m.memories.map(asLimits)], [6, m.globals.map(GLOBAL)],
      [7, [...m.exports.map((e) => e.kind ? e : { ...e, at: inFirst.get(e.at) }), ...lent].map(EXPORT)],
      [9, segments(inFirst).map(ELEMENT)], [10, firstCode.map(sized)], [11, m.data.map(DATA)],
      note(MARK, text.encode(mark)), note(NOTE, text.encode(name)),
    ]);
    const from = (name, ...what) => [...named("m"), ...named(name), ...what];
    const rest = write([
      [1, m.types.map(TYPE)],
      [2, [from(short("t", 0), 1, 0x70, ...asLimits(larger)), from(short("m", 0), 2, ...asLimits(m.memories[0])), ...m.globals.map((g, i) => from(short("g", i), 3, g.type, g.change)), ...brought.map((f, i) => from(short("f", i), 0, ...u(m.functions[f])))]],
      [3, moved.map((n) => u(m.functions[n]))], [9, segments(new Map(moved.map((n) => [n, inRest.get(n)]))).map(ELEMENT)], [10, restCode.map(sized)],
      note(MARK, text.encode(mark)),
    ]);
    if (!WebAssembly.validate(first) || !WebAssembly.validate(rest)) unknown("something in this module");
    return { first, rest, kept: kept.length, moved: moved.length, calls: added.length };
  } catch (e) {
    if (e instanceof Unknown) return { why: e.message };
    throw e;
  }
}

/**
 * Which functions the pages of the finished folder `dir` need before they are there, as its own
 * scripts and app show it, or why not. `pages` are `{ path, html }`, the front page first.
 */
export async function needed(dir, pages, bytes) {
  const to = await mkdtemp(join(tmpdir(), "platelix-parts-"));
  try {
    const app = join(to, "app.wasm"), files = (await filesIn(dir)).filter((f) => /\.m?js$/.test(f.path)), known = new Set(files.map((f) => f.path));
    // Without a server, "/start.js" is a file in this folder.
    const near = (code) => code.replace(/(["'`])(\/[\w./-]+\.m?js)\1/g, (all, _, path) => known.has(path) ? JSON.stringify(pathToFileURL(join(to, path)).href) : all);
    const put = async (path, code) => { await mkdir(dirname(join(to, path)), { recursive: true }); await writeFile(join(to, path), near(code)); return pathToFileURL(join(to, path)).href; };
    await writeFile(app, counting(bytes));
    await writeFile(join(to, "package.json"), `{"type":"module"}`);
    for (const f of files) await put(f.path, await readFile(f.file, "utf8"));
    const scripts = [];
    for (const [, open, code] of pages[0].html.matchAll(/<script\b([^>]*)>([^]*?)<\/script\s*>/gi)) {
      if (!/\btype\s*=\s*["']?module\b/i.test(open)) continue;
      const from = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(open)?.[1];
      if (!from) scripts.push(await put(`/page-${scripts.length}.js`, code)); else if (known.has(from)) scripts.push(pathToFileURL(join(to, from)).href);
    }
    const data = (html) => /<script\b[^>]*\bid="platelix-data"[^>]*>([^]*?)<\/script/i.exec(html)?.[1] ?? "";
    const given = JSON.stringify({ app, scripts, runtime: pathToFileURL(join(to, "platelix.js")).href, pages: pages.map(({ path, html }) => ({ path, data: data(html), ids: [...html.matchAll(/<[a-z][^>]*\sid=["']?(?!platelix-)([^"'\s>]+)/gi)].map((m) => m[1]) })) });
    const out = await new Promise((ok, no) => {
      const child = execFile(process.execPath, [fileURLToPath(new URL("first.mjs", import.meta.url))], { timeout: 60000, maxBuffer: 1e8 }, (e, text, wrong) => e ? no(new Unknown(`its first page did not run here${wrong ? ` (${wrong.split("\n")[0]})` : ""}`)) : ok(text));
      child.stdin.on("error", () => {});
      child.stdin.end(given);
    });
    return { ran: JSON.parse(out) };
  } catch (e) {
    if (e instanceof Unknown) return { why: e.message };
    throw e;
  } finally { await rm(to, { recursive: true, force: true }); }
}

/** The first part again, now that the other is called `name`. */
export function calls(first, name) {
  const r = reader(first, 8), parts = [first.subarray(0, 8)];
  while (r.at < first.length) {
    const from = r.at, id = r.byte(), body = r.take(r.u());
    if (id || reader(body).name() !== NOTE) parts.push(first.subarray(from, r.at));
  }
  return new Uint8Array(Buffer.concat([...parts, write([note(NOTE, text.encode(name))]).subarray(8)]));
}
