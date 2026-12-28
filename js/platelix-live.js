// The browser half of an app that runs on the server: brings its frames to platelix.js and takes
// events back. `platelix-server.js` is the other half, and describes what is sent.
const encoder = new TextEncoder();
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * What to give `mount` in place of an app's file: `mount(element, live())`. `at` is where the
 * server listens. While there is no connection, the element has `data-live="off"`. If the server no
 * longer has this page's state, the page is loaded again, and `restarted` is shown on it.
 */
export function live(at = "/live", { restarted = "The connection was lost for too long, so this page has started again." } = {}) {
  return (root, frame) => new Promise((ready, fail) => {
    const NOTE = "platelix-restarted";
    let id = "", limit = 0, last = 0, told = 0, begun = false, over = false;
    // Events by number. They stay until the server has said that it did them.
    let next = 1, busy = false, waiting = [], done = 0;
    const typed = new Map();
    let ring = () => {};

    try {
      const note = sessionStorage.getItem(NOTE);
      sessionStorage.removeItem(NOTE);
      if (note) {
        const p = document.createElement("p");
        p.setAttribute("role", "status");
        p.className = "live-note";
        root.before(p);
        // A region that is there first is read out when its text comes.
        setTimeout(() => { p.textContent = note; }, 100);
      }
    } catch {}

    const post = (path, body, signal) => fetch(at + path, { method: "POST", body, signal, headers: { "content-type": "application/x-platelix" }, credentials: "same-origin", cache: "no-store", redirect: "error" });
    function again() {
      if (over) return;
      over = true;
      if (!begun) return fail(new Error("Platelix: the server did not start the app."));
      try { sessionStorage.setItem(NOTE, restarted); } catch {}
      location.reload();
    }

    // Numbers are little-endian u32. The page's address, or whose page it is and what it has.
    async function connect() {
      for (let tries = 0; !over; tries++) {
        const stop = new AbortController();
        let quiet;
        // The server says something every 20 seconds. After 45 without, the connection is dead.
        const heard = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 45_000); };
        try {
          heard();
          const res = id ? await post("/again", `${id} ${last}`, stop.signal) : await post("/open", location.pathname + location.search, stop.signal);
          if (res.status === 410 || (res.status >= 400 && res.status < 500 && res.status !== 429)) return again();
          if (!res.ok) throw 0;
          const reader = res.body.getReader();
          let had = new Uint8Array(0);
          for (;;) {
            const { value, done: ended } = await reader.read();
            if (ended) break;
            heard();
            const all = new Uint8Array(had.length + value.length);
            all.set(had);
            all.set(value, had.length);
            had = all;
            while (had.length >= 13) {
              const v = new DataView(had.buffer, had.byteOffset), size = v.getUint32(0, true);
              if (had.length < 13 + size) break;
              const part = had.slice(13, 13 + size), kind = had[4], seq = v.getUint32(5, true), got = v.getUint32(9, true);
              had = had.subarray(13 + size);
              tries = 0;
              root.dataset.live = "on";
              if (kind === 1) { const text = new TextDecoder().decode(part).split(" "); id = text[0]; limit = +text[1]; }
              else if (kind === 3) {
                if (new TextDecoder().decode(part) !== "idle") return again();
                // Nobody has used the page for long. It begins again when somebody does.
                over = true;
                root.dataset.live = "off";
                for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => { over = false; again(); }, { once: true });
                return;
              }
              else if (kind === 2 && seq === last + 1) {
                last = seq;
                settle(got);
                if (!begun) {
                  begun = true;
                  ready({ first: part, send, ahead: (n) => n === document.activeElement && typed.has(n) });
                  // `mount` builds the page first.
                  await wait(0);
                } else frame(part);
                acknowledge();
              } else settle(got);
            }
          }
        } catch (e) { if (begun && e !== 0 && e.name !== "AbortError" && e.name !== "TypeError") reportError(e); } finally { clearTimeout(quiet); stop.abort(); }
        if (over) return;
        if (!begun && tries > 3) return again();
        root.dataset.live = "off";
        // At once when the network is back, and never all pages at the same moment.
        await Promise.race([wait(Math.min(10_000, 300 * 2 ** tries) * (0.5 + Math.random())), new Promise((ok) => { ring = ok; })]);
      }
    }
    addEventListener("online", () => ring());

    function did(got) {
      done = Math.max(done, got);
      while (waiting.length && waiting[0].n <= done) waiting.shift();
    }
    // What the page shows now includes these events, so a field may be written to again.
    function settle(got) {
      did(got);
      for (const [n, at] of typed) if (at <= got) typed.delete(n);
    }

    let later;
    // Without an event to go with it, tell the server now and then what has arrived, so that it need not keep it.
    function acknowledge() { later ??= setTimeout(() => { later = undefined; if (last > told) flush(true); }, 3000); }

    function send([scope, slot, text, status], node) {
      const raw = encoder.encode(text);
      if (raw.length > limit) return void reportError(new Error(`Platelix: ${raw.length} bytes are more than the server takes from one event.`));
      const n = next++, e = new Uint8Array(16 + raw.length), v = new DataView(e.buffer);
      [scope, slot, status, raw.length].forEach((x, i) => v.setUint32(4 * i, x, true));
      e.set(raw, 16);
      waiting.push({ n, e });
      if (node && "value" in node) typed.set(node, n);
      queueMicrotask(flush);
    }
    // One at a time, so that events arrive in order. What came meanwhile goes along with the next.
    async function flush(empty = false) {
      if (busy || over || !id || !(waiting.length || empty)) return;
      busy = true;
      const some = [];
      let size = 72;
      for (const w of waiting) if (some.length < 64 && (size + w.e.length <= limit + 88 || !some.length)) { some.push(w); size += w.e.length; }  else break;
      const all = new Uint8Array(size), v = new DataView(all.buffer);
      all.set(encoder.encode(id));
      v.setUint32(64, told = last, true);
      v.setUint32(68, some[0]?.n ?? 0, true);
      let to = 72;
      for (const w of some) { all.set(w.e, to); to += w.e.length; }
      let ok = false;
      try {
        const res = await post("/send", all);
        ok = res.ok;
        if (ok) did(some.at(-1)?.n ?? 0);
        else if (res.status !== 429 && res.status < 500) again();
      } catch {}
      busy = false;
      if (!ok) { if (waiting.length) setTimeout(flush, 1000); } else if (waiting.length) flush();
    }
    connect();
  });
}
