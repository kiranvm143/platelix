// What the app asks a server for, and answers to give it when there is none: from the project's
// own look.json and tests, or made up from the types that the code reads the answers into.
// It reads the code and does not run it, so it can be unsure, and says so.
import { pairs, tokenize } from "./lint.mjs";
import { calls } from "./places.mjs";

const is = (k, v) => k?.t === "p" && k.v === v;

/** The text of a literal, or null. Where the code puts something in it, `hole` stands. */
function literal(raw, hole) {
  const r = /^r(#*)"([^]*)"\1$/.exec(raw ?? "");
  if (r) return r[2];
  if (!/^"/.test(raw ?? "") || raw.startsWith('"""')) return null;
  let out = "";
  for (let i = 1; i < raw.length - 1; i++) {
    if (raw[i] === "\\") { const c = raw[++i]; out += { n: "\n", t: "\t", r: "\r", 0: "\0" }[c] ?? c; } else if (raw.startsWith("$$", i)) { out += "$"; i++; } else if (raw[i] === "$" && (raw[i + 1] === "{" || /\w/.test(raw[i + 1]))) {
      if (hole === undefined) return null;
      out += hole;
      if (raw[i + 1] === "{") for (let deep = 0; i < raw.length; i++) { if (raw[i] === "{") deep++; if (raw[i] === "}" && !--deep) break; }
      else while (/\w/.test(raw[i + 1])) i++;
    } else out += raw[i];
  }
  return out;
}

const HOLE = "\u0001";
/** An address in which any text may stand for a hole, as a test. */
const like = (address) => new RegExp(`^${address.split(HOLE).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^?]*")}$`);

/** Everything that the files of a project say about its pages, requests and types. `files` is `[{ path, text }]`. */
export function known(files) {
  const types = new Map(), texts = new Map(), patterns = [], addresses = [], told = [], asks = [], reads = new Map();
  const all = files.map((f) => ({ ...f, ns: /^\s*namespace\s+([\w.]+)/m.exec(f.text)?.[1] ?? "", test: /_tests\.blood$/.test(f.path) })).filter((f) => f.ns !== "platelix");
  for (const f of all) {
    const { tokens: k } = tokenize(f.text), close = pairs(k);
    f.k = k; f.close = close;
    for (let i = 0; i < k.length; i++) {
      if (k[i].v === "const" && k[i + 1]?.t === "id") {
        for (let j = i + 2; j < i + 9; j++) if (k[j]?.t === "lit" && k[j].raw) { const text = literal(k[j].raw); if (text !== null) texts.set(`${f.ns}.${k[i + 1].v}`, text); break; }
      }
      if ((k[i].v === "struct" || k[i].v === "enum") && k[i + 1]?.t === "id" && is(k[i + 2], "{")) types.set(`${f.ns}.${k[i + 1].v}`, { kind: k[i].v, ns: f.ns, name: k[i + 1].v, parts: members(k, close, i + 3, close.get(i + 2), k[i].v) });
      // pub fn mine() -> platelix.ServerFn<Q, A> { .Read("mine") }
      if (k[i].v === "ServerFn" && is(k[i + 1], "<")) {
        const [, answer] = generic(k, i + 1), name = k.slice(i, i + 60).findIndex((t, n) => (t.v === "Read" || t.v === "Change") && k[i + n + 1]?.v === "(");
        if (name > 0 && answer) asks.push({ method: k[i + name].v === "Read" ? "GET" : "POST", address: `/_fn/${literal(k[i + name + 2]?.raw) ?? ""}`, type: answer, ns: f.ns, line: k[i].line, path: f.path });
      }
    }
  }
  /** The text that tokens `[a, b)` stand for, with holes where it cannot be known. */
  const text = (f, a, b) => {
    const k = f.k;
    if (b - a === 1 && k[a].raw) return literal(k[a].raw, HOLE);
    if (b - a === 1) return texts.get(`${f.ns}.${k[a].v}`) ?? HOLE;
    if (b - a === 3 && is(k[a + 1], ".")) return texts.get(`${k[a].v}.${k[a + 2].v}`) ?? HOLE;
    return HOLE;
  };
  for (const f of all) {
    const { list } = calls(f.text), k = f.k;
    const args = (c) => { const out = []; for (let i = c.args[0], from = i; i <= c.args[1]; i++) { if (i === c.args[1] || is(k[i], ",")) { if (i > from) out.push([from, i]); from = i + 1; } else if (["(", "[", "{"].includes(k[i].v) && k[i].t === "p") i = f.close.get(i); } return out; };
    const field = ([a, b]) => k[b - 1]?.v;
    // platelix.Page.open(init, app, "/task/7")
    if (f.test) for (let i = 0; i < k.length; i++) if (k[i].v === "Page" && /^open(_with)?$/.test(k[i + 2]?.v ?? "") && is(k[i + 3], "(")) { const t = text(f, f.close.get(i + 3) - 1, f.close.get(i + 3)); if (t.startsWith("/") && !t.includes(HOLE)) addresses.push(t); }
    for (const c of list) {
      const a = c.args ? args(c) : [];
      if (["at", "lost", "param"].includes(c.name) && !f.test) for (const [x, y] of a.slice(1)) for (let i = x; i < y; i++) { const t = k[i].raw && literal(k[i].raw); if (t?.startsWith("/") && !patterns.includes(t)) patterns.push(t); }
      if (f.test) {
        if (c.name === "visit") { const t = a.length && text(f, ...a.at(-1)); if (t?.startsWith("/") && !t.includes(HOLE)) addresses.push(t); }
        if (c.name === "answer" && a.length === 3) {
          const [to, status, body] = [text(f, ...a[0]), Number(k[a[1][0]].v), text(f, ...a[2])];
          if (to && !to.startsWith(HOLE) && status >= 200 && status < 300 && !body.includes(HOLE)) { const m = /^(?:([A-Z]+) )?([^]*)$/.exec(to); told.push({ method: m[1] ?? "GET", address: m[2], status, text: body, from: "a test" }); }
        }
        continue;
      }
      const at = { ns: f.ns, line: c.line, path: f.path };
      if (c.name === "want" && a.length === 2) asks.push({ ...at, method: "GET", address: text(f, ...a[1]), by: `${f.ns}.${field(a[0])}` });
      if (c.name === "fetch" && a.length === 2) asks.push({ ...at, method: "GET", address: text(f, ...a[1]), by: `${f.ns}:${text(f, ...a[0])}` });
      if (c.name === "request" && a.length === 4) asks.push({ ...at, method: text(f, ...a[1]), address: text(f, ...a[2]), by: `${f.ns}:${text(f, ...a[0])}` });
      const type = c.last > c.at && ["received", "on_reply", "on_data"].includes(c.name) ? decoded(f, c.at, c.last, all) : null;
      if (type && a.length) reads.set(c.name === "received" ? `${f.ns}.${field(a[0])}` : `${f.ns}:${text(f, ...a[0])}`, type);
    }
  }
  for (const a of asks) if (!a.type && reads.has(a.by)) Object.assign(a, reads.get(a.by));
  return { types, patterns, addresses, told, asks: asks.filter((a) => a.address) };
}

/** `<A, B>` from the token `<` on, as texts. */
function generic(k, at) {
  const out = [""];
  let deep = 0, i = at;
  for (; i < k.length; i++) {
    if (is(k[i], "<")) { if (deep++) out[out.length - 1] += "<"; } else if (is(k[i], ">")) { if (!--deep) break; out[out.length - 1] += ">"; } else if (is(k[i], ",") && deep === 1) out.push(""); else out[out.length - 1] += k[i].v;
  }
  return out;
}

/** What tokens `[a, b]` decode, also by way of a function of the same file. */
function decoded(f, a, b, all, deep = 0) {
  for (let i = a; i <= b; i++) if (f.k[i].v === "decode" && is(f.k[i + 1], "<")) return { type: generic(f.k, i + 1)[0], ns: f.ns };
  if (deep < 2) for (let i = a; i <= b; i++) if (f.k[i].t === "id" && is(f.k[i + 1], "(") && !is(f.k[i - 1], ".")) {
    const at = f.k.findIndex((t, n) => t.v === "fn" && f.k[n + 1]?.v === f.k[i].v);
    if (at < 0) continue;
    const open = f.k.findIndex((t, n) => n > f.close.get(at + 2) && is(t, "{"));
    const found = open > 0 && f.close.has(open) ? decoded(f, open, Math.min(f.close.get(open), f.k.length - 1), all, deep + 1) : null;
    if (found) return found;
  }
  return null;
}

function members(k, close, from, to, kind) {
  const out = [];
  for (let i = from; i < to; i++) {
    if (is(k[i], "@")) { i++; if (is(k[i + 1], "(")) i = close.get(i + 1); continue; }
    if (k[i].v === "pub" || k[i].v === "priv" || is(k[i], ",")) continue;
    if (k[i].t !== "id") continue;
    const name = k[i].v.replace(/^r#/, "");
    if (kind === "enum") {
      const open = is(k[i + 1], "(") || is(k[i + 1], "{");
      out.push({ name, holds: open ? k[i + 1].v : "" });
      if (open) i = close.get(i + 1);
      continue;
    }
    if (!is(k[i + 1], ":")) continue;
    let type = "", deep = 0;
    for (i += 2; i < to; i++) {
      if (!deep && (is(k[i], ",") || is(k[i], "=") || (type && k[i].line > k[i - 1].end))) break;
      if (is(k[i], "<")) deep++;
      if (is(k[i], ">")) deep--;
      type += k[i].v;
    }
    // Past a default value.
    if (is(k[i], "=")) while (i + 1 < to && k[i + 1].line === k[i].end && !is(k[i + 1], ",")) i++;
    else i--;
    out.push({ name, type });
  }
  return out;
}

// --- made up from a type ---

const NTH = ["one", "two", "three", "four"];
/** A value of `type`, as JSON has it. Throws the reason if that cannot be known. */
export function sample(types, type, ns, name = "", nth = 0, deep = 0) {
  if (/^[ui]\d+$/.test(type)) return /id$/i.test(name) ? nth + 1 : /price|cost|total|amount|sum/i.test(name) ? 1250 * (nth + 1) : /year/i.test(name) ? 2026 : nth + 2;
  if (/^f\d+$/.test(type)) return 12.5 * (nth + 1);
  if (type === "bool") return !/fail|error|delete|hidden|block/i.test(name) && nth % 2 === 1;
  if (type === "str") {
    if (/id$|slug|key|code/i.test(name)) return `${name.toLowerCase().replace(/_/g, "-")}-${nth + 1}`;
    if (/mail/i.test(name)) return `person${nth + 1}@example.com`;
    if (/image|photo|avatar|icon|picture/i.test(name)) return "";
    if (/url|link|href|path|address/i.test(name)) return "/";
    if (/date|day|_at$|when/i.test(name)) return `2026-12-2${nth + 1}`;
    if (/time/i.test(name)) return `1${nth}:30`;
    if (/lang|locale/i.test(name)) return "en";
    if (/text|body|note|description|about|message|summary/i.test(name)) return `A few words about number ${NTH[nth % 4]}.`;
    const words = (name || "item").replace(/_/g, " ");
    return `${words[0].toUpperCase()}${words.slice(1)} ${NTH[nth % 4]}`;
  }
  const wrap = /^(?:std\.\w+\.)?(Vec|Option|Map)<([^]+)>$/.exec(type);
  if (wrap?.[1] === "Vec") return deep > 4 ? [] : [0, 1, 2].map((i) => sample(types, wrap[2], ns, name.replace(/s$/, ""), i, deep + 1));
  if (wrap?.[1] === "Option") return deep > 4 ? null : sample(types, wrap[2], ns, name, nth, deep + 1);
  if (wrap) return { a: sample(types, wrap[2].slice(wrap[2].indexOf(",") + 1), ns, name, nth, deep + 1) };
  if (type === "platelix.Nothing") return {};
  const it = types.get(type) ?? types.get(`${ns}.${type}`);
  if (!it) throw new Error(`the type ${type} is not one that this can make`);
  if (deep > 6) throw new Error(`${type} holds itself`);
  if (it.kind === "enum") {
    const plain = it.parts.filter((p) => !p.holds);
    if (!plain.length) throw new Error(`every case of ${type} holds something`);
    return plain[nth % plain.length].name;
  }
  return Object.fromEntries(it.parts.map((p) => [p.name, sample(types, p.type, it.ns, p.name, nth, deep + 1)]));
}

/** The same answer with nothing in its lists, or null if it has none. */
export function emptied(value) {
  let found = false;
  const go = (x) => (Array.isArray(x) ? ((found = true), []) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, go(v)])) : x);
  const out = go(value);
  return found ? out : null;
}

