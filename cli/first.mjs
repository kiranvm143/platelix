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

function page({ path, data, ids }) {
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
    requestAnimationFrame: (f) => setTimeout(f, 0, 0), cancelAnimationFrame: clearTimeout, addEventListener: none, removeEventListener: none, reportError: none, confirm: always(false), alert: none,
    ResizeObserver: class extends Silent { constructor(f) { super(); this.f = f; } observe(n) { setTimeout(() => this.f([{ target: n }], this)); } },
    IntersectionObserver: Silent, MutationObserver: Silent, WebSocket: Silent, EventSource: Silent, Worker: Silent, BroadcastChannel: Silent,
    // An answer comes after the first page, and so does what it needs.
    fetch: (url) => /\.wasm($|\?)/.test(url) ? Promise.resolve(answer) : new Promise(none),
  });
  set({ window: globalThis, self: globalThis });
  html.append(head, body);
  body.append(root);
  return root;
}

// What a widget or a library misses here is not the app's own.
process.on("unhandledRejection", none);
process.on("uncaughtException", none);
const own = { log: process.stdout.write.bind(process.stdout) };
for (const k of ["log", "warn", "error", "info", "debug"]) console[k] = none;

let given = "";
for await (const part of process.stdin) given += part;
const { app, scripts, runtime, pages } = JSON.parse(given), bytes = new Uint8Array(await readFile(app)), ran = new Set();
const make = WebAssembly.instantiate, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let instance;
// Node has WebAssembly of its own, which goes past this.
WebAssembly.instantiate = async (what, given) => {
  const it = await make(what, given);
  if (what === bytes || what === bytes.buffer) instance ??= it.instance;
  return it;
};
const answer = { ok: true, status: 200, headers: new Headers(), arrayBuffer: always(Promise.resolve(bytes.buffer)) };
const offline = () => [none, none, none, none, none];

const until = Date.now() + 20000;
let helps = true;
for (const [n, it] of pages.entries()) {
  // What has not been looked at waits for both parts.
  if (n && Date.now() > until) break;
  instance = undefined;
  let root = page(it), wrong;
  try {
    // As the page itself starts it, with what its script gives to the app.
    if (helps) for (const s of scripts) await Promise.race([import(`${s}?${n}`), wait(3000)]);
  } catch (e) { wrong = e; }
  // A script that needs more of a browser than there is here: then without it.
  if (!root.childNodes.length) try {
    helps = false;
    root = page(it);
    instance = undefined;
    await (await import(runtime)).mount(root, bytes, { data: it.data, offline });
  } catch (e) { wrong = e; }
  // What the app is told at once: its address, what is kept in the browser, the size of a list.
  await wait(60);
  // The first page decides; another one that fails here waits for both parts.
  if (!n && !root.childNodes.length) { process.stderr.write(String(wrong)); process.exit(1); }
  if (instance) for (const [k, v] of Object.entries(instance.exports)) if (k.startsWith("ran ") && v.value) ran.add(Number(k.slice(4)));
}
own.log(JSON.stringify([...ran]), () => process.exit(0));
