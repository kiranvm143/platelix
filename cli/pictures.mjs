// Pictures and fonts for the build: smaller copies for `Photo.smaller`, and fonts that load early.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { filesIn } from "./host.mjs";

const blank = (text) => text.replace(/^\s*\/\/.*$/gm, (c) => " ".repeat(c.length));
const copy = (src, width) => src.replace(/(\.\w+)$/, `-${width}$1`);

/** Every `Photo.new(...).smaller(...)` in Blood code: `{ src, widths, line }`, with `src` null if it is not written out. */
export function smaller(text) {
  const all = [];
  text = blank(text);
  for (const m of text.matchAll(/\.smaller\(/g)) {
    const from = text.lastIndexOf("Photo.new(", m.index);
    if (from < 0) continue;
    const src = /^Photo\.new\(\s*"(\/(?!\/)[^"\\$]+\.\w+)"/.exec(text.slice(from, m.index))?.[1], widths = /^\.smaller\(\s*\[([\d\s,_u]+)\]/.exec(text.slice(m.index))?.[1];
    all.push({ src: src && widths && !src.includes("..") ? src : null, widths: (widths ?? "").replace(/_|u\d+/g, "").split(",").map(Number).filter(Boolean), line: text.slice(0, m.index).split("\n").length });
  }
  return all;
}

/** What `platelix check` says of them. `files` are `{ path, text }`. */
export function photos(root, files, shown) {
  return files.flatMap(({ path, text }) => smaller(text).flatMap(({ src, line }) => {
    if (!src) return [{ code: "platelix_photo_copies", file: shown(root, path), line, message: "the build cannot tell which picture to make smaller, as its address or the widths are worked out.", fix: 'Write them out, as in Photo.new("/tea.jpg", ...).smaller([480, 960], "100vw"), or leave .smaller(...) out.' }];
    if (!existsSync(join(root, "public", src))) return [{ code: "platelix_photo_copies", file: shown(root, path), line, message: `there is no public${src} to make smaller.`, fix: "Put the picture there, or correct the address." }];
    return [];
  }));
}

/** The picture that a copy such as /tea-480.jpg is made from, for `platelix dev`, which makes none. */
export const original = (path) => path.replace(/-\d+(\.\w+)$/, "$1");

const TOOLS = [
  ["magick", (from, to, w) => [from, "-auto-orient", "-resize", `${w}x`, "-quality", "80", to], ["-version"]],
  // On Windows this name belongs to another program.
  ...(process.platform === "win32" ? [] : [["convert", (from, to, w) => [from, "-auto-orient", "-resize", `${w}x`, "-quality", "80", to], ["-version"]]]),
  ...(process.platform === "darwin" ? [["sips", (from, to, w) => ["--resampleWidth", String(w), from, "--out", to], ["--help"]]] : []),
];
const has = ([name, , ask]) => { const r = spawnSync(name, ask, { encoding: "utf8" }); return !r.error && (name === "sips" || /ImageMagick/.test(r.stdout)); };

/** Make the copies in the finished folder. Answers what to tell the person. */
export async function copies(dir, texts) {
  const jobs = new Map();
  for (const t of texts) for (const { src, widths } of smaller(t)) if (src && existsSync(join(dir, src))) for (const w of widths) jobs.set(copy(src, w), { src, w });
  if (!jobs.size) return [];
  const tool = process.env.PLATELIX_NO_IMAGE_TOOL ? null : TOOLS.find(has), same = new Set();
  for (const [to, { src, w }] of jobs) {
    if (existsSync(join(dir, to))) continue;
    const done = tool && spawnSync(tool[0], tool[1](join(dir, src), join(dir, to), w)).status === 0 && existsSync(join(dir, to));
    // Pages name the copy, so there has to be one.
    if (!done || (await stat(join(dir, to))).size > (await stat(join(dir, src))).size) { await cp(join(dir, src), join(dir, to)); if (!done) same.add(src); }
  }
  return same.size ? [tool ? `${tool[0]} could not make ${[...same].join(", ")} smaller, so phones load the large picture.` : `Phones load the large picture of ${[...same].join(", ")}: install ImageMagick and build again to have smaller copies made.`] : [];
}

/** Have the pages ask at once for the fonts that public/style.css uses. Answers what to tell the person. */
export async function fonts(dir) {
  const file = join(dir, "style.css"), notes = [], found = [];
  if (!existsSync(file)) return notes;
  for (const [, face] of (await readFile(file, "utf8")).replace(/\/\*[^]*?\*\//g, "").matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const url = /url\(\s*["']?(\/(?!\/)[^"')\s]+\.woff2)["']?\s*\)/.exec(face)?.[1], name = /font-family:\s*["']?([^"';]+)/.exec(face)?.[1]?.trim();
    if (!/font-display\s*:/.test(face)) notes.push(`Text in the font ${name ?? url} stays invisible until the font is there. Put font-display: swap; in its @font-face in public/style.css.`);
    // One for some letters only may never be needed.
    if (url && !/unicode-range/.test(face) && existsSync(join(dir, url)) && !found.includes(url)) found.push(url);
  }
  const add = found.slice(0, 2).map((url) => `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`).join("\n  ");
  if (add) for (const f of await filesIn(dir)) if (/\.html?$/i.test(f.path)) {
    const text = await readFile(f.file, "utf8"), at = text.search(/<link\b[^>]*\bhref=["']?\/style\.css/i);
    if (at >= 0 && !/rel=["']?preload["']?[^>]*as=["']?font/i.test(text)) await writeFile(f.file, `${text.slice(0, at)}${add}\n  ${text.slice(at)}`);
  }
  return notes;
}
