// Static pages: runs the app once, on this computer, for each address that its `site` function
// names, and writes what it shows as HTML.
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";

/** Does this Blood text of the app's own namespace name pages? */
export const hasSite = (texts, space) =>
  texts.some((t) => new RegExp(`^\\s*namespace\\s+${space.replaceAll(".", "\\.")}\\s*;?\\s*$`, "m").test(t) && /^pub fn site\s*\(\s*\w+\s*:\s*str\s*,?\s*\)\s*->\s*platelix\.Site\b/m.test(t));

/** Compile and run the app's `site`. Answers `{ error }`, or `{ address, pages }`. */
export async function runSite(root, space, blood) {
  const dir = join(root, ".platelix", "site"), exe = join(dir, process.platform === "win32" ? "site.exe" : "site.out"), content = join(root, "app", "content.json");
  let members = ["app"];
  try { members = [.../\bmembers:\s*\[([^\]]*)\]/.exec(await readFile(join(root, "workspace.blood"), "utf8"))[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]); } catch {}
  const app = /\bname:\s*"(\w+)"/.exec(await readFile(join(root, "app", "package.blood"), "utf8"))?.[1] ?? space;
  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, "platelix_site"), { recursive: true });
  // A workspace cannot have members outside its own folder, so give it copies.
  for (const m of members) {
    await cp(join(root, m), join(dir, m), { recursive: true, dereference: true, filter: (from) => !/^(node_modules|dist|target|\..*)$/.test(basename(from)) && (statSync(from).isDirectory() || from.endsWith(".blood")) });
  }
  const put = (name, text) => writeFile(join(dir, name), text);
  await put("workspace.blood", `Workspace {\n    members: [${["platelix_site", ...members].map((m) => JSON.stringify(m)).join(", ")}]\n}\n`);
  await put("platelix_site/package.blood", `Package {\n    name: "platelix_site"\n    src: "."\n    entry: "platelix_site.main"\n    deps: [Dep { name: "platelix", caps: [] }, Dep { name: "${app}", caps: [], allow_ffi: true }]\n    caps: [.Stdio, .Env, .Fs]\n    test_caps: []\n}\n`);
  await put("platelix_site/main.blood", `namespace platelix_site

pub fn main() fails { std.sys.IoError, std.Malformed } {
    provide { std.sys.Host } {
        let args = std.os.args()
        let content = if args.len() > 0 { std.sys.Fs.read_text(args[0])? } else { "" }
        std.sys.Stdio.write_out(platelix.render_site(${space}.site(content), ${space}.init, ${space}.app))?
    }
}
`);
  const made = await blood(["build", "platelix_site.main", "-o", exe], dir);
  if (!made.ok) return { error: `The pages of app/ could not be built.\n${made.out}` };
  try {
    const { stdout } = await promisify(execFile)(exe, existsSync(content) ? [content] : [], { cwd: root, maxBuffer: 2 ** 30 });
    return JSON.parse(stdout);
  } catch (e) { return { error: `${space}.site failed while it made the pages.\n${e.stderr || e.message}`.trim() }; }
}

