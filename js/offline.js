// Working without a connection: `mount(root, "/app.wasm", { offline })`. It keeps answers and the
// changes that wait in localStorage, which other tabs hear about and which is written before the
// change shows. The ops are described in pkg/platelix/offline.blood; change both together.

// `platelix build` puts the address of the service worker here. It stays empty while developing.
const WORKER = "";
// The folder that the app is in: others on the same site have a queue of their own.
const BASE = "";
const OUT = `platelix-out${BASE} `, KEPT = `platelix-kept${BASE} `;
const BUSY = new Set([429, 502, 503, 504]);
const random = (n) => crypto.getRandomValues(new Uint32Array(n));

export function offline({ reply, carried, requests, stop, under, get: ask }) {
  // `hears`: the app has `v.on_outbox`. `up`: the last request got through. `held`: why the first change waits.
  let owner = " ", hears = false, up = true, held = 0, newer = 0, tries = 0, timer, sending = false;
  const told = new Set();     // tags of the changes the app knows
  const answered = new Set(); // addresses the app has an answer for
  const stale = new Map();    // tag -> address, for what is shown from an older answer
  const [high, low] = random(2), seed = (high % 2 ** 20) * 2 ** 32 + low + 1;

  // Storage may be missing, full or not allowed.
  const put = (key, text) => { try { localStorage.setItem(key, text); return true; } catch (e) { console.warn(e); return false; } };
  const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const drop = (key) => { try { localStorage.removeItem(key); } catch {} };
  const keys = (start) => { try { return Object.keys(localStorage).filter((k) => k.startsWith(start)).sort(); } catch { return []; } };
  const queue = () => keys(OUT + owner).flatMap((key) => { try { return [{ ...JSON.parse(get(key)), key }]; } catch { return []; } });
  const waiting = () => queue().filter((e) => !e.done);

  function news() {
    if (!hears) return;
    const all = queue();
    if (all.every((e) => e.done)) held = 0;
    const lines = [[navigator.onLine && up ? 1 : 0, held, all.filter((e) => !e.done).length, newer, seed].join(" ")];
    for (const e of all) if (e.address && !told.has(e.tag) && answered.has(e.address)) {
      told.add(e.tag);
      lines.push([e.tag, e.address, e.method, e.url, e.body, e.done ? 1 : 0].map((x) => encodeURIComponent(String(x).toWellFormed())).join("\t"));
    }
    reply("!outbox", lines.join("\n"), 200);
  }
  function again(wait = 0) {
    clearTimeout(timer);
    timer = setTimeout(wake, Math.max(wait, Math.min(60000, 1000 * 2 ** tries++) * (1 + Math.random() / 2)));
  }
  async function wake() {
    clearTimeout(timer);
    await send();
    if (!waiting().length) for (const [tag, url] of [...stale]) if (!requests.has(tag)) kept(tag, url);
    news();
  }

  // One at a time and in order, by one tab for all of them.
  async function send() {
    if (sending || !hears || !waiting().length) return;
    sending = true;
    let e;
    const run = async () => { while ((e = waiting()[0]) && await sent(e)); };
    try { await (navigator.locks ? navigator.locks.request("platelix-outbox" + BASE, run) : run()); } finally { sending = false; }
    // One may have come in just as this ended.
    if (!e) return send();
  }
  // Answers whether to go on with the next.
  async function sent(e) {
    let status = 0, text = "", wait = 0;
    try {
      // The headers as they are now: they are never kept.
      const { headers } = carried(e.url);
      const res = await fetch(under(e.url), {
        method: e.method, body: e.body || undefined, mode: "same-origin", signal: AbortSignal.timeout(30000),
        headers: { ...(e.body && { "content-type": "application/json" }), ...headers, "idempotency-key": e.key.slice(-32) },
      });
      text = await res.text();
      status = res.status;
      wait = Number(res.headers.get("retry-after")) * 1000 || 0;
    } catch {}
    // Cleared, or no longer this person's.
    if (get(e.key) === null || !e.key.startsWith(OUT + owner)) return true;
    up = status > 0;
    held = status === 401 || BUSY.has(status) ? status : 0;
    if (!status || held) { again(wait); news(); return false; }
    tries = 0;
    const { key, ...rest } = e, good = status >= 200 && status < 300;
    // Other tabs hear of the answer from this.
    put(key, JSON.stringify({ ...rest, done: 1, status, text }));
    // An answer that is kept may be from before this change, so the change stays until there is a newer one.
    if (!good || !e.address || !put(key, JSON.stringify({ ...rest, done: 1 }))) drop(key);
    reply(e.tag, text, status);
    news();
    return true;
  }

  async function kept(tag, url) {
    stop(tag);
    const mine = new AbortController();
    requests.set(tag, mine);
    const place = KEPT + owner + url, copy = get(place), about = queue().filter((e) => e.address === url);
    let status = 200, text = copy, old = copy !== null;
    // With changes still to send, an answer could have some of them in it.
    if (!old || (navigator.onLine && !about.some((e) => !e.done))) {
      try {
        // Do not keep a person waiting on a bad line for what can be shown now.
        const signal = old ? AbortSignal.any([mine.signal, AbortSignal.timeout(5000)]) : mine.signal;
        const res = await (old ? fetch(under(url), { signal, ...carried(url) }) : ask(url, carried(url), { signal })), got = await res.text();
        if (requests.get(tag) !== mine) return;
        up = true;
        if (!old || !BUSY.has(res.status)) [status, text, old] = [res.status, got, false];
        if (res.ok && put(place, got)) for (const e of about) if (e.done) drop(e.key);
      } catch (e) {
        if (requests.get(tag) !== mine) return;
        up = false;
        if (!old) [status, text] = [0, String(e?.message ?? e)];
      }
    }
    requests.delete(tag);
    if (old || !status) { stale.set(tag, url); again(); } else { stale.delete(tag); tries = 0; }
    if (status >= 200 && status < 300) answered.add(url);
    reply(tag, text, status);
    news();
  }

  addEventListener("online", () => { up = true; tries = 0; wake(); });
  addEventListener("offline", news);
  addEventListener("storage", (e) => {
    if (e.key && !e.key.startsWith(OUT + owner)) return;
    let now, was;
    try { now = JSON.parse(e.newValue); was = JSON.parse(e.oldValue); } catch {}
    if (now?.status) { up = true; held = 0; reply(now.tag, now.text, now.status); }
    // Cleared in another tab.
    if (e.key && !now && was && !was.done) reply(was.tag, "", 0);
    news();
    // The tab it came from sends it, unless that is closed first.
    if (now && !now.done) again(2000);
  });

  // Installed apps stay open for days, so look for a newer version whenever one comes to the front.
  if (WORKER) navigator.serviceWorker?.register(WORKER).then((reg) => {
    // Loaded again while a newer version waits, and still the old one: Safari does not tell the
    // service worker about loading again. If no other tab is open, change now and load once more.
    if (reg.waiting && navigator.serviceWorker.controller && performance.getEntriesByType("navigation")[0]?.type === "reload") {
      const change = () => location.reload();
      navigator.serviceWorker.addEventListener("controllerchange", change, { once: true });
      setTimeout(() => navigator.serviceWorker.removeEventListener("controllerchange", change), 5000);
      navigator.serviceWorker.controller.postMessage("platelix-again");
    }
    const look = () => { if (reg.waiting && navigator.serviceWorker.controller && !newer) { newer = 1; news(); } };
    look();
    reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", look));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(console.warn);

  // By op, from 60. They run in the middle of a frame, so whatever answers waits until it is over.
  return [
    () => { hears = true; tries = 0; queueMicrotask(() => { news(); wake(); }); },
    (tag, address, method, url, body) => {
      // Later than the last one, even if the clock has been put back.
      const last = Number(keys(OUT + owner).at(-1)?.slice((OUT + owner).length).split("-")[0]) || 0;
      const key = `${OUT}${owner}${String(Math.max(Date.now(), last + 1)).padStart(15, "0")}-${[...random(4)].map((n) => n.toString(16).padStart(8, "0")).join("")}`;
      const own = new URL(url, location.href).origin === location.origin;
      told.add(tag);
      if (own && put(key, JSON.stringify({ tag, address, method, url, body }))) queueMicrotask(() => { news(); wake(); });
      // Say so now, rather than lose it later.
      else queueMicrotask(() => reply(tag, "", 507));
    },
    (tag, url) => { queueMicrotask(() => kept(tag, url)); },
    (who) => { owner = encodeURIComponent(who.toWellFormed()) + " "; },
    () => {
      const lost = waiting();
      for (const k of [...keys(OUT), ...keys(KEPT)]) drop(k);
      stale.clear();
      held = 0;
      queueMicrotask(() => { for (const e of lost) reply(e.tag, "", 0); news(); });
    },
  ];
}
