// Platelix on a server: `live` runs an app here for each visitor and sends the browser only what
// changes, and `worker` answers requests with a handler written in Blood, on Cloudflare Workers and
// wherever else there are `Request` and `Response`, such as Node. It has no dependencies.
//
// What goes to `platelix-live.js`, with numbers as little-endian u32: a length, one byte for the
// kind, the number of the frame, the number of the last event done, and the contents. Kind 1 has the
// visitor's id and the size of the largest event, 2 a frame of `ops.blood`, 3 means that the page
// must be loaded again, and 4 is only there for its numbers.

// `platelix build` and `platelix dev` put here the folder that the site is in, such as "/shop", and
// the names that files of the page have in dist/.
const BASE = "";
const NAMES = {};

/**
 * HTML for a page in the folder `base`, whose files have the names in `names`, both as they are in
 * an address: every address that starts with "/" begins at that folder. `here` is the page's own.
 * `script(text, attributes)` and `style(text)` do the same for what is inside those.
 */
export function settled(html, base, names, { here = "/", script = (text) => text, style = (text) => text } = {}) {
  const attr = (all, k) => new RegExp(`\\s${k}\\s*=\\s*["']?([^"'\\s>]*)`, "i").exec(all)?.[1].toLowerCase();
  const to = (url) => {
    const inside = /^\/(?![/\\])/.test(url);
    if (!inside && /^(?:[a-z][\w+.-]*:|[/\\?#]|$)/i.test(url)) return url;
    const [, path, rest] = /^([^?#]*)([^]*)$/.exec(url);
    let name;
    try { name = names[new URL(path, `http://x${here}`).pathname]; } catch {}
    // What it already says after the name stays, in place of a version.
    if (name) return base + (rest[0] === "?" ? name.split("?")[0] : name) + rest;
    return inside ? base + url : url;
  };
  const tag = (t) => {
    const kind = /^<([^\s/>]*)/.exec(t)[1].toLowerCase();
    return t.replace(/(\s)([^\s=>"'/]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/g, (all, gap, k, is, v) => {
      const key = k.toLowerCase(), q = /^["']/.test(v) ? v[0] : "", value = q ? v.slice(1, -1) : v;
      if (key === "srcset" || key === "imagesrcset") return gap + k + is + q + value.split(/,\s+/).map((x) => to(x.trim())).join(", ") + q;
      if (!/^(href|src|action|formaction|poster|ping|xlink:href)$/.test(key) && !(key === "data" && kind === "object")) return all;
      return gap + k + is + q + to(value) + q;
    });
  };
  return html.replace(/<!--[^]*?-->|(<(script|style|textarea|title)(?=[\s>])(?:"[^"]*"|'[^']*'|[^"'>])*>)([^]*?)(<\/\2\s*>)|<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (all, open, kind, text, end) => {
    if (!open) return all[1] === "!" ? all : tag(all);
    const is = kind.toLowerCase(), type = attr(open, "type") ?? "";
    return tag(open) + (is === "style" ? style(text) : is === "script" && /^(|module|text\/javascript|importmap)$/.test(type) ? script(text) : text) + end;
  });
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const strings = (...all) => {
  const raw = all.map((s) => (typeof s === "string" ? encoder.encode(s) : s)), out = new Uint8Array(raw.reduce((n, r) => n + 4 + r.length, 0));
  const v = new DataView(out.buffer);
  let at = 0;
  for (const r of raw) { v.setUint32(at, r.length, true); out.set(r, at + 4); at += 4 + r.length; }
  return out;
};
const join = (...all) => { const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0)); let at = 0; for (const a of all) { out.set(a, at); at += a.length; } return out; };
const number = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
function reader(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let at = 0;
  const raw = () => { const n = v.getUint32(at, true); at += 4; if (at + n > bytes.length) throw new RangeError("too short"); return bytes.subarray(at, at += n); };
  return { u32: () => { at += 4; return v.getUint32(at - 4, true); }, u8: () => bytes[at++], raw, str: () => new TextDecoder().decode(raw()), rest: () => bytes.slice(at), more: () => at < bytes.length };
}

/** An instance of the app's WebAssembly, and how to give it bytes. */
function open(module) {
  const x = new WebAssembly.Instance(module, {}).exports;
  x.__wasm_call_ctors?.();
  const give = (raw, call) => {
    const size = raw.length || 1, p = x.blood_alloc(size, 16) >>> 0;
    if (!p) throw new Error("out of memory");
    new Uint8Array(x.memory.buffer, p, size).set(raw);
    const got = call(p, raw.length);
    x.blood_free(p, size);
    return got;
  };
  const said = (handle, n) => {
    const p = x.blood_alloc(n || 1, 16) >>> 0;
    if (!p) throw new Error("out of memory");
    x.platelix_said(handle, p, n);
    const out = new Uint8Array(x.memory.buffer, p, n).slice();
    x.blood_free(p, n || 1);
    return out;
  };
  return { x, give, said };
}

/** The body, or nothing if it is longer than `most` bytes. It does not read on after that. */
async function body(request, most) {
  if (!request.body) return new Uint8Array(0);
  const parts = [];
  let size = 0;
  for (const from = request.body.getReader(); ;) {
    const { value, done } = await from.read();
    if (done) return join(...parts);
    if ((size += value.length) > most) { from.cancel().catch(() => {}); return; }
    parts.push(value);
  }
}

/** Is this from a page of the same site? A browser says so, and no page can change that. */
function sameSite(request, origin) {
  const by = request.headers.get("sec-fetch-site"), from = request.headers.get("origin");
  if (by && by !== "same-origin") return false;
  if (from) { try { return from === (origin ?? `${new URL(from).protocol}//${request.headers.get("host") ?? new URL(request.url).host}`); } catch { return false; } }
  return by === "same-origin";
}

const LIMITS = {
  /** Visitors at once. Each has memory of its own, a few megabytes. */
  sessions: 500,
  /** Bytes of one event, such as the text of a field. */
  event: 64_000,
  /** Events in a second, on average and all at once. */
  rate: 40, burst: 200,
  /** Milliseconds that a visitor's state is kept without a connection. */
  away: 60_000,
  /** Milliseconds without any event after which an open page is let go. */
  idle: 30 * 60_000,
  /** Bytes sent that the browser has not yet said it has. */
  backlog: 4_000_000,
  /** Bytes of WebAssembly memory for one visitor. */
  memory: 64_000_000,
};

/**
 * Run the app in `module`, a compiled `WebAssembly.Module`, once for each visitor.
 *
 * - `data(request, address)`: the text that `init` reads with `cx.start().data`, for this visitor.
 *   The request has the visitor's cookies.
 * - `answer(asked, visitor)`: called for each request that the app makes to this site. `asked` is
 *   `{ method, url, body, headers }`, and the answer `{ status, body }` or a text. Without it, the visitor's
 *   browser makes these requests.
 * - `who(request)`: a text that says who is asking, from a cookie for example. What opened a page is
 *   refused when it is different later. It is `visitor.who`.
 * - `at`: the path to listen at, "/live". `origin`: the site's own, such as "https://example.com",
 *   if the `Host` header is not the name that people see.
 * - `limits`: see `LIMITS`.
 */
export function live(module, { data = () => "", answer, who = () => "", at = "/live", origin, limits = {}, log = console.error } = {}) {
  const most = { ...LIMITS, ...limits }, all = new Map();
  const start = (address, text) => JSON.stringify({ address, data: text, problem: "", form: [] });

  function begin(text) {
    const it = open(module), handle = it.give(encoder.encode(text), (p, n) => it.x.platelix_live(p, n, answer ? 1 : 0));
    if (!handle) throw new Error("the app did not start");
    const call = (kind, ...rest) => {
      const r = reader(it.said(handle, it.give(join(encoder.encode(kind), ...rest), (p, n) => it.x.platelix_call(handle, p, n))));
      const ok = r.u8() === 1, asked = Array.from({ length: r.u32() }, () => ({ tag: r.str(), method: r.str(), url: r.str(), body: r.str(), headers: Object.fromEntries([...r.str().matchAll(/^(.+?): (.*)$/gm)].map((m) => m.slice(1))) }));
      return { ok, asked, rest: r };
    };
    return { call, size: () => it.x.memory.buffer.byteLength };
  }

  /** The first page as HTML: `{ html, head, attrs }`. The page has to load `platelix-live.js`. */
  async function page(request) {
    const { pathname, search } = new URL(request.url), address = pathname + search;
    const { rest } = begin(start(address, await data(request, address))).call("p");
    return { html: rest.str(), head: rest.str(), attrs: rest.str() };
  }

  function end(v, why) {
    if (!all.delete(v.id)) return;
    if (why) write(v, 3, encoder.encode(why));
    hangUp(v);
    v.app = undefined;
  }
  function hangUp(v) {
    const to = v.to;
    v.to = undefined;
    v.left = Date.now();
    try { to?.close(); } catch {}
  }
  function write(v, kind, contents, seq = v.seq) {
    if (!v.to) return;
    try { v.to.enqueue(join(number(contents.length), new Uint8Array([kind]), number(seq), number(v.got), contents)); } catch { hangUp(v); }
  }

  // Do one thing with a visitor's app, send what changes, and have its requests answered.
  function act(v, ...what) {
    if (!v.app) return;
    let done;
    try {
      done = v.app.call(...what);
      if (v.app.size() > most.memory) throw new Error("it uses too much memory");
    } catch (e) {
      // Its memory is half changed, and nothing may run on it again. No one else shares it.
      log(`Platelix: a visitor's app has stopped: ${e.message}`);
      end(v, "failed");
      return;
    }
    const frame = done.rest.rest();
    if (frame.length) {
      v.sent.push({ seq: ++v.seq, frame });
      v.size += frame.length;
      if (v.size > most.backlog) return end(v, "behind");
      write(v, 2, frame);
    }
    for (const asked of done.asked) reply(v, asked);
    return frame.length > 0;
  }
  async function reply(v, { tag, method, url, body, headers }) {
    // As in a browser, a newer request with the same tag takes the place of the older one.
    const turn = {};
    v.turns.set(tag, turn);
    let status = 500, text = "";
    try {
      const got = await answer({ method, url, body, headers }, { id: v.id, who: v.who });
      [status, text] = typeof got === "string" ? [200, got] : [got.status ?? 200, String(got.body ?? "")];
    } catch (e) { log(`Platelix: ${method} ${url} failed: ${e.message}`); }
    if (v.turns.get(tag) !== turn) return;
    v.turns.delete(tag);
    act(v, "a", number(status), strings(tag, text));
  }

  function stream(v) {
    let mine;
    const out = new ReadableStream({
      start(to) { mine = v.to = to; },
      cancel() { if (v.to === mine) { v.to = undefined; v.left = Date.now(); } },
    });
    return new Response(out, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store, no-transform", "x-accel-buffering": "no", "x-content-type-options": "nosniff" } });
  }

  const no = (status, text) => new Response(text, { status, headers: { "cache-control": "no-store" } });
  /** Answer a request below `at`. For any other it gives nothing. */
  async function handle(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== at && !pathname.startsWith(at + "/")) return;
    if (request.method !== "POST" || request.headers.get("content-type") !== "application/x-platelix") return no(405, "Only for platelix-live.js.");
    if (!sameSite(request, origin)) return no(403, "Not from a page of this site.");
    const raw = await body(request, pathname === at + "/send" ? most.event + 200 : 4000);
    if (!raw) return no(413, "Too much at once.");
    sweep();
    try {
      if (pathname === at + "/open") {
        const address = decoder.decode(raw);
        if (!/^\/(?![/\\])/.test(address)) return no(400, "Not an address of this site.");
        if (all.size >= most.sessions) {
          // One that nobody is connected to makes room.
          const left = [...all.values()].filter((v) => !v.to).sort((a, b) => a.left - b.left)[0];
          if (!left) return no(503, "Too many visitors.");
          end(left);
        }
        const v = { id: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join(""), who: String(await who(request)), seq: 0, got: 0, sent: [], size: 0, turns: new Map(), heard: Date.now(), left: Date.now(), room: most.burst, filled: Date.now() };
        const app = begin(start(address, await data(request, address)));
        // Others may have come while this one waited.
        if (all.size >= most.sessions) return no(503, "Too many visitors.");
        v.app = app;
        all.set(v.id, v);
        const res = stream(v);
        write(v, 1, encoder.encode(`${v.id} ${most.event}`));
        act(v, "0");
        return res;
      }
      if (pathname === at + "/again") {
        const [id, has] = decoder.decode(raw).split(" "), v = all.get(id), seq = Number(has);
        if (!v || v.who !== String(await who(request)) || !Number.isInteger(seq) || seq < 0 || seq > v.seq || (v.sent[0]?.seq ?? v.seq + 1) > seq + 1) return no(410, "This page is no longer here.");
        hangUp(v);
        const res = stream(v);
        write(v, 4, new Uint8Array(0));
        for (const s of v.sent) if (s.seq > seq) write(v, 2, s.frame, s.seq);
        return res;
      }
      if (pathname === at + "/send") {
        const v = all.get(decoder.decode(raw.subarray(0, 64)));
        if (!v || v.who !== String(await who(request))) return no(410, "This page is no longer here.");
        const r = reader(raw.subarray(64)), has = r.u32();
        let n = r.u32();
        const events = [];
        while (r.more()) {
          const e = { scope: r.u32(), slot: r.u32(), status: r.u32(), text: r.raw() };
          decoder.decode(e.text);
          if (e.text.length > most.event) return no(413, "Too much at once.");
          events.push(e);
        }
        if (has > v.seq) return no(400, "Not what was sent.");
        while (v.sent.length && v.sent[0].seq <= has) v.size -= v.sent.shift().frame.length;
        const now = Date.now();
        v.room = Math.min(most.burst, v.room + (now - v.filled) * most.rate / 1000);
        v.filled = now;
        const fresh = events.filter((_, i) => n + i > v.got).length;
        // There is a gap, so what is missing will not come any more.
        if (fresh && n > v.got + 1) { end(v, "gap"); return no(410, "Events are missing."); }
        if (fresh > v.room) return no(429, "Too many events.");
        v.room -= fresh;
        if (fresh) v.heard = now;
        let quiet = false;
        for (const e of events) {
          // An event that is sent twice, because its answer was lost, is done once.
          if (n++ <= v.got) continue;
          v.got = n - 1;
          quiet = !act(v, "e", number(e.scope), number(e.slot), number(e.status), strings(e.text));
          if (!v.app) return no(410, "This page is no longer here.");
        }
        if (quiet) write(v, 4, new Uint8Array(0));
        return new Response(null, { status: 204 });
      }
    } catch (e) {
      if (e instanceof RangeError || e instanceof TypeError) return no(400, "Not understood.");
      log(`Platelix: ${e.message}`);
      return no(500, "The app did not start.");
    }
    return no(404, "Not found.");
  }

  function sweep() {
    const now = Date.now();
    for (const v of all.values()) {
      if (!v.to && now - v.left > most.away) end(v);
      else if (now - v.heard > most.idle) end(v, "idle");
    }
  }
  const beat = setInterval(() => { sweep(); for (const v of all.values()) write(v, 4, new Uint8Array(0)); }, 20_000);
  beat.unref?.();

  return {
    handle, page,
    /** Tell every open page something, or those for which `to(who)` holds: runs the app's `v.on_server(topic)`. */
    tell(topic, text, to = () => true) { for (const v of [...all.values()]) if (to(v.who)) act(v, "t", strings(topic, text)); },
    count: () => all.size,
    close() { clearInterval(beat); for (const v of [...all.values()]) end(v); },
  };
}

// --- answers that are kept ---

const EDGE = globalThis.navigator?.userAgent === "Cloudflare-Workers" || typeof globalThis.WebSocketPair === "function";

/** In memory, at most `most` bytes. What was used longest ago goes first. */
function memory(most) {
  const all = new Map(), shapes = new Map();
  let size = 0;
  const drop = (key) => {
    const e = all.get(key);
    if (!e) return;
    all.delete(key);
    size -= e.size;
    const s = shapes.get(e.place), n = s.get(e.shape) - 1;
    if (n) s.set(e.shape, n); else if (s.size === 1) shapes.delete(e.place); else s.delete(e.shape);
  };
  return {
    // Which headers were looked at by the answers of this place, the newest first.
    shapes: (place) => [...(shapes.get(place)?.keys() ?? [])].reverse().map((s) => JSON.parse(s)),
    get(key) {
      const e = all.get(key);
      if (e) { all.delete(key); all.set(key, e); }
      return e;
    },
    drop,
    put(place, reads, key, e) {
      drop(key);
      const shape = JSON.stringify(reads), s = shapes.get(place) ?? new Map();
      // About what it takes, with something for what stands around it.
      Object.assign(e, { place, shape, size: e.body.length + 2 * (2 * key.length + place.length + JSON.stringify(e.headers).length) + 1000 });
      if (e.size > most / 4 || (!s.has(shape) && s.size === 20)) return;
      s.set(shape, (s.get(shape) ?? 0) + 1);
      shapes.set(place, s);
      all.set(key, e);
      size += e.size;
      for (const old of all.keys()) { if (size <= most) break; drop(old); }
    },
    changed(what) { for (const [key, e] of all) if (e.about.some((x) => what.includes(x))) drop(key); },
    clear() { all.clear(); shapes.clear(); size = 0; },
  };
}

/**
 * On Cloudflare, in the cache of the data centre, which outlives this instance. There one cannot
 * ask for all that has a name, so a change leaves a note with its time, and what is older does not count.
 */
function edge(cache, log) {
  let told = false;
  const quiet = async (run) => { try { return await run(); } catch (e) { if (!told) log(`Platelix: nothing can be kept here: ${e.message}`); told = true; } };
  const at = async (kind, text) => `https://platelix.invalid/${kind}/${[...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const read = (kind, text) => quiet(async () => cache.match(await at(kind, text)));
  const write = (kind, text, seconds, body, headers = {}) => quiet(async () => cache.put(await at(kind, text), new Response(body, { headers: { ...headers, "cache-control": `public, max-age=${seconds}` } })));
  const shapes = async (place) => (await (await read("shape", place))?.json()) ?? [];
  return {
    shapes,
    async get(key) {
      const res = await read("kept", key);
      if (!res) return;
      const e = JSON.parse(decodeURIComponent(res.headers.get("x-kept")));
      const notes = await Promise.all(e.about.map(async (x) => Number(await (await read("changed", x))?.text() ?? 0)));
      if (notes.some((t) => t >= e.since)) { await res.body?.cancel(); return; }
      return { ...e, body: new Uint8Array(await res.arrayBuffer()) };
    },
    drop: (key) => quiet(async () => cache.delete(await at("kept", key))),
    async put(place, reads, key, { body, ...e }) {
      const old = (await shapes(place)).filter((s) => JSON.stringify(s) !== JSON.stringify(reads));
      await write("shape", place, 30 * 86_400, JSON.stringify([reads, ...old].slice(0, 20)));
      await write("kept", key, Math.ceil((e.until - Date.now()) / 1000), body, { "x-kept": encodeURIComponent(JSON.stringify(e)) });
    },
    async changed(what) { for (const x of what) await write("changed", x, 30 * 86_400, String(Date.now())); },
    clear() {},
  };
}

/** The answers that handlers want kept. An answer is found by its place and by the headers it has looked at. */
function keeper({ most = 50_000_000 } = {}, log) {
  let store;
  const making = new Map();
  const open = () => (store ??= EDGE && globalThis.caches?.default ? edge(caches.default, log) : memory(most));
  const under = (place, reads, headers) => JSON.stringify([place, reads.map((n) => [n, headers.get(n) ?? ""])]);

  /** Make it once for all who wait. */
  function start(at, k, place, headers, make) {
    const it = { old: false, about: [k.name, ...k.about], headers }, since = Date.now();
    it.done = make().then(async (a) => {
      const key = a && under(place, a.reads, headers);
      // Nothing is kept that was made from what has changed since.
      if (a && !it.old && k.seconds && a.status >= 200 && a.status < 300 && a.status !== 206) {
        const fresh = since + k.seconds * 1000, e = { status: a.status, headers: a.headers, body: a.body, about: it.about, since, fresh, until: fresh + k.old * 1000 };
        if (e.until > Date.now()) await open().put(place, a.reads, key, e);
      }
      return a;
    }).finally(() => { if (making.get(at) === it) making.delete(at); });
    // A promise must not cross from one visitor's request to another on Cloudflare.
    if (!EDGE) making.set(at, it);
    return it;
  }

  return {
    async get(k, where, headers, make, ctx) {
      const place = JSON.stringify(where), s = open();
      for (let round = 0; ; round++) {
        const known = await s.shapes(place), now = Date.now();
        for (const reads of known) {
          const key = under(place, reads, headers), e = await s.get(key);
          if (!e) continue;
          if (now >= e.until) { await s.drop(key); continue; }
          if (now < e.fresh) return { ...e, how: "kept" };
          if (!making.has(key)) {
            const later = start(key, k, place, headers, make).done.catch((x) => log(`Platelix: "${k.name}" could not be made again: ${x.message}`));
            if (ctx?.waitUntil) ctx.waitUntil(later); else if (EDGE) await later;
          }
          return { ...e, how: "old" };
        }
        const at = known.length ? under(place, known[0], headers) : place, other = making.get(at);
        if (!other || round === 3) {
          const a = await start(round === 3 ? {} : at, k, place, headers, make).done;
          return a && { ...a, how: "new" };
        }
        // Someone is making it. It is for this person too if the headers it looks at are the same.
        // If that fails, or was decided by who the other one is, look again.
        const a = await other.done.catch(() => null);
        if (a && under(place, a.reads, headers) === under(place, a.reads, other.headers)) return { ...a, how: "new" };
      }
    },
    async changed(what) {
      for (const [at, it] of making) if (it.about.some((x) => what.includes(x))) { it.old = true; making.delete(at); }
      await open().changed(what);
    },
  };
}

const HOP = new Set(["host", "cookie", "authorization", "connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "proxy-authorization", "content-length", "expect", "accept-encoding"]);
const pairs = (all) => join(number(all.length), ...all.map(([k, v]) => strings(k, String(v))));

/**
 * Answer requests with the handler in `module`, a compiled `WebAssembly.Module` with
 * `platelix_web`. What it returns is what a Cloudflare Worker exports: `{ fetch(request, env) }`.
 *
 * - `settings`: the names in `env` that the handler may read. All others stay here.
 * - `services`: the names in `env` that the handler may ask as `service://NAME/path`: a Cloudflare
 *   service binding, or anything else with `fetch(request)`, such as your own way to a database.
 * - `files(request, env)`: answers with a static file; by default from `env.ASSETS`.
 * - `most`: bytes of a request's body, and of what another server answers.
 * - `keep`: `{ most }`, the bytes of memory for answers that the handler wants kept, 50 MB if not said.
 * - `tell`: add `x-platelix-kept` to those, which says "new", "kept" or "old". `platelix dev` does.
 */
export function worker(module, { settings = [], services = [], files = (request, env) => env?.ASSETS?.fetch(request), most = 1_000_000, keep = {}, tell = false, log = console.error } = {}) {
  const kept = keeper(keep, log);
  let it;
  function call(raw) {
    it ??= open(module);
    try {
      const handle = it.give(raw, (p, n) => it.x.platelix_web(p, n)), out = it.said(handle, it.x.platelix_length(handle));
      it.x.platelix_done(handle);
      return reader(out);
    } catch (e) {
      // Nothing may run again on memory that is half changed.
      it = undefined;
      throw e;
    }
  }
  const replies = (all) => join(number(all.length), ...all.map((a) => join(number(a.status), pairs(a.headers), strings(a.body))));
  // `turn` is there when a kept answer is to be made: which one, and how far that is.
  function ask({ first, fixed }, step, answers, turn) {
    const now = Date.now();
    return read(call(join(first, strings([...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join(""), step),
      number(now >>> 0), number(Math.floor(now / 2 ** 32)), fixed, replies(answers), turn ? join(strings(turn.name, turn.per, turn.step), replies(turn.answers)) : new Uint8Array(0))));
  }
  const all = (r) => Array.from({ length: r.u32() }, () => r.str());
  function read(r) {
    const a = { kind: String.fromCharCode(r.u8()), status: r.u32(), wait: r.u32(), step: r.str() };
    a.headers = Array.from({ length: r.u32() }, () => [r.str(), r.str()]);
    a.asks = Array.from({ length: r.u32() }, () => ({ method: r.str(), url: r.str(), body: r.str(), headers: all(r) }));
    a.changed = all(r);
    if (a.kind === "k") {
      a.kept = { name: r.str(), seconds: r.u32(), old: r.u32(), per: r.str(), about: all(r), reads: all(r), wrong: r.str() };
      if (r.more()) a.kept.made = read(r);
    }
    a.body = r.rest();
    return a;
  }
  async function other({ method, url, body: text, headers }, env) {
    try {
      const plain = method === "GET" || method === "HEAD", mine = /^service:\/\/(\w+)(\/.*)$/.exec(url);
      if (mine && !services.includes(mine[1])) throw new Error(`"${mine[1]}" is not one of the services`);
      const to = mine ? (_, init) => env[mine[1]].fetch(new Request(`https://${mine[1].toLowerCase()}${mine[2]}`, init)) : fetch;
      const res = await to(url, { method, body: plain ? undefined : text, headers: headers.map((h) => { const at = h.indexOf(":"); return [h.slice(0, at).trim(), h.slice(at + 1).trim()]; }), signal: AbortSignal.timeout(10_000) });
      const raw = await body(res, most);
      return raw ? { status: res.status, headers: [...res.headers], body: raw } : { status: 0, headers: [], body: "The answer was too long." };
    } catch (e) { return { status: 0, headers: [], body: e.message }; }
  }

  async function answer(request, env, ctx, again = 0) {
    const url = new URL(request.url), { search } = url;
    let { pathname } = url;
    if (BASE) {
      if (pathname === BASE) return new Response(null, { status: 308, headers: { location: BASE + "/" + search } });
      if (!pathname.startsWith(BASE + "/")) return new Response("Not found", { status: 404 });
      pathname = url.pathname = pathname.slice(BASE.length);
    }
    const page = (raw, headers) => ((BASE || Object.keys(NAMES).length) && /^text\/html/i.test(headers.get("content-type") ?? "") ? encoder.encode(settled(new TextDecoder().decode(raw), BASE, NAMES, { here: pathname })) : raw);
    const raw = await body(request.clone(), most);
    if (!raw) return new Response("Too much at once.", { status: 413 });
    const asked = { first: strings(request.method, pathname, search.slice(1)), fixed: join(pairs([...request.headers]), pairs(settings.filter((k) => typeof env?.[k] === "string").map((k) => [k, env[k]])), strings(raw)) };
    // Ask other servers until there is something to send. `turn` is for what goes on inside a kept answer.
    async function next(step, answers = [], turn) {
      let a = ask(asked, step, answers, turn);
      for (let turns = 0; ; turns++) {
        const inner = turn && a.kind === "k" && !a.kept.wrong && a.kept.made, q = inner || a;
        if (turn && inner) turn.reads = [...new Set([...turn.reads, ...a.kept.reads])];
        if (q.kind !== "q") return Object.assign(a, { from: { step, answers } });
        if (turns === 20 || q.asks.length > 20) throw new Error("the handler asks other servers without end");
        const got = await Promise.all(q.asks.map((x) => other(x, env)));
        if (inner) Object.assign(turn, { step: q.step, answers: got }); else [step, answers] = [q.step, got];
        a = ask(asked, step, answers, turn);
      }
    }
    // Make the kept answer that `k` speaks of: by the same handler, which may now say something else.
    async function make(k, from) {
      const turn = { name: k.name, per: k.per, step: "", answers: [], reads: [] }, a = await next(from.step, from.answers, turn);
      if (a.kind !== "k") return null;
      if (a.kept.wrong) throw new Error(a.kept.wrong);
      if (!a.kept.made) throw new Error(`the handler asks for "${k.name}" with something else in Keep.per each time`);
      const { status, headers, body: said } = a.kept.made;
      return { status, headers, body: page(said, new Headers(headers)), reads: turn.reads };
    }
    let a = await next(""), ready = false;
    if (a.changed.length) await kept.changed(a.changed);
    if (a.kind === "k") {
      const k = a.kept, was = a;
      if (k.wrong) throw new Error(k.wrong);
      // The host is part of it, as one server may answer for several.
      const got = await kept.get(k, [url.origin, request.headers.get("host") ?? "", k.name, k.per, pathname, search], request.headers, () => make(k, was.from), ctx);
      if (!got) {
        // In the meantime the handler has decided otherwise for this person.
        if (again === 2) throw new Error(`the handler does not keep to its answer "${k.name}"`);
        return answer(request, env, ctx, again + 1);
      }
      ready = true;
      a = { ...was, kind: "a", status: was.status || got.status, headers: [...got.headers, ...was.headers, ...(tell ? [["x-platelix-kept", got.how]] : [])], body: got.body };
    }
    if (a.kind === "f") {
      const res = await files(BASE ? new Request(url, request) : request, env);
      if (!res) return new Response("Not found", { status: 404 });
      const out = new Response(res.body, res);
      for (const [k, v] of a.headers) out.headers.set(k, v);
      return out;
    }
    if (a.kind === "p") {
      const headers = new Headers([...request.headers].filter(([k]) => !HOP.has(k) && !k.startsWith("cf-") && !k.startsWith("x-forwarded")));
      for (const [k, v] of a.headers) headers.set(k, v);
      const res = await fetch(new TextDecoder().decode(a.body), { method: request.method, headers, body: raw.length ? raw : undefined, redirect: "manual" });
      return new Response(res.body, res);
    }
    const headers = new Headers(a.headers), to = headers.get("location"), quiet = request.method === "HEAD" || [204, 205, 304].includes(a.status);
    if (BASE && /^\/(?![/\\])/.test(to)) headers.set("location", BASE + to);
    if (a.kind !== "t") return new Response(quiet ? null : ready ? a.body : page(a.body, headers), { status: a.status, headers });
    if (quiet) return new Response(null, { status: a.status, headers });
    headers.set("x-accel-buffering", "no");
    let over = false, sent = false;
    return new Response(new ReadableStream({
      async pull(to) {
        try {
          if (sent) {
            await new Promise((ok) => setTimeout(ok, a.wait));
            if (over) return;
            a = await next(a.step);
            if (a.changed.length) await kept.changed(a.changed);
          }
          sent = true;
          if (over) return;
          if (a.body.length) to.enqueue(page(a.body, headers));
          if (a.kind !== "t") to.close(); else if (!a.body.length) return this.pull(to);
        } catch (e) { log(`Platelix: ${request.method} ${pathname} broke off: ${e.message}`); to.error(e); }
      },
      cancel() { over = true; },
    }), { status: a.status, headers });
  }

  return {
    async fetch(request, env, ctx) {
      try { return await answer(request, env, ctx); } catch (e) {
        // What went wrong is for the log and not for the visitor.
        log(`Platelix: ${request.method} ${new URL(request.url).pathname} failed: ${e.message}`);
        return new Response("Something went wrong.", { status: 500 });
      }
    },
  };
}

/** Give Node's `http.createServer` what answers a `Request` with a `Response`. */
export const forNode = (handle) => async (q, r) => {
  try {
    const { ReadableStream: Web } = globalThis, plain = q.method === "GET" || q.method === "HEAD";
    const headers = new Headers();
    for (let i = 0; i < q.rawHeaders.length; i += 2) if (!q.rawHeaders[i].startsWith(":")) headers.append(q.rawHeaders[i], q.rawHeaders[i + 1]);
    const from = q[Symbol.asyncIterator]();
    const input = plain ? undefined : new Web({ async pull(to) { const { value, done } = await from.next(); if (done) to.close(); else to.enqueue(new Uint8Array(value)); }, cancel() { q.resume(); } });
    // An address such as "//elsewhere" must not become another host.
    const url = new URL("http://" + (/^[\w.:[\]-]+$/.test(q.headers.host ?? "") ? q.headers.host : "localhost"));
    const [path, ...query] = q.url.split("?");
    url.pathname = path;
    url.search = query.join("?");
    const res = await handle(new Request(url, { method: q.method, headers, body: input, duplex: "half" }));
    const kept = [...res.headers].filter(([k]) => k !== "set-cookie"), cookies = res.headers.getSetCookie();
    // What was not read would be taken for the next request.
    if (!plain && !q.complete) kept.push(["connection", "close"]);
    r.writeHead(res.status, [...kept, ...cookies.map((c) => ["set-cookie", c])].flat());
    if (!res.body) return r.end();
    // So that the first frame does not wait for the second.
    r.flushHeaders();
    const out = res.body.getReader();
    r.on("close", () => out.cancel().catch(() => {}));
    for (;;) {
      const { value, done } = await out.read();
      if (done) break;
      if (!r.write(value) && !r.destroyed) await new Promise((ok) => { r.once("drain", ok); r.once("close", ok); });
    }
    r.end();
  } catch (e) {
    console.error(e);
    if (r.headersSent) r.destroy(); else r.writeHead(500).end();
  }
};
