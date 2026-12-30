// The browser half of Platelix: applies frames from Blood to the page and sends events back.
// The format is described in pkg/platelix/ops.blood; change both together.
const decoder = new TextDecoder();
const encoder = new TextEncoder();
// `platelix build --base` puts the app's folder here. The app never sees it: its "/" is that folder.
const BASE = "";
const under = (url) => (BASE && /^\/(?![/\\])/.test(url) ? BASE + url : url);
const based = (k, value) => (URL_ATTRS.has(k) || k === "poster" ? under(value) : /srcset$/.test(k) ? value.split(", ").map(under).join(", ") : value);
const within = (to) => to.origin === location.origin && `${to.pathname}/`.startsWith(BASE + "/");
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href", "data", "ping", "to", "from", "by", "values"]);
const HTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
const BUBBLES = new Set(["click", "dblclick", "input", "change", "submit", "keydown", "keyup", "pointerdown", "pointerup", "focusin", "focusout"]);
// Text that a URL attribute could run. `values` is a list, so every item is looked at.
const unsafeUrl = (s) => s.replace(/[\u0000-\u0020]/g, "").split(";").some((x) => /^(javascript|vbscript|data:(text\/html|application\/xhtml|text\/xml|application\/xml))/i.test(x));
// Refused everywhere, whoever wrote it. `ssr.blood` has the same list; change both together.
const refused = (tag, k, value) =>
  k.startsWith("on") || k === "srcdoc" ||
  (URL_ATTRS.has(k) && unsafeUrl(value)) ||
  // Harmless as an <img>, but a frame runs the scripts inside.
  (/^(iframe|embed|object)$/.test(tag) && URL_ATTRS.has(k) && /^data:image\/svg/i.test(value.replace(/[\u0000-\u0020]/g, ""))) ||
  (tag === "base" && k === "href") ||
  (k === "http-equiv" && /refresh/i.test(value)) ||
  (k === "attributename" && /href/i.test(value));

// Compiled while it arrives, if the server says what it is.
async function download(url) {
  const res = await fetch(url);
  return /^application\/wasm/.test(res.headers.get("content-type")) ? WebAssembly.instantiateStreaming(res, {}) : WebAssembly.instantiate(await res.arrayBuffer(), {});
}

// Presses on the server's HTML while `load` runs. Links, fields and forms with an address of their
// own work without the app, so they are left alone; the rest is done once the app has started.
let pressed = [];
async function early(root, load) {
  const keep = (e) => {
    const n = e.target.closest("a[href],input,select,textarea,label,summary,button");
    if (e.button || (n && (n.localName !== "button" || n.form?.hasAttribute("action")))) return;
    e.preventDefault();
    pressed.push(e.target);
  };
  root.addEventListener("click", keep);
  try { return await load(); } finally { root.removeEventListener("click", keep); }
}

// Why it failed, by Blood's number for it.
const WHY = [, "integer overflow", "division by zero", , "index out of bounds", , , "out of memory", , "failed assert"];
const whyOf = (x) => { try { const n = new DataView(x.memory.buffer).getUint32(x.__blood_last_trap_ptr() >>> 0, true); return n && (WHY[n] ?? `failure ${n}`); } catch {} };

/**
 * Load a Platelix app and mount it inside `root`. If `root` already holds the server's HTML for
 * the same data, that HTML is taken over as it stands. `data` is what `init` reads; by default it
 * comes from the page's data script. `fadePages` cross-fades from one page of the app to the next.
 * `stopped` is what to ask in the rare case that the app cannot go on without loading again.
 * `widgets` holds, by name, what draws inside the elements made with `v.widget`: a function
 * `(element, { send }) => ({ update(text), destroy() })`, or an async one. `update` gets the text at
 * the start and whenever it changes; `send(text)` runs the app's `on_widget`.
 * `offline` is what `offline.js` exports, for an app that works without a connection.
 * For an app that runs on the server, `source` is `live()` from `platelix-live.js`.
 */
