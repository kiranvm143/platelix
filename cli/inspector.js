// The inspector's half in the page. `platelix dev` puts it before the app; a build never has it.
// It stands between js/platelix.js and the app's WebAssembly, so neither of them knows of it.
// Whatever comes from the app is only ever set as text.
(() => {
  const { key } = document.currentScript.dataset;
  const KEEP = "platelix-kept", SHORTCUT = "Alt+Shift+P";
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const apps = [];

  // Only a reload that we started leaves something here, and it is used once.
  let kept = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEEP));
    sessionStorage.removeItem(KEEP);
  } catch {}
  if (kept?.url !== location.href) kept = null;

  // --- between the runtime and the app ---

  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = async function (code, imports) {
    const got = await instantiate.call(WebAssembly, code, imports);
    if (!got.instance?.exports.platelix_watch_open) return got;
    const past = kept?.pasts[apps.length] ?? "";
    // If the past cannot be done again, the app starts afresh in an instance that knows nothing of it.
    const spare = past ? (await instantiate.call(WebAssembly, got.module, imports)).exports : null;
    const app = watched(got.instance.exports, spare, past);
    app.module = got.module;
    apps.push(app);
    return { module: got.module, instance: { exports: app.exports } };
  };

  // After a failure the runtime makes the app a new instance, fills its memory and does the last
  // events again. The inspector's own state is in that memory too, so it goes along.
  const Instance = WebAssembly.Instance;
  WebAssembly.Instance = function (module, imports) {
    const fresh = new Instance(module, imports), app = apps.find((a) => a.module === module);
    if (!app) return fresh;
    app.renew(fresh.exports);
    return { exports: app.exports };
  };
  WebAssembly.Instance.prototype = Instance.prototype;

  function watched(x, spare, past) {
    let handle = 0, moved = null, running = null, again = false;
    const put = (bytes) => {
      const p = x.blood_alloc(bytes.length || 1, 16) >>> 0;
      if (!p) throw new Error("Platelix: out of memory");
      new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
      return p;
    };
    const free = (p, bytes) => x.blood_free(p, bytes.length || 1);
    const read = (p, n) => new Uint8Array(x.memory.buffer, p, n).slice();
    function ask(what) {
      const q = encoder.encode(what), at = put(q);
      const n = x.platelix_watch_ask(handle, at, q.length) >>> 0;
      free(at, q);
      if (!n) return "";
      const room = { length: n }, to = x.blood_alloc(n, 16) >>> 0;
      x.platelix_watch_answer(handle, to, n);
      const text = decoder.decode(read(to, n));
      free(to, room);
      return text;
    }
    function open(p, n) {
      const data = read(p, n);
      // An island: the inspector is for an app that runs as a whole.
      if (data[0] === 1) {
        Object.assign(doors, { platelix_open: null, platelix_event: null, platelix_frame: null, blood_free: null });
        apps.splice(apps.indexOf(app), 1);
        return x.platelix_open(p, n);
      }
      const start = (from, was) => {
        const bytes = encoder.encode(was), at = put(bytes);
        handle = x.platelix_watch_open(from, n, at, bytes.length);
        free(at, bytes);
      };
      if (!past) { start(p, ""); return handle; }
      try {
        start(p, past);
        app.again = JSON.parse(ask("again"));
      } catch (e) {
        if (!(e instanceof WebAssembly.RuntimeError)) throw e;
        app.again = { state: "lost", steps: 0, why: "the new code stopped while it was done again", renamed: [] };
      }
      if (app.again.state === "lost") {
        x = spare;
        // Not to be tried once more, should the app start again after a failure.
        past = "";
        x.__wasm_call_ctors?.();
        // The runtime frees what it allocated in the other instance.
        moved = { from: p, to: put(data) };
        start(moved.to, "");
      }
      return handle;
    }
    /** What the last event did, once the page has its changes. */
    function finish() {
      if (!running) return;
      const { took, drawn } = running;
      running = null;
      const page = drawn ? performance.now() - drawn : 0;
      const text = ask("note");
      if (!text) return;
      const note = JSON.parse(text);
      note.took = { app: round(took), page: round(page) };
      note.text += `  Took ${note.took.app} ms in the app, with the inspector's notes, and ${note.took.page} ms on the page.\n`;
      noted(app, note);
    }
    function event(h, scope, slot, status, p, n) {
      finish();
      if (app.deaf) return 0;
      // Done before, and told before. The memory may be from before the last note was taken.
      if (again) {
        ask("note");
        x.platelix_watch_begin(h, scope, slot);
        const size = x.platelix_watch_event(h, scope, slot, status, p, n);
        ask("note");
        return size;
      }
      x.platelix_watch_begin(h, scope, slot);
      const what = ask("event"), from = performance.now();
      let size;
      try { size = x.platelix_watch_event(h, scope, slot, status, p, n); } catch (e) {
        noted(app, { event: "stopped", on: `in ${what}`, node: 0, input: "", changed: [], ran: [], rest: 0, stopped: true, text: `The app failed in this event, which was undone: ${what}. The browser's console says where.\n` });
        app.stopped = true;
        throw e;
      }
      running = { took: performance.now() - from, drawn: 0 };
      queueMicrotask(finish);
      return size;
    }
    function frame(h, to, room) {
      const n = x.platelix_watch_frame(h, to, room);
      if (running && n >>> 0 <= room >>> 0) running.drawn = performance.now();
      return n;
    }
    const doors = {
      platelix_open: open,
      platelix_event: event,
      platelix_frame: frame,
      __wasm_call_ctors: () => x.__wasm_call_ctors?.(),
      blood_free: (p, n) => { if (moved && p >>> 0 === moved.from) { x.blood_free(moved.to, n); moved = null; } else x.blood_free(p, n); },
    };
    const app = {
      exports: new Proxy({}, { get: (_, k) => doors[k] ?? x[k] }),
      renew(exports) {
        x = exports;
        running = moved = null;
        again = true;
        // The events are done again at once, before anything else can run.
        queueMicrotask(() => { again = false; app.stopped = false; });
      },
      ask, again: null, deaf: false, stopped: false, root: null, nodes: () => [],
    };
    return app;
  }
  const round = (ms) => Math.round(ms * 100) / 100;

  // --- telling the server, for agents ---

  let outbox = [], sending = false;
  async function report(what) {
    outbox.push(what);
    if (sending) return;
    sending = true;
    await null;
    while (outbox.length) {
      const said = outbox;
      outbox = [];
      try { await fetch("/__platelix/why", { method: "POST", headers: { "x-platelix-key": key }, body: JSON.stringify(said) }); } catch {}
    }
    sending = false;
  }
  report({ start: { address: location.pathname + location.search, state: kept ? "" : "fresh" } });

  const notes = [];
  function noted(app, note) {
    note.app = apps.indexOf(app);
    notes.push(note);
    if (notes.length > 200) notes.shift();
    report({ note });
    panel?.add(app, note);
  }

  // --- keeping the place over an edit ---

  const TYPED = new Set(["text", "search", "url", "tel", "email", "number", "date", "time", "datetime-local", "month", "week", "textarea"]);
  const called = (n) => n.getAttribute("aria-label") || [...n.labels ?? []].map((l) => l.textContent.trim()).join(" ") || n.getAttribute("placeholder") || n.getAttribute("name") ||
    (/^(BUTTON|A|SUMMARY)$/.test(n.tagName) ? n.textContent.trim() : "") || n.id || n.className?.baseVal || n.className || "";
  const alike = (n) => [...n.ownerDocument.getElementsByTagName(n.localName)].filter((m) => called(m) === called(n) && m.type === n.type);
  /** An element, told so that it can be found in a page built from other code. */
  const tell = (n) => { const all = alike(n); return { tag: n.localName, type: n.type ?? "", name: called(n), nth: all.indexOf(n), of: all.length }; };
  function found({ tag, type, name, nth, of }) {
    const all = [...document.getElementsByTagName(tag)].filter((m) => called(m) === name && (m.type ?? "") === type);
    return all.length === of ? all[nth] : undefined;
  }

  function reload() {
    const place = { url: location.href, pasts: [], panel: !!panel, scroll: [scrollX, scrollY], areas: [], fields: [], cursor: null };
    try {
      for (const app of apps) place.pasts.push(app.stopped ? JSON.stringify({ data: "", steps: [], broken: "the app had stopped" }) : app.ask("past"));
    } catch { Object.assign(place, { pasts: [], lost: "the app had stopped" }); }
    for (const { root } of apps) {
      if (!root) continue;
      for (const n of root.querySelectorAll("*")) {
        if (n.scrollTop > 0 || n.scrollLeft > 0) place.areas.push([tell(n), n.scrollLeft, n.scrollTop]);
        if (TYPED.has(n.type) && n.value !== n.defaultValue) place.fields.push([tell(n), n.value]);
      }
      const at = document.activeElement;
      if (at && at !== root && root.contains(at)) {
        let from = null, to = null;
        try { from = at.selectionStart; to = at.selectionEnd; } catch {}
        place.cursor = [tell(at), from, to];
      }
    }
    try { sessionStorage.setItem(KEEP, JSON.stringify(place)); } catch {
      // Too much to keep. The page still finds its scroll position and what is typed.
      try { sessionStorage.setItem(KEEP, JSON.stringify({ ...place, pasts: [], lost: "there was too much to keep" })); } catch {}
    }
    location.reload();
  }

  function restore(app) {
    const { fields, cursor, areas, scroll } = kept, same = app.again?.state === "kept";
    const until = performance.now() + 3000;
    let over = false, aimed = false;
    const stop = () => { over = true; };
    const signs = ["wheel", "touchstart", "keydown", "pointerdown"];
    for (const s of signs) addEventListener(s, stop, { once: true, passive: true, capture: true });
    (function step() {
      if (over) return;
      for (const f of [...fields]) {
        const n = found(f[0]);
        if (!n || !app.root.contains(n)) continue;
        fields.splice(fields.indexOf(f), 1);
        if (n.value === f[1]) continue;
        const hears = n.$input !== undefined;
        // The app has done its events again, so what it says is in this field is right.
        if (same && hears) continue;
        n.value = f[1];
        if (hears) n.dispatchEvent(new Event("input", { bubbles: true }));
        // The browser sends no `change` for what a script typed.
        else if (n.$change !== undefined) n.addEventListener("blur", () => { if (n.value === f[1]) n.dispatchEvent(new Event("change", { bubbles: true })); }, { once: true });
      }
      const n = !aimed && cursor && found(cursor[0]);
      if (n && app.root.contains(n)) {
        aimed = true;
        // The cursor was already there as far as the app knows.
        app.deaf = same;
        try {
          n.focus({ preventScroll: true });
          if (cursor[1] !== null) n.setSelectionRange(cursor[1], cursor[2]);
        } catch {} finally { app.deaf = false; }
      }
      for (const a of [...areas]) {
        const m = found(a[0]);
        if (!m) continue;
        m.scrollTo({ left: a[1], top: a[2], behavior: "instant" });
        if (Math.abs(m.scrollTop - a[2]) < 2) areas.splice(areas.indexOf(a), 1);
      }
      scrollTo({ left: scroll[0], top: scroll[1], behavior: "instant" });
      const there = Math.abs(scrollY - scroll[1]) < 2;
      if ((there && !fields.length && !areas.length && (aimed || !cursor)) || performance.now() > until) { for (const s of signs) removeEventListener(s, stop, { capture: true }); return; }
      requestAnimationFrame(step);
    })();
  }

  function mounted(root, nodes) {
    const app = apps.find((a) => !a.root);
    if (!app) return;
    Object.assign(app, { root, nodes });
    if (!kept) return;
    if (kept.panel && !panel) openPanel(false);
    if (kept.lost) app.again = { state: "lost", steps: 0, why: kept.lost, renamed: [] };
    const { again } = app;
    if (again) report({ start: { address: location.pathname + location.search, state: again.state, steps: again.steps, why: again.why, renamed: again.renamed } });
    // After the first `on_route`, which is already in the queue.
    setTimeout(() => {
      restore(app);
      if (again?.state === "lost") tellPerson(`Started afresh after the edit: ${again.why}. What was typed was typed again.`);
      else if (again?.steps) tellPerson(`State kept: the ${again.steps === 1 ? "one event" : `${again.steps} events`} since the start ran again on the new code.${again.renamed.length ? ` Taken for the same: ${again.renamed.join("; ")}.` : ""}`, true);
    });
  }

  // --- what a person sees ---

  const make = (tag, attrs = {}, ...inside) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (v !== undefined) n.setAttribute(k, v);
    n.append(...inside);
    return n;
  };
  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel, .notice { position: fixed; z-index: 2147483646; background: #17131a; color: #f6eef2; font: 14px/1.5 system-ui, sans-serif; }
    .panel { inset: auto 0 0 0; height: min(44vh, 30rem); border: 0 solid #ff4d61; border-top-width: 3px; display: flex; flex-direction: column; }
    .panel.top { inset: 0 0 auto 0; border-width: 0 0 3px; }
    header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 12px; }
    h2, h3 { font-size: 14px; margin: 0; }
    h2 { margin-right: auto; }
    h3 { margin-bottom: 6px; }
    button { font: inherit; color: inherit; background: #2c2430; border: 1px solid #8d7f93; border-radius: 6px; padding: 3px 10px; min-height: 26px; cursor: pointer; }
    button:hover { background: #40354a; }
    button[aria-pressed="true"], button[aria-current="true"] { background: #f6eef2; color: #17131a; }
    :focus-visible { outline: 3px solid #ffd166; outline-offset: 1px; }
    .columns { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(10rem, 1fr) 2fr; border-top: 1px solid #40354a; }
    .events, .details { overflow: auto; padding: 8px 12px; min-width: 0; }
    .events { border-right: 1px solid #40354a; }
    ol, ul { margin: 0; padding: 0; list-style: none; }
    .events button { display: block; width: 100%; text-align: left; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .details li { padding: 6px 0; border-bottom: 1px solid #40354a; overflow-wrap: anywhere; }
    .details p { margin: 0 0 6px; overflow-wrap: anywhere; }
    .why { color: #d9c9d3; }
    .status { margin: 0; padding: 4px 12px; border-top: 1px solid #40354a; min-height: 30px; }
    .notice { left: 12px; bottom: 12px; max-width: min(34rem, calc(100vw - 24px)); padding: 10px 14px; border-left: 4px solid #ff4d61; border-radius: 6px; overflow-wrap: anywhere; }
    .notice button { margin: 8px 8px 0 0; }
    .box { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #ff4d61; background: rgb(255 77 97 / .12); border-radius: 3px; }
    @media (max-width: 40rem) { .columns { grid-template-columns: 1fr; grid-template-rows: 1fr 2fr; } .events { border-right: 0; border-bottom: 1px solid #40354a; } }`;
  let host, shadow;
  function shell() {
    if (!host) {
      host = document.createElement("div");
      shadow = host.attachShadow({ mode: "open" });
      // Not a <style>, which the page's own policy could refuse.
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      shadow.adoptedStyleSheets = [sheet];
      // In a dialog, it is inside the app's root, which is not to hear of it.
      for (const t of ["click", "dblclick", "input", "change", "submit", "keydown", "keyup", "pointerdown", "pointerup", "focusin", "focusout"]) host.addEventListener(t, (e) => e.stopPropagation());
    }
    // A dialog over the page makes everything outside it inert, so go inside.
    const into = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.documentElement;
    if (host.parentNode !== into) {
      const had = shadow.activeElement;
      into.append(host);
      had?.focus({ preventScroll: true });
    }
    return shadow;
  }

  function tellPerson(text, canUndo = false) {
    const box = make("div", { class: "notice", role: "status" });
    const close = () => { box.remove(); };
    let timer;
    const wait = () => { clearTimeout(timer); timer = setTimeout(close, 10000); };
    shell().append(box);
    // Said by a screen reader only if it comes after the element that says it.
    setTimeout(() => {
      box.append(make("div", {}, text));
      if (canUndo) box.append(make("button", { type: "button", onclick: () => location.reload() }, "Start afresh"));
      box.append(make("button", { type: "button", onclick: close }, "Dismiss"));
    }, 50);
    for (const t of ["pointerenter", "focusin"]) box.addEventListener(t, () => clearTimeout(timer));
    for (const t of ["pointerleave", "focusout"]) box.addEventListener(t, wait);
    wait();
  }

  /** Where a node is on the screen; for a marker of a list, where its parent is. */
  function place(n) {
    if (!n?.isConnected) return null;
    if (n.nodeType === 8) n = n.parentElement;
    if (n.nodeType === 1) return n.getBoundingClientRect();
    const range = document.createRange();
    range.selectNode(n);
    return range.getBoundingClientRect();
  }
  function mark(rect) {
    const b = make("div", { class: "box", "aria-hidden": "true" });
    Object.assign(b.style, { left: `${rect.left - 3}px`, top: `${rect.top - 3}px`, width: `${rect.width + 6}px`, height: `${rect.height + 6}px` });
    shadow.append(b);
    return b;
  }
  function flash(nodes) {
    const boxes = nodes.slice(0, 100).map(place).filter((r) => r && (r.width || r.height)).map(mark);
    setTimeout(() => { for (const b of boxes) b.remove(); }, 1200);
  }

  // Room under the page, so that all of it can be scrolled clear of the panel.
  const room = new CSSStyleSheet();
  let edge = "bottom";
  const leaveRoom = () => room.replaceSync(`html { padding-${edge}: min(44vh, 30rem) !important; scroll-padding-${edge}: min(44vh, 30rem) !important; }`);
  let panel = null;
  function openPanel(enter = true) {
    let showing = true, picking = null, current = null;
    const back = document.activeElement;
    const list = make("ol"), details = make("div", { class: "details", role: "region", "aria-label": "Details", tabindex: "0" });
    const status = make("p", { class: "status", role: "status" });
    const pickButton = make("button", { type: "button", "aria-pressed": "false", onclick: () => (picking ? stopPicking() : pick()) }, "Pick an element");
    const showButton = make("button", { type: "button", "aria-pressed": "true", onclick: () => { showing = !showing; showButton.setAttribute("aria-pressed", showing); } }, "Highlight what changes");
    const other = () => (edge === "bottom" ? "top" : "bottom");
    const moveButton = make("button", { type: "button", onclick: () => { edge = other(); settle(); } }, "");
    const settle = () => { box.classList.toggle("top", edge === "top"); moveButton.textContent = `Move to the ${other()}`; leaveRoom(); };
    const box = make("section", { class: "panel", "aria-labelledby": "title" },
      make("header", {}, make("h2", { id: "title" }, "Platelix inspector"), pickButton, showButton,
        make("button", { type: "button", onclick: derived }, "Derived values"), moveButton,
        make("button", { type: "button", onclick: close }, "Close")),
      make("div", { class: "columns" }, make("nav", { class: "events", "aria-label": "Events, newest first" }, list), details), status);
    box.addEventListener("keydown", (e) => { if (e.key === "Escape" && !picking) { e.preventDefault(); close(); } });

    const title = (note) => `${note.event}${note.on ? ` ${note.on}` : ""}${note.input ? ` ${note.input}` : ""}`;
    const why = (signals) => signals.map((s) => (s.by ? `${s.name}, set by ${s.by}` : s.name)).join("; ");
    const show = (node) => (node && node.isConnected ? [" ", make("button", { type: "button", onclick: () => flash([node]) }, "Show")] : []);

    function select(button) {
      current?.removeAttribute("aria-current");
      current = button;
      button?.setAttribute("aria-current", "true");
    }
    function explain(app, note, button) {
      select(button);
      const rows = note.ran.map((r) => {
        const what = r.kind.startsWith("derived value") ? (r.set.length ? `it set ${r.set.join(", ")}` : "it set nothing new")
          : !r.changed ? "the same as before, so the page was left alone"
          : r.kind === "list" ? r.now : `"${r.was}" became "${r.now}"`;
        const name = r.kind === "list" ? `each or when in ${r.on}` : r.on ? `${r.kind} of ${r.on}` : r.kind;
        return make("li", {}, make("strong", {}, name), `: ${what}`, ...show(app.nodes()[r.node]), make("div", { class: "why" }, `Why it ran: ${why(r.because)}`));
      });
      details.replaceChildren(make("h3", {}, title(note)));
      if (note.stopped) { details.append(make("p", {}, note.text)); return; }
      details.append(
        make("p", {}, note.changed.length ? `The handler changed ${note.changed.map((c) => c.name + (c.followers ? "" : " (nothing on the page follows it)")).join(", ")}.` : "The handler changed no signal, so nothing on the page ran."),
        make("p", {}, `${note.took.app} ms in the app, with the inspector's notes; ${note.took.page} ms on the page. ${note.rest} other parts did not run.`),
        make("ul", {}, ...rows));
    }
    function parts(app, name, ids) {
      const all = JSON.parse(app.ask(ids ? `about ${ids.join(" ")}` : "derived"));
      select(null);
      details.replaceChildren(make("h3", {}, name));
      if (!all.length) details.append(make("p", {}, "Nothing here follows a signal or handles an event."));
      details.append(make("ul", {}, ...all.map((b) => {
        const handler = b.kind.startsWith("handler"), last = [...notes].reverse().find((n) => apps[n.app] === app && n.ran.some((r) => ids && r.node === b.node && (r.kind === b.kind || (r.kind === "list" && b.kind === "each or when"))));
        const ran = last?.ran.find((r) => r.node === b.node && (r.kind === b.kind || r.kind === "list"));
        return make("li", {}, make("strong", {}, b.kind), handler || !ids ? "" : ` is "${b.now}"`,
          make("div", { class: "why" }, handler ? "Runs when the event comes." : b.follows.length ? `Follows ${b.follows.join(", ")}.` : "Follows no signal, so it never runs again."),
          ...(ran ? [make("div", { class: "why" }, `Last ran for ${title(last)}, because of ${why(ran.because)}.`)] : []));
      })));
    }
    function derived() {
      const app = apps[0];
      if (!app?.root) { say("No app has started on this page."); return; }
      parts(app, "Derived values", null);
      details.focus();
    }
    const say = (text) => { status.textContent = text; };

    // --- picking ---
    const inApp = (n) => apps.find((a) => a.root?.contains(n) && !host.contains(n));
    /** The element's own number, and those of the texts and lists right inside it. */
    function numbers(app, n) {
      const ids = [];
      app.nodes().forEach((m, i) => { if (m && i > 1 && (m === n || (m.nodeType !== 1 && m.parentNode === n))) ids.push(i); });
      return ids;
    }
    const bound = () => apps.flatMap((a) => {
      const all = new Set();
      a.nodes().forEach((m, i) => { const n = m?.nodeType === 1 ? m : m?.parentElement; if (i > 1 && n?.isConnected && a.root.contains(n)) all.add(n); });
      return [...all];
    }).filter((n) => n.getClientRects().length).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
    const label = (n) => `<${n.localName}>${called(n) ? ` ${called(n)}` : ""}`.slice(0, 80);
    function pick() {
      let at = -1, over = null, outline = null;
      const all = bound();
      const look = (n) => {
        over = n;
        outline?.remove();
        outline = n && mark(n.getBoundingClientRect());
        if (n) say(label(n));
      };
      const choose = (n) => {
        const app = inApp(n);
        stopPicking();
        if (!app) return;
        parts(app, label(n), numbers(app, n));
        flash([n]);
        details.focus();
      };
      const onMove = (e) => { const n = e.composedPath()[0]; if (inApp(n) && n !== over) look(n); };
      const onDown = (e) => { if (!e.composedPath().includes(host)) { e.preventDefault(); e.stopImmediatePropagation(); } };
      const onClick = (e) => {
        if (e.composedPath().includes(host)) return;
        onDown(e);
        choose(e.target);
      };
      const onKey = (e) => {
        const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (e.key === "Escape") { stopPicking(); say("Nothing was picked."); }
        else if (by && all.length) {
          at = (at + by + all.length + (at < 0 && by < 0 ? 1 : 0)) % all.length;
          all[at].scrollIntoView({ block: "nearest" });
          look(all[at]);
        } else if (e.key === "Enter" && over) choose(over);
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const on = [["pointermove", onMove], ["pointerdown", onDown], ["pointerup", onDown], ["mousedown", onDown], ["mouseup", onDown], ["click", onClick], ["keydown", onKey]];
      for (const [t, f] of on) addEventListener(t, f, true);
      picking = () => { for (const [t, f] of on) removeEventListener(t, f, true); outline?.remove(); };
      pickButton.setAttribute("aria-pressed", "true");
      say("Click an element, or go through them with the arrow keys and press Enter. Escape stops.");
    }
    function stopPicking() {
      picking?.();
      picking = null;
      pickButton.setAttribute("aria-pressed", "false");
      say("");
    }

    function row(app, note) {
      const b = make("button", { type: "button", onclick: () => explain(app, note, b) }, title(note));
      list.prepend(make("li", {}, b));
      while (list.children.length > 200) list.lastChild.remove();
      return b;
    }
    function add(app, note) {
      shell();
      const b = row(app, note);
      // Someone reading an older one, or a picked element, is not disturbed.
      if (!details.contains(shadow.activeElement)) explain(app, note, b);
      if (showing) flash(note.ran.filter((r) => r.changed && r.node).map((r) => app.nodes()[r.node]));
    }
    function close() {
      stopPicking();
      box.remove();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== room);
      panel = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
    }
    shell().append(box);
    settle();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, room];
    panel = { add, close };
    let last;
    for (const n of notes) last = [apps[n.app], n, row(apps[n.app], n)];
    if (last) explain(...last); else details.append(make("p", {}, "Use the app, and each event shows here with everything that ran because of it."));
    if (!apps.length) say("No app has started on this page, or the terminal says why it runs without the inspector.");
    if (enter) pickButton.focus({ preventScroll: true });
  }
  addEventListener("keydown", (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyP") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (panel) panel.close(); else openPanel();
  }, true);
  console.info(`Platelix: ${SHORTCUT} opens the inspector.`);

  globalThis.__platelix = { mounted, reload };
})();
