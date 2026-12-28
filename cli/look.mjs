// `platelix look`: every page of the app on one sheet, in the states that people forget. The real
// app runs, and its questions are answered here, so no server is asked and nothing is changed.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { emptied, known, lengthened, teller } from "./answers.mjs";
import { findBrowser, openBrowser } from "./browser.mjs";
import { dev } from "./dev.mjs";
import { Stop, folders, home } from "./project.mjs";

const WIDE = { width: 1100, height: 700 }, PHONE = { width: 360, height: 640, phone: true };
/** `answers` is which answers the app gets: see `/__platelix/look` below. */
const STATES = [
  { id: "filled", title: "With data", answers: "filled", ...WIDE },
  { id: "loading", title: "While it loads", answers: "loading", asks: true, ...WIDE },
  { id: "empty", title: "With nothing in it", answers: "empty", asks: true, ...WIDE },
  { id: "failed", title: "When the server fails", answers: "failed", asks: true, ...WIDE },
  { id: "long", title: "Very long words and many rows", answers: "long", asks: true, ...WIDE },
  { id: "phone", title: "On a phone", answers: "filled", ...PHONE },
  { id: "long_phone", title: "Very long words, on a phone", answers: "long", asks: true, ...PHONE },
  { id: "dark", title: "In the dark", answers: "filled", dark: true, ...WIDE },
  { id: "rtl", title: "Right to left, as in Arabic", answers: "rtl", ...WIDE },
];
const MOST = 30;
const NOT = [
  "What the page looks like after someone has pressed or typed something.",
  "Pages that are only there for someone who has signed in, unless look.json has the answer that says so.",
  "Whether it looks good. That is for you to see.",
];

async function sources(dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith(".") || ["node_modules", "dist", "vendor", "target"].includes(e.name)) continue;
    const path = join(dir, e.name);
    if (e.isDirectory()) await sources(path, out); else if (e.name.endsWith(".blood")) out.push(path);
  }
  return out;
}

async function own(root) {
  const file = join(root, "look.json");
  if (!existsSync(file)) return {};
  let it;
  try { it = JSON.parse(await readFile(file, "utf8")); } catch (e) { throw new Stop(`look.json cannot be read: ${e.message}`); }
  for (const p of it.pages ?? []) if (typeof p !== "string" || !p.startsWith("/")) throw new Stop(`look.json: "pages" is a list of addresses, such as "/item/3", and ${JSON.stringify(p)} is not one.`);
  return it;
}

const parts = (path) => path.split("?")[0].split("/").filter(Boolean);
/** Is `address` a page of `pattern`, such as "/item/:id"? */
function fits(pattern, address) {
  const want = parts(pattern), have = parts(address), open = want.at(-1) === "*";
  if (open) want.pop();
  return (open ? have.length >= want.length : have.length === want.length) && want.every((w, i) => w.startsWith(":") || w === have[i]);
}

