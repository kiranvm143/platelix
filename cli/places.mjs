// Where in the code an element on the page comes from. `platelix dev` compiles a copy of the
// project in which each element carries its file and line. The project's own files, and what
// `platelix build` makes of them, know nothing of it.
import { readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { pairs, tokenize } from "./lint.mjs";

export const MARK = "data-platelix-line";

const is = (k, v) => k?.t === "p" && k.v === v;

/** The calls that make one element and take its contents, from the framework's own list. */
export const makers = (html) => new Set(["el", "link", ...[...html.matchAll(/^pub fn View\.(\w+)<S>\(mut v: View<S>, body: \(mut View<S>\) -> \(\)\)/gm)].map((m) => m[1])]);

/** Every call `v.NAME(...) { x => ... }` in `src`: `{ name, view, line, end, args, body, close, from, to }`, as token numbers and places in the text. */
export function calls(src) {
  const { tokens: k } = tokenize(src), close = pairs(k), out = [];
  for (let i = 0; i + 3 < k.length; i++) {
    if (k[i].t !== "id" || !is(k[i + 1], ".") || k[i + 2].t !== "id" || is(k[i - 1], ".")) continue;
    let j = i + 3;
    const args = is(k[j], "(") ? [j + 1, close.get(j)] : null;
    if (args) j = close.get(j) + 1;
    if (!is(k[j], "{") || k[j].line !== k[j - 1].end) { if (args) out.push({ name: k[i + 2].v, on: k[i].v, view: null, at: i, last: j - 1, args, line: k[i].line, from: k[i].from, to: k[j - 1]?.to ?? src.length }); continue; }
    let p = j + 1;
    if (k[p]?.v === "mut" || k[p]?.v === "move") p++;
    const named = k[p]?.t === "id" && is(k[p + 1], "=>");
    const end = close.get(j);
    out.push({ name: k[i + 2].v, on: k[i].v, view: named ? k[p].v : null, at: i, last: end, args, inside: named ? p + 2 : j + 1, line: k[i].line, from: k[i].from, start: named ? k[p + 1].to : k[j].to, to: k[end]?.to ?? src.length });
  }
  return { list: out, tokens: k, close };
}

/** `src` with a mark on each element. Lines stay where they are. */
export function marked(src, file, names) {
  let out = src;
  const column = (at) => at - src.lastIndexOf("\n", at - 1);
  for (const c of calls(src).list.filter((c) => names.has(c.name) && c.view && c.view !== "_").reverse()) {
    out = `${out.slice(0, c.start)} ${c.view}.attr("${MARK}", "${file}:${c.line}:${column(c.from)}");${out.slice(c.start)}`;
  }
  return out;
}

const said = (k, from, to) => k.slice(from, to).filter((t) => t.t === "lit" && /^"/.test(t.raw ?? "")).map((t) => t.raw.slice(1, -1)).filter((t) => t && !t.includes("${"));

/**
 * What the code says at a mark, for a person and their agent: `{ file, line, source, exact }`.
 * `inside` is true for something that a ready-made part, such as `v.menu`, has made in the marked
 * element. `words` are the texts on it; if they tell which part it was, the line is that of the part.
 */
export async function placeOf(root, mark, inside, words, own) {
  const m = /^([^:]+):(\d+):(\d+)$/.exec(mark ?? "");
  if (!m || !own.has(m[1].split("/").join(sep))) return null;
  const src = await readFile(join(root, m[1]), "utf8"), { list, tokens } = calls(src);
  const box = list.find((c) => c.line === Number(m[2]) && c.from - src.lastIndexOf("\n", c.from - 1) === Number(m[3]) && c.view);
  if (!box) return null;
  let it = box, exact = !inside;
  if (inside) {
    const within = list.filter((c) => c.on === box.view && c.at >= box.inside && c.last <= box.last && !list.some((o) => o !== c && o !== box && o.at > box.at && o.at < c.at && o.last > c.last));
    // Only a part that makes elements can be it.
    const parts = within.filter((c) => !/^(on_\w+|on|attr|bind|bind_opt|flag|value|show|text|class|title|derive|meta|when|each|page|component)$/.test(c.name));
    const by = parts.filter((c) => said(tokens, c.at, c.last).some((t) => words.some((w) => w === t || w.startsWith(`${t} `))));
    const one = by.length === 1 ? by[0] : parts.length === 1 ? parts[0] : null;
    if (one) { it = one; exact = true; }
  }
  const all = src.slice(src.lastIndexOf("\n", it.from) + 1, it.to).split("\n"), edge = /^\s*/.exec(all[0])[0];
  const lines = all.map((l) => (l.startsWith(edge) ? l.slice(edge.length) : l));
  return { file: m[1], line: it.line, exact, source: lines.length > 14 ? [...lines.slice(0, 13), "..."].join("\n") : lines.join("\n") };
}
