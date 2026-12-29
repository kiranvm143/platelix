// Which functions an app needs for its first page. `platelix build` starts this in a process of its
// own: it runs the page's own script and the real platelix.js with a copy of the app that keeps note
// of what runs, on the small page below, which only remembers what is put into it. Read from the
// standard input: `{ app, scripts, runtime, pages: [{ path, data, ids }] }`, where `ids`
// are those in the page's HTML. Written to the standard output: a list of numbers.
import { readFile } from "node:fs/promises";

const none = () => {}, always = (what) => () => what;

class Node {
  constructor(type, name, space) { Object.assign(this, { nodeType: type, localName: name, namespaceURI: space, childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, style: { setProperty: none, removeProperty: none } }); }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get nextSibling() { const all = this.parentNode?.childNodes; return all?.[all.indexOf(this) + 1] ?? null; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get isConnected() { return this === document.documentElement || !!this.parentNode?.isConnected; }
  get textContent() { return this.data ?? this.childNodes.map((n) => n.textContent).join(""); }
  set textContent(s) { this.replaceChildren(...(s ? [new Node(3)] : [])); if (s) this.firstChild.data = s; }
  get id() { return this.attrs.get("id") ?? ""; }
  insertBefore(n, ref) {
    if (n.nodeType === 11) { for (const c of [...n.childNodes]) this.insertBefore(c, ref); return n; }
    n.remove();
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    n.parentNode = this;
    return n;
  }
  appendChild(n) { return this.insertBefore(n, null); }
  append(...all) { for (const n of all) this.appendChild(n); }
  replaceChildren(...all) { for (const n of [...this.childNodes]) n.remove(); this.append(...all); }
  remove() { const all = this.parentNode?.childNodes; if (all) all.splice(all.indexOf(this), 1); this.parentNode = null; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  getBoundingClientRect() { return { top: 0, left: 0, bottom: 40, right: 400, width: 400, height: 40, x: 0, y: 0 }; }
  get clientHeight() { return innerHeight; }
}
for (const k of ["addEventListener", "removeEventListener", "focus", "blur", "select", "click", "showModal", "close", "scrollIntoView", "dispatchEvent", "setPointerCapture"]) Node.prototype[k] = none;
Object.assign(Node.prototype, { closest: always(null), querySelector: always(null), querySelectorAll: always([]), getAnimations: always([]), animate: always({ finished: new Promise(none), cancel: none }), scrollTop: 0, tabIndex: -1 });

const HTML = "http://www.w3.org/1999/xhtml";
const set = (all) => { for (const [k, value] of Object.entries(all)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); };
class Silent { observe() {} unobserve() {} disconnect() {} close() {} send() {} postMessage() {} addEventListener() {} terminate() {} }

function page({ path, data, ids }, seed) {
  const make = (name, space = HTML) => new Node(1, name, space), html = make("html"), head = make("head"), body = make("body");
  const find = (n, id) => { for (const c of n.childNodes) { const it = c.id === id ? c : find(c, id); if (it) return it; } return null; };
  const at = new URL(path, "http://localhost"), kept = always({ getItem: always(null), setItem: none, removeItem: none, key: always(null), length: 0 });
  const root = make("div");
  set({
    document: {
      documentElement: html, head, body, scrollingElement: html, activeElement: body, readyState: "complete", visibilityState: "visible", cookie: "",
      createElement: make, createElementNS: (space, name) => make(name, space), createDocumentFragment: () => new Node(11), createTextNode: (s) => Object.assign(new Node(3), { data: s }), createComment: (s) => Object.assign(new Node(8), { data: s }),
      getElementById: (id) => id === "platelix-data" ? { textContent: data } : find(html, id) ?? (ids.includes(id) ? root : null), querySelector: (s) => s === "body" ? body : /^#[\w-]+$/.test(s) ? document.getElementById(s.slice(1)) : null, querySelectorAll: always([]), addEventListener: none, removeEventListener: none,
    },
    location: at, history: { state: null, replaceState: none, pushState: none, go: none, back: none }, localStorage: kept(), sessionStorage: kept(),
    navigator: { onLine: true, language: "en", languages: ["en"], userAgent: "" }, matchMedia: () => ({ matches: false, addEventListener: none, removeEventListener: none }),
    getComputedStyle: () => ({ overflowY: "visible", getPropertyValue: always("") }), innerHeight: 900, innerWidth: 1280, scrollX: 0, scrollY: 0, scrollTo: none, devicePixelRatio: 1,
    requestAnimationFrame: (f) => setTimeout(f, 0, 0), cancelAnimationFrame: stop, addEventListener: none, removeEventListener: none, reportError: none, confirm: always(false), alert: none,
    ResizeObserver: class extends Silent { constructor(f) { super(); this.f = f; } observe(n) { setTimeout(() => this.f([{ target: n }], this)); } },
    IntersectionObserver: Silent, MutationObserver: Silent, WebSocket: Silent, EventSource: Silent, Worker: Silent, BroadcastChannel: Silent,
    // An answer comes after the first page, and so does what it needs.
    fetch: (url) => /\.wasm($|\?)/.test(url) ? Promise.resolve(answer) : new Promise(none),
  });
  set({ window: globalThis, self: globalThis });
  clock(seed);
  html.append(head, body);
  body.append(root);
  return root;
}

// Time is counted here, not measured, and chance is a fixed row of numbers: a busy machine must choose
// the same functions as a quick one, and today the same as tomorrow, or two builds of one app differ.
// What a timer is set for counts from the timer that sets it.
const LIMIT = 60, MOST = 2000, turn = () => new Promise((ok) => setImmediate(ok));
let now = 0, count = 0, timers = [];
const timer = (f, ms, args, again) => {
  const wait = Math.max(0, Number(ms) || 0), it = { id: ++count, at: now + wait, every: again ? Math.max(1, wait) : 0, run: () => f(...args) };
  if (typeof f === "function") timers.push(it);
  return it.id;
};
const stop = (id) => { timers = timers.filter((t) => t.id !== id); };
const RealDate = Date, DAY = RealDate.UTC(2026, 0, 15, 10, 30), { subtle } = globalThis.crypto;
class SetDate extends RealDate {
  constructor(...given) { super(...(given.length ? given : [DAY + now])); }
  static now() { return DAY + now; }
}
function clock(seed) {
  now = count = 0;
  timers = [];
  let last = seed * 0x9e3779b9 >>> 0;
  const next = () => { last = (last + 0x6d2b79f5) >>> 0; let t = Math.imul(last ^ last >>> 15, last | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return (t ^ t >>> 14) >>> 0; };
  const getRandomValues = (a) => { const all = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < all.length; i++) all[i] = next(); return a; };
  Math.random = () => next() / 2 ** 32;
  performance.now = () => 100 + now;
  set({ Date: SetDate, crypto: { subtle, getRandomValues, randomUUID: () => { const h = [...getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join(""); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; } } });
  set({ setTimeout: (f, ms, ...args) => timer(f, ms, args), setInterval: (f, ms, ...args) => timer(f, ms, args, true), clearTimeout: stop, clearInterval: stop });
}
/** Runs the first timer that is due within the limit; false when there is none. */
function tick() {
  const next = count < MOST && timers.filter((t) => t.at <= LIMIT).sort((a, b) => a.at - b.at || a.id - b.id)[0];
  if (!next) return false;
  now = next.at;
  if (next.every) next.at += next.every; else stop(next.id);
  try { next.run(); } catch { /* as in a browser, the others still run */ }
  now = 0;
  return true;
}
/** Until `done`, or without it until nothing is left to run. */
async function run(done) {
  let ended = !done, wrong;
  done?.then(() => { ended = true; }, (e) => { ended = true; wrong = e ?? new Error("failed"); });
  for (let idle = 0; done ? !ended : idle < 20;) { for (let i = 0; i < 5; i++) await turn(); idle = tick() ? 0 : idle + 1; }
  if (wrong) throw wrong;
}

// What a widget or a library misses here is not the app's own.
process.on("unhandledRejection", none);
process.on("uncaughtException", none);
const own = { log: process.stdout.write.bind(process.stdout) };
for (const k of ["log", "warn", "error", "info", "debug"]) console[k] = none;

let given = "";
for await (const part of process.stdin) given += part;
const { app, scripts, runtime, pages } = JSON.parse(given), bytes = new Uint8Array(await readFile(app)), ran = new Set();
const make = WebAssembly.instantiate, real = setTimeout, wait = (ms) => new Promise((ok) => real(ok, ms));
let instance;
// Node has WebAssembly of its own, which goes past this.
WebAssembly.instantiate = async (what, given) => {
  const it = await make(what, given);
  if (what === bytes || what === bytes.buffer) instance ??= it.instance;
  return it;
};
const answer = { ok: true, status: 200, headers: new Headers(), arrayBuffer: always(Promise.resolve(bytes.buffer)) };
const offline = () => [none, none, none, none, none];

// Chance can decide what runs, as in a map that grows, so the first page is tried with several rows.
const until = RealDate.now() + 20000, TRIES = 6, turns = [...Array(TRIES - 1).fill(pages[0]), ...pages];
let helps = true;
for (const [n, it] of turns.entries()) {
  // What has not been looked at waits for both parts.
  if (n && RealDate.now() > until) break;
  instance = undefined;
  let root = page(it, n + 1), wrong;
  try {
    // As the page itself starts it, with what its script gives to the app.
    if (helps) for (const s of scripts) await run(Promise.race([import(`${s}?${n}`), wait(3000)]));
  } catch (e) { wrong = e; }
  // A script that needs more of a browser than there is here: then without it.
  if (!root.childNodes.length) try {
    helps = false;
    root = page(it, n + 1);
    instance = undefined;
    await run((await import(runtime)).mount(root, bytes, { data: it.data, offline }));
  } catch (e) { wrong = e; }
  // What the app is told at once: its address, what is kept in the browser, the size of a list.
  await run();
  // The first page decides; another one that fails here waits for both parts.
  if (!n && !root.childNodes.length) { process.stderr.write(String(wrong)); process.exit(1); }
  if (instance) for (const [k, v] of Object.entries(instance.exports)) if (k.startsWith("ran ") && v.value) ran.add(Number(k.slice(4)));
}
own.log(JSON.stringify([...ran].sort((a, b) => a - b)), () => process.exit(0));
