// The browser half of Platelets: applies frames from Blood to the page and sends events back.
// The opcodes match pkg/platelets/view.blood; change both together.
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href"]);
const unsafeUrl = (s) => /^(javascript|vbscript|data:text\/html)/i.test(s.replace(/[\u0000-\u0020]/g, ""));

/** Load a Platelets app and mount it inside `root`. */
export async function mount(root, source) {
  const bytes = source instanceof Uint8Array ? source : await (await fetch(source)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports;
  x.__wasm_call_ctors?.();

  const nodes = new Map([[0, root]]);
  const listeners = new Map(); // tag -> { id, scope, slot }
  const requests = new Map();  // tag -> AbortController
  const timers = new Map();
  const routes = new Set();
  const queue = [];
  let out = 0, cap = 0, busy = false;

  const alloc = (n) => {
    const p = x.blood_alloc(n, 16) >>> 0;
    if (!p) throw new Error("Platelets: out of memory");
    return p;
  };

  const handle = x.platelets_open();
  if (!handle) throw new Error("Platelets: the app failed to start");

  function draw() {
    let n = x.platelets_frame(handle, out, cap) >>> 0;
    if (n > cap) {
      if (cap) x.blood_free(out, cap);
      cap = Math.max(n, 4096);
      out = alloc(cap);
      n = x.platelets_frame(handle, out, cap) >>> 0;
    }
    if (n) apply(new DataView(x.memory.buffer, out, n));
  }

  // Changing the page can itself fire events (removing a focused field blurs it), so
  // events wait their turn and are dropped if their element has gone by then.
  function send(id, scope, slot, text, status = 0) {
    queue.push([id, nodes.get(id), scope, slot, text, status]);
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const [i, node, ...rest] = queue.shift();
        if (node && nodes.get(i) === node) deliver(...rest);
      }
    } finally { busy = false; }
  }

  function reply(tag, text, status) {
    const l = listeners.get(tag);
    if (l) send(l.id, l.scope, l.slot, text, status);
  }

  async function request(tag, method, url, body) {
    requests.get(tag)?.abort();
    const mine = new AbortController();
    requests.set(tag, mine);
    let text = "", status = 0;
    try {
      const init = { method, signal: mine.signal };
      if (body) { init.body = body; init.headers = { "content-type": "application/json" }; }
      const res = await fetch(url, init);
      text = await res.text();
      status = res.status;
    } catch (e) { text = String(e?.message ?? e); }
    if (requests.get(tag) !== mine) return;
    requests.delete(tag);
    reply(tag, text, status);
  }

  const routed = () => { for (const r of [...routes]) send(r.id, r.scope, r.slot, location.pathname); };
  function go(path) {
    const to = new URL(path, location.href);
    if (to.origin !== location.origin) { console.warn("Platelets: refused to leave the site from go()"); return; }
    if (to.href !== location.href) history.pushState(null, "", to);
    queueMicrotask(routed);
  }
  addEventListener("popstate", routed);
  root.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[data-platelets-link]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    if (a.origin !== location.origin) return;
    e.preventDefault();
    go(a.href);
    scrollTo(0, 0);
  });

  function deliver(scope, slot, text, status) {
    const raw = encoder.encode(text);
    const p = alloc(raw.length || 1);
    try {
      new Uint8Array(x.memory.buffer, p, raw.length).set(raw);
      const n = x.platelets_event(handle, scope, slot, status, p, raw.length);
      if (n) draw();
    } finally {
      x.blood_free(p, raw.length || 1);
    }
  }

  function apply(view) {
    let at = 0;
    const u32 = () => { const v = view.getUint32(at, true); at += 4; return v; };
    const str = () => {
      const n = u32();
      const s = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + at, n));
      at += n;
      return s;
    };
    while (at < view.byteLength) {
      const op = view.getUint8(at++);
      const id = u32();
      const node = nodes.get(id);
      switch (op) {
        case 1: nodes.set(id, document.createElement(str())); break;
        case 2: nodes.set(id, document.createTextNode(str())); break;
        case 3: nodes.set(id, document.createComment("")); break;
        case 4: node.appendChild(nodes.get(u32())); break;
        case 5: node.parentNode.insertBefore(nodes.get(u32()), node); break;
        case 6: node.data = str(); break;
        case 7: {
          const name = str(), value = str();
          if (/^on/i.test(name) || name.toLowerCase() === "srcdoc" ||
              (URL_ATTRS.has(name.toLowerCase()) && unsafeUrl(value))) {
            node.removeAttribute(name);
            console.warn(`Platelets: refused unsafe attribute ${name}`);
          } else node.setAttribute(name, value);
          break;
        }
        case 8: forget(node); node.remove(); break;
        case 9: {
          const scope = u32(), slot = u32(), event = str();
          node.addEventListener(event, (e) => {
            if (event === "submit") e.preventDefault();
            const t = e.currentTarget;
            const text = event.startsWith("key") ? e.key
              : t.type === "checkbox" ? String(t.checked) : String(t.value ?? "");
            send(id, scope, slot, text);
          });
          break;
        }
        case 10: { const s = str(); if (node.value !== s) node.value = s; break; }
        case 11: { const name = str(); node[name] = str() === "1"; break; }
        case 12: {
          const r = { id, scope: u32(), slot: u32() };
          routes.add(r);
          queueMicrotask(() => send(r.id, r.scope, r.slot, location.pathname));
          break;
        }
        case 13: { const l = { id, scope: u32(), slot: u32() }; listeners.set(str(), l); break; }
        case 14: request(str(), str(), str(), str()); break;
        case 15: go(str()); break;
        case 16: {
          const tag = str();
          clearTimeout(timers.get(tag));
          timers.set(tag, setTimeout(() => { timers.delete(tag); reply(tag, "", 0); }, id));
          break;
        }
        default: throw new Error(`Platelets: unknown opcode ${op}`);
      }
      if (op <= 3) nodes.get(id).plateletsId = id;
    }
  }

  function forget(node) {
    const id = node.plateletsId;
    nodes.delete(id);
    for (const r of routes) if (r.id === id) routes.delete(r);
    for (const [tag, l] of listeners) if (l.id === id) listeners.delete(tag);
    for (const child of node.childNodes) forget(child);
  }

  busy = true;
  draw();
  busy = false;
  return { nodeCount: () => nodes.size - 1 };
}
