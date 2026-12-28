// The first script of a page that `platelix look` opens. The app runs as always, but its questions
// go to `look`, which answers as the state in `window.name` asks for. No server hears of it.
(() => {
  const state = /^platelix-look (\w+)$/.exec(window.name)?.[1];
  if (!state) return;
  const get = window.fetch.bind(window), never = new Promise(() => {}), look = (window.__platelixLook = { busy: 0, since: performance.now(), asked: [] });
  const own = (url) => url.origin === location.origin && (url.pathname.startsWith("/__platelix/") || (/\.(?:m?js|css|wasm)$/.test(url.pathname) && !url.pathname.startsWith("/_fn/")));
  window.fetch = async (what, init = {}) => {
    const url = new URL(what?.url ?? what, location.href), method = (init.method ?? what?.method ?? "GET").toUpperCase();
    if (own(url)) return get(what, init);
    const address = url.origin === location.origin ? url.pathname + url.search : url.href;
    look.busy++;
    look.asked.push(`${method} ${address}`);
    let said;
    try { said = await (await get("/__platelix/look", { method: "POST", body: JSON.stringify({ state, method, address }) })).json(); } finally { look.busy--; look.since = performance.now(); }
    if (said.hold) return never;
    if (!said.status) throw new TypeError("Failed to fetch");
    return new Response([204, 205, 304].includes(said.status) ? null : said.text, { status: said.status, headers: { "content-type": "application/json" } });
  };
  class Quiet extends EventTarget { readyState = 0; bufferedAmount = 0; close() {} send() {} }
  window.EventSource = window.WebSocket = Quiet;
  XMLHttpRequest.prototype.send = () => {};
  navigator.sendBeacon = () => true;
  if (state === "rtl") {
    const turn = () => { if (document.documentElement.dir !== "rtl") document.documentElement.dir = "rtl"; };
    turn();
    new MutationObserver(turn).observe(document.documentElement, { attributes: true, attributeFilter: ["dir"] });
  }
  /** Done when the app shows something and nothing has been asked or answered for a moment. */
  look.still = async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), end = performance.now() + 6000, app = document.getElementById("app");
    while (performance.now() < end && ((app && !app.childElementCount) || look.busy || performance.now() - look.since < 200)) await wait(40);
    await document.fonts?.ready;
    for (const a of document.getAnimations()) try { a.finish(); } catch {}
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  };
  // Shown in a frame, where nothing else can ask.
  if (parent !== window) addEventListener("load", async () => {
    await look.still();
    parent.postMessage({ name: window.name, address: location.pathname + location.search, problems: __platelixTools.problems(), outline: __platelixTools.outline() }, location.origin);
  });
})();
