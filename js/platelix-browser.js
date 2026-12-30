// Pointers, sizes, sharing and trusted HTML: what only some apps need. `platelix.js` loads this
// file the first time an app uses any of it. The names are those in pkg/platelix/browser.blood.
export function open({ at, root, send, reply, choose, refused, under, based, carried, ahead, SOON, whole: rest }) {
  const html = document.documentElement;
  const media = (q) => matchMedia(q);
  const still = media("(prefers-reduced-motion: reduce)");
  const held = (e) => (e.shiftKey ? "s" : "") + (e.ctrlKey ? "c" : "") + (e.altKey ? "a" : "") + (e.metaKey ? "m" : "") || "-";
  const whole = (...all) => all.map((n) => Math.round(n) || 0).join(" ");
  const mac = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform ?? navigator.platform);
  const inField = (e) => { const n = e.composedPath()[0]; return n.isContentEditable || /^(input|textarea|select)$/.test(n.localName); };

  // At most once a frame, with the last of what was given.
  function calm(run) {
    let due = 0, last;
    const now = () => { if (due) { cancelAnimationFrame(due); due = 0; run(last); } };
    return { later(x) { last = x; due ||= requestAnimationFrame(now); }, now, drop() { cancelAnimationFrame(due); due = 0; } };
  }

  // Does something inside `n` keep this event to itself?
  const kept = (e, n) => e.$kept && e.$kept !== n && n.contains(e.$kept);
  const ends = new Set(); // events that may have to end at the app's own element

  // Each gets the element, a function that tells the app, one that says whether the element is still
  // there, and what stands after the event's name.
  const events = {
    "+prevent"(n, tell, live, types) { for (const t of types.split(" ")) n.addEventListener(t, (e) => e.preventDefault(), { passive: false }); },
    // The app hears most events at its outermost element, so they go on until there. The innermost
    // that keeps one counts.
    "+keep"(n, tell, live, types) {
      for (const t of types.split(" ")) {
        n.addEventListener(t, (e) => { e.$kept ??= n; });
        if (!ends.has(t)) { ends.add(t); root.addEventListener(t, (e) => { if (e.$kept) e.stopPropagation(); }); }
      }
    },
    "+drag"(n, tell) {
      n.style.touchAction = "none";
      const downs = new Map();
      n.addEventListener("pointerdown", (e) => {
        if (e.button || downs.has(e.pointerId) || kept(e, n)) return;
        const own = e.target.closest("a, button, input, select, textarea, summary, label, [contenteditable]");
        if (own && own !== n && n.contains(own)) return;
        try { n.setPointerCapture(e.pointerId); } catch { return; }
        n.style.userSelect = n.style.webkitUserSelect = "none";
        const from = [e.clientX, e.clientY];
        const say = (phase, e) => tell(pointer(n, phase, e, from));
        const moves = calm((e) => say("move", e));
        downs.set(e.pointerId, { say, moves, from });
        say("start", e);
      });
      n.addEventListener("pointermove", (e) => downs.get(e.pointerId)?.moves.later(e));
      const end = (phase) => (e) => {
        const d = downs.get(e.pointerId);
        if (!d) return;
        downs.delete(e.pointerId);
        if (!downs.size) n.style.userSelect = n.style.webkitUserSelect = "";
        if (phase === "end") d.moves.now(); else d.moves.drop();
        // Letting go after a move is no press.
        if (Math.hypot(e.clientX - d.from[0], e.clientY - d.from[1]) > 4 && phase === "end") {
          const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
          addEventListener("click", stop, { capture: true, once: true });
          setTimeout(() => removeEventListener("click", stop, { capture: true }));
        }
        d.say(phase, e);
      };
      n.addEventListener("pointerup", end("end"));
      n.addEventListener("pointercancel", end("cancel"));
      n.addEventListener("lostpointercapture", end("cancel"));
      // A picture or a link would start a drag of the browser's own.
      n.addEventListener("dragstart", (e) => { if (downs.size) e.preventDefault(); });
    },
    // What `platelix-islands.js` brings, and has kept until now.
    "+told"(n, tell) {
      const host = n.closest("[data-island]");
      if (!host) return;
      (host.$hears ??= []).push(tell);
      for (const text of host.$mail?.splice(0) ?? []) tell(text);
    },
    "+hover"(n, tell) {
      let from = [0, 0];
      const moves = calm((e) => tell(pointer(n, "move", e, from)));
      n.addEventListener("pointerenter", (e) => { from = [e.clientX, e.clientY]; tell(pointer(n, "start", e, from)); });
      n.addEventListener("pointermove", moves.later);
      n.addEventListener("pointerleave", (e) => { moves.drop(); tell(pointer(n, "end", e, from)); });
    },
    "+wheel"(n, tell) {
      let dx = 0, dy = 0;
      const turn = calm((e) => {
        const box = n.getBoundingClientRect();
        tell(`${whole(dx, dy, e.clientX - box.left - n.clientLeft, e.clientY - box.top - n.clientTop)} ${held(e)}`);
        dx = dy = 0;
      });
      n.addEventListener("wheel", (e) => {
        if (kept(e, n)) return;
        e.preventDefault();
        const unit = [1, 16, n.clientHeight][e.deltaMode];
        dx += e.deltaX * unit;
        dy += e.deltaY * unit;
        turn.later(e);
      }, { passive: false });
    },
    "+key"(n, tell) {
      n.addEventListener("keydown", (e) => { if (!e.isComposing && !kept(e, n)) tell(`${held(e)} ${e.repeat ? 1 : 0} ${e.code || "-"} ${e.key}`); });
    },
    "+keys"(n, tell, live, combo) {
      const parts = combo.toLowerCase().split("+"), key = parts.pop() || "+", has = (k) => parts.includes(k);
      const ctrl = has("ctrl") || (has("mod") && !mac), meta = has("meta") || (has("mod") && mac), alt = has("alt");
      whileLive(live, document, "keydown", (e) => {
        if (e.isComposing || e.defaultPrevented || e.ctrlKey !== ctrl || e.metaKey !== meta || e.altKey !== alt) return;
        // "?" needs Shift on many keyboards, so it only counts with letters and named keys.
        const same = e.key.toLowerCase() === key || (alt && e.code.toLowerCase() === "key" + key);
        if (!same || ((has("shift") || /^([a-z]|\w{2,})$/.test(key)) && e.shiftKey !== has("shift"))) return;
        if (!ctrl && !meta && !alt && inField(e)) return;
        const over = root.querySelector("dialog:modal");
        if (over && !over.contains(n)) return;
        e.preventDefault();
        if (!e.repeat) tell(combo);
      });
    },
    // Keys held anywhere on the page. When the window is left, no key-up comes, so all are let go.
    "+held"(n, tell, live, codes) {
      const mine = new Set(codes.split(" ")), down = new Set(), say = () => tell([...down].join(" "));
      whileLive(live, document, "keydown", (e) => {
        if (!mine.has(e.code) || e.ctrlKey || e.metaKey || e.altKey || inField(e)) return;
        e.preventDefault();
        if (!down.has(e.code)) { down.add(e.code); say(); }
      });
      whileLive(live, document, "keyup", (e) => { if (down.delete(e.code)) say(); });
      whileLive(live, window, "blur", () => { if (down.size) { down.clear(); say(); } });
    },
    "+window"(n, tell, live) {
      whileLive(live, window, "blur", () => tell("false"));
      whileLive(live, window, "focus", () => tell("true"));
    },
    "+page"(n, tell, live) {
      whileLive(live, document, "scroll", calm(() => tell(whole(html.scrollLeft, html.scrollTop, html.scrollWidth, html.scrollHeight, html.clientWidth, html.clientHeight))).later);
    },
    // Only while the app wants them and there is something to see.
    "+frame"(n, tell, live) {
      let loop = 0, last = 0, seen = true;
      const run = () => {
        const on = seen && live() && n.dataset.frames === "on";
        if (on) loop ||= requestAnimationFrame(next); else last = 0;
        return on;
      };
      const next = (now) => {
        loop = 0;
        if (!run()) return;
        const took = last && Math.min(0.1, (now - last) / 1000);
        last = now;
        if (took) tell(String(took));
      };
      const sight = new IntersectionObserver((all) => { if (!live()) return sight.disconnect(); seen = all.at(-1).isIntersecting; run(); });
      sight.observe(n);
      new MutationObserver(run).observe(n, { attributeFilter: ["data-frames"] });
      run();
    },
    "+seen"(n, tell, live) {
      let was;
      const eye = new IntersectionObserver((all) => {
        if (!live()) return eye.disconnect();
        const now = String(all.at(-1).isIntersecting);
        if (now !== was) tell(was = now);
      });
      eye.observe(n);
    },
    // Half a screen before the element, also in a part that scrolls by itself. Each new `data-near` looks again.
    "+near"(n, tell, live) {
      let root = n.parentElement;
      while (root && !/auto|scroll/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
      const eye = new IntersectionObserver((all) => { if (!live()) eye.disconnect(); else if (all.at(-1).isIntersecting && n.dataset.near) tell("near"); },
        { root: root && root !== document.scrollingElement && root !== document.body ? root : null, rootMargin: "50% 0px" });
      eye.observe(n);
      new MutationObserver(() => { eye.unobserve(n); eye.observe(n); }).observe(n, { attributeFilter: ["data-near"] });
    },
    // A press may be near. While the second part of the app is on its way, asking the app would make
    // everything wait for it.
    "+soon"(n, tell) {
      let timer;
      const now = async () => { clearTimeout(timer); if (!navigator.connection?.saveData) { await rest(); tell(""); } };
      n.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") timer = setTimeout(now, 65); });
      n.addEventListener("pointerleave", () => clearTimeout(timer));
      n.addEventListener("pointerdown", now, { passive: true });
      n.addEventListener("focusin", now);
    },
    "+size"(n, tell, live) {
      const ruler = new ResizeObserver(() => { if (live()) tell(place(n)); else ruler.disconnect(); });
      ruler.observe(n);
    },
    "+scroll"(n, tell) {
      const moves = calm(() => tell(whole(n.scrollLeft, n.scrollTop, n.scrollWidth, n.scrollHeight, n.clientWidth, n.clientHeight)));
      n.addEventListener("scroll", moves.later, { passive: true });
    },
    "+screen"(n, tell, live) {
      let was;
      const dark = media("(prefers-color-scheme: dark)"), touch = media("(pointer: coarse)");
      const look = () => {
        const now = `${innerWidth} ${innerHeight} ${dark.matches ? "d" : ""}${still.matches ? "s" : ""}${touch.matches ? "t" : ""}${document.hidden ? "h" : ""}`;
        if (now !== was) tell(was = now);
      };
      const soon = calm(look);
      whileLive(live, window, "resize", soon.later);
      for (const m of [dark, touch, still]) whileLive(live, m, "change", look);
      whileLive(live, document, "visibilitychange", look);
      look();
    },
    "+media"(n, tell, live, query) {
      const m = media(query);
      whileLive(live, m, "change", () => tell(String(m.matches)));
      tell(String(m.matches));
    },
    // How many halves of the time have passed, told only while someone looks; and "back" with the connection.
    "+fresh"(n, tell, live, seconds) {
      let since = Date.now();
      const half = seconds * 500, look = () => {
        const passed = Math.floor((Date.now() - since) / half + 0.05);
        if (document.hidden || !navigator.onLine || passed < 1) return;
        since = Date.now();
        tell(String(passed));
      };
      const clock = setInterval(() => { if (live()) look(); else clearInterval(clock); }, half);
      whileLive(live, document, "visibilitychange", look);
      whileLive(live, window, "online", () => { since = Date.now(); tell("back"); });
    },
    "+tabs"(n, tell, live, topic) {
      whileLive(live, channel(topic), "message", (e) => { if (typeof e.data === "string") tell(e.data); });
    },
    "+drop"(n, tell) {
      const files = (e) => e.dataTransfer?.types.includes("Files");
      n.addEventListener("dragover", (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; n.setAttribute("data-over", ""); } });
      n.addEventListener("dragleave", (e) => { if (!n.contains(e.relatedTarget)) n.removeAttribute("data-over"); });
      n.addEventListener("drop", (e) => {
        n.removeAttribute("data-over");
        if (!files(e)) return;
        e.preventDefault();
        n.files = e.dataTransfer.files;
        tell(choose(n));
      });
    },
  };

  function pointer(n, phase, e, from) {
    const box = n.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    let over = "";
    for (const m of document.elementsFromPoint(x, y)) {
      if (n.contains(m)) continue;
      const zone = m.closest("[data-drop]");
      if (zone && zone !== n) { over = zone.dataset.drop; break; }
    }
    return `${phase} ${whole(e.pointerId, x - box.left - n.clientLeft, y - box.top - n.clientTop, x - from[0], y - from[1], box.width, box.height)} ${e.pointerType || "mouse"} ${whole(e.pressure * 100)} ${held(e)} ${encodeURIComponent(over.toWellFormed())}`;
  }
  const place = (n) => { const b = n.getBoundingClientRect(); return whole(b.left, b.top, b.width, b.height, innerWidth, innerHeight); };

  // Listen on something that outlives the element, for as long as the element is there.
  function whileLive(live, on, type, run) {
    on.addEventListener(type, function hear(e) { if (live()) run(e); else on.removeEventListener(type, hear); });
  }
  const channels = new Map();
  function channel(topic) {
    if (!channels.has(topic)) channels.set(topic, new BroadcastChannel("platelix " + topic));
    return channels.get(topic);
  }

  const find = (id) => { const n = document.getElementById(id); return n && root.contains(n) ? n : null; };
  const does = {
    scroll(tag, id, near) { (id ? find(id) : html)?.scrollIntoView({ behavior: still.matches ? "auto" : "smooth", ...(near && { block: "nearest", inline: "start" }) }); },
    // Only what a style sheet reads.
    mark(tag, name, value) { if (/^data-[a-z0-9-]+$/.test(name)) html.setAttribute(name, value); else console.warn("Platelix: cx.mark_page takes a name that begins with data-"); },
    theme(tag, to) { if (to) html.dataset.theme = to; else delete html.dataset.theme; html.style.colorScheme = to; },
    early(tag, url) {
      for (const [old, it] of ahead) if (Date.now() - it.at > SOON) ahead.delete(old);
      if (ahead.has(url)) return;
      const extra = carried(url);
      ahead.set(url, { at: Date.now(), asked: JSON.stringify(extra), res: fetch(under(url), { priority: "low", ...extra }).catch(() => {}) });
    },
    select(tag, id) { const n = find(id); n?.focus(); n?.select?.(); },
    measure(tag, id) { const n = find(id); reply(tag, n ? place(n) : "", n ? 200 : 0); },
    fullscreen: (tag, id) => attempt(tag, () => (id ? find(id).requestFullscreen() : document.exitFullscreen())),
    share: (tag, title, text, url) => attempt(tag, () => navigator.share({ ...(title && { title }), ...(text && { text }), ...(url && { url: new URL(under(url), location.href).href }) })),
    fonts: (tag) => attempt(tag, () => document.fonts.ready),
    tell(tag, to, text) { document.dispatchEvent(new CustomEvent("platelix-tell", { detail: { to, text } })); },
    broadcast(tag, topic, text) { channel(topic).postMessage(text); },
    popover(tag, id, what) { const n = find(id); if (n?.popover && n.matches(":popover-open") !== (what === "show")) n.togglePopover(); },
  };
  async function attempt(tag, run) {
    let status = 200;
    try { await run(); } catch { await (status = 0); }
    reply(tag, "", status);
  }

  // Elements that run, load or restyle something beyond themselves.
  const OUT = "script, style, link, meta, base, iframe, frame, frameset, object, embed, applet, template, noscript, portal, fencedframe";
  return {
    listen(n, id, scope, slot, type) {
      // It may have gone while this file was loading.
      if (at(id) !== n) return;
      const cut = type.indexOf(" ");
      const live = () => at(id) === n;
      events[cut < 0 ? type : type.slice(0, cut)](n, (text) => { if (live()) send(id, scope, slot, text); }, live, cut < 0 ? "" : type.slice(cut + 1));
    },
    run(what, ...given) { does[what](...given); },
    // Nothing in a template runs or loads, so what must not is taken out before it gets to the page.
    html(n, marked) {
      const t = document.createElement("template");
      t.innerHTML = marked.slice(1);
      for (const x of t.content.querySelectorAll("*")) {
        if (x.matches(OUT) || /(^|:)script$/i.test(x.localName)) { x.remove(); continue; }
        for (const a of [...x.attributes]) if (refused(x.localName, a.name.toLowerCase(), a.value)) x.removeAttribute(a.name); else a.value = based(a.name.toLowerCase(), a.value);
      }
      n.replaceChildren(t.content);
    },
  };
}
