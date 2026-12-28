// Starts the small apps on a page that has no app of its own. Until one is wanted, this file is all
// that is loaded. Use: <script type="module" src="/platelix-islands.js#start"></script>, or call
// `start` from a script of your own to give options.
let runtime;

// Is this page from before a newer release, whose files have other names? Said once a minute at
// most, as a page that is still the old one after loading again would do so for ever.
async function outdated() {
  try {
    const res = await fetch(import.meta.url, { cache: "no-store" }), last = Number(sessionStorage.getItem("platelix-again"));
    if (/javascript/.test(res.headers.get("content-type")) || Date.now() - last < 60000) return false;
    sessionStorage.setItem("platelix-again", Date.now());
    return true;
  } catch { return false; }
}

/** `app` is the WebAssembly file, and the other options are those of `mount`, for every island. */
export function start({ app = "/app.wasm", ...options } = {}) {
  let code;
  const all = new Map([...document.querySelectorAll("[data-island]")].map((el) => {
    let going, held = [];
    // A press or a key before the island runs is kept, and done again when it does.
    const EARLY = ["click", "submit", "keydown", "focusin", "pointerdown"];
    const early = (e) => {
      const { type, target } = e;
      if (type === "click" && (e.button || e.metaKey || e.ctrlKey || e.shiftKey || target.closest("a[href]:not([data-platelix-link])"))) return;
      wake();
      if (type === "click" || type === "submit") e.preventDefault(); else if (type !== "keydown" || e.key.length < 2) return;
      e.stopImmediatePropagation();
      held.push([target, new e.constructor(type, e), e.submitter]);
    };
    const wake = () => going ??= (async () => {
      try {
        code ??= fetch(app).then(async (r) => {
          if (!r.ok) throw new Error(`Platelix: ${app} answered ${r.status}`);
          return new Uint8Array(await r.arrayBuffer());
        });
        const [{ mount }, bytes] = await Promise.all([runtime ??= import("./platelix.js"), code]);
        const { island, place, with: data = "" } = el.dataset;
        await mount(el, bytes, { ...options, data: `\u0001${island}\n${place}\n${data}` });
      } catch (e) {
        // Then none has started, so there is nothing to lose.
        if (await outdated()) return location.reload();
        // The others go on, and what this one shows stays: its links and forms work as without it.
        reportError(new Error(`Platelix: the island ${el.dataset.island} did not start`, { cause: e }));
      }
      for (const type of EARLY) el.removeEventListener(type, early, true);
      for (const [n, e, by] of held) if (n.isConnected) { if (e.type === "submit") n.requestSubmit(by); else n.dispatchEvent(e); }
    })();
    for (const type of EARLY) el.addEventListener(type, early, true);
    const when = el.dataset.wake;
    if (when === "load") wake();
    else if (when === "idle") (globalThis.requestIdleCallback ?? setTimeout)(wake);
    else if (when === "seen") {
      const eye = new IntersectionObserver((seen) => { if (seen.at(-1).isIntersecting) { eye.disconnect(); wake(); } }, { rootMargin: "200px" });
      eye.observe(el);
    } else if (when !== "touch" && when !== "called") {
      const query = matchMedia(when), look = () => { if (query.matches) wake(); };
      query.addEventListener("change", look);
      look();
    }
    return [el, wake];
  }));
  document.addEventListener("platelix-tell", ({ detail: { to, text } }) => {
    for (const [el, wake] of all) {
      if (to && el.dataset.island !== to) continue;
      if (el.$hears) el.$hears.forEach((hear) => hear(text)); else (el.$mail ??= []).push(text);
      if (el.dataset.wake === "called") wake();
    }
  });
}
if (import.meta.url.endsWith("#start")) start();