const LONG = "Donaudampfschifffahrtsgesellschaftskapitän", MANY = "and a good deal more to say than anyone who drew this page had in mind";
/** Text that no program compares with another: something with a space or a capital, or that is called a name. */
const spoken = (key, s) => s !== "" && !/^(https?:|\/|data:)|@|^\d[\d:.,T Z+-]*$/.test(s) && (/\s/.test(s) || /^\p{Lu}\p{Ll}/u.test(s) || /name|title|text|label|note|message|body|description/i.test(key)) && !/id$|kind|type|status|state|lang/i.test(key);
/** The same answer with very long words and `rows` rows in its lists. */
export function lengthened(value, rows = 40) {
  const go = (x, key, n) => {
    if (typeof x === "string") return spoken(key, x) ? (n % 2 ? `${x} ${LONG}` : `${x} ${MANY}`) : x;
    if (Array.isArray(x)) return x.length ? Array.from({ length: key === "" || x.length > 1 ? Math.max(rows, x.length) : x.length }, (_, i) => apart(go(x[i % x.length], key, i), i, x.length)) : x;
    return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, go(v, k, n)])) : x;
  };
  // A list with one key twice shows it once.
  const apart = (x, i, had) => (i < had || !x || typeof x !== "object" || Array.isArray(x) ? x : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, !/^(id|key|slug|\w+_id)$/i.test(k) ? v : typeof v === "number" ? 100000 + i : typeof v === "string" ? `${v}-${i}` : v])));
  return go(value, "", 1);
}

