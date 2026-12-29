// What makes dist/ right on any static host: names that change with the contents, the folder that
// the site is in, a `_headers` file, and what a visitor has to load.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { settled } from "../js/platelix-server.js";
import { calls } from "./parts.mjs";

/** Files that tell the host something, and that it does not serve. */
export const FOR_HOST = new Set(["/_headers", "/_redirects", "/.nojekyll", "/CNAME"]);
/** The framework's files, in an order in which each comes after those that it names. */
const OURS = ["app-rest.wasm", "app.wasm", "app.css", "platelix-browser.js", "platelix.js", "platelix-islands.js", "platelix-draw.js", "platelix-worklet.js", "platelix-sound.js", "platelix-plain.js", "offline.js"];

/** "/shop/" as "/shop", and "" for the top. Throws the reason if it cannot be a folder. */
export function baseOf(text) {
  const path = `/${text}/`.replace(/^\/\//, "/").replace(/\/\/$/, "/");
  if (!text?.startsWith("/")) throw new Error(`--base is the folder that the site will be in, from the top: --base /shop/, not ${JSON.stringify(text ?? "")}. Leave out https:// and the name of the site.`);
  if (!/^\/(?:(?!\.)[\w.~-]+\/)*$/.test(path)) throw new Error(`--base ${JSON.stringify(text)}: each part of the folder may have letters, digits, "-", "_", "." and "~", and may not start with ".".`);
  return path.slice(0, -1);
}

/** "60kb" as 60000. */
export function sizeOf(text) {
  const m = /^(\d+(?:\.\d+)?)(kb|mb)$/i.exec(text ?? "");
  if (!m) throw new Error(`--most is a size, such as --most 60kb, not ${JSON.stringify(text ?? "")}.`);
  return Number(m[1]) * (m[2].toLowerCase() === "kb" ? 1e3 : 1e6);
}

/** Every file in `dir`, as `{ path, file }`: `path` as in an address, from the top of `dir`. */
export async function filesIn(dir, top = dir) {
  const all = await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => {
    const file = join(dir, e.name);
    return e.isDirectory() ? filesIn(file, top) : [{ path: new URL("/" + relative(top, file).split(sep).map(encodeURIComponent).join("/"), "http://x").pathname, file }];
  }));
  return all.flat().sort((a, b) => (a.path < b.path ? -1 : 1));
}

const hash = (data, kind = "hex") => createHash("sha256").update(data).digest(kind);