/** The file for an address, below dist/. Throws the reason if there can be none. */
export function fileOf(address) {
  if (!address.startsWith("/")) throw new Error(`does not start with "/"`);
  if (/[?#]/.test(address)) throw new Error("has a ? or a #, which no file can stand for");
  if (address === "/") return "index.html";
  if (address === "/404") return "404.html";
  const parts = address.replace(/\/$/, "").slice(1).split("/").map((part) => {
    let name;
    try { name = decodeURIComponent(part); } catch { throw new Error("is not validly encoded"); }
    // Also what only some systems read as a way out, a device or a hidden file.
    if (!name || name.startsWith(".") || /[\u0000-\u001f\u007f/\\<>:"|?*]|[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) || Buffer.byteLength(name) > 200) {
      throw new Error(`has the part ${JSON.stringify(name)}, which cannot be the name of a file everywhere`);
    }
    return name;
  });
  return [...parts, "index.html"].join("/");
}

const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|[^\\s"'>]+)`, "i").exec(tag); return m && (m[2] ?? m[3] ?? m[1]); };

/** `platelix.theme_script()` in browser.blood: light or dark as it was chosen, before anything is drawn. */
export const THEME = `<script>try{const t=localStorage.getItem("platelix-theme"),h=document.documentElement;if(/^(light|dark)$/.test(t))h.style.colorScheme=h.dataset.theme=t}catch{}</script>`;

/** The app or a button of its pages lets people choose light or dark. */
export const chooses = (texts) => texts.some((t) => /\.(choose_theme|theme_button)\(/.test(t));

/** `html` with `THEME` before anything that is drawn, unless it is there. */
export function dusk(html) {
  if (html.includes(THEME)) return html;
  const at = html.search(/<link\b|<style\b|<\/head\s*>|<body\b|<div\b/i);
  return at < 0 ? html : `${html.slice(0, at)}${THEME}\n  ${html.slice(at)}`;
}

/** One page: the project's own index.html, with this page's words in it. */
export function fill(template, page, own = false) {
  let html = template;
  if (page.plain) html = html.replace(/<script\b[^>]*>[^]*?<\/script\s*>\s*/gi, (t) => (t.startsWith(THEME) ? t : "")).replace(/<link\b[^>]*>\s*/gi, (t) => (/modulepreload/i.test(attr(t, "rel") ?? "") || /^(script|fetch)$/i.test(attr(t, "as") ?? "") ? "" : t));
  if (page.attrs) html = html.replace(/<html\b[^>]*>/i, (t) => `${t.slice(0, -1).replace(/\s(lang|dir)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/gi, "")}${page.attrs}>`);
  // What the page says of itself comes in place of what index.html says for all.
  if (/<title>/.test(page.head)) html = html.replace(/<title\b[^>]*>[^]*?<\/title\s*>\s*/i, "");
  for (const [, key, name] of page.head.matchAll(/<(?:meta|link) (name|property|rel)="([^"]*)"/g)) {
    html = html.replace(/<(?:meta|link)\b[^>]*>\s*/gi, (t) => (attr(t, key)?.toLowerCase() === name.toLowerCase() ? "" : t));
  }
  const root = /<div\b[^>]*\sid\s*=\s*(?:"app"|'app'|app(?=[\s>]))[^>]*>\s*<\/div\s*>/i.exec(html);
  if (!root) throw new Error(`public/index.html needs <div id="app"></div>, where the page goes.`);
  const open = root[0].slice(0, root[0].indexOf(">") + 1);
  html = html.slice(0, root.index) + open + page.html + "</div>" + (page.plain ? "" : `\n${page.script}`) + (page.islands ? `\n<script type="module" src="${own ? "/islands.js" : "/platelix-islands.js#start"}"></script>` : "") + (page.helpers ? `\n<script type="module" src="/platelix-plain.js"></script>` : "") + html.slice(root.index + root[0].length);
  if (!page.head) return html;
  const before = html.slice(0, root.index), end = /<\/head\s*>|<body\b/i.exec(before);
  const top = [...before.matchAll(/<html\b[^>]*>|<!doctype[^>]*>/gi)].at(-1), at = end ? end.index : top ? top.index + top[0].length : 0;
  return `${html.slice(0, at)}${page.head}\n${html.slice(at)}`;
}

/**
 * The files to write, as a Map from name to text, and what the person should know. `taken` says
 * whether a file of public/ has that name.
 */
export function siteFiles(site, template, taken = () => false, base = "") {
  const files = new Map(), seen = new Map(), notes = [], listed = [];
  const stop = (address, why) => { throw new Error(`site: the page ${JSON.stringify(address)} ${why}.`); };
  for (const page of site.pages) {
    let name;
    try { name = fileOf(page.address); } catch (e) { stop(page.address, e.message); }
    // Many disks do not tell capitals apart, nor two ways to write one accent.
    const key = name.normalize("NFC").toLowerCase();
    if (seen.has(key)) stop(page.address, `would be the same file as ${JSON.stringify(seen.get(key))}`);
    seen.set(key, page.address);
    const parts = name.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join("/");
      if (name !== "index.html" && taken(part, i < parts.length)) stop(page.address, `would write over public/${part}`);
    }
    if (page.plain && page.live) notes.push(`${page.address} is a plain page, but something on it waits for a click or a key and will do nothing. Use site.page, or leave that out.`);
    if (page.needs.length) notes.push(`${page.address} asks for ${page.needs.join(", ")} as it starts, so its HTML shows the waiting state. Give what it needs as data in site.`);
    if (page.islands && !page.plain) stop(page.address, "has an island, which only a plain page can have. Use site.plain_page, or v.component in place of v.island");
    files.set(name, fill(template, page, taken("islands.js", false)));
    if (name !== "404.html") listed.push(name.replace(/index\.html$/, ""));
  }
  if (site.address) {
    let at;
    try { at = new URL(site.address); } catch {}
    if (!at || !/^https?:$/.test(at.protocol) || at.pathname !== "/" || at.search || at.hash || at.username) throw new Error(`site: ${JSON.stringify(site.address)} is not the address of a site, such as "https://example.org".${at?.pathname.length > 1 ? " For a site in a folder, leave the folder out here and build with --base." : ""}`);
    if (taken("sitemap.xml", false)) notes.push("public/sitemap.xml is kept as it is.");
    else {
      const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/'/g, "&apos;");
      files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.map((l) => `  <url><loc>${xml(`${at.origin}${base}/${l.split("/").map(encodeURIComponent).join("/")}`)}</loc></url>\n`).join("")}</urlset>\n`);
    }
    // Read only at the top of a site.
    if (!base && !taken("robots.txt", false)) files.set("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${at.origin}/sitemap.xml\n`);
  }
  return { files, notes };
}