/**
 * Who answers. `mine` is look.json: `{ "answers": { "GET /api/items": ... } }`. `ask` is for what the
 * project itself has under an address, such as a file in public/ or its server.
 * Answers `{ status, text, from }`, or `{ why }`.
 */
export function teller(found, mine, ask) {
  const cache = new Map(), given = Object.entries(mine.answers ?? {}).map(([key, value]) => { const [, method = "GET", address] = /^(?:([A-Z]+) )?([^]*)$/.exec(key); return { method, address: like(address.replaceAll("*", HOLE)), text: typeof value === "string" ? value : JSON.stringify(value) }; });
  async function filled(method, address) {
    const own = given.find((g) => g.method === method && g.address.test(address));
    if (own) return { status: 200, text: own.text, from: "look.json" };
    const told = found.told.filter((t) => t.method === method && like(t.address).test(address)).sort((a, b) => b.text.length - a.text.length)[0];
    if (told) return { status: told.status, text: told.text, from: told.from };
    const real = method === "GET" && address.startsWith("/") ? await ask(address) : null;
    if (real) return { status: 200, text: real, from: "the project itself" };
    const may = found.asks.filter((a) => a.method === method && a.address !== HOLE && like(a.address).test(address)).concat(found.asks.filter((a) => a.method === method && a.address === HOLE)), it = may.find((a) => a.type) ?? may[0];
    if (!it) return { why: "nothing in the code names this address in a way that could be read" };
    if (!it.type) return { why: `the code at ${it.path}:${it.line} does not say what the answer is read into` };
    try { return { status: 200, text: JSON.stringify(sample(found.types, it.type, it.ns)), from: `the type ${it.type}` }; } catch (e) { return { why: e.message }; }
  }
  return (method, address) => { const key = `${method} ${address}`; if (!cache.has(key)) cache.set(key, filled(method, address)); return cache.get(key); };
}