/** Quoted paths to other files in a script. `names` are those with a new name, `here` its own address. */
export function scripted(text, base, names, here = "/") {
  return text.replace(/(\b(?:from|import)\s*\(?\s*)?(["'`])((?:\.{1,2})?\/[^"'`\s?#\\]*)(?=[?#"'`])/g, (all, before = "", q, path) => {
    let at;
    try { at = new URL(path, `http://x${here}`); } catch { return all; }
    const name = at.host === "x" && Object.hasOwn(names, at.pathname) ? names[at.pathname] : undefined;
    if (path[0] === ".") return name ? before + q + path.slice(0, path.lastIndexOf("/") + 1) + basename(name) : all;
    return name || (before && !path.startsWith("//")) ? before + q + base + (name ?? path) : all;
  });
}

/** `url(/x)` and `@import "/x"` in a style sheet. */
export const styled = (text, base) => (base ? text.replace(/(\burl\(\s*["']?|@import\s+["'])(?=\/(?!\/))/gi, `$1${base}`) : text);

/** One of the framework's scripts, in the folder `base`. */
export function placed(text, name, base) {
  if (!base || !/^(platelix|platelix-draw|platelix-sound|platelix-server|offline)\.js$/.test(name)) return text;
  if (!text.includes('const BASE = "";')) throw new Error(`${name} is not from this version of Platelix, and cannot be in a folder.`);
  return text.replace('const BASE = "";', `const BASE = ${JSON.stringify(base)};`);
}

/** The framework's own names: what `dev` uses, where nothing is renamed. */
export const PLAIN = Object.fromEntries(OURS.map((n) => [`/${n}`, `/${n}`]));

/** A file of the project's own as it is sent from the folder `base`. */
export function moved(text, path, base, names = PLAIN) {
  if (/\.html?$/i.test(path)) return settled(text, base, names, { here: path, script: (t) => scripted(t, base, names, path), style: (t) => styled(t, base) });
  if (/\.m?js$/i.test(path)) return scripted(text, base, names, path);
  if (/\.css$/i.test(path)) return styled(text, base);
  if (/\.webmanifest$/i.test(path)) {
    const go = (x, key) => (typeof x === "string" ? (/^(id|start_url|scope|src|url|action)$/.test(key) && /^\/(?!\/)/.test(x) ? base + x : x) : Array.isArray(x) ? x.map((y) => go(y, key)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, go(y, k)])) : x);
    try { return base ? JSON.stringify(go(JSON.parse(text)), null, 1) + "\n" : text; } catch { return text; }
  }
  return text;
}
const TEXT = /\.(html?|m?js|css|webmanifest)$/i;

/** Give the files of the finished folder `dir` their names. Answers the names, by address. */
export async function settle(dir, { base = "", hashed = true }) {
  const names = {}, notes = [];
  for (const name of OURS) {
    const file = join(dir, name);
    if (!existsSync(file)) continue;
    let data = await readFile(file);
    if (name === "app.wasm" && names["/app-rest.wasm"]) data = calls(data, names["/app-rest.wasm"].slice(1));
    if (name.endsWith(".css")) data = Buffer.from(styled(data.toString(), base));
    if (name.endsWith(".js")) {
      let text = placed(data.toString(), name, base);
      // How these files name each other.
      for (const [old, now] of Object.entries(names)) text = text.replaceAll(`"${old.slice(1)}"`, `"${now.slice(1)}"`).replaceAll(`"./${old.slice(1)}"`, `".${now}"`).replaceAll(`"${old}"`, `"${base}${now}"`);
      data = Buffer.from(text);
    }
    const now = hashed ? name.replace(/(\.\w+)$/, `.${hash(data).slice(0, 10)}$1`) : name;
    await writeFile(file, data);
    if (now !== name) await rename(file, join(dir, now));
    names[`/${name}`] = `/${now}`;
  }
  const made = new Set(Object.values(names)), own = [];
  for (const f of await filesIn(dir)) if (TEXT.test(f.path) && !made.has(f.path)) own.push({ ...f, text: await readFile(f.file, "utf8") });
  const code = own.filter((f) => !/\.html?$/i.test(f.path)), all = new Set((await filesIn(dir)).map((f) => f.path)), links = { ...names };
  for (const f of code) {
    const text = moved(f.text, f.path, base, names);
    if (text !== f.text) await writeFile(f.file, text);
    // A page asks for its scripts and styles with a version, unless another script or sheet has the
    // same file: that would load it twice.
    if (hashed && /\.(m?js|css)$/i.test(f.path) && !code.some((o) => o.text.includes(basename(f.path)))) links[f.path] = `${f.path}?v=${hash(text).slice(0, 10)}`;
    if (base) for (const [, path] of text.matchAll(/["'`](\/[^"'`\s?#\\]+)(?=[?#"'`])/g)) if (/js$/i.test(f.path) && all.has(path)) notes.push(`${f.path.slice(1)} names "${path}", which is outside the folder ${base}/. Write new URL("${relative(dirname(f.path), path).split(sep).join("/")}", import.meta.url).`);
  }
  for (const f of own) if (/\.html?$/i.test(f.path)) {
    const text = moved(f.text, f.path, base, links);
    if (text !== f.text) await writeFile(f.file, text);
  }
  return { names, links, made, notes };
}

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag)?.slice(1).find((x) => x !== undefined);

/** The other sites that a page may use: `<meta name="platelix-allow" content="https://api.example.com">`. */
export function allowed(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) if (attr(tag, "name") === "platelix-allow") for (const a of (attr(tag, "content") ?? "").split(/\s+/).filter(Boolean)) {
    if (!/^(https|wss|http|ws):\/\/(\*\.)?[\w.-]+(:\d+)?$/.test(a)) throw new Error(`platelix-allow in index.html: "${a}" is not a site, such as https://api.example.com.`);
    out.push(a);
  }
  return out;
}

/** Write `_headers`, which Netlify and Cloudflare read. The project's own lines come after ours, and for the whole site in place of the same header. */
export async function headers(dir, { base = "", made = new Set() }) {
  const file = join(dir, "_headers"), own = existsSync(file) ? await readFile(file, "utf8") : "";
  const scripts = new Set(), styles = new Set(), allow = new Set();
  for (const f of await filesIn(dir)) if (/\.html?$/i.test(f.path)) {
    const html = await readFile(f.file, "utf8"), sum = (into) => (text) => { if (text) into.add(`'sha256-${hash(text, "base64")}'`); return text; };
    settled(html, "", {}, { script: sum(scripts), style: sum(styles) });
    for (const a of allowed(html)) allow.add(a);
  }
  const policy = [["default-src 'self'", ...allow], ["script-src 'self' 'wasm-unsafe-eval'", ...scripts], ...(styles.size ? [["style-src 'self'", ...styles]] : []), ["object-src 'none'"], ["base-uri 'none'"]].map((p) => p.join(" ")).join("; ");
  // Only what they say for the whole site takes the place of ours: a line for one page may not take the policy from all others.
  const theirs = new Set();
  let whole = false;
  for (const line of own.split(/\r?\n/)) {
    if (/^\S/.test(line)) whole = !line.startsWith("#") ? ["/*", `${base}/*`].includes(line.trim()) : whole;
    else if (whole && /^\s+[\w-]+\s*:/.test(line)) theirs.add(line.split(":")[0].trim().toLowerCase());
  }
  const rule = (path, lines) => { const left = lines.filter(([k]) => !theirs.has(k.toLowerCase())); return left.length ? `${path}\n${left.map(([k, v]) => `  ${k}: ${v}\n`).join("")}` : ""; };
  const fresh = [["Cache-Control", "no-cache"]];
  const text = "# Made by `platelix build`. Files with a hash in their name never change; pages are asked for again.\n" +
    rule(`${base}/*`, [["Content-Security-Policy", policy], ["X-Content-Type-Options", "nosniff"], ["Referrer-Policy", "strict-origin-when-cross-origin"]]) +
    [`${base}/`, `${base}/index.html`, ...(existsSync(join(dir, "sw.js")) ? [`${base}/sw.js`] : [])].map((p) => rule(p, fresh)).join("") +
    [...made].sort().map((p) => rule(base + p, [["Cache-Control", "public, max-age=31536000, immutable"]])).join("");
  await writeFile(file, own ? `${text}\n# From public/_headers.\n${own}` : text);
  return policy.length > 1900 ? ["The content policy in _headers is longer than the 2000 letters that Cloudflare takes. Move the scripts and styles that are inside pages to files."] : [];
}

const kb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : `${(n / 1e3).toFixed(1)} KB`);

/** What the files weigh, as text, and `first`: the bytes with gzip that index.html needs to run. */
export async function sizes(dir, { base = "", made = new Set() }) {
  const all = new Map();
  for (const f of await filesIn(dir)) if (!FOR_HOST.has(f.path)) { const data = await readFile(f.file); all.set(f.path, { data, plain: data.length, gzip: gzipSync(data, { level: 9 }).length }); }
  const first = new Set(), next = ["/index.html"];
  while (next.length) {
    const path = next.pop(), it = all.get(path);
    if (!it || first.has(path)) continue;
    first.add(path);
    const text = TEXT.test(path) ? it.data.toString() : "", add = (url) => { try { const { host, pathname } = new URL(url, `http://x${base}${path}`); if (host === "x" && pathname.startsWith(base + "/")) next.push(pathname.slice(base.length)); } catch {} };
    const named = (code) => { for (const [, url] of code.matchAll(/["'`]((?:\.{1,2})?\/[^"'`\s\\]+)["'`]/g)) add(url); return code; };
    if (/\.html$/.test(path)) {
      settled(text, "", {}, { script: named });
      for (const [tag, kind] of text.matchAll(/<(script|link|img)\b(?:"[^"]*"|'[^']*'|[^"'>])*>/gi)) {
        const url = attr(tag, kind.toLowerCase() === "link" ? "href" : "src");
        if (url && (kind.toLowerCase() !== "link" || /stylesheet|modulepreload|preload/i.test(attr(tag, "rel") ?? ""))) add(url);
      }
    } else if (/\.m?js$/.test(path) && !made.has(path)) named(text);
  }
  const rows = [], rest = (what, some) => { if (some.length) rows.push([`${some.length} ${what}`, some.reduce((n, [, x]) => n + x.plain, 0), some.reduce((n, [, x]) => n + x.gzip, 0), ""]); };
  const files = [...all], code = files.filter(([p]) => /\.(wasm|m?js|css)$/i.test(p) || first.has(p)), left = files.filter((f) => !code.includes(f));
  for (const [path, x] of code.sort((a, b) => b[1].gzip - a[1].gzip)) rows.push([path.slice(1), x.plain, x.gzip, first.has(path) ? "*" : ""]);
  rest("other pages", left.filter(([p]) => /\.html?$/i.test(p)));
  rest("other files", left.filter(([p]) => !/\.html?$/i.test(p)));
  const sum = [...first].reduce((n, p) => n + all.get(p).gzip, 0), wide = Math.max(...rows.map((r) => r[0].length));
  const line = (a, b, c, d) => `${a.padEnd(wide)}  ${b.padStart(9)}  ${c.padStart(9)} ${d}`.trimEnd();
  return { first: sum, text: [line("", "plain", "gzip", ""), ...rows.map(([n, a, b, m]) => line(n, kb(a), kb(b), m)), `* The front page loads ${kb(sum)} with gzip before it runs.`].join("\n"), kb };
}