export async function mount(root, source, { data = document.getElementById("platelix-data")?.textContent ?? "", fadePages = false, widgets = {}, offline, stopped = "This page has stopped working. Load it again?" } = {}) {
  // An app elsewhere: `{ first, send(event, node), ahead(node) }`, which calls this for each later frame.
  const far = typeof source !== "function" ? undefined : await source(root, (frame) => {
    busy = true;
    try { around(() => apply(new DataView(frame.buffer, frame.byteOffset, frame.length))); } finally { busy = false; }
    drain();
  });
  const { instance, module } = far || await (source instanceof Uint8Array ? WebAssembly.instantiate(source, {}) : early(root, () => download(source)));

  let nodes = [undefined, root];
  const shared = new Set();   // event types listened for on the root
  const listeners = new Map(); // tag -> { id, scope, slot }
  const requests = new Map();  // tag -> AbortController
  const timers = new Map();
  const routes = new Set();
  const queue = [];
  let out = 0, cap = 0, busy = false;

  const alloc = (n) => {
    const p = x.blood_alloc(n, 16) >>> 0;
    if (!p) throw new Error("Platelix: out of memory");
    return p;
  };

  // Hand `text` to the app for one call. If the call fails, the instance is not used again.
  let x, handle;
  function give(text, call) {
    const raw = encoder.encode(text), size = raw.length || 1, p = alloc(size);
    new Uint8Array(x.memory.buffer, p, size).set(raw);
    const got = call(p, raw.length);
    x.blood_free(p, size);
    return got;
  }

  // An app that fails (a trap) leaves its memory half changed, and nothing may run on it again. So
  // a new instance is brought to where the old one was before the event that failed. That is exact:
  // an app has no imports, so the same events always give the same state. `saved` is a copy of the
  // memory, and `since` the events after it. The page was not touched, as changes come at the end.
  let since = [], weight = 0, saved, failures = 0, over = false;
  const tell = ([scope, slot, text, status]) => give(text, (p, n) => x.platelix_event(handle, scope, slot, status, p, n));
  function start(instance = new WebAssembly.Instance(module, {})) {
    x = instance.exports;
    out = cap = 0;
    if (rest) new WebAssembly.Instance(rest, { m: x });
    x.__wasm_call_ctors?.();
    if (saved) {
      x.memory.grow((saved.length - x.memory.buffer.byteLength) / 65536);
      new Uint8Array(x.memory.buffer).set(saved);
    } else if (!(handle = give(data, x.platelix_open))) throw 0;
    since.forEach(tell);
  }
  const broken = (what, cause, why = whyOf(x)) => new Error(`Platelix: the app ${what}.${why ? ` Why: ${why}.` : ""}` + (why && why !== WHY[9] ? "" :
    " If a view call sits inside an if or a for, use v.when or v.each; if a binding sits directly in a when or a row, put it inside an element."), { cause });
  function recover(cause) {
    const why = whyOf(x);
    failures++;
    try { start(); } catch { over = true; }
    // Copy the memory before the next event: failures come in rows, and this keeps each one cheap.
    weight = Infinity;
    // Seen in the console and by whatever collects errors, while the page goes on.
    reportError(broken(over ? "stopped" : "failed, and the last event was undone", cause, why));
    if (over) setTimeout(() => confirm(stopped) && location.reload());
  }

  // `platelix build` can take an app apart into what its first page runs and the rest. The first
  // part says what the other is called, and is all that the first page waits for. What needs more
  // than that fails until the rest is here: then it is done again on a new instance, as above, and
  // `held` keeps the events after it waiting. So nothing is lost, and the order stays.
  const note = (name, of = module) => WebAssembly.Module.customSections(of, "platelix." + name).map((b) => decoder.decode(b))[0];
  const second = !far && note("rest"), after = [];
  let rest, missing = !!second, held = false, lost = 0, again;
  async function bring() {
    for (let tries = 0; !rest; tries++) {
      try {
        const res = await fetch(new URL(second, import.meta.url), tries ? { cache: "no-cache" } : { priority: "low" });
        const body = await res.arrayBuffer(), it = res.ok && await WebAssembly.compile(body).catch(() => {});
        if (!it || note("whole", it) !== note("whole")) {
          // Most likely from a newer release, whose files have other names.
          if (res.status < 500) lost ||= 1;
          throw new Error(`${res.status} ${res.url}`);
        }
        rest = it;
      } catch (e) {
        if (tries > 1) lost ||= 1;
        if (!tries) reportError(new Error("Platelix: the rest of the app did not arrive. It is asked for again until it does.", { cause: e }));
        waits();
        await new Promise((ok) => { again = ok; setTimeout(ok, Math.min(30000, 1000 * 2 ** tries)); addEventListener("online", ok, { once: true }); });
      }
    }
  }
  // Somebody waits for the rest. Asked once, as it may still arrive.
  function waits() {
    if (!held || lost !== 1) return;
    lost = 2;
    setTimeout(() => missing && confirm(stopped) && location.reload());
  }
  function arrived() {
    missing = false;
    if (!held) { new WebAssembly.Instance(rest, { m: x }); return; }
    held = false;
    try { start(); } catch (e) { over = true; reportError(broken("stopped", e)); }
    drain();
    for (const f of after.splice(0)) f();
  }
  const coming = second && bring();

  let size;
  try {
    if (!far) try { start(instance); size = look(); } catch (e) {
      if (!missing) throw e;
      held = true;
      await early(root, () => coming);
      missing = held = false;
      start();
      size = look();
    }
  } catch (e) { throw broken("failed to start", e); }
  if (missing) coming.then(arrived);

  // What has to look at the page both before and after a change: long lists, to hold the reading
  // place, and lists whose rows slide.
  const lists = new Set();
  function around(change) {
    const holds = [...lists].map((hold) => hold());
    change();
    for (const back of holds) back?.();
  }

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  function slide(list) {
    const hold = () => {
      if (!list.isConnected) { lists.delete(hold); return; }
      if (still.matches) return;
      const was = new Map([...list.children].map((n) => [n, n.getBoundingClientRect()]));
      return () => {
        for (const [n, from] of was) {
          if (!n.isConnected) continue;
          // One that is still on its way starts from where it is.
          for (const a of n.getAnimations()) if (a.id === "platelix") a.cancel();
          const to = n.getBoundingClientRect(), x = from.left - to.left, y = from.top - to.top;
          if (x || y) n.animate([{ transform: `translate(${x}px, ${y}px)` }, {}], { duration: 200, easing: "ease-out", id: "platelix" });
        }
      };
    };
    lists.add(hold);
  }

  // Take an element out, after its animation if it asked for one. Until then it is a picture:
  // nobody can press it, reach it or have it read out.
  function remove(n) {
    if (!n.$leaves || !n.isConnected) { n.remove(); return; }
    // `inert` would do this too, but only at the next frame.
    if (n.contains(document.activeElement)) document.activeElement.blur();
    n.inert = true;
    for (const x of [n, ...n.querySelectorAll("[id]")]) x.removeAttribute("id");
    n.setAttribute("data-leaving", "");
    if (n.open) n.close?.();
    const ends = n.getAnimations().filter((a) => a.id !== "platelix").map((a) => a.finished);
    if (!ends.length) n.remove(); else Promise.allSettled(ends).then(() => around(() => n.remove()));
  }

  // Another page, as a cross-fade if `mount` was asked for that.
  function turn(change, path) {
    if (!fadePages || still.matches || path === location.pathname || !document.startViewTransition) { change(); return; }
    document.startViewTransition(change).ready.catch(() => {});
  }
  // What the app has to change on the page: how many bytes, at `out`.
  function look() {
    let n = x.platelix_frame(handle, out, cap) >>> 0;
    if (n > cap) {
      if (cap) x.blood_free(out, cap);
      cap = Math.max(n, 4096);
      out = alloc(cap);
      n = x.platelix_frame(handle, out, cap) >>> 0;
    }
    return n;
  }

  // Changing the page can itself fire events (removing a focused field blurs it), so
  // events wait their turn and are dropped if their element has gone by then.
  function send(id, scope, slot, text, status = 0) {
    queue.push([id, nodes[id], scope, slot, text, status]);
    drain();
  }
  function drain() {
    if (busy || over) return;
    busy = true;
    try {
      while (queue.length && !held) {
        const event = queue.shift(), [i, node, ...rest] = event;
        if (node && nodes[i] === node) far ? far.send(rest, node) : deliver(...rest);
        if (held) queue.unshift(event);
      }
    } finally { busy = false; }
  }

  function reply(tag, text, status) {
    let l = listeners.get(tag);
    if (!l) {
      // An answer for a cache: its listener takes every address, so the address goes along.
      const cut = tag.indexOf(":");
      l = cut > 0 && listeners.get(tag.slice(0, cut) + ":*");
      text = tag.slice(cut + 1) + "\n" + text;
    }
    if (l) send(l.id, l.scope, l.slot, text, status);
  }

  const BUSY = new Set([429, 502, 503, 504]);
  // Answers that the server sends down the page's own connection. Each is used once.
  const promised = new Set(JSON.parse(document.getElementById("platelix-late")?.textContent ?? "[]"));
  async function followed(url) {
    for (let more = promised.delete(url); more;) {
      // Once the page is complete there is no use in waiting any longer.
      more = document.readyState === "loading";
      const n = [...document.querySelectorAll("script[data-answer]")].find((s) => s.dataset.answer === url);
      // What has only half arrived cannot be read yet.
      try { if (n) return JSON.parse(n.textContent); } catch {}
      if (more) await new Promise((ok) => setTimeout(ok, 20));
    }
  }
  // What the app has set with `cx.header`, by origin; "" is the page's own.
  const headers = { __proto__: null };
  function carried(url, own = "") {
    const { origin } = new URL(url, location.href), ours = origin === location.origin;
    // `own` is a line for each header of this request alone.
    const mine = { ...headers[origin], ...(ours && headers[""]), ...Object.fromEntries([...own.matchAll(/^(.+?): (.*)$/gm)].map((m) => m.slice(1))) };
    // A redirect would take them along to another origin, so those fail.
    return Object.keys(mine).length ? { headers: mine, ...(ours ? { mode: "same-origin" } : { redirect: "error" }) } : {};
  }
  // What `v.before_click` has fetched, by address. Each is used once, not after half a minute, and only
  // with the headers it was asked with. A change may make any of it old.
  const ahead = new Map(), SOON = 30000;
  async function get(url, extra, init) {
    const it = ahead.get(url);
    ahead.delete(url);
    const good = it && Date.now() - it.at < SOON && it.asked === JSON.stringify(extra) && await it.res;
    return good || fetch(under(url), { ...init, ...extra });
  }
  async function request(tag, method, url, body, own) {
    if (method !== "GET") ahead.clear();
    stop(tag);
    const mine = new AbortController();
    requests.set(tag, mine);
    let text = "", status = 0, extra;
    for (let tries = 0; ; tries++) {
      let wait = 0;
      try {
        // The headers as they are now, whatever changes while this waits.
        extra ??= carried(url, own);
        const sent = method === "GET" && await followed(url);
        if (requests.get(tag) !== mine) return;
        let res;
        if (sent) [status, text] = sent;
        else {
          const init = { method, signal: mine.signal, ...extra };
          if (body) { init.body = body; init.headers = { "content-type": "application/json", ...init.headers }; }
          res = await (method === "GET" ? get(url, extra, init) : fetch(under(url), init));
          text = await res.text();
          status = res.status;
        }
        if (BUSY.has(status)) wait = Number(res?.headers.get("retry-after")) * 1000 || 1;
      } catch (e) { text = String(e?.message ?? e); status = 0; wait = 1; }
      // Only a GET is safe to repeat. A server that asks for a long wait gets no second try.
      if (requests.get(tag) !== mine) return;
      if (!wait || method !== "GET" || tries === 2 || wait > 10000) break;
      await new Promise((ok) => setTimeout(ok, Math.max(wait, 400 * 2 ** tries * (1 + Math.random() / 2))));
      if (requests.get(tag) !== mine) return;
    }
    requests.delete(tag);
    if (method !== "GET") ahead.clear();
    reply(tag, text, status);
  }
  function stop(tag) {
    const r = requests.get(tag);
    requests.delete(tag);
    r?.abort();
  }
  function stream(tag, url) {
    stop(tag);
    const es = new EventSource(under(url));
    requests.set(tag, { abort: () => es.close(), stream: true });
    es.onmessage = (e) => reply(tag, e.data, 200);
    es.onerror = () => { if (es.readyState === 2) { requests.delete(tag); reply(tag, "", 0); } };
  }

  const later = offline?.({ reply, carried, requests, stop, under, get });
  const soon = (f, ...given) => queueMicrotask(() => f(...given));

  // A WebSocket that is opened again when it is lost. The statuses are those `Cx.socket` reads.
  function connect(tag, url) {
    stop(tag);
    // It would stay open with nobody to close it.
    if (!listeners.has(tag)) return;
    let ws, timer, tries = 0;
    const mine = { stream: true, abort() { clearTimeout(timer); ws?.close(); }, send: (text) => ws?.readyState === 1 && !ws.send(text) };
    const tell = (text, status) => { if (requests.get(tag) === mine) reply(tag, text, status); };
    const lost = () => {
      if (requests.get(tag) !== mine) return;
      // A server that takes the connection only to drop it is not asked again at once.
      if (Date.now() - ws?.$since > 5000) tries = 0;
      timer = setTimeout(dial, Math.min(30000, 500 * 2 ** tries++) * (1 + Math.random() / 2));
      tell("", 0);
    };
    const dial = () => {
      try {
        ws = new WebSocket(new URL(under(url), location.href.replace("http", "ws")));
        ws.onopen = () => { ws.$since = Date.now(); tell("", 101); };
        ws.onmessage = ({ data }) => { if (typeof data === "string") tell(data, 200); };
        ws.onclose = lost;
      } catch { soon(lost); }
    };
    requests.set(tag, mine);
    dial();
  }

  // Storage and the clipboard may be missing, full or not allowed.
  function storage(run) {
    try { return run(localStorage); } catch (e) { console.warn(`Platelix: ${e}`); }
  }
  // `tag` is "saved " and the key.
  function read(tag) {
    const text = storage((all) => all.getItem(tag.slice(6)));
    reply(tag, text ?? "", text == null ? 0 : 200);
  }
  addEventListener("storage", (e) => {
    // Without a key, everything was removed.
    for (const tag of [...listeners.keys()]) if (tag === "saved " + (e.key ?? tag.slice(6))) read(tag);
  });
  async function copy(tag, text) {
    let status = 200;
    try { await navigator.clipboard.writeText(text); } catch { await (status = 0); }
    reply(tag, "", status);
  }

  // An element that a library draws in. Everything here is async, so what goes wrong in the library
  // is reported in the console and stops nothing else.
  async function widget(id, kind, text) {
    const n = nodes[id];
    n.$tagged = true;
    n.$text = text;
    // Once the whole change is on the page, so that the element has a size.
    await 0;
    if (nodes[id] !== n) return;
    n.$widget ??= (async () => {
      if (!widgets[kind]) throw new Error("Platelix: mount was given no widget " + kind);
      return widgets[kind](n, { send(text) { if (nodes[id] === n && n.$hears >= 0) send(id, n.$scope, n.$hears, String(text)); } });
    })();
    const it = await n.$widget;
    if (nodes[id] === n && n.$told !== n.$text) it?.update?.(n.$told = n.$text);
  }

  // Chosen files stay here; the app gets their names and sends them by number.
  const files = new Map();
  let lastFile = 0;
  function choose(input) {
    for (const old of input.$files ?? []) files.delete(old);
    input.$files = [];
    return [...input.files].map((f) => {
      files.set(++lastFile, f);
      input.$files.push(lastFile);
      return [lastFile, f.size, f.type.replace(/\s/g, ""), encodeURIComponent(f.name.toWellFormed())].join("\t");
    }).join("\n");
  }
  function upload(id, tag, url, field) {
    ahead.clear();
    stop(tag);
    const f = files.get(id);
    if (!f) { queueMicrotask(() => reply(tag, "", 0)); return; }
    const form = new FormData(), x = new XMLHttpRequest();
    form.append(field, f, f.name);
    const mine = { abort: () => x.abort() };
    requests.set(tag, mine);
    // fetch() cannot report how far an upload has got.
    x.upload.onprogress = (e) => {
      if (requests.get(tag) === mine && e.lengthComputable && listeners.has(tag + "%")) reply(tag + "%", String(Math.floor((e.loaded / e.total) * 100)), 200);
    };
    x.onloadend = () => {
      if (requests.get(tag) !== mine) return;
      requests.delete(tag);
      reply(tag, x.responseText, x.status);
    };
    x.open("POST", under(url));
    x.send(form);
  }

  const here = () => (location.pathname.slice(BASE.length) || "/") + "\n" + location.search.slice(1);
  // Open the address in the app. If that fails, the app is still on the page before, so go back to
  // its address. `then` is what to do once the page is there.
  let opened, returning, sure = false;
  function routed(then, to = routes) {
    const before = failures;
    for (const r of [...to]) send(r.id, r.scope, r.slot, here());
    if (held) after.push(() => went(before, then)); else went(before, then);
  }
  function went(before, then) {
    if (before === failures) { opened = [nth, step, location.href]; then(); return; }
    if (!opened) return;
    const by = opened[0] - nth;
    [nth, step] = opened;
    if (by) { returning = () => {}; history.go(by); } else history.replaceState(mark(), "", opened[2]);
  }

  // Work that is not saved: `v.unsaved` is a closed dialog, marked while there is some.
  const unsaved = () => !over && root.querySelector("dialog[data-unsaved]");
  function leave(then) {
    const n = unsaved();
    if (!n) return then();
    n.returnValue = "";
    n.onclose = () => { if (n.returnValue) then(); };
    n.showModal();
  }
  addEventListener("beforeunload", (e) => { if (unsaved()) e.preventDefault(); });

  // Every step in the history has a number, and the place it was scrolled to is kept by that
  // number, so Back, Forward and a reload return to it.
  const PLACES = "platelix-places";
  let places = {}, step = 0, nth = 0, aiming = 0; // `nth` counts steps, to know how far Back went
  try { places = JSON.parse(sessionStorage.getItem(PLACES)) ?? {}; } catch {}
  const mark = () => ({ platelix: step, nth });
  const newStep = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
  function keepPlace() {
    if (!routes.size) return;
    places[step] = [scrollX, scrollY];
    for (const old of Object.keys(places).slice(0, -100)) delete places[old];
    try { sessionStorage.setItem(PLACES, JSON.stringify(places)); } catch {}
  }
  function followHistory() {
    if (step) return;
    step = history.state?.platelix ?? newStep();
    nth = history.state?.nth ?? 0;
    history.replaceState({ ...history.state, ...mark() }, "");
    history.scrollRestoration = "manual";
    addEventListener("pagehide", keepPlace);
  }
  // Content may still be loading, so keep trying until the page is long enough, for a few
  // seconds at most, and give way the moment the person scrolls or does anything else.
  function aim(place) {
    const mine = ++aiming, until = performance.now() + 5000;
    let id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch {}
    if (!place && !id) { scrollTo(0, 0); return; }
    const stop = () => { if (aiming === mine) aiming++; };
    const signs = ["wheel", "touchstart", "keydown", "pointerdown"];
    for (const s of signs) addEventListener(s, stop, { once: true, passive: true });
    (function reach() {
      if (aiming !== mine) return done();
      let there;
      if (place) { scrollTo(...place); there = Math.abs(scrollY - place[1]) < 2; }
      else { const n = document.getElementById(id); n?.scrollIntoView(); there = !!n; }
      if (there || performance.now() > until) return done();
      requestAnimationFrame(reach);
    })();
    function done() { for (const s of signs) removeEventListener(s, stop); }
  }

  // After a page change, start reading at the new page's heading, as a page load would. Not if the
  // app has moved the cursor itself, nor if the heading and what was pressed are both still there,
  // as with tabs inside a page.
  const heading = () => root.querySelector("dialog[open] h2") ?? root.querySelector("h1") ?? root;
  let lastPath = location.pathname;
  function turned() {
    const was = document.activeElement, title = heading();
    return () => {
      const now = document.activeElement, next = heading();
      const same = lastPath === location.pathname;
      lastPath = location.pathname;
      if (same || (now !== was && now !== document.body)) return;
      if (next === title && root.contains(was)) return;
      focusOn(next);
    };
  }
  function focusOn(n) {
    if (n.tabIndex < 0) n.tabIndex = -1;
    n.focus({ preventScroll: true });
  }

  let speaker, spoken;
  function say(text) {
    speaker ??= document.body.appendChild(document.createElement("div"));
    if (!speaker.role) {
      speaker.role = "status";
      speaker.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
    }
    // Emptied first, so that the same words twice are said twice.
    speaker.textContent = "";
    setTimeout(() => { speaker.textContent = text; }, 100);
    // Said by then, and otherwise found again by someone reading on to the end of the page.
    clearTimeout(spoken);
    spoken = setTimeout(() => { speaker.textContent = ""; }, 7000);
  }

  // What search engines and link previews read. The server's own is found again and changed.
  function describe(tag, by, key, to, value) {
    const n = [...document.head.children].find((n) => n.getAttribute(by) === key) ?? document.createElement(tag.split(" ")[0]);
    n.setAttribute(by, key);
    for (const x of tag.split(" ").slice(1)) n.setAttribute(...x.split("="));
    if (to) n.setAttribute(to, based(to, value)); else n.textContent = value;
    if (value) document.head.append(n); else n.remove();
  }

  const modals = new Map(); // id -> what had the cursor before it opened
  // Safari does not give the cursor to a button that is pressed, so the last press is kept too.
  let clicked;
  root.addEventListener("click", (e) => { clicked = e.target.closest?.("button, a"); }, true);
  function openModal(id) {
    const n = nodes[id];
    n.$tagged = true;
    modals.set(id, document.activeElement === document.body ? clicked ?? document.body : document.activeElement);
    n.addEventListener("cancel", (e) => e.preventDefault());
    // The browser closes it on a second Escape whatever the app says; the app decides here.
    n.addEventListener("close", () => { if (nodes[id] === n && n.isConnected) n.showModal(); });
    n.showModal();
  }

  function go(address, replace) {
    let to;
    try { to = new URL(under(address), location.href); } catch { console.warn("Platelix: not an address, so ignored"); return; }
    if (!within(to)) { console.warn("Platelix: refused to leave the site from go()"); return; }
    const move = () => {
      const focus = turned(), path = location.pathname;
      if (!replace) keepPlace();
      if (to.href !== location.href) {
        if (!replace) { step = newStep(); nth++; }
        history[replace ? "replaceState" : "pushState"](mark(), "", to);
      }
      queueMicrotask(() => turn(() => routed(() => { if (!replace) aim(); focus(); }), path));
    };
    if (replace || to.pathname === location.pathname) move(); else leave(move);
  }
  addEventListener("popstate", (e) => {
    if (!routes.size) return;
    const to = e.state?.nth ?? nth + 1, by = to - nth, then = returning;
    if (then) { returning = null; then(); return; }
    // The browser has already moved, so go back first and ask then.
    if (!sure && by && location.pathname !== lastPath && unsaved()) {
      returning = () => leave(() => { sure = true; history.go(by); });
      history.go(-by);
      return;
    }
    sure = false;
    keepPlace();
    step = e.state?.platelix ?? newStep();
    nth = to;
    if (!e.state?.platelix) history.replaceState(mark(), "");
    const focus = turned(), place = places[step];
    turn(() => routed(() => { aim(place); focus(); }), lastPath);
  });
  root.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[data-platelix-link]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute("download")) return;
    if (!within(a)) return;
    e.preventDefault();
    go(a.href);
  });

  function deliver(...event) {
    if (over) return;
    // Rarely, so that neither the copying nor the list of events costs much.
    if (weight > 1e6) { saved = new Uint8Array(x.memory.buffer.slice()); since = []; weight = 0; }
    let n;
    try { n = tell(event) && look(); } catch (e) {
      if (missing) { held = true; again?.(); waits(); return; }
      recover(e);
      // For `v.on_crash`. Status 1 marks it, so that its own failure is not reported to itself.
      if (event[3] !== 1) reply("!", "", 1);
      return;
    }
    since.push(event);
    weight += event[2].length + 5000;
    if (n) around(() => apply(new DataView(x.memory.buffer, out, n)));
  }

  // What only some apps need is in a file of its own, loaded when one first uses it.
  let extra;
  const load = async () => {
    const file = new URL("platelix-browser.js", import.meta.url);
    try { return (await import(file)).open({ at: (id) => nodes[id], root, send, reply, choose, refused, under, based, carried, ahead, SOON, whole: () => { again?.(); return coming; } }); } catch (e) {
      extra = undefined;
      // From before a newer release, whose files have other names.
      if (!/javascript/.test((await fetch(file, { cache: "no-store" })).headers.get("content-type")) && confirm(stopped)) location.reload();
      throw e;
    }
  };
  const more = async (run) => run(await (extra ??= load()));

  let names = [""];
  let stack = [root];
  let view, bytes, at = 0;
  const u32 = () => { const v = view.getUint32(at, true); at += 4; return v; };
  function str() {
    const n = u32(), from = at;
    at += n;
    if (n < 24) {
      // Short plain text is quicker to build by hand than through TextDecoder.
      let s = "";
      for (let i = from; i < at; i++) {
        if (bytes[i] > 127) return decoder.decode(bytes.subarray(from, at));
        s += String.fromCharCode(bytes[i]);
      }
      return s;
    }
    return decoder.decode(bytes.subarray(from, at));
  }
  const name = () => { const n = u32(); return n ? names[n] : str(); };

  function setAttr(node, key, value) {
    // A long list's sizes. Set from here, as a strict content policy forbids `style` attributes.
    if (key === "data-space") {
      const [before, after] = value.split(" ");
      node.style.setProperty("--before", before + "px");
      node.style.setProperty("--after", after + "px");
    }
    if (key === "data-leave") node.$leaves = true;
    if (key === "data-slide") slide(node);
    if (key === "data-lang") [document.documentElement.lang, document.documentElement.dir] = value.split(" ");
    if (key === "data-top") node.style.top = value + "px";
    if (key === "data-go" && value) queueMicrotask(() => node.querySelector(`:scope > [data-key="${value.split(" ")[0]}"]`)?.scrollIntoView({ block: "center" }));
    const k = key.toLowerCase();
    value = based(k, value);
    if (spot && node.getAttribute(key) === value) return;
    if (key.startsWith("--")) return node.style.setProperty(key, value);
    if (key === "class" && node.namespaceURI === HTML) { node.className = value; return; }
    if (refused(node.localName, k, value)) {
      node.removeAttribute(key);
      console.warn(`Platelix: refused unsafe attribute ${key}`);
    } else node.setAttribute(key, value);
    if (k === "aria-activedescendant") queueMicrotask(() => document.getElementById(value)?.scrollIntoView({ block: "nearest" }));
  }

  // Events that bubble share one listener on the root; the element only holds its slot number.
  function fire(e) {
    const key = "$" + e.type;
    for (let n = e.target; n && n !== root.parentNode; n = n.parentNode) {
      if (n[key] === undefined) continue;
      dispatch(e, n, n[key]);
      if (e.cancelBubble) return;
    }
  }
  function dispatch(e, n, slot) {
    // Keys that are still composing a letter are not for the app yet.
    if (e.isComposing && e.type.startsWith("key")) return;
    // Something inside keeps this event to itself: `v.stop_propagation`.
    if (e.$kept && e.$kept !== n && n.contains(e.$kept)) return;
    // `data-keys` lists the keys that do something here in place of what the browser does.
    if (e.type === "submit" || (e.type === "keydown" && n.dataset.keys?.split(" ").includes(e.key))) e.preventDefault();
    const text = e.type.startsWith("key") ? e.key
      : e.type === "focusout" && !("value" in n) ? (n.contains(e.relatedTarget) ? "inside" : "")
      : n.type === "file" && e.type === "change" ? choose(n)
      : n.type === "checkbox" ? String(n.checked) : String(n.value ?? (e.type === "input" ? e.target.value : e.target.closest?.("[data-value]")?.dataset.value) ?? "");
    send(n.$id, n.$scope, slot, text);
  }
  // Tell a long list what part of it can be seen, how tall its rows turned out, and which of them
  // has the cursor. At most once a frame, and before that frame is painted.
  function watch(node, id, scope, slot) {
    let due = 0, told = "", area;
    const top = (n) => n.getBoundingClientRect().top;
    const where = () => {
      area = node.parentElement;
      while (area && !/auto|scroll/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
      area ??= document.scrollingElement;
      return area === document.scrollingElement ? 0 : top(area);
    };
    // Rows above may have been guessed too tall or too short, or be new. What is being read stays
    // put, unless that is the very top.
    const hold = () => {
      if (!node.isConnected) return;
      const from = where();
      const mark = area.scrollTop > 0 && [...node.children].find((n) => !n.dataset.top && n.getBoundingClientRect().bottom > from);
      if (!mark) return;
      const was = top(mark);
      return () => { if (mark.isConnected && !mark.dataset.top && Math.abs(top(mark) - was) >= 1) area.scrollTop += top(mark) - was; };
    };
    lists.add(hold);
    const look = () => {
      due = 0;
      if (nodes[id] !== node) { removeEventListener("scroll", soon, true); sizes.disconnect(); lists.delete(hold); return; }
      const from = where(), page = area === document.scrollingElement;
      let text = `${Math.max(0, Math.round(from - top(node)))} ${page ? innerHeight : area.clientHeight} ${document.activeElement.closest("[data-key]")?.dataset.key ?? 0}`;
      for (const row of node.children) {
        const tall = Math.round(row.getBoundingClientRect().height * 16);
        if (tall !== row.$tall) { row.$tall = tall; text += `\n${row.dataset.key} ${tall}`; }
      }
      if (text === told) return;
      told = text;
      send(id, scope, slot, text);
    };
    const soon = () => { due ||= requestAnimationFrame(look); };
    const sizes = new ResizeObserver(soon);
    sizes.observe(node);
    addEventListener("scroll", soon, { capture: true, passive: true });
  }
  function listen(node, id, scope, slot, type) {
    node.$id = id;
    node.$scope = scope;
    if (type === "widget") { node.$hears = slot; return; }
    if (type[0] === "+") return void more((m) => m.listen(node, id, scope, slot, type));
    if (type === "viewport") { watch(node, id, scope, slot); return; }
    if (BUBBLES.has(type)) {
      // A second handler for the same event on one element gets a listener of its own.
      if (node["$" + type] === undefined) {
        node["$" + type] = slot;
        if (!shared.has(type)) { shared.add(type); root.addEventListener(type, fire); }
        return;
      }
    }
    node.addEventListener(type, (e) => dispatch(e, node, slot));
  }

  // Taking over server HTML: `spot` holds, for each open element, the next node not yet matched.
  // The first frame builds the page in document order, so walking both together needs no markers.
  let spot = null, edited = [];
  const DIFFERS = Symbol();
  function take(type) {
    let n = spot[spot.length - 1];
    // Whitespace around the app in the page's own source is not part of it.
    if (spot.length === 1) while (n?.nodeType === 3 && !n.data.trim()) { const gap = n; n = n.nextSibling; gap.remove(); }
    if (n?.nodeType !== type) throw DIFFERS;
    spot[spot.length - 1] = n.nextSibling;
    return n;
  }
  function open(tag, top) {
    if (spot) {
      const n = take(1);
      if (n.localName !== tag.toLowerCase() && n.localName !== tag) throw DIFFERS;
      spot.push(n.firstChild);
      return n;
    }
    const within = top.$parent ?? top;
    const svg = tag === "svg" || (within.namespaceURI === SVG && within.localName !== "foreignObject");
    return svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  }
  function close(top) {
    if (!spot) { stack[stack.length - 1].appendChild(top); return; }
    // A textarea's value is written as its contents on the server.
    if (spot.pop() && top.localName !== "textarea") throw DIFFERS;
  }
  function text(top, s) {
    if (!spot || !s) return put(top, document.createTextNode(s));
    const n = take(3);
    if (!n.data.startsWith(s)) throw DIFFERS;
    // The parser joins neighbouring texts into one node.
    if (n.data.length > s.length) spot[spot.length - 1] = n.splitText(s.length);
    return n;
  }
  function put(top, n) {
    if (spot) top.insertBefore(n, spot[spot.length - 1]); else top.appendChild(n);
    return n;
  }
  function first() {
    const built = far?.first ?? new Uint8Array(x.memory.buffer, out, size);
    const frame = () => apply(new DataView(built.buffer, built.byteOffset, built.length));
    if (![...root.childNodes].some((c) => c.nodeType === 1 || (c.nodeType === 3 && c.data.trim()))) {
      root.replaceChildren();
      frame();
      return false;
    }
    spot = [root.firstChild];
    try {
      frame();
      spot = null;
      return true;
    } catch (e) {
      if (e !== DIFFERS) throw e;
      console.warn("Platelix: the page's HTML differs from the app's first page, so it was built again.");
    }
    spot = null;
    edited = [];
    names = [""];
    nodes = [undefined, root];
    stack = [root];
    routes.clear();
    listeners.clear();
    root.replaceChildren();
    frame();
    return false;
  }

  function apply(v) {
    view = v;
    bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    at = 0;
    const end = v.byteLength;
    const late = [], opening = [];
    while (at < end) {
      const op = bytes[at++];
      const top = stack[stack.length - 1];
      switch (op) {
        case 1: { const n = open(name(), top); stack.push(n); break; }
        case 2: stack.pop(); close(top); break;
        case 3: text(top, str()); break;
        case 4: { const k = name(); setAttr(top, k, name()); break; }
        case 5: nodes[u32()] = top; break;
        case 6: { const id = u32(); nodes[id] = text(top, str()); break; }
        case 7: { const id = u32(); nodes[id] = put(top, document.createComment("")); break; }
        case 8: {
          const group = document.createDocumentFragment();
          group.$parent = nodes[u32()].parentNode;
          stack.push(group);
          break;
        }
        case 9: { const ref = nodes[u32()]; stack.pop(); ref.parentNode.insertBefore(top, ref); break; }
        case 10: {
          const ref = nodes[u32()], n = nodes[u32()], into = ref.parentNode;
          // moveBefore keeps the cursor, scrolling and animations of what it moves.
          if (into.moveBefore && n.isConnected) into.moveBefore(n, ref);
          else {
            const had = n.contains(document.activeElement) && document.activeElement;
            into.insertBefore(n, ref);
            if (had && document.activeElement !== had) had.focus({ preventScroll: true });
          }
          break;
        }
        case 11: remove(nodes[u32()]); break;
        case 12: { const id = u32(); if (nodes[id].$tagged) forget(id); nodes[id] = undefined; break; }
        case 13: { const n = nodes[u32()]; n.data = str(); break; }
        case 14: { const n = nodes[u32()], k = name(); setAttr(n, k, str()); break; }
        case 32: { const n = nodes[u32()]; n.removeAttribute(name()); break; }
        case 15: {
          const n = nodes[u32()], s = str();
          if (far?.ahead(n)) break;
          // Typed into before the app was ready: keep it, and tell the app afterwards.
          if (spot && "defaultValue" in n && n.value !== n.defaultValue) { edited.push([n, "input"]); break; }
          // A select has no options to choose from until its children are in.
          if (n.localName === "select") late.push([n, s]); else if (n.value !== s) n.value = s;
          break;
        }
        case 16: {
          const n = nodes[u32()], k = name(), on = bytes[at++] === 1;
          if (k === "checked" && far?.ahead(n)) break;
          if (spot && k === "checked" && n.checked !== n.defaultChecked) edited.push([n, "change"]); else n[k] = on;
          break;
        }
        case 17: { const id = u32(), scope = u32(), slot = u32(); listen(nodes[id], id, scope, slot, name()); break; }
        case 18: {
          const r = { id: u32(), scope: u32(), slot: u32() };
          const node = nodes[r.id];
          node.$tagged = true;
          routes.add(r);
          const first = !step;
          followHistory();
          queueMicrotask(() => {
            if (nodes[r.id] !== node) return;
            routed(() => { if (first && (places[step] || location.hash)) aim(places[step]); }, [r]);
          });
          break;
        }
        case 19: {
          const l = { id: u32(), scope: u32(), slot: u32() };
          nodes[l.id].$tagged = true;
          listeners.set(str(), l);
          break;
        }
        case 20: request(str(), str(), str(), str()); break;
        case 21: go(str()); break;
        case 26: go(str(), true); break;
        case 30: say(str()); break;
        case 31: opening.push(u32()); break;
        case 27: stream(str(), str()); break;
        case 28: { const tag = str(); clearTimeout(timers.get(tag)); timers.delete(tag); stop(tag); break; }
        case 29: upload(u32(), str(), str(), str()); break;
        case 25: document.title = str(); break;
        case 50: describe(str(), str(), str(), str(), str()); break;
        case 22: {
          const ms = u32(), tag = str();
          clearTimeout(timers.get(tag));
          timers.set(tag, setTimeout(() => { timers.delete(tag); reply(tag, "", 0); }, ms));
          break;
        }
        case 24: {
          const id = str();
          const n = id ? document.getElementById(id) : root.querySelector('[aria-invalid="true"]');
          if (n && root.contains(n)) {
            // A long list puts back what moves while the page changes, so scroll after that.
            n.focus({ preventScroll: lists.size > 0 });
            if (lists.size) queueMicrotask(() => n.scrollIntoView({ block: "nearest" }));
            if ("all" in n.dataset) n.select();
          }
          break;
        }
        case 40: widget(u32(), name(), str()); break;
        case 41: { const h = headers[str()] ??= {}, k = str(); if (!(h[k] = str())) delete h[k]; break; }
        case 42: soon(read, "saved " + str()); break;
        case 43: { const k = str(), s = str(); storage((all) => s ? all.setItem(k, s.slice(1)) : all.removeItem(k)); break; }
        case 44: copy(str(), str()); break;
        case 45: connect(str(), str()); break;
        case 47: request(str(), str(), str(), str(), str()); break;
        case 46: {
          const tag = str(), s = str();
          if (!requests.get(tag)?.send?.(s)) soon(reply, tag, s, 503);
          break;
        }
        case 100: { const all = [1, 2, 3, 4, 5].map(() => str()); more((m) => m.run(...all)); break; }
        case 101: {
          const n = nodes[u32()], s = str();
          // The server has printed it.
          if (spot?.at(-1)) spot[spot.length - 1] = null; else more((m) => m.html(n, s));
          break;
        }
        case 60: case 61: case 62: case 63: case 64: {
          if (!later) throw new Error("Platelix: mount needs the option offline, from offline.js");
          if (op === 61) ahead.clear();
          later[op - 60](...Array.from({ length: [0, 5, 2, 1, 0][op - 60] }, str));
          break;
        }
        case 23: names.push(str()); break;
        default: throw new Error(`Platelix: unknown opcode ${op}. Do platelix.js and the app come from the same version?`);
      }
    }
    for (const [n, s] of late) n.value = s;
    for (const id of opening) if (nodes[id]) openModal(id);
  }

  function forget(id) {
    // Even if it is still loading.
    nodes[id].$widget?.then((it) => it?.destroy?.(), () => {});
    const back = modals.get(id);
    if (modals.delete(id)) queueMicrotask(() => {
      if (document.activeElement === document.body) focusOn(back?.isConnected && back !== document.body ? back : heading());
    });
    for (const r of routes) if (r.id === id) routes.delete(r);
    for (const [tag, l] of listeners) if (l.id === id) {
      listeners.delete(tag);
      if (requests.get(tag)?.stream) stop(tag);
    }
  }

  busy = true;
  const tookOver = first();
  busy = false;
  for (const [n, type] of edited) n.dispatchEvent(new Event(type, { bubbles: true }));
  // After the app has heard which page it is on.
  soon(() => { for (const n of pressed.splice(0)) if (root.contains(n)) n.click(); });
  return { tookOver, liveNodes: () => nodes.filter(Boolean).length - 1 };
}