/** Start the app with its questions answered here. */
async function stage(root, log) {
  const files = await Promise.all((await Promise.all([...new Set(["app", ...folders(root).filter((d) => d !== "server")])].map((d) => sources(join(root, d))))).flat().map(async (path) => ({ path: path.slice(root.length + 1).replaceAll("\\", "/"), text: await readFile(path, "utf8") })));
  const found = known(files), mine = await own(root), missing = new Map(), made = new Map();
  let port = 0;
  const tell = teller(found, mine, async (address) => {
    const res = await fetch(`http://127.0.0.1:${port}${address}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    return res?.ok && !/^text\/html/.test(res.headers.get("content-type") ?? "") ? res.text() : null;
  });
  async function answer({ state, method, address }) {
    if (state === "loading") return { hold: true };
    if (state === "failed") return { status: 500, text: "" };
    const got = await tell(method, address), key = `${method} ${address}`;
    if (got.why) { missing.set(key, got.why); return { status: 500, text: "" }; }
    made.set(key, got.from);
    let value;
    if (state === "filled" || state === "rtl") return got;
    try { value = JSON.parse(got.text); } catch { return got; }
    if (state === "long") return { status: got.status, text: JSON.stringify(lengthened(value)) };
    const none = emptied(value);
    return none === null ? got : { status: got.status, text: JSON.stringify(none) };
  }
  const extra = {
    scripts: ["/__platelix/look.js", "/__platelix/tools.js"], sheet: "",
    async take(req, res) {
      const give = (type, body) => (res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body), true), js = "text/javascript; charset=utf-8";
      if (req.url === "/__platelix/look.js") return give(js, await readFile(join(home, "cli", "look-page.js")));
      if (req.url === "/__platelix/tools.js") return give(js, await readFile(join(home, "cli", "page-tools.js")));
      if (req.url === "/__platelix/sheet" && extra.sheet) return give("text/html; charset=utf-8", extra.sheet);
      if (req.url !== "/__platelix/look" || req.method !== "POST") return false;
      let text = "";
      for await (const d of req) if ((text += d).length > 1e6) break;
      let q;
      try { q = JSON.parse(text); } catch { res.writeHead(400).end(); return true; }
      return give("application/json", JSON.stringify(await answer(q)));
    },
  };
  const said = [], server = await dev(root, 0, (t) => said.push(t), { extra, watching: false });
  port = server.port;
  if (server.error) { server.close(); throw new Stop(`${server.error}\n\nPut this right first, then look again.`); }
  log?.("The app is built. Opening its pages.");
  return { server, extra, found, mine, missing, made, tell };
}

/** Which addresses to look at. `links` gives those that the page at an address leads to. */
async function addresses({ server, found, mine }, links) {
  const asked = mine.pages ?? [], tested = found.addresses, files = server.files.filter((f) => /\.html$/.test(f) && f !== "404.html").map((f) => `/${f.replace(/(^|\/)index\.html$/, "$1")}`);
  const out = [], notes = [], seen = new Set(), add = (address, pattern) => { if (!out.some((o) => o.address === address)) out.push({ address, pattern }); };
  const patterns = found.patterns.filter((p) => !(p.endsWith("*") && found.patterns.some((o) => o !== p && fits(p, o))));
  const linked = [], next = ["/"];
  while (next.length && seen.size < 12) {
    const at = next.shift();
    if (seen.has(at.split("?")[0])) continue;
    seen.add(at.split("?")[0]);
    for (const to of await links(at)) { linked.push(to); if (patterns.some((p) => fits(p, to)) && !linked.slice(0, -1).some((l) => patterns.some((p) => fits(p, l) && fits(p, to)))) next.push(to); }
  }
  add("/", patterns.includes("/") ? "/" : "");
  for (const p of asked) add(p, patterns.find((x) => fits(x, p)) ?? "");
  for (const p of patterns) {
    if (out.some((o) => fits(p, o.address))) continue;
    const it = [...linked, ...tested].find((a) => fits(p, a));
    if (it) add(it, p);
    else if (!/[:*]/.test(p)) add(p, p);
    else {
      add(p.replace(/:\w+/g, "1").replace(/\/?\*$/, "") || "/", p);
      notes.push(`No link or test leads to a page of "${p}", so this guessed ${out.at(-1).address}. Name a real one under "pages" in look.json.`);
    }
  }
  for (const f of files) add(f, "");
  if (out.length > MOST) notes.push(`There are ${out.length} pages. These are the first ${MOST}; name others under "pages" in look.json.`);
  return { list: out.slice(0, MOST), notes };
}

const body = (outline) => outline.slice(outline.indexOf("\n") + 1);
/** What is wrong in one state, seen beside the others. */
function judge(id, got, loading, filled) {
  const out = got.problems.map(({ what, place }) => ({ what, place }));
  for (const e of new Set(got.errors ?? [])) out.push({ what: `The browser says: ${e.length > 200 ? `${e.slice(0, 200)}...` : e}`, place: "" });
  if (loading && got.outline && body(got.outline) === body(loading.outline)) {
    if (id === "failed") out.push({ what: "It looks the same as while it loads, so nobody learns that it has failed.", place: "" });
    if (id === "empty") out.push({ what: "It looks the same as while it loads. Say that there is nothing here yet.", place: "" });
  } else if (id === "empty" && got.outline && got.outline !== filled.outline) {
    const had = new Set(filled.outline.split("\n").map((l) => l.trim()));
    if (got.outline.split("\n").every((l) => had.has(l.trim()))) out.push({ what: "Nothing says that it is empty. Say that there is nothing here yet.", place: "" });
  }
  return out;
}

/** Look at the project in `root`. Answers the data that `asSheet` and `--json` show; the pictures are files in .platelix/look/. */
export async function look(root, { say = () => {}, browser: file = findBrowser() } = {}) {
  const set = await stage(root, say), { server } = set, at = `http://localhost:${server.port}`, dir = join(root, ".platelix", "look");
  let browser;
  try {
    browser = await openBrowser(file).catch((e) => { throw new Stop(`${e.message}\nThe browser is ${file}. To use another, set PLATELIX_BROWSER to its path; with PLATELIX_BROWSER=none the sheet shows live pages in your own browser.`); });
    const visit = async (address, s, then) => {
      const tab = await browser.open({ width: s.width, height: s.height, phone: s.phone, dark: s.dark, name: `platelix-look ${s.answers}` });
      try {
        await tab.go(at + address);
        await tab.run("__platelixLook.still()");
        return await then(tab);
      } finally { await tab.close(); }
    };
    const { list, notes } = await addresses(set, (address) => visit(address, STATES[0], (tab) => tab.run("__platelixTools.links()")).catch(() => []));
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const pages = list.map((p) => ({ ...p, landed: p.address, asks: [], note: "", states: [] }));
    const see = async (page, n, s) => {
      const got = await visit(page.address, s, async (tab) => {
        const seen = await tab.run("({ outline: __platelixTools.outline(), problems: __platelixTools.problems(), asked: __platelixLook.asked, landed: location.pathname + location.search, dark: __platelixTools.dark() })");
        const picture = `${n + 1}-${s.id}.jpg`;
        await writeFile(join(dir, picture), await tab.picture(s.phone ? 860 : 1600));
        return { ...seen, errors: tab.errors, picture };
      }).catch((e) => ({ problems: [{ what: `This could not be looked at: ${e.message}`, place: "" }], outline: "", asked: [], landed: page.address, picture: "" }));
      return { state: s, got };
    };
    const pool = async (jobs) => { const left = [...jobs]; await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = left.shift());) await j(); })); };
    const first = [];
    await pool(pages.map((page, n) => async () => {
      first[n] = await see(page, n, STATES[0]);
      page.asks = [...new Set(first[n].got.asked)];
      page.landed = first[n].got.landed;
    }));
    const results = pages.map((_, n) => [first[n]]);
    await pool(pages.flatMap((page, n) => {
      // The same page by another way in.
      page.same = pages.findIndex((o, i) => i < n && page.landed !== page.address && o.landed === page.landed);
      if (page.same >= 0) return [];
      return STATES.slice(1).filter((s) => !s.asks || page.asks.length).map((s) => async () => { results[n].push(await see(page, n, s)); });
    }));
    const served = existsSync(join(root, "server", "package.blood"));
    for (const [n, page] of pages.entries()) {
      const answers = await Promise.all(page.asks.map(async (a) => { const [, m, to] = /^(\S+) ([^]*)$/.exec(a); return set.tell(m, to); }));
      const lost = answers.some((a) => a.why), lists = answers.some((a) => { try { return emptied(JSON.parse(a.text)) !== null; } catch { return false; } });
      page.note = page.same >= 0 ? `This leads to ${page.landed}, which is above.` : page.landed !== page.address ? `This leads to ${page.landed}.` : page.asks.length ? "" : served ? "The project's own server/ wrote this page, with its data in it, so this cannot show it empty, waiting or failed." : "This page asks a server for nothing, so it is never empty, waiting or failed.";
      if (page.same >= 0) { delete page.same; continue; }
      delete page.same;
      const loading = results[n].find((r) => r.state.id === "loading")?.got;
      // It asks, and shows nothing of what it is told: often it is the app that asks and not this page.
      if (loading?.outline && loading.outline === first[n].got.outline) {
        for (const r of results[n]) if (r.state.asks && r.got.picture) await rm(join(dir, r.got.picture), { force: true });
        results[n] = results[n].filter((r) => !r.state.asks);
        page.note ||= "This page shows nothing that a server says, so it is never empty, waiting or failed.";
      }
      for (const s of STATES) {
        const it = results[n].find((r) => r.state === s);
        if (!it) continue;
        const missed = lost && ["filled", "empty", "long"].includes(s.answers) ? "Not every answer could be made: see below." : s.id === "empty" && !lists ? "None of its answers has a list, so this looks as it does with data." : s.dark && !it.got.dark ? "This page has no colours of its own for the dark." : "";
        page.states.push({ id: s.id, title: s.title, picture: it.got.picture && `.platelix/look/${it.got.picture}`, wrong: judge(s.id, it.got, loading, first[n].got), note: missed });
      }
    }
    // What is wrong with the page as such is not said nine times.
    for (const page of pages) {
      const seen = new Set();
      for (const s of page.states) s.wrong = s.wrong.filter((w) => { const key = `${w.what} ${w.place}`; if (seen.has(key)) return false; seen.add(key); return true; });
    }
    return { pages, answers: [...set.made].map(([asked, from]) => ({ asked, from })), not_made: [...set.missing].map(([asked, why]) => ({ asked, why })), notes, not_looked_at: NOT };
  } finally { browser?.close(); server.close(); }
}

