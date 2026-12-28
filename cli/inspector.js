// The inspector's half in the page. `platelix dev` puts it before the app; a build never has it.
// It stands between js/platelix.js and the app's WebAssembly, so neither of them knows of it.
// Whatever comes from the app is only ever set as text.
(() => {
  const { key } = document.currentScript.dataset;
  const MARK = "data-platelix-line", began = location.href;
  const KEEP = "platelix-kept", SHORTCUT = "Alt+Shift+P";
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const apps = [];

  // This page may be a picture of an earlier point, in a frame of the real one: see `rewind`.
  let picture = null;
  try { if (frameElement?.hasAttribute("data-platelix-picture")) picture = parent.__platelix.picture; } catch {}
  if (picture) freeze();

  // Only a reload that we started leaves something here, and it is used once.
  let kept = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEEP));
    sessionStorage.removeItem(KEEP);
  } catch {}
  if (kept?.url !== location.href || picture) kept = null;

  /** Nothing in a picture may reach a server or lead anywhere. It loads its own files, and no more. */
  function freeze() {
    const file = /\.(?:m?js|css|wasm|json|svg|png|jpe?g|gif|webp|avif|ico|woff2?|webmanifest)$/i, get = window.fetch;
    window.fetch = (what, init) => {
      const url = new URL(what?.url ?? what, location.href), method = init?.method ?? what?.method ?? "GET";
      return method === "GET" && url.origin === location.origin && file.test(url.pathname) && !url.pathname.startsWith("/__platelix/") ? get(what, init) : new Promise(() => {});
    };
    class Quiet extends EventTarget { readyState = 0; bufferedAmount = 0; close() {} send() {} }
    window.EventSource = window.WebSocket = Quiet;
    XMLHttpRequest.prototype.send = () => {};
    navigator.sendBeacon = () => true;
    window.open = () => null;
    const hold = (e) => {
      e.stopImmediatePropagation();
      // Scrolling is all that is left to do here.
      if (e.type !== "keydown" || ["Enter", " "].includes(e.key)) e.preventDefault();
    };
    for (const t of ["click", "auxclick", "dblclick", "contextmenu", "submit", "input", "change", "keydown", "beforeinput", "dragstart", "pointerdown", "mousedown"]) addEventListener(t, hold, true);
  }

  // --- between the runtime and the app ---

  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = async function (code, imports) {
    const got = await instantiate.call(WebAssembly, code, imports);
    if (!got.instance?.exports.platelix_watch_open) return got;
    const past = (picture ? picture.pasts[apps.length] : kept?.pasts[apps.length]) ?? "";
    // If the past cannot be done again, the app starts afresh in an instance that knows nothing of it.
    const spare = past ? (await instantiate.call(WebAssembly, got.module, imports)).exports : null;
    const app = watched(got.instance.exports, spare, past);
    app.module = got.module;
    apps.push(app);
    return { module: got.module, instance: { exports: app.exports } };
  };

  // The same by way of the other door: what is above needs the whole file.
  WebAssembly.instantiateStreaming = async (res, imports) => WebAssembly.instantiate(await (await res).arrayBuffer(), imports);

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
    let handle = 0, moved = null, running = null, again = false, failed = null;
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
      let data = read(p, n);
      // An island: the inspector is for an app that runs as a whole.
      if (data[0] === 1) {
        Object.assign(doors, { platelix_open: null, platelix_event: null, platelix_frame: null, blood_free: null });
        apps.splice(apps.indexOf(app), 1);
        return x.platelix_open(p, n);
      }
      const start = (from, was, size = n) => {
        const bytes = encoder.encode(was), at = put(bytes);
        handle = x.platelix_watch_open(from, size, at, bytes.length);
        free(at, bytes);
      };
      if (!past) { start(p, ""); return handle; }
      try {
        // A picture starts with what the page started with then, whatever the server says now.
        if (picture) { const own = encoder.encode(JSON.parse(past).data), at = put(own); start(at, past, own.length); free(at, own); app.deaf = true; }
        else start(p, past);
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
        if (failed) failed.past = null;
        x.platelix_watch_begin(h, scope, slot);
        // The app hears of its failure before we do, and may change the page then.
        if (failed && ask("event") === 'the answer "!"') { hold(); x.platelix_watch_begin(h, scope, slot); }
        const size = x.platelix_watch_event(h, scope, slot, status, p, n);
        ask("note");
        return size;
      }
      x.platelix_watch_begin(h, scope, slot);
      let what = ask("event");
      if (what === "opening an address") what = `opening ${decoder.decode(read(p, n)).replace("\n", "?").replace(/\?$/, "")}`;
      const from = performance.now();
      let size;
      try { size = x.platelix_watch_event(h, scope, slot, status, p, n); } catch (e) {
        noted(app, { event: "stopped", on: `in ${what}`, node: 0, input: "", changed: [], ran: [], rest: 0, stopped: true, text: `The app failed in this event, which was undone: ${what}. The browser's console says where.\n` });
        app.stopped = true;
        failed = { scope, slot, status, input: decoder.decode(read(p, n)), what, why: trapOf(x, e), past: null };
        throw e;
      }
      running = { took: performance.now() - from, drawn: 0 };
      queueMicrotask(finish);
      return size;
    }
    /** What was done until the event that failed, and that one. The app is where it was before it. */
    function hold() {
      try {
        ask("note");
        x.platelix_watch_begin(handle, failed.scope, failed.slot);
        failed.past = ask(`failing ${failed.status} ${failed.input}`);
      } catch { failed.past = ""; }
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
        queueMicrotask(() => {
          again = false;
          app.stopped = false;
          if (!failed) return;
          if (failed.past === null) hold();
          const it = failed;
          failed = null;
          bug(app, it);
        });
      },
      ask, again: null, deaf: false, stopped: false, root: null, nodes: () => [],
    };
    return app;
  }
  // --- a test from a failure ---

  // By the number that Blood gives each kind of failure.
  const WHY = {
    1: "a number became too big, or went below zero", 2: "a number was divided by zero", 3: "a number was shifted too far", 4: "it looked for an item that is not in the list",
    5: "a rule that the code sets for itself was broken", 6: "a rule that the code sets for itself was broken", 7: "it ran out of memory", 8: "it took too long", 9: "an assert was not true",
    10: "it cut a text in the middle of a letter", 11: "it ran out of memory", 17: "it took a value where there is none", 255: "an error was not handled",
  };
  /** What stopped the app: its kind, and the place in the code as numbers. */
  function trapOf(x, e) {
    try {
      const at = x.__blood_last_trap_ptr() >>> 0, v = new DataView(x.memory.buffer, at, 12), kind = v.getUint32(0, true);
      if (kind) return { kind, at: `${v.getInt32(4, true)} ${v.getUint32(8, true)}`, words: WHY[kind] ?? `failure ${kind}` };
    } catch {}
    return { kind: 0, at: "", words: e instanceof RangeError ? "it called itself without end" : String(e?.message ?? e) };
  }

  /** The same app in a memory of its own, which does `steps` and is then thrown away. */
  function rerun(app, past, steps) {
    const x = new Instance(app.module, {}).exports;
    x.__wasm_call_ctors?.();
    const put = (text) => {
      const bytes = encoder.encode(text), p = x.blood_alloc(bytes.length || 1, 16) >>> 0;
      new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
      return [p, bytes.length];
    };
    let handle = 0, stopped = null;
    try { handle = x.platelix_watch_open(...put(past.data), ...put(JSON.stringify({ ...past, steps }))); } catch (e) { stopped = trapOf(x, e); }
    const ask = (what) => {
      const n = x.platelix_watch_ask(handle, ...put(what)) >>> 0, to = x.blood_alloc(n || 1, 16) >>> 0;
      x.platelix_watch_answer(handle, to, n);
      return decoder.decode(new Uint8Array(x.memory.buffer, to, n));
    };
    return { stopped, ask };
  }

  /** Steps that stay or go together: going to an address, and the app hearing of it. */
  function units(steps) {
    const all = [];
    for (const s of steps) {
      const was = all.at(-1)?.at(-1);
      if (s.event === "address" && was && (was.went.length || (was.event === "address" && was.input === s.input))) all.at(-1).push(s); else all.push([s]);
    }
    return all;
  }

  /** Leave out what is not needed for the same failure, within a second and a half. */
  async function shorten(app, past, why) {
    const last = past.steps.at(-1), until = performance.now() + 1500;
    const same = ({ stopped }) => stopped && stopped.kind === why.kind && stopped.at === why.at;
    let kept = units(past.steps.slice(0, -1)), rest = performance.now();
    // Where the page was opened belongs to every test.
    const first = kept[0]?.[0].event === "address" ? kept.shift() : [];
    const fails = (some) => same(rerun(app, past, [...first, ...some.flat(), last]));
    if (!fails(kept)) return { steps: past.steps };
    for (let size = kept.length; size >= 1; size = Math.floor(size / 2)) {
      // From the end, as later steps often need earlier ones.
      for (let at = kept.length - size; at > -size; at -= size) {
        if (performance.now() > until) return { steps: [...first, ...kept.flat(), last] };
        if (performance.now() - rest > 40) { await new Promise((ok) => setTimeout(ok)); rest = performance.now(); }
        const without = [...kept.slice(0, Math.max(0, at)), ...kept.slice(at + size)];
        if (without.length < kept.length && fails(without)) kept = without;
      }
    }
    return { steps: [...first, ...kept.flat(), last] };
  }

  const quoted = (text) => JSON.stringify(text).replaceAll("$", "$$$$");
  /** A name for the test, from "click on <button> "Add"". */
  function titleOf(what) {
    const [, event, name] = /^(\S+) on <[^>]*>(?: "([^]*)")?$/.exec(what) ?? [];
    if (event === "click") return name ? `pressing "${name}" works` : "a press works";
    if (event === "submit") return "sending the form works";
    if (event) return name ? `using "${name}" works` : `${event} works`;
    return `${what} works`;
  }
  function written(app, past, steps, { title, why, notes }) {
    const { stopped, ask } = rerun(app, past, steps.slice(0, -1));
    if (stopped || JSON.parse(ask("again")).state !== "kept") return "";
    const { ok, open, lines, unsaid } = JSON.parse(ask(`bug ${JSON.stringify(steps.at(-1))}`));
    if (!ok) return "";
    const more = unsaid.length ? [`Not written down, as there is no line for it: ${unsaid.join("; ")}.`] : [];
    return [`test ${quoted(title)} {`, `    // The app failed here: ${why.words}.`, ...[...notes, ...more].map((n) => `    // ${n.replace(/\s+/g, " ")}`), `    let ${lines.length ? "p" : "_"} = ${open}`, ...lines.map((l) => `    ${l}`), "}"].join("\n");
  }

  async function bug(app, { what, why, past: text }) {
    const title = titleOf(what), box = bugBox(what, why.words);
    let past;
    try { past = JSON.parse(text); } catch { return box.none("What led to it could not be read."); }
    if (past.broken) return box.none(`${past.broken[0].toUpperCase()}${past.broken.slice(1)}, so this cannot be written as a test.`);
    try {
      const { steps } = await shorten(app, past, why);
      // What was typed in a password field is never written down, nor where the app was told of it elsewhere.
      const secret = new Set(past.steps.filter((s) => s.tag.startsWith("input:password") && s.input).map((s) => s.input)), notes = [];
      const hide = (all) => all.map((s) => (s.event !== "answer" && secret.has(s.input) ? { ...s, input: s.event.startsWith("key") ? "x" : "secret" } : s));
      if (hide(steps).some((s, i) => s !== steps[i])) {
        const { stopped } = rerun(app, past, hide(steps));
        notes.push(`A password is never written down, so "secret" stands for it.${stopped?.at === why.at ? "" : " With that the app does not fail: put in one that shows the bug."}`);
      }
      const short = written(app, past, hide(steps), { title, why, notes }), whole = steps.length < past.steps.length ? written(app, past, hide(past.steps), { title, why, notes }) : "";
      if (!short) return box.none("What led to it could not be done again, so there is no test.");
      box.test(short);
      const res = await fetch("/__platelix/bug", { method: "POST", headers: { "x-platelix-key": key }, body: JSON.stringify({ title, what, why: why.words, kind: why.kind, tests: [short, whole].filter(Boolean) }) });
      if (res.ok) box.tried(await res.json());
    } catch (e) { box.none(`No test could be made: ${e?.message ?? e}`); }
  }

  const round = (ms) => Math.round(ms * 100) / 100;

  // --- telling the server, for agents ---

  let outbox = [], sending = false;
  async function report(what) {
    // The page that an agent uses keeps its notes to itself.
    if (picture || window.name === "platelix-agent") return;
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

  /** Load the page again and go on where it was, or, with `from`, at an earlier point: `{ past, at, of, url }`. */
  function reload(from) {
    if (from) {
      try {
        const pasts = apps.map((a, i) => (i ? a.ask("past") : from.past));
        if (from.url) history.replaceState(null, "", from.url);
        sessionStorage.setItem(KEEP, JSON.stringify({ url: location.href, pasts, panel: !!panel, scroll: [0, 0], areas: [], fields: [], cursor: null, from: { at: from.at, of: from.of } }));
      } catch { return false; }
      location.reload();
      return true;
    }
    const place = { url: location.href, pasts: [], panel: !!panel, scroll: [scrollX, scrollY], areas: [], fields: [], cursor: null };
    try {
      for (const app of apps) place.pasts.push(app.stopped ? JSON.stringify({ data: "", steps: [], broken: "the app had stopped", loose: false, mode: "", later: [] }) : app.ask("past"));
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
    if (picture) { picture.ready(app.again, window); return; }
    if (!kept) return;
    if (kept.panel && !panel) openPanel(false);
    if (kept.lost) app.again = { state: "lost", steps: 0, why: kept.lost, renamed: [] };
    const { again } = app;
    if (again) report({ start: { address: location.pathname + location.search, state: again.state, steps: again.steps, why: again.why, renamed: again.renamed } });
    // After the first `on_route`, which is already in the queue.
    setTimeout(() => {
      restore(app);
      if (kept.from) { tellPerson(wentOn(kept.from, again)); return; }
      if (again?.state === "lost") tellPerson(`Started afresh after the edit: ${again.why}. What was typed was typed again.`);
      else if (again?.steps) tellPerson(`State kept: the ${again.steps === 1 ? "one event" : `${again.steps} events`} since the start ran again on the new code.${again.renamed.length ? ` Taken for the same: ${again.renamed.join("; ")}.` : ""}`, true);
    });
  }

  // --- what happened, in plain words ---

  const some = (all) => (all.length > 3 ? `${all.slice(0, 3).join(", ")} and ${all.length - 3} more` : all.join(", "));
  function wentOn({ at, of }, again) {
    if (again?.state !== "kept") return `Could not go on from step ${at}: ${again?.why || "the app had stopped"}. The app started afresh.`;
    return `You are now at step ${at} of ${of}. No server was asked anything, so what was sent before is still there.` +
      (again.failed.length ? ` These had no answer yet, and count as failed: ${some(again.failed)}.` : "") +
      (again.closed.length ? ` Live updates from ${some(again.closed)} are off until you load the page again.` : "");
  }
  const cut = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  /** A kept event, as a person would tell it. */
  function told({ event, tag, name, input, asked }) {
    const what = tag.split(/[ :]/)[0], on = name ? `"${cut(name)}"` : `<${what}>`, where = asked.split("\n")[0];
    if (event === "address") return `Opened ${input.replace("\n", "?").replace(/\?$/, "") || "the page"}`;
    if (event === "answer") return asked === "TIMER" ? "A timer ran out" : /^(LISTEN|SOCKET) /.test(where) ? `News came from ${where.slice(7).trim()}` : where ? `The answer to ${where} came` : `"${cut(tag)}" was heard`;
    if (event === "click") return `Pressed ${on}`;
    if (event === "submit") return name ? `Sent the form ${on}` : "Sent the form";
    if (event === "input" || event === "change") {
      if (/^input:(checkbox|radio)/.test(tag)) return `${input === "false" ? "Cleared" : "Ticked"} ${on}`;
      return `${what === "select" ? "Chose" : "Typed"} ${tag.startsWith("input:password") ? "something" : `"${cut(input, 30)}"`} in ${on}`;
    }
    if (event === "keydown") return `Pressed the key ${input} in ${on}`;
    return `${event} on ${on}`;
  }
  /** Where one can stop: `{ steps, text }`, the first being the start. Going where a handler led, and each letter of a word, are not stops of their own. */
  function stops(steps) {
    const out = [], same = (a, b) => a?.event === "input" && b?.event === "input" && a.tag === b.tag && a.name === b.name && a.keys === b.keys;
    // The browser's first word on where it is, a second handler for the same address, and where a handler went.
    const goes = (i) => steps[i]?.event === "address" && (steps.slice(0, i).every((s) => s.event === "address") || steps[i - 1].went.length || (steps[i - 1].event === "address" && steps[i - 1].input === steps[i].input));
    for (let i = 0; i <= steps.length; i++) {
      if (goes(i) || same(steps[i - 1], steps[i])) continue;
      let by = i - 1;
      while (goes(by)) by--;
      out.push({ steps: i, text: by < 0 ? "The start" : told(steps[by]) });
    }
    return out;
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
    .bug { width: 34rem; max-height: calc(100vh - 24px); overflow: auto; }
    .bug p { margin: 6px 0; }
    .bug summary { cursor: pointer; margin-top: 6px; }
    .bug textarea { width: 100%; margin-top: 6px; padding: 8px; background: #2c2430; color: inherit; border: 1px solid #8d7f93; border-radius: 6px; font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; }
    [hidden] { display: none !important; }
    .notice button { margin: 8px 8px 0 0; }
    label { display: block; }
    input[type=range] { width: 100%; accent-color: #ff4d61; min-height: 26px; }
    textarea { width: 100%; font: inherit; color: inherit; background: #2c2430; border: 1px solid #8d7f93; border-radius: 6px; padding: 6px 8px; margin: 2px 0 6px; }
    pre { margin: 0 0 8px; padding: 8px; background: #2c2430; border-radius: 6px; overflow: auto; font: 13px/1.45 ui-monospace, Menlo, Consolas, monospace; }
    .details li.step { border: 0; padding: 0 0 4px; }
    .step button { width: 100%; text-align: left; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; }
    .picture { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 2147483640; background: Canvas; }
    .picture.next { visibility: hidden; }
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

  let lastBug;
  /** Says what failed, and offers the test for it. */
  function bugBox(what, why) {
    lastBug?.remove();
    const box = lastBug = make("section", { class: "notice bug", "aria-label": "The app failed" });
    const where = make("p", {}), state = make("p", { role: "status" }, "Writing a test for it...");
    const code = make("textarea", { readonly: "", rows: 8, "aria-label": "The test", spellcheck: "false" });
    const copy = make("button", { type: "button", onclick: async () => {
      try { await navigator.clipboard.writeText(code.value + "\n"); state.textContent = "Copied. Put it in a file that ends in _tests.blood, or give it to your agent."; } catch { more.open = true; code.select(); state.textContent = "The browser did not allow copying. The test is selected: copy it by hand."; }
    } }, "Copy as a test");
    const more = make("details", {}, make("summary", {}, "Show the test"), code);
    const said = make("p", { class: "why" }, "It holds what was typed on this page, and stays on this computer.");
    for (const n of [copy, more, said]) n.hidden = true;
    const words = what.startsWith("the answer") ? [0, "got"] : /^(\S+) on <[^>]*>(?: "([^]*)")?$/.exec(what), did = words?.[1] === "click" ? (words[2] ? `You pressed "${words[2]}"` : "You pressed something") : words?.[1] === "submit" ? "You sent the form" : words?.[1] === "got" ? `The app got ${what}` : what.startsWith("opening") ? `You opened ${what.slice(8)}` : what[0].toUpperCase() + what.slice(1);
    box.append(make("h2", {}, "The app failed"), make("p", {}, `${did}, and ${why}. That step was undone, so you can go on.`), where, copy,
      make("button", { type: "button", onclick: () => box.remove() }, "Close"), state, more, said);
    setTimeout(() => shell().append(box));
    return {
      none(text) { state.textContent = text; },
      test(text) { code.value = text; for (const n of [copy, more, said]) n.hidden = false; state.textContent = "Trying the test, to see that it fails too..."; },
      tried({ state: how, where: at, detail, test }) {
        if (test) code.value = test;
        if (at) where.textContent = `It happened in ${at}${detail ? `: ${detail}` : ""}.`;
        state.textContent = how === "fails" ? "The test fails now, as it should. It passes once the bug is fixed. In a terminal: platelix bug --save"
          : how === "passes" ? "The test does not fail by itself, so something is missing in it. It is still a start."
          : "The test could not be run. It is still a start.";
      },
    };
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
  const roomFor = (edge) => `html { padding-${edge}: min(44vh, 30rem) !important; scroll-padding-${edge}: min(44vh, 30rem) !important; }`;
  const leaveRoom = () => room.replaceSync(roomFor(edge));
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
        make("button", { type: "button", onclick: rewind }, "Go back in time"), make("button", { type: "button", onclick: derived }, "Derived values"), moveButton,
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
      back2now?.();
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
      back2now?.();
      if (!app?.root) { say("No app has started on this page."); return; }
      parts(app, "Derived values", null);
      details.focus();
    }
    const say = (text) => { status.textContent = text; };

    // --- going back ---
    let back2now = null;
    function rewind() {
      back2now?.();
      stopPicking();
      select(null);
      const app = apps[0], cannot = (why) => { details.replaceChildren(make("h3", {}, "Go back in time"), make("p", {}, why)); details.focus(); };
      if (!app?.root) return cannot("No app has started on this page.");
      const past = app.stopped ? { broken: "the app has stopped", mode: "" } : JSON.parse(app.ask("past"));
      if (past.mode === undefined) return cannot("The copy of Platelix in vendor/ is too old for this.");
      if (past.broken) return cannot(`This is not possible here: ${past.broken}.`);
      const all = stops(past.steps), last = all.length - 1;
      if (!last) return cannot("Nothing has happened yet. Use the app, then come back here.");
      let at = last, shown = null, next = null, timer;
      const cutAt = (i, mode) => JSON.stringify({ ...past, mode, steps: past.steps.slice(0, all[i].steps), later: mode === "on" ? past.steps.slice(all[i].steps) : [] });
      const slider = make("input", { type: "range", min: 0, max: last, value: last, step: 1, "aria-label": "Step", oninput: () => go(Number(slider.value)) });
      const now = make("p", {}), here = make("button", { type: "button", onclick: goOn }, "Go on from here");
      const rows = all.map((s, i) => make("button", { type: "button", onclick: () => go(i) }, `${i}. ${s.text}`));
      const drop = () => { clearTimeout(timer); next?.remove(); next = null; };
      const leave = () => { drop(); shown?.remove(); shown = back2now = null; };
      back2now = leave;
      function describe(why = "") {
        now.textContent = why || (at === last ? `This is now, after ${last} ${last === 1 ? "step" : "steps"}.` : `The page after step ${at} of ${last}. You are looking at a picture: the real page is as it was.`);
        here.disabled = at === last || !!why;
        slider.value = at;
        slider.setAttribute("aria-valuetext", `${at}. ${all[at].text}`);
        rows.forEach((b, i) => { if (i === at) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
      }
      function go(i) {
        if (i === at) return;
        at = i;
        describe();
        drop();
        if (at === last) { shown?.remove(); shown = null; return; }
        // The one before stays until this one is ready, so that nothing flickers.
        const frame = make("iframe", { class: "picture next", title: `The page after step ${at}`, "data-platelix-picture": "" });
        const lost = (why) => { if (next !== frame) return; drop(); shown?.remove(); shown = null; describe(`This step cannot be shown: ${why}.`); };
        __platelix.picture = {
          pasts: [cutAt(at, "still")],
          ready(again, inside) {
            if (next !== frame) return;
            if (again?.state !== "kept") { lost(again?.why || "the app did not start"); return; }
            const sheet = new inside.CSSStyleSheet();
            sheet.replaceSync(roomFor(edge));
            inside.document.adoptedStyleSheets = [...inside.document.adoptedStyleSheets, sheet];
            clearTimeout(timer);
            next = null;
            frame.classList.remove("next");
            shown?.remove();
            shown = frame;
            inside.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
          },
        };
        frame.src = began;
        next = frame;
        timer = setTimeout(() => lost("the page did not load in time, or does not allow itself to be shown in a frame"), 10000);
        shadow.prepend(frame);
      }
      function goOn() {
        const steps = past.steps.slice(0, all[at].steps), where = (list) => list.findLast((s) => s.event === "address")?.input.split("\n");
        const then = where(steps), today = where(past.steps);
        let url = "";
        if (then && today && location.pathname.endsWith(today[0])) url = location.pathname.slice(0, location.pathname.length - today[0].length) + then[0] + (then[1] ? `?${then[1]}` : "");
        if (!reload({ past: cutAt(at, "on"), at, of: last, url })) say("There is too much to keep, so this cannot go on from here.");
      }
      details.replaceChildren(make("h3", {}, "Go back in time"), slider, now,
        make("div", { class: "actions" }, here, make("button", { type: "button", onclick: () => go(last) }, "Back to now")),
        make("p", { class: "why" }, "Going on from here drops the later steps from this page. It sends nothing to a server, and takes nothing back there."),
        make("ol", { "aria-label": "Steps, oldest first" }, ...rows.map((b) => make("li", { class: "step" }, b))));
      describe();
      slider.focus();
    }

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
    /** Where in the code it is, with room for what the person wants. */
    async function place4agent(app, n) {
      const box = n.closest(`[${MARK}]`), title = details.querySelector("h3");
      if (!box || !app.root.contains(box)) return;
      const top = box === n ? n : [...box.children].find((c) => c.contains(n)), clean = (s) => cut((s ?? "").trim().replace(/\s+/g, " "), 80);
      const words = [...new Set([top, ...top.querySelectorAll("*")].slice(0, 60).flatMap((m) => [called(m), m.children.length ? "" : m.textContent].map(clean)))].filter(Boolean).slice(0, 40);
      let found = null;
      try {
        const q = new URLSearchParams({ at: box.getAttribute(MARK), inside: box === n ? "0" : "1", words: JSON.stringify(words) });
        found = await (await fetch(`/__platelix/place?${q}`, { headers: { "x-platelix-key": key } })).json();
      } catch {}
      // Something else may have been picked by now.
      if (!found || !title.isConnected) return;
      const line = `${found.file}, line ${found.line}`, way = [];
      for (let m = n; m && m !== app.root; m = m.parentElement) way.unshift(m.localName);
      const wish = make("textarea", { rows: 2, id: "wish" }), out = make("textarea", { rows: 6, readonly: "", "aria-label": "Text for your agent" });
      const copy = make("button", { type: "button", async onclick() {
        const text = `On the page ${location.pathname}${location.search} there is this element:\n\n    ${label(n)}\n    in ${way.join(" > ")}\n\nIt is made ${found.exact ? "at" : "somewhere inside"} ${line}:\n\n${found.source.split("\n").map((l) => `    ${l}`).join("\n")}\n\nWhat I want: ${wish.value.trim() || "(write it here)"}\n`;
        try { await navigator.clipboard.writeText(text); say("Copied. Paste it to your agent."); } catch {
          out.value = text;
          copy.after(out);
          out.select();
          say("The browser did not let us copy. The text is selected: copy it with Ctrl+C or Cmd+C.");
        }
      } }, "Copy for my agent");
      title.after(make("p", {}, found.exact ? "In your code: " : "Made somewhere inside ", make("strong", {}, line)), make("pre", { tabindex: "0", role: "region", "aria-label": "The code" }, found.source),
        make("label", { for: "wish" }, "What should change?"), wish, make("div", { class: "actions" }, copy));
    }
    function pick() {
      back2now?.();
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
        place4agent(app, n);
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
      if (!back2now && !details.contains(shadow.activeElement)) explain(app, note, b);
      if (showing) flash(note.ran.filter((r) => r.changed && r.node).map((r) => app.nodes()[r.node]));
    }
    function close() {
      stopPicking();
      back2now?.();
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
  if (!picture) addEventListener("keydown", (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyP") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (panel) panel.close(); else openPanel();
  }, true);
  if (!picture) console.info(`Platelix: ${SHORTCUT} opens the inspector.`);

  globalThis.__platelix = { mounted, reload, notes };
})();
