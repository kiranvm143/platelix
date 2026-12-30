// `platelix review`: what a change adds, for the person who has to judge it. It compares two
// versions of the project by reading them, names the things that are easy to miss in a long diff,
// and says what it did not look at. It never says that something is safe.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pairs, tokenize } from "./lint.mjs";
import { calls } from "./places.mjs";
import { Stop, build, home } from "./project.mjs";

// --- two versions of the project ---

/** Run git. No text from the project becomes part of a command line without `--` or a check before it. */
function git(cwd, args, input) {
  return new Promise((done, fail) => {
    const child = spawn("git", args, { cwd, stdio: ["pipe", "pipe", "pipe"] }), out = [];
    let wrong = "";
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => { wrong += d; });
    child.on("error", () => fail(new Stop("Git is not installed, or not on your PATH. The review compares the project with one of its commits.")));
    child.on("close", (code) => (code ? fail(new Stop(wrong.trim() || `git ${args[0]} failed`)) : done(Buffer.concat(out))));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
const line = async (cwd, args) => String(await git(cwd, args)).trim();
const EMPTY = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/** The files of a commit below `root`, by path. */
async function then(root, commit, prefix) {
  const list = String(await git(root, ["ls-tree", "-r", "-z", "--full-tree", commit])).split("\0").filter(Boolean)
    .map((l) => /^(\d+) blob (\w+)\t([^]*)$/.exec(l)).filter((m) => m && m[1] !== "120000" && m[3].startsWith(prefix)).map((m) => ({ id: m[2], path: m[3].slice(prefix.length) }));
  const files = new Map();
  if (!list.length) return files;
  const all = await git(root, ["cat-file", "--batch"], list.map((f) => f.id).join("\n") + "\n");
  let at = 0;
  for (const f of list) {
    const end = all.indexOf(10, at), size = Number(all.subarray(at, end).toString().split(" ")[2]);
    files.set(f.path, all.subarray(end + 1, end + 1 + size));
    at = end + 2 + size;
  }
  return files;
}

/** The files as they are now, committed or not, without what git ignores. */
async function now(root) {
  const files = new Map();
  for (const path of new Set(String(await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).split("\0").filter(Boolean))) {
    const file = join(root, path), s = await lstat(file).catch(() => null);
    if (s?.isFile()) files.set(path, await readFile(file));
  }
  return files;
}

// --- what is in a version ---

const LOOK = 3, WORTH = 2, KNOW = 1;
const own = (path) => !/(^|\/)(vendor|node_modules|dist|dist-server|target)\//.test(path);
const isTest = (path) => /_tests\.blood$/.test(path);
const tidy = (s) => s.replace(/\s+/g, " ").trim();
const cut = (s, n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const inner = (raw) => /^r?#*"+([^]*?)"+#*$/.exec(raw ?? "")?.[1] ?? "";
const URLS = /\b(https?|wss?):\/\/([\w.-]+(?::\d+)?)/g;
/** Names of a format and not places that anything is loaded from. */
const FORMAT = /^(www\.w3\.org|schema\.org|ogp\.me|localhost|127\.0\.0\.1|example\.(com|org))(:\d+)?$/;

/**
 * Everything in `files` that a review speaks of: `{ kind, key, file, line, source, ... }`. The same
 * thing has the same `key` in both versions, wherever it stands.
 */
function facts(files) {
  const out = [], servers = [], bloods = [];
  for (const [file, data] of files) {
    if (!own(file)) continue;
    const at = (text, i) => text.slice(0, i).split("\n").length;
    if (/\.blood$/.test(file)) bloods.push({ file, text: String(data) });
    else if (/\.(m?js|cjs|ts)$/.test(file)) {
      const text = String(data);
      out.push({ kind: "script", key: file, file, line: 1, text });
      script(text, (kind, key, i, more) => out.push({ kind, key, file, line: at(text, i), source: cut(tidy(text.split("\n")[at(text, i) - 1])), ...more }));
    } else if (/\.html?$/.test(file)) html(file, String(data), (kind, key, i, more) => out.push({ kind, key, file, line: at(String(data), i), source: cut(tidy(String(data).slice(i, i + 160).split("\n")[0])), ...more }));
    else if (/\.css$/.test(file)) for (const m of String(data).replace(/\/\*[^]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).matchAll(/(?:url\(\s*["']?|@import\s+["'])(https?:\/\/[\w.-]+)/g)) out.push({ kind: "site", key: m[1], file, line: at(String(data), m.index), source: cut(tidy(m[0])) });
    else if (basename(file) === "package.json") {
      try { const p = JSON.parse(String(data)); for (const [n, v] of Object.entries({ ...p.dependencies, ...p.devDependencies })) out.push({ kind: "package", key: `${n} ${v}`, name: n, file, line: 1, source: `"${n}": "${v}"` }); } catch {}
    }
    if (/(^|\/)(_headers|_redirects|AGENTS\.md|CLAUDE\.md|PLATELIX\.md|wrangler\.toml)$|^\.github\//.test(file)) out.push({ kind: "rule", key: file, file, line: 1, text: String(data) });
  }
  for (const b of bloods) blood(b, out);
  for (const b of bloods) if (!isTest(b.file)) offers(b, bloods, servers);
  for (const f of out.filter((f) => f.kind === "function")) f.asks = servers.find((s) => s.name === f.name);
  return out;
}

/** The few words in JavaScript that a reviewer wants to be told of. */
function script(text, add) {
  const plain = text.replace(/\/\*[^]*?\*\/|(^|[\s;{}(])\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, " "));
  for (const m of plain.matchAll(URLS)) if (!FORMAT.test(m[2])) add("site", `${m[1]}://${m[2]}`, m.index);
  for (const m of plain.matchAll(/\b(eval|Function)\s*\(|\bdocument\.write\w*\s*\(/g)) add("raw", tidy(m[0]), m.index, { how: "runs text as code" });
  for (const m of plain.matchAll(/\.(innerHTML|outerHTML)\s*\+?=(?!=)|\.insertAdjacentHTML\s*\(/g)) add("raw", tidy(plain.slice(m.index, m.index + 60).split("\n")[0]), m.index, { how: "puts text on the page as HTML" });
  for (const m of plain.matchAll(/\b(?:localStorage|sessionStorage)\.setItem\(\s*(?:["'`]([^"'`]*)["'`])?|\b(document\.cookie)\s*=|\b(indexedDB)\.open/g)) add("kept", m[1] ?? m[2] ?? m[3] ?? "a name made while it runs", m.index);
}

function html(file, text, add) {
  const plain = text.replace(/<!--[^]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  if (!/404\.html$/.test(file)) add("page", `/${file.replace(/^public\//, "").replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "")}`, 0, { source: "" });
  for (const m of plain.matchAll(/<([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
    const tag = m[1].toLowerCase(), a = (k) => new RegExp(`\\s${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(m[2])?.slice(1).find((x) => x !== undefined);
    const url = a("src") ?? a("href") ?? a("action") ?? "", site = /^(?:(https?):)?\/\/([\w.-]+)/.exec(url);
    if (site) add(tag === "a" ? "link" : "site", `${site[1] ?? "https"}://${site[2]}`, m.index, { runs: tag === "script" });
    if (tag === "script" && !a("src") && !/json/.test(a("type") ?? "")) {
      const body = plain.slice(m.index + m[0].length, plain.indexOf("</script", m.index));
      add("inline", tidy(body), m.index, { source: cut(tidy(body)) });
      script(body, (kind, key, i, more) => add(kind, key, m.index + m[0].length + i, more));
    }
    if (/\son\w+\s*=/i.test(m[2])) add("inline", tidy(m[0]), m.index);
    if (tag === "meta" && a("name") === "platelix-allow") for (const s of (a("content") ?? "").split(/\s+/).filter(Boolean)) add("site", s, m.index, { allowed: true });
    if (tag === "meta" && /content-security-policy/i.test(a("http-equiv") ?? "")) add("policy", tidy(m[0]), m.index);
    if (tag === "img" && a("alt") === undefined) add("nameless", tidy(m[0]), m.index, { what: "An image" });
    if (/^(input|select|textarea)$/.test(tag) && !/^(hidden|submit|button|reset|image)$/.test(a("type") ?? "") && !a("aria-label") && !a("aria-labelledby") && !(a("id") && plain.includes(`for="${a("id")}"`)) && plain.lastIndexOf("<label", m.index) <= plain.lastIndexOf("</label", m.index)) add("nameless", tidy(m[0]), m.index, { what: "A field" });
  }
}

function blood({ file, text }, out) {
  const { list, tokens: k, close } = calls(text), rows = text.split("\n");
  const add = (kind, key, l, more = {}) => out.push({ kind, key, file, line: l, source: cut(tidy(rows[l - 1] ?? "")), ...more });
  if (/^package\.blood$|\/package\.blood$/.test(file)) {
    const plain = text.replace(/^\s*\/\/.*$/gm, ""), at = (i) => plain.slice(0, i).split("\n").length;
    for (const m of plain.matchAll(/\bDep\s*\{\s*name:\s*"(\w+)"([^{}]*(?:\{[^{}]*\}[^{}]*)?)\}/g)) {
      const from = /source:\s*([^]*?\})/.exec(m[2])?.[1];
      add("package", `${m[1]} ${tidy(from ?? "")}`, at(m.index), { name: m[1], outside: !!from, from: /"([^"]+)"/.exec(from ?? "")?.[1] });
      for (const c of (/\bcaps:\s*\[([^\]]*)\]/.exec(m[2])?.[1] ?? "").split(",").map(tidy).filter(Boolean)) add("right", `${m[1]} ${c}`, at(m.index), { name: m[1], right: c.replace(/^\./, "") });
    }
    for (const c of (/^\s*caps:\s*\[([^\]]*)\]/m.exec(plain)?.[1] ?? "").split(",").map(tidy).filter(Boolean)) add("right", `${file} ${c}`, at(plain.search(/^\s*caps:/m) + 1), { name: dirname(file), right: c.replace(/^\./, "") });
    return;
  }
  // --- tests ---
  for (let i = 0; i + 2 < k.length; i++) {
    if (k[i].v !== "test" || k[i + 1].t !== "lit" || k[i + 2].v !== "{") continue;
    const end = close.get(i + 2), checks = [];
    for (let j = i + 3; j < end; j++) {
      if (k[j].v === "assert" && k[j].t === "id") checks.push(tidy(text.slice(k[j].from, text.indexOf("\n", k[j].from) + 1 || text.length)).replace(/\s*\}$/, ""));
      else if (k[j].t === "id" && /^(expect\w*|refuse\w*|deny\w*)$/.test(k[j].v) && k[j - 1]?.v === "." && k[j + 1]?.v === "(") checks.push(`${k[j].v}${tidy(text.slice(k[j + 1].from, k[close.get(j + 1)]?.to ?? text.length))}`);
    }
    add("test", inner(k[i + 1].raw), k[i].line, { checks, body: tidy(text.slice(k[i + 2].from, k[end]?.to ?? text.length)) });
  }
  if (isTest(file)) return;
  // --- addresses of other sites ---
  k.forEach((t, i) => {
    if (t.t !== "lit") return;
    for (const m of (t.raw ?? "").matchAll(URLS)) if (!FORMAT.test(m[2])) add(/^"href"$/.test(k[i - 2]?.raw ?? "") || k[i - 2]?.v === "link" || k[i - 2]?.v === "to" ? "link" : "site", `${m[1]}://${m[2]}`, t.line);
    if (/^"set-cookie"$/i.test(t.raw ?? "")) add("kept", `cookie ${/^"?([\w-]+)=/.exec(inner(k[i + 2]?.raw))?.[1] ?? ""}`.trim(), t.line, { cookie: true });
  });
  // --- calls ---
  const first = (c) => (c.args && k[c.args[0]]?.t === "lit" ? inner(k[c.args[0]].raw) : null);
  for (const c of list) {
    if (c.on === "platelix" && c.name === "trust_html_dangerously") add("trusted", tidy(text.slice(c.from, c.to)), c.line, { fixed: c.args && c.args[1] - c.args[0] === 1 && k[c.args[0]].t === "lit" && !k[c.args[0]].raw.includes("${") });
    if (c.name === "trusted_html" && c.view === null && c.on !== "platelix") add("html", tidy(text.slice(c.from, c.to)), c.line);
    if (c.name === "kept" && c.inside && c.args) add("shared", first(c) ?? "", c.line);
    if (c.name === "keep" && c.inside && k[c.args?.[0] + 1]?.v === ".") add("shared", k[c.args[0] + 2].v, c.line);
    if (c.name === "save" && c.on === "cx") add("kept", first(c) ?? "a name made while it runs", c.line);
    if (c.name === "widget" && c.args) add("widget", first(c) ?? "", c.line);
    if (/^(page|plain_page)$/.test(c.name) && first(c)?.startsWith("/")) add("page", first(c), c.line);
    if (c.name === "at" && c.on === "r" && c.args) { const lit = k.slice(c.args[0], c.args[1]).find((t) => /^"\//.test(t.raw ?? "")); if (lit) add("page", inner(lit.raw), c.line); }
    if (c.name === "match_path" && first(c)?.startsWith("/")) add("page", first(c), c.line);
  }
  for (const m of text.matchAll(/^\s*pub fn (\w+)\(\)\s*->\s*platelix\.ServerFn<.*\{\s*\.(Read|Change)\("([^"]+)"\)\s*\}/gm)) add("function", m[3], text.slice(0, m.index + m[0].indexOf("pub")).split("\n").length, { name: m[1], change: m[2] === "Change" });
  names(text, k, list, add);
}

/** Images, fields and buttons that say nothing to someone who cannot see them. */
function names(text, k, list, add) {
  const says = (c, ...keys) => list.some((o) => /^(attr|bind|bind_opt)$/.test(o.name) && o.at > c.at && o.last < c.last && o.args && keys.includes(inner(k[o.args[0]]?.raw)));
  const has = (c, test) => list.some((o) => o.at > c.at && o.at < c.last && test(o));
  const value = (c, key) => { const o = list.find((o) => o.name === "attr" && o.at > c.at && o.last < c.last && inner(k[o.args?.[0]]?.raw) === key); return o ? inner(k[o.args[0] + 2]?.raw) : ""; };
  for (const c of list) {
    if (!c.view && c.view !== "_") continue;
    const add1 = (what) => add("nameless", tidy(text.slice(c.from, c.to)), c.line, { what, source: cut(tidy(text.slice(c.from, c.to)), 100) });
    if (c.name === "img" && !says(c, "alt", "aria-hidden")) add1("An image");
    if (/^(input|textarea|select)$/.test(c.name) && !/^(hidden|submit|button|reset)$/.test(value(c, "type")) && !says(c, "aria-label", "aria-labelledby") && !list.some((o) => o.name === "label" && o.at < c.at && o.last > c.last) && !(value(c, "id") && text.includes(`"for", "${value(c, "id")}"`))) add1("A field");
    if (/^(button|link)$/.test(c.name) && !says(c, "aria-label", "aria-labelledby", "title") && !has(c, (o) => /^(text|show|trusted_html)$/.test(o.name) || (o.name === "img" && says(o, "alt")))) {
      // A function of the project may write its text.
      const calls = k.slice(c.inside, c.last).some((t, i, all) => t.t === "id" && all[i + 1]?.v === "(" && all[i - 1]?.v !== ".");
      if (!calls) add1(c.name === "link" ? "A link" : "A button");
    }
  }
}

/** Which server functions are offered with `c.on(...)`, and whether what runs then reads who is asking. */
function offers({ file, text }, bloods, out) {
  if (!/\.(on\(\s*\w+\.\w+\(\)\s*\)|keep\(\s*\w+\.\w+\(\)\s*,)/.test(text)) return;
  const bodies = new Map();
  for (const b of bloods) if (!isTest(b.file) && dirname(b.file) === dirname(file)) {
    const { tokens: k } = tokenize(b.text), close = pairs(k);
    for (let i = 0; i + 1 < k.length; i++) if (k[i].v === "fn" && k[i].t === "id") { let j = i + 2; while (j < k.length && k[j].v !== "{") j = k[j].v === "(" ? close.get(j) + 1 : j + 1; if (j < k.length) bodies.set(k[i + 1].v, { k, from: j + 1, to: close.get(j) }); }
  }
  const asks = ({ k, from, to }, skip = [], seen = new Set()) => {
    for (let i = from; i < to; i++) {
      const past = skip.find(([a, b]) => i >= a && i <= b);
      if (past) { i = past[1]; continue; }
      if (k[i].t !== "id" || k[i + 1]?.v !== "(") continue;
      if (k[i].v === "header" && /^"(cookie|authorization)"$/i.test(k[i + 2]?.raw ?? "")) return true;
      if (k[i - 1]?.v !== "." && bodies.has(k[i].v) && !seen.has(k[i].v)) { seen.add(k[i].v); if (asks(bodies.get(k[i].v), [], seen)) return true; }
    }
    return false;
  };
  const { list, tokens: k } = calls(text), on = list.filter((c) => /^(on|keep)$/.test(c.name) && c.inside && c.args && k[c.args[0] + 1]?.v === "." && k[c.args[0] + 3]?.v === "(");
  const close = pairs(k);
  for (const c of on) {
    let around = null;
    for (const [i, end] of close) if (k[i].v === "{" && i < c.at && end > c.last) around = around && around.from > i ? around : { k, from: i + 1, to: end };
    const before = !!around && asks(around, on.map((o) => [o.at, o.last]));
    out.push({ name: k[c.args[0] + 2].v, file, line: c.line, source: cut(tidy(text.split("\n")[c.line - 1])), reads: asks({ k, from: c.inside, to: c.last }) || before });
  }
}

// --- the difference ---

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** What `after` has and `before` has not, counting how often. */
function added(before, after, kind) {
  const left = new Map();
  for (const f of before) if (f.kind === kind) left.set(f.key, (left.get(f.key) ?? 0) + 1);
  return after.filter((f) => f.kind === kind && !(left.get(f.key) > 0 && left.set(f.key, left.get(f.key) - 1)));
}

function compare(old, fresh, shipped) {
  const a = facts(old), b = facts(fresh), items = [];
  const plus = (kind) => added(a, b, kind), minus = (kind) => added(b, a, kind);
  const put = (level, kind, title, why, f, more = {}) => items.push({ level, kind, title, why, file: f?.file ?? "", line: f?.line ?? 0, source: f?.source ?? "", ...more });
  const once = (list) => [...new Map(list.map((f) => [f.key, f])).values()];

  // --- server functions ---
  const nobody = "It does not read the cookie, so anyone can call it. That is right for signing in or for something public, and wrong for anything that belongs to a person.";
  for (const f of plus("function")) {
    const what = f.change ? "change something on" : "read something from";
    if (!f.asks) put(WORTH, "server", `A new server function "${f.key}" that nothing answers`, "No c.on(...) on the server names it, so a call to it fails.", f);
    else if (f.asks.reads) put(WORTH, "server", `A page can now ${what} your server: "${f.key}"`, `It reads who is asking (${f.asks.file}, line ${f.asks.line}). Whether it refuses the wrong person is for you to check.`, f);
    else put(LOOK, "server", `Anyone can now ${what} your server: "${f.key}"`, nobody, { ...f, ...f.asks });
  }
  for (const f of b) if (f.kind === "function" && f.asks && !f.asks.reads && a.some((o) => o.kind === "function" && o.key === f.key && o.asks?.reads)) put(LOOK, "server", `"${f.key}" no longer looks at who is asking`, nobody, { ...f, ...f.asks });
  for (const f of minus("function")) if (!b.some((o) => o.kind === "function" && o.key === f.key)) put(KNOW, "server", `The server function "${f.key}" is gone`, "", { file: f.file, line: 0 });

  for (const f of plus("shared")) put(WORTH, "server", `The server now keeps an answer and sends it to everyone: "${f.key}"`, "It cannot read who is asking. Check that everyone who gets this far may see it, and that whatever changes it says so with .changed(...).", f);

  // --- text taken as HTML or as code ---
  for (const f of plus("trusted")) if (f.fixed) put(KNOW, "html", "Fixed HTML goes on the page as it is", "The text is written in the code, so no visitor can change it.", f); else put(LOOK, "html", "HTML goes on the page without being cleaned", "If any of this text comes from a person or another site, it can take over the page. Use platelix.clean_html for that.", f);
  for (const f of plus("html")) if (/clean_html/.test(f.key)) put(KNOW, "html", "Cleaned HTML goes on the page", "", f); else if (!/trust_html_dangerously/.test(f.key)) put(WORTH, "html", "HTML goes on the page", "Find where it is made, and whether it goes through platelix.clean_html.", f);
  for (const f of plus("raw")) put(LOOK, "script", `JavaScript that ${f.how}`, "If the text can come from a person or another site, they can take over the page.", f);

  // --- other sites ---
  for (const f of once(plus("site"))) {
    if (a.some((o) => o.kind === "site" && o.key === f.key)) continue;
    if (f.runs) put(LOOK, "site", `Code from another site now runs in the page: ${f.key}`, "Whoever controls that site can change what your page does.", f);
    else put(LOOK, "site", f.allowed ? `The page may now load from another site: ${f.key}` : `Another site is used: ${f.key}`, "Check that you know it, and what is sent there.", f);
  }
  for (const f of once(plus("link"))) if (!a.some((o) => o.kind === "link" && o.key === f.key)) put(KNOW, "site", `A new link to ${f.key}`, "", f);

  // --- JavaScript and packages ---
  const lines = (t) => t.split("\n").map(tidy).filter(Boolean);
  for (const f of b.filter((f) => f.kind === "script")) {
    const was = a.find((o) => o.kind === "script" && o.key === f.key), left = new Map();
    for (const l of lines(was?.text ?? "")) left.set(l, (left.get(l) ?? 0) + 1);
    const n = lines(f.text).filter((l) => !(left.get(l) > 0 && left.set(l, left.get(l) - 1))).length;
    if (n) put(WORTH, "script", was ? `${many(n, "new line")} of JavaScript in ${f.file}` : `A new JavaScript file: ${f.file}, ${many(n, "line")}`, "Platelix's checks and tests do not see what JavaScript does.", { file: f.file, line: 0 });
  }
  for (const f of plus("inline")) put(WORTH, "script", "JavaScript inside a page", "Platelix's checks and tests do not see what it does.", f);
  for (const f of plus("widget")) put(KNOW, "script", `A place that JavaScript draws in: "${f.key}"`, "", f);
  const inside = new Set(["platelix", ...[...fresh].filter(([p]) => /(^|\/)package\.blood$/.test(p)).map(([, d]) => /^\s*name:\s*"(\w+)"/m.exec(String(d))?.[1])]);
  for (const f of plus("package")) if (f.outside || !inside.has(f.name)) put(LOOK, "package", a.some((o) => o.kind === "package" && o.name === f.name) ? `Another version of a package: ${f.name}` : `Code by others was added: ${f.name}${f.from ? `, from ${f.from}` : ""}`, "It becomes part of your app. Check that it is the package you meant, and who makes it.", f);
  const rights = plus("right");
  for (const name of new Set(rights.map((f) => f.name))) {
    const all = rights.filter((f) => f.name === name);
    put(LOOK, "package", `"${name}" may now use more of the computer: ${all.map((f) => f.right).join(", ")}`, "Ask why it needs that.", all[0]);
  }
  const vendor = [...new Set([...old.keys(), ...fresh.keys()])].filter((p) => /(^|\/)vendor\//.test(p) && !(old.get(p) && fresh.get(p) && old.get(p).equals(fresh.get(p))));
  // platelix.json only says how the others came.
  const by = vendor.filter((p) => !p.endsWith("vendor/platelix/platelix.json") && !(fresh.get(p) && shipped(p)?.equals(fresh.get(p))));
  if (by.length && old.size) put(LOOK, "package", `${many(by.length, "file")} in vendor/ changed`, "That is where Platelix itself lives, and nobody expects changes there. An upgrade is one good reason.", { file: by[0], line: 0 }, { files: by.slice(0, 20) });
  else if (vendor.length && old.size) put(KNOW, "package", `Platelix in vendor/ was brought up to date, ${many(vendor.length, "file")}`, "They are the same as those of the platelix command that you are running.", { file: "vendor/platelix", line: 0 });

  // --- tests ---
  const t0 = a.filter((f) => f.kind === "test"), t1 = b.filter((f) => f.kind === "test"), find = (all, t) => all.find((o) => o.key === t.key && o.file === t.file) ?? all.find((o) => o.key === t.key);
  const gone = t0.filter((t) => !find(t1, t)), more = t1.filter((t) => !find(t0, t));
  for (const t of gone) {
    const same = more.findIndex((o) => o.body === t.body);
    if (same >= 0) { more.splice(same, 1); continue; }
    put(LOOK, "test", `A test was removed: "${t.key}"`, t.checks.length ? "Ask what makes sure of this now." : "", { file: t.file, line: 0 }, { was: t.checks.slice(0, 6) });
  }
  for (const t of t1) {
    const was = find(t0, t);
    if (!was || was.body === t.body) continue;
    const left = [...t.checks], lost = was.checks.filter((c) => { const i = left.indexOf(c); if (i < 0) return true; left.splice(i, 1); return false; });
    if (!lost.length) continue;
    if (t.checks.length < was.checks.length) put(LOOK, "test", `A test checks less than before: "${t.key}"`, "A test that fails can be made to pass by asking less of it.", t, { was: lost.slice(0, 6) });
    else put(WORTH, "test", `A test now expects something else: "${t.key}"`, "Right if the app was meant to change here.", t, { was: lost.slice(0, 6) });
  }
  for (const t of more) if (t.checks.length) put(KNOW, "test", `A new test: "${t.key}"`, "", { file: t.file, line: t.line }); else put(WORTH, "test", `A new test that checks nothing: "${t.key}"`, "It passes whatever the app shows.", { file: t.file, line: t.line });
  if (!more.length && b.some((f) => f.kind === "page" || f.kind === "function") && [...fresh].some(([p, d]) => /\.blood$/.test(p) && own(p) && !isTest(p) && !old.get(p)?.equals(d))) put(WORTH, "test", "The app's code changed, and no test was added", "Ask for a test of what is new.", null);

  // --- what is kept, pages, names, rules ---
  for (const f of once(plus("kept"))) if (!a.some((o) => o.kind === "kept" && o.key === f.key)) put(WORTH, "kept", f.cookie ? `A cookie is set${f.key === "cookie" ? "" : `: ${f.key.slice(7)}`}` : `Something is kept in the browser: "${f.key}"`, f.cookie ? "One that says who someone is should have HttpOnly, Secure and SameSite." : "Anyone who uses the same browser can read it. Nothing secret belongs there.", f);
  for (const f of once(plus("page"))) if (!a.some((o) => o.kind === "page" && o.key === f.key)) put(KNOW, "page", `A new page: ${f.key}`, "", f);
  for (const f of once(minus("page"))) if (!b.some((o) => o.kind === "page" && o.key === f.key)) put(WORTH, "page", `A page is gone: ${f.key}`, "Links to it, here and elsewhere, now lead nowhere.", { file: f.file, line: 0 });
  for (const f of plus("nameless")) put(WORTH, "name", `${f.what} without a name`, { "An image": "Someone who cannot see it is not told that it is there. Give it alt, or an empty alt if it only decorates.", "A field": "A screen reader cannot say what to type. Give it a label." }[f.what] ?? "A screen reader cannot say what it does. Give it text or an aria-label.", f);
  for (const f of minus("policy")) if (!b.some((o) => o.kind === "policy" && o.key === f.key)) put(LOOK, "rule", "The rules on what a page may load were changed or removed", "", { file: f.file, line: 0, source: cut(f.key) });
  const told = /(AGENTS|CLAUDE|PLATELIX)\.md$/;
  for (const f of b.filter((f) => f.kind === "rule")) {
    const was = a.find((o) => o.kind === "rule" && o.key === f.key);
    if ((was && was.text === f.text) || (told.test(f.key) && shipped(f.key)?.toString() === f.text)) continue;
    if (!was && !old.size) continue;
    put(WORTH, "rule", told.test(f.key) ? `What your agent is told has changed: ${f.key}` : `Settings of the site or its checks changed: ${f.key}`, told.test(f.key) ? "Your agent follows this file from now on." : "", { file: f.file, line: 0 });
  }
  for (const f of a.filter((f) => f.kind === "rule")) if (!b.some((o) => o.kind === "rule" && o.key === f.key)) put(WORTH, "rule", `${f.key} is gone`, "", { file: f.file, line: 0 });

  const order = ["server", "html", "site", "script", "package", "test", "kept", "rule", "name", "page"];
  return items.sort((x, y) => y.level - x.level || order.indexOf(x.kind) - order.indexOf(y.kind));
}

// --- the size of both ---

async function weigh(files) {
  const dir = await mkdtemp(join(tmpdir(), "platelix-review-"));
  try {
    for (const [path, data] of files) {
      const to = resolve(dir, path);
      if (relative(dir, to).startsWith("..")) continue;
      await mkdir(dirname(to), { recursive: true });
      await writeFile(to, data);
    }
    let first = null;
    await build(dir, () => {}, { sized: (s) => { first = s.first; } });
    return { bytes: first };
  } catch (e) {
    return { bytes: null, why: e instanceof Stop ? tidy(e.message.split("\n")[0].replaceAll(dir, "")) : "it could not be built" };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// --- the page ---

const NOT = [
  "Whether the app does what you asked for. Open it and try it.",
  "Whether a server function refuses the wrong person. It only says whether the function reads who is asking.",
  "Addresses and HTML that are put together while the app runs.",
  "What JavaScript does, apart from a few words that it searches for.",
  "What is inside packages and vendor/.",
];
const HEADS = { [LOOK]: "Look at these first", [WORTH]: "Worth a look", [KNOW]: "Good to know" };
const kb = (n) => `${(n / 1000).toFixed(1)} KB`;

function weight({ before, after }) {
  if (after.bytes === null) return "Not known, as the new version cannot be built.";
  if (before.none) return `To open the front page, a visitor loads ${kb(after.bytes)}.`;
  if (before.bytes === null) return `To open the front page, a visitor loads ${kb(after.bytes)}. The version before could not be built, so there is nothing to compare it with.`;
  const d = after.bytes - before.bytes;
  return `To open the front page, a visitor loads ${kb(after.bytes)}${Math.abs(d) < 50 ? ", the same as before." : `, ${kb(Math.abs(d))} ${d > 0 ? "more" : "less"} than before.`}`;
}

export const place = (i) => (i.file ? `${i.file}${i.line ? `, line ${i.line}` : ""}` : "");

export function asText(r) {
  const out = [`What changed since ${r.since}`, r.scope, ""];
  if (!r.items.length) out.push("Nothing that this looks for has changed. That does not mean that the change is right.", "");
  for (const level of [LOOK, WORTH, KNOW]) {
    const some = r.items.filter((i) => i.level === level);
    if (!some.length) continue;
    out.push(HEADS[level].toUpperCase(), "");
    for (const i of some) {
      out.push(`- ${i.title}`);
      if (place(i)) out.push(`  ${place(i)}`);
      if (i.source && level > KNOW) out.push(`    ${i.source}`);
      for (const w of i.was ?? []) out.push(`    no longer there: ${w}`);
      if (i.why) out.push(`  ${i.why}`);
      if (level > KNOW) out.push("");
    }
    if (level === KNOW) out.push("");
  }
  if (r.size) out.push("SIZE", "", weight(r.size), "");
  if (r.also.length) out.push("ALSO CHANGED, WITH NOTHING TO SAY ABOUT IT HERE", "", ...r.also.slice(0, 30).map((f) => `- ${f}`), ...(r.also.length > 30 ? [`- and ${r.also.length - 30} more`] : []), "");
  out.push("THIS DID NOT LOOK AT", "", ...r.not_looked_at.map((t) => `- ${t}`));
  return out.join("\n");
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function asHtml(r) {
  const item = (i) => `<li><h3>${esc(i.title)}</h3>${place(i) ? `<p class="at">${esc(place(i))}</p>` : ""}${i.source ? `<pre>${esc(i.source)}</pre>` : ""}${(i.was ?? []).length ? `<p>No longer there:</p><pre>${i.was.map(esc).join("\n")}</pre>` : ""}${i.why ? `<p>${esc(i.why)}</p>` : ""}</li>`;
  const list = (all) => `<ul class="plain">${all.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Review of the change since ${esc(r.since)}</title><style>
:root{color-scheme:light dark;--line:light-dark(#e3dadb,#43353a);--soft:light-dark(#f7f1f0,#2a2024);--mute:light-dark(#5f5053,#cbb8ba)}
body{font:17px/1.5 system-ui,sans-serif;max-width:50rem;margin:3rem auto;padding:0 1.25rem;background:light-dark(#fff,#1a1214);color:light-dark(#1a1214,#fff4f0)}
h1{font-size:1.7rem;line-height:1.2;margin:0}h2{font-size:1.25rem;margin:2.5rem 0 .5rem}h3{font-size:1.05rem;margin:0}
ul{list-style:none;padding:0;margin:0}li{border-top:1px solid var(--line);padding:14px 0}ul.plain{list-style:disc;padding-left:1.25rem}ul.plain li{border:0;padding:3px 0}
p{margin:6px 0}.at{color:var(--mute);font-size:.94rem}pre{background:var(--soft);border-radius:6px;padding:8px 12px;margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.45 ui-monospace,Menlo,Consolas,monospace}
</style></head><body><main>
<h1>What changed since ${esc(r.since)}</h1><p>${esc(r.scope)}</p>
${r.items.length ? [LOOK, WORTH, KNOW].map((l) => [l, r.items.filter((i) => i.level === l)]).filter(([, s]) => s.length).map(([l, s]) => `<h2>${HEADS[l]}</h2><ul>${s.map(item).join("")}</ul>`).join("\n") : "<p>Nothing that this looks for has changed. That does not mean that the change is right.</p>"}
${r.size ? `<h2>Size</h2><p>${esc(weight(r.size))}</p>` : ""}
${r.also.length ? `<h2>Also changed, with nothing to say about it here</h2>${list(r.also)}` : ""}
<h2>This did not look at</h2>${list(r.not_looked_at)}
</main></body></html>
`;
}

// --- all together ---

/** Compare the project in `root` with the commit `base`. Without one: with the last commit, or, if nothing has changed since, with the one before it. */
export async function review(root, base, { size = true, say = () => {} } = {}) {
  let prefix;
  try { prefix = await line(root, ["rev-parse", "--show-prefix"]); } catch (e) {
    throw /not a git repository/i.test(e.message) ? new Stop("This project is not in git yet, so there is nothing to compare it with. Run: git init, git add ., git commit -m Start") : e;
  }
  const commit = async (name) => {
    try { return await line(root, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${name}^{commit}`]); } catch { return ""; }
  };
  const dirty = (await line(root, ["status", "--porcelain", "--untracked-files=all", "--", "."])).split("\n").filter(Boolean).length;
  const head = await commit("HEAD");
  if (!head) throw new Stop("There is no commit yet, so there is nothing to compare with. Run: git add ., git commit -m Start");
  const from = base ? await commit(base) : dirty ? head : await commit("HEAD~1") || EMPTY;
  if (!from) throw new Stop(`There is no commit called "${base}". Give one that git knows, such as main or HEAD~3.`);
  const [old, fresh] = await Promise.all([from === EMPTY ? new Map() : then(root, from, prefix), now(root)]);
  const shipped = new Map();
  const ours = async (p) => {
    const m = /(?:^|\/)vendor\/platelix\/([\w.-]+)$/.exec(p)?.[1] ?? (/^PLATELIX(-API)?\.md$/.test(p) ? p : null);
    for (const dir of m ? ["pkg/platelix", "js", "docs", "."] : []) if (existsSync(join(home, dir, m))) { shipped.set(p, await readFile(join(home, dir, m))); return; }
  };
  await Promise.all([...fresh.keys()].map(ours));
  const items = compare(old, fresh, (p) => shipped.get(p));
  const changed = [...new Set([...old.keys(), ...fresh.keys()])].filter((p) => !(old.get(p) && fresh.get(p) && old.get(p).equals(fresh.get(p)))).sort();
  const named = new Set(items.flatMap((i) => [i.file, ...(i.files ?? [])]));
  let sizes = null;
  if (size && changed.some((p) => !/\.md$|_tests\.blood$|^\.github\//.test(p))) {
    say("Building both versions to compare their size. This takes a moment; --no-size leaves it out.");
    const [before, after] = await Promise.all([old.size ? weigh(old) : { bytes: null, none: true }, weigh(fresh)]);
    sizes = { before, after };
    if (after.bytes === null) items.unshift({ level: LOOK, kind: "build", title: "This version cannot be built", why: `${after.why}. Ask for this to be put right before you look at the rest.`, file: "", line: 0, source: "" });
    if (before.bytes && after.bytes && after.bytes > before.bytes * 1.1) items.splice(items.filter((i) => i.level > KNOW).length, 0, { level: WORTH, kind: "size", title: `The front page needs ${kb(after.bytes)}, and needed ${kb(before.bytes)}`, why: "It opens more slowly for everyone. Ask what the extra is for.", file: "", line: 0, source: "" });
  }
  return {
    since: from === EMPTY ? "the very beginning" : `${from.slice(0, 7)}, "${cut(await line(root, ["show", "-s", "--format=%s", from]), 60)}"`,
    commit: from, scope: `${many(changed.length, "file")} changed. ${dirty ? `${many(dirty, "file is", "files are")} not committed yet, and included.` : "Everything is committed."}`,
    items, size: sizes, also: changed.filter((p) => !named.has(p) && own(p)), not_looked_at: NOT,
  };
}