// --- the sheet ---

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const count = (pages) => pages.reduce((n, p) => n + p.states.reduce((m, s) => m + s.wrong.length, 0), 0);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const HINT = "Put a true answer in look.json: { \"answers\": { \"GET /api/items\": [ ... ] } }";

export function asText(r) {
  const n = count(r.pages), out = [`${many(r.pages.length, "page")}, ${n ? many(n, "thing") + " to look at" : "and nothing that this can see is wrong"}.`, ""];
  for (const p of r.pages) {
    const wrong = p.states.flatMap((s) => s.wrong.map((w) => `  - ${s.title}: ${w.what}${w.place ? ` (${w.place.replace(/:(\d+)$/, ", line $1")})` : ""}`));
    if (wrong.length) out.push(p.address, ...wrong, "");
  }
  if (r.not_made.length) out.push("No answer could be made for:", ...r.not_made.map((m) => `  - ${m.asked}: ${m.why}`), HINT, "");
  for (const t of r.notes) out.push(t, "");
  return out.join("\n").trimEnd();
}

const CSS = `:root{color-scheme:light dark;--line:light-dark(#e3dadb,#43353a);--soft:light-dark(#f7f1f0,#2a2024);--mute:light-dark(#5f5053,#cbb8ba);--red:light-dark(#b3122a,#ff8a96)}
*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;max-width:80rem;margin:2.5rem auto;padding:0 1.25rem;background:light-dark(#fff,#1a1214);color:light-dark(#1a1214,#fff4f0)}
h1{font-size:1.7rem;line-height:1.2;margin:0}h2{font-size:1.3rem;margin:3rem 0 .25rem;overflow-wrap:anywhere}p{margin:6px 0;max-width:46rem}.mute{color:var(--mute)}
.all{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(21rem,100%),1fr));gap:1.75rem 1.5rem;margin-top:1rem}figure{margin:0}h3{font-size:1rem;margin:0 0 8px}
.shot{display:block;background:var(--soft);border:1px solid var(--line);border-radius:8px;overflow:hidden;height:15rem}.shot img{display:block;width:100%;height:100%;object-fit:cover;object-position:top}.phone .shot img{object-fit:contain}
.shot iframe{border:0;transform-origin:0 0;background:light-dark(#fff,#000)}ul{margin:8px 0;padding-left:1.2rem}.wrong{color:var(--red)}.wrong span{color:var(--mute)}code{font:14px ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}`;

