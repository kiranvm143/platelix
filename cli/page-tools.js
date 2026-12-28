// Runs in the page, for `platelix look` and `platelix see`: the page as an outline, the names of
// things on it, and what looks wrong. A build never has it. The outline is the one that
// `platelix.Page` prints in a test.
globalThis.__platelixTools ??= (() => {
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  const on = (el) => !el.hidden && el.localName !== "script" && el.localName !== "style" && !(el.localName === "dialog" && !el.open) && !(el.hasAttribute("popover") && !el.matches(":popover-open"))
    && !(el.parentElement?.localName === "details" && !el.parentElement.open && el.localName !== "summary") && (el.localName === "option" || el.localName === "optgroup" || el.checkVisibility());

  function role(el) {
    const own = el.getAttribute("role");
    if (own) return own;
    const tag = el.localName;
    if (tag === "input") return ["checkbox", "radio"].includes(el.type) ? el.type : ["submit", "button", "reset"].includes(el.type) ? "button" : el.type === "hidden" ? "" : "textbox";
    if (tag === "a") return el.hasAttribute("href") ? "link" : "";
    return { button: "button", summary: "button", textarea: "textbox", select: "combobox", li: "listitem", dialog: "dialog" }[tag] ?? (/^h[1-6]$/.test(tag) ? "heading" : "");
  }
  function label(el) {
    let all = "";
    (function part(n) {
      for (const c of n.childNodes) if (c.nodeType === 3) all += c.data; else if (c.nodeType === 1 && !["select", "textarea", "button"].includes(c.localName)) part(c);
    })(el);
    return clean(all);
  }
  /** What a screen reader would call it. */
  function name(el) {
    if (el.hasAttribute("aria-labelledby")) return el.getAttribute("aria-labelledby").split(" ").map((id) => document.getElementById(id)).filter(Boolean).map((n) => clean(n.textContent)).join(" ");
    if (el.getAttribute("aria-label")) return clean(el.getAttribute("aria-label"));
    if (["textbox", "combobox", "checkbox", "radio"].includes(role(el))) {
      const by = (el.id && [...document.querySelectorAll("label")].find((l) => l.htmlFor === el.id)) || el.closest("label");
      return by ? label(by) : el.getAttribute("placeholder") ?? el.title ?? "";
    }
    if (el.localName === "input") return el.getAttribute("value") ?? "";
    return clean(el.textContent) || el.querySelector("[alt]")?.alt || el.title || "";
  }
  const PRESS = ["button", "link", "checkbox", "radio", "tab", "menuitem", "option", "switch", "treeitem", "gridcell"];
  const usable = (el, press) => PRESS.includes(role(el)) || (!press && ["textbox", "combobox"].includes(role(el)));

  const root = () => document.getElementById("app") ?? document.body;
  const over = () => [...document.querySelectorAll("dialog:modal")].at(-1);
  function* under(el) { for (const c of el.children) if (on(c)) { yield c; yield* under(c); } }
  const reach = () => [...under(over() ?? root())];

  function draw(n, depth, out) {
    const pad = "  ".repeat(depth);
    if (n.nodeType === 3) { const t = clean(n.data); if (t) out.push(`${pad}"${t}"`); return; }
    if (n.nodeType !== 1 || !on(n)) return;
    const is = role(n), says = name(n), yes = (a) => n.getAttribute(a) === "true";
    const state = `${n.disabled ? " (disabled)" : ""}${yes("aria-selected") ? " (selected)" : ""}${yes("aria-expanded") ? " (open)" : ""}`;
    if (is === "textbox" || is === "combobox") out.push(`${pad}${is} "${says}" = "${n.type === "password" ? "*".repeat(n.value.length) : n.value ?? ""}"${state}${yes("aria-invalid") ? " (in error)" : ""}`);
    else if (is === "checkbox" || is === "radio") out.push(`${pad}${is} "${says}"${n.checked ? " (ticked)" : ""}${state}`);
    else if (["button", "link", "heading", "tab", "menuitem", "option", "treeitem"].includes(is)) out.push(`${pad}${is} "${says}"${state}`);
    else {
      if (!is && n.localName === "label") { for (const c of n.children) draw(c, depth, out); return; }
      const inner = [];
      if (n.localName === "img" && n.alt) inner.push(`${pad}  image "${n.alt}"`);
      for (const c of n.childNodes) draw(c, depth + 1, inner);
      if (inner.length) out.push(`${pad}${is || n.localName}${is === "dialog" ? ` "${says}"` : ""}`, ...inner);
    }
  }
  function outline() {
    const out = [`address ${location.pathname}${location.search}`], top = over();
    if (top) { out.push("(a dialog is open, so the rest of the page is out of reach)"); draw(top, 0, out); } else for (const c of root().childNodes) draw(c, 0, out);
    return out.join("\n") + "\n";
  }

  const quoted = (all) => [...new Set(all)].map((s) => `"${s}"`).join(", ");
  /** The one thing that can be pressed, or typed in, and is called `what`; or a message that says what there is instead. */
  function find(what, press, near) {
    const kind = press ? "button, link, checkbox or radio button" : "field", all = reach().filter((el) => (press ? usable(el, true) : ["textbox", "combobox"].includes(role(el))));
    let found = all.filter((el) => name(el) === what);
    if (near && found.length > 1) {
      const far = (el) => { let n = 0; for (let up = el; up; up = up.parentElement, n++) if (clean(up.textContent).includes(near)) return n; return Infinity; };
      const least = Math.min(...found.map(far));
      found = least === Infinity ? [] : found.filter((el) => far(el) === least);
    }
    if (found.length === 1) return found[0].disabled ? { why: `"${what}" is disabled.` } : { el: found[0] };
    if (found.length) return { why: `There are ${found.length} called "${what}". Say which by some text near it.` };
    const names = all.map(name).filter(Boolean);
    return { why: `There is no ${kind} called "${what}"${near ? ` near "${near}"` : ""}${names.length ? `. There is: ${quoted(names)}.` : `, nor any other.`}` };
  }

  // --- what looks wrong ---

  const place = (el) => el?.closest("[data-platelix-line]")?.getAttribute("data-platelix-line").replace(/:\d+$/, "") ?? "";
  const short = (s) => { s = clean(s); return s.length > 40 ? `${s.slice(0, 38)}...` : s; };
  const tag = (el) => `<${el.localName}>${short(name(el)) ? ` "${short(name(el))}"` : ""}`;
  const color = (() => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    return (text) => { c.clearRect(0, 0, 1, 1); c.fillStyle = text; c.fillRect(0, 0, 1, 1); const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data; return { rgb: [r, g, b], a: a / 255 }; };
  })();
  const light = (rgb) => rgb.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
  /** What is behind the text, or null where a picture or a mix makes that a guess. */
  function behind(el) {
    for (let at = el; at; at = at.parentElement) {
      const s = getComputedStyle(at), c = color(s.backgroundColor);
      if (s.backgroundImage !== "none" || Number(s.opacity) < 1 || s.mixBlendMode !== "normal" || (c.a > 0 && c.a < 1)) return null;
      if (c.a === 1) return c.rgb;
    }
    // What the browser itself paints, which is dark only for a page that allows it.
    const probe = document.createElement("i");
    probe.style.cssText = "position:absolute;background:Canvas";
    document.documentElement.append(probe);
    const own = color(getComputedStyle(probe).backgroundColor).rgb;
    probe.remove();
    return own;
  }
  const dark = () => matchMedia("(prefers-color-scheme: dark)").matches && getComputedStyle(document.documentElement).colorScheme.includes("dark");

  /** `[{ what, place }]`, each thing once. */
  function problems() {
    const out = [], add = (what, el) => { if (!out.some((o) => o.what === what)) out.push({ what, place: place(el) }); };
    const wide = document.documentElement.clientWidth, all = [...document.body.querySelectorAll("*")].filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    const clips = (el) => { const s = getComputedStyle(el); return s.overflowX !== "visible" || s.overflowY !== "visible" ? s : null; };
    if (document.scrollingElement.scrollWidth > wide + 1) {
      const by = all.filter((el) => { const r = el.getBoundingClientRect(); return (r.right + scrollX > wide + 1 || r.left + scrollX < -1) && r.width > 0; }).at(-1);
      add(`Wider than the screen by ${document.scrollingElement.scrollWidth - wide} pixels${by ? `, because of ${tag(by)}` : ""}.`, by);
    }
    const texts = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const el = n.parentElement;
      if (!clean(n.data) || ["SCRIPT", "STYLE", "NOSCRIPT", "OPTION", "TITLE"].includes(el.tagName) || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      if (!rects.length) continue;
      let hidden = false, moves = false, cut = null;
      for (let up = el; up && up !== document.documentElement; up = up.parentElement) {
        const s = getComputedStyle(up), b = up.getBoundingClientRect();
        // Text that is only for screen readers.
        if ((b.width <= 2 || b.height <= 2) && s.overflow !== "visible") hidden = true;
        if (["fixed", "sticky"].includes(s.position) || up.matches("dialog[open], [popover]")) moves = true;
        if (cut || moves || up === document.body || !clips(up)) continue;
        const stop = (o) => o === "hidden" || o === "clip", goes = (o) => o === "auto" || o === "scroll";
        if (goes(s.overflowX) || goes(s.overflowY)) { moves = true; continue; }
        const x = stop(s.overflowX) && s.textOverflow !== "ellipsis" && rects.some((r) => r.right > b.right + 2 || r.left < b.left - 2);
        const y = stop(s.overflowY) && s.webkitLineClamp === "none" && rects.some((r) => r.bottom > b.bottom + r.height / 3 || r.top < b.top - r.height / 3);
        if (x || y) cut = up;
      }
      if (hidden) continue;
      if (cut) add(`Text is cut off: "${short(n.data)}".`, el);
      const under = behind(el), own = color(getComputedStyle(el).color);
      if (under && own.a === 1 && !el.closest("[disabled], [aria-disabled=true]")) {
        const [a, b] = [light(own.rgb), light(under)], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 2) add(`Text that can hardly be seen: "${short(n.data)}".`, el);
      }
      if (!moves && !cut) texts.push({ el, text: n.data, rects });
    }
    const lines = texts.flatMap((t) => t.rects.map((r) => ({ ...t, l: r.left, r: r.right, t: r.top + r.height * 0.22, b: r.bottom - r.height * 0.22 }))).sort((a, b) => a.t - b.t);
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length && lines[j].t < lines[i].b; j++) {
      const a = lines[i], b = lines[j];
      if (a.el === b.el) continue;
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (w > 4 && h > 2) add(`"${short(a.text)}" lies over "${short(b.text)}".`, b.el);
      // Blood code puts no space between two elements, and a person easily forgets it.
      const [left, right] = a.l < b.l ? [a, b] : [b, a];
      if (h > 2 && w <= 0 && w > -1.5 && /[\p{L}\p{M}\p{N}]{2}$/u.test(left.text) && /^[\p{L}\p{N}][\p{L}\p{M}\p{N}]/u.test(right.text)) add(`Two words run together: "${short(left.text.slice(-20))}" and "${short(right.text)}". Put a space between them, with v.text(" ") or a gap in the style.`, right.el);
    }
    for (const el of reach()) if (usable(el, false) && role(el) !== "gridcell" && !name(el)) add(`Something to ${["textbox", "combobox"].includes(role(el)) ? "fill in" : "press"} has no name: <${el.localName}>.`, el);
    for (const el of document.images) {
      const shown = el.getBoundingClientRect().width, size = performance.getEntriesByName(el.currentSrc)[0]?.encodedBodySize ?? 0;
      // Twice as wide is for sharp screens.
      if (shown > 4 && el.naturalWidth > shown * 3 && size > 100_000) add(`A picture is ${el.naturalWidth} pixels wide and shown at ${Math.round(shown)}, so ${Math.round(size / 1000)} KB are loaded for little. Make the file smaller, or use .smaller(...) of platelix.Photo.`, el);
    }
    if (!texts.length && !all.some((el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && (["img", "svg", "canvas", "video", "input", "progress", "meter"].includes(el.localName) || getComputedStyle(el).animationName !== "none"); })) add("The page is blank.");
    return out;
  }

  const links = () => [...root().querySelectorAll("a[href]")].filter((a) => a.origin === location.origin && !a.hasAttribute("download") && !a.target).map((a) => a.pathname + a.search);
  return { outline, find, name, role, problems, links, dark, clean };
})();