/** `shown(page, state)` is the HTML of a picture. */
function sheet(r, shown, head, more = "") {
  const list = (all) => `<ul>${all.map((t) => `<li>${t}</li>`).join("")}</ul>`;
  const wrong = (w) => `<li>${esc(w.what)}${w.place ? ` <span>${esc(w.place.replace(/:(\d+)$/, ", line $1"))}</span>` : ""}</li>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Every page of the app</title><style>${CSS}</style></head><body><main>
<h1>Every page, in the states that are easy to forget</h1><p id="sum">${esc(head)}</p>
${r.pages.map((p, n) => `<section><h2>${esc(p.address)}</h2>${p.pattern && p.pattern !== p.address ? `<p class="mute">An example of ${esc(p.pattern)}</p>` : ""}${p.note ? `<p class="mute">${esc(p.note)}</p>` : ""}<div class="all">${p.states.map((s) => `<figure class="${/phone/.test(s.id) ? "phone" : ""}" id="${n}-${s.id}"><h3>${esc(s.title)}</h3>${shown(p, s)}<figcaption><ul class="wrong"${s.wrong?.length ? "" : " hidden"}>${(s.wrong ?? []).map(wrong).join("")}</ul>${s.note ? `<p class="mute">${esc(s.note)}</p>` : ""}</figcaption></figure>`).join("")}</div></section>`).join("\n")}
${r.answers.length || r.not_made.length ? `<h2>What the pages were given</h2>${list(r.answers.map((a) => `<code>${esc(a.asked)}</code> from ${esc(a.from)}`))}` : ""}
${r.not_made.length ? `<h2>No answer could be made for</h2>${list(r.not_made.map((a) => `<code>${esc(a.asked)}</code>: ${esc(a.why)}`))}<p>${esc(HINT)}</p>` : ""}
${r.notes.length ? `<h2>Also</h2>${list(r.notes.map(esc))}` : ""}
<h2>This did not look at</h2>${list(r.not_looked_at.map(esc))}
</main>${more}</body></html>
`;
}

/** One file with the pictures in it. */
export async function asSheet(root, r) {
  const data = new Map();
  for (const p of r.pages) for (const s of p.states) if (s.picture) data.set(s.picture, (await readFile(join(root, s.picture))).toString("base64"));
  const n = count(r.pages);
  return sheet(r, (p, s) => (s.picture ? `<a class="shot" href="look/${esc(s.picture.split("/").at(-1))}"><img src="data:image/jpeg;base64,${data.get(s.picture)}" alt="${esc(`${p.address}: ${s.title}`)}"></a>` : ""), `${many(r.pages.length, "page")}. ${n ? `${many(n, "thing")} to look at, in red.` : "Nothing that this can see is wrong. That does not mean that it is right."}`);
}

/** Without a browser of our own: a sheet that shows the pages live, in the person's browser. Answers `{ url, close }`. */
export async function live(root, { say = () => {} } = {}) {
  const set = await stage(root, say), { list, notes } = await addresses(set, async () => []);
  const pages = list.map((p) => ({ ...p, note: "", states: STATES.map((s) => ({ ...s, wrong: [], note: "" })) }));
  const frame = (p, s) => { const scale = s.phone ? 0.375 : 0.34; return `<div class="shot"><iframe loading="lazy" title="${esc(`${p.address}: ${s.title}`)}" name="platelix-look ${s.answers}" src="${esc(p.address)}" width="${s.width}" height="${Math.round(240 / scale)}" style="transform:scale(${scale});color-scheme:${s.dark ? "dark" : "light"}"></iframe></div>`; };
  const script = () => {
    let n = 0;
    addEventListener("message", (e) => {
      const f = [...document.querySelectorAll("iframe")].find((x) => x.contentWindow === e.source);
      if (e.origin !== location.origin || !f) return;
      const ul = f.closest("figure").querySelector(".wrong");
      for (const w of e.data.problems) { const li = document.createElement("li"); li.textContent = w.place ? `${w.what} ${w.place}` : w.what; ul.append(li); ul.hidden = false; n++; }
      document.getElementById("sum").textContent = `${n} ${n === 1 ? "thing" : "things"} to look at so far, in red. Scroll down to load the rest.`;
    });
  };
  set.extra.sheet = sheet({ pages, answers: [], not_made: [], notes, not_looked_at: NOT }, frame, "The pages load as you scroll.", `<script>(${script})()</script>`);
  return { url: `http://localhost:${set.server.port}/__platelix/sheet`, close: () => set.server.close() };
}
