// Checks class names between Blood and CSS. `card.css` beside `card.blood` belongs to it alone:
// each class in it must be used there, and no other file may use it. That keeps styles apart
// without changing a name, so what is written is what the browser's inspector shows.
import { basename, dirname, join } from "node:path";
import { shown as place, tokenize } from "./lint.mjs";

/** The selectors of a style sheet, as `{ text, line, top, classes }`; `top` is not inside another rule. */
export function selectors(css) {
  const out = [], imports = [], open = [];
  let i = 0, line = 1, at = 0, text = "";
  const step = (n = 1) => { for (; n > 0; n--) if (css[i++] === "\n") line++; };
  const fresh = () => { text = ""; at = 0; };
  while (i < css.length) {
    const c = css[i];
    if (css.startsWith("/*", i)) { const to = css.indexOf("*/", i + 2); step((to < 0 ? css.length : to + 2) - i); text += " "; continue; }
    if (c === '"' || c === "'") {
      let to = i + 1;
      while (to < css.length && css[to] !== c) to += css[to] === "\\" ? 2 : 1;
      if (!at) at = line;
      step(to + 1 - i);
      text += '""';
      continue;
    }
    if (c === "{") {
      const rule = text.trim(), name = /^@([\w-]+)/.exec(rule)?.[1];
      const within = open.at(-1);
      // Inside these the braces hold percentages or descriptors, not selectors.
      const plain = within?.plain || (name && !["media", "supports", "layer", "container", "starting-style", "scope"].includes(name));
      if (!name && !plain) out.push({ text: rule, line: at || line, top: !open.some((o) => o.rule), classes: classesIn(rule) });
      open.push({ plain, rule: !name });
      step();
      fresh();
      continue;
    }
    if (c === "}" || c === ";") {
      if (c === ";" && !open.length && /^@import\b/.test(text.trim())) imports.push(at);
      if (c === "}") open.pop();
      step();
      fresh();
      continue;
    }
    if (!at && !/\s/.test(c)) at = line;
    text += c === "\\" ? css.slice(i, i + 2) : c;
    step(c === "\\" ? 2 : 1);
  }
  return { rules: out, imports };
}

const classesIn = (selector) => [...selector.replace(/\[[^\]]*\]/g, "").matchAll(/\.((?:\\.|[\w\u0080-\uffff-])+)/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));

/** The words of a string literal, as they are written. `$x` and `${...}` become "\0". */
function words(raw) {
  const text = raw.replace(/^r?#*"+|"+#*$/g, "");
  let out = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") { out += " "; i++; continue; }
    if (text[i] !== "$") { out += text[i]; continue; }
    if (text[i + 1] === "{") { let d = 0; do { i++; if (text[i] === "{") d++; if (text[i] === "}") d--; } while (d && i < text.length); out += "\0"; continue; }
    const name = /^\$\w+/.exec(text.slice(i));
    if (name) { out += "\0"; i += name[0].length - 1; } else out += "$";
  }
  return out.split(/\s+/).filter(Boolean);
}

/** What a Blood file says about classes: `sure` are written where a class goes, `maybe` anywhere. */
export function uses(src) {
  const { tokens: k, free } = tokenize(src), sure = [], maybe = new Set();
  const p = (x, v) => x?.t === "p" && x.v === v;
  for (const x of k) if (x.raw) for (const w of words(x.raw)) maybe.add(w);
  for (let i = 1; i < k.length; i++) {
    if (k[i].t !== "id" || !p(k[i - 1], ".") || !p(k[i + 1], "(")) continue;
    const named = ["attr", "bind", "bind_opt"].includes(k[i].v) && k[i + 2]?.raw === '"class"';
    if (!named && !(k[i].v === "class" && k[i - 2]?.t === "id")) continue;
    // The rest of the arguments, and the closure that may trail them.
    let depth = 0, j = i + 1;
    const start = named ? i + 3 : i + 1;
    for (; j < k.length; j++) {
      if (k[j].t === "p" && "([{".includes(k[j].v)) depth++;
      if (k[j].t === "p" && ")]}".includes(k[j].v) && --depth === 0 && !p(k[j + 1], "{")) break;
      const l = k[j], before = k[j - 1], after = k[j + 1];
      if (l.t !== "lit" || !l.raw || (named && j === i + 2)) continue;
      // A value stands first in a block, an arm or the call; not in a comparison or another call.
      const first = p(before, "{") || p(before, "=>") || j === start + 1 || (p(before, "(") && k[j - 2]?.v === "Some");
      const last = p(after, "}") || p(after, ",") || p(after, ")") || after?.t === "id" || (after?.t === "p" && after.line > l.end);
      if (first && last && !free.has(l.line) && !free.has(l.line - 1)) for (const w of words(l.raw)) sure.push({ name: w, line: l.line });
    }
  }
  return { sure, maybe };
}

const matches = (word, name) => {
  if (!word.includes("\0")) return word === name;
  const parts = word.split("\0");
  return word.replaceAll("\0", "").length > 0 && name.startsWith(parts[0]) && name.endsWith(parts.at(-1)) && name.length >= parts[0].length + parts.at(-1).length;
};

export function nearest(name, all) {
  if (name.length < 3) return null;
  let best = null, least = Math.max(1, Math.floor(name.length / 3)) + 1;
  for (const other of all) {
    let above = [], row = Array.from({ length: other.length + 1 }, (_, i) => i);
    for (let i = 1; i <= name.length; i++) {
      const next = [i];
      for (let j = 1; j <= other.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (name[i - 1] === other[j - 1] ? 0 : 1));
        // Two letters the wrong way round are one slip.
        if (i > 1 && j > 1 && name[i - 1] === other[j - 2] && name[i - 2] === other[j - 1]) next[j] = Math.min(next[j], above[j - 2] + 1);
      }
      above = row;
      row = next;
    }
    if (row.at(-1) < least) { least = row.at(-1); best = other; }
  }
  return best;
}

/** Is this style sheet part of a Blood file, rather than one for the whole page? */
export const beside = (path, bloods) => bloods.has(path.replace(/\.css$/, ".blood"));

/**
 * Findings for a project. `bloods` and `sheets` are `{ path, text }`, `framework` the framework's
 * own Blood source, and `pages` the HTML files, whose `<style>` counts too.
 */
export function styles(root, { bloods, sheets, pages, framework }) {
  const found = [], say = (code, path, line, message, fix) => found.push({ code: `platelix_${code}`, file: place(root, path), line, message, fix });
  const paths = new Set(bloods.map((b) => b.path)), ours = new Set(framework.flatMap((t) => uses(t).sure.map((u) => u.name)));
  const everywhere = new Set(ours), owner = new Map(), local = [];
  for (const { path, text } of sheets) {
    const { rules, imports } = selectors(text);
    if (!beside(path, paths)) {
      if (!path.split(/[\\/]/).includes("public") && dirname(path) !== root && bloods.some((b) => dirname(b.path) === dirname(path))) {
        say("style_alone", path, 1, `there is no ${basename(path, ".css")}.blood beside this file, so nothing loads it.`, "Name it after the Blood file whose elements it styles, or move it to public/ and link it from index.html.");
      }
      for (const r of rules) for (const c of r.classes) everywhere.add(c);
      continue;
    }
    for (const line of imports) say("style_global", path, line, "@import does not work here, as these files are joined into one.", "Put the import in public/style.css.");
    const mine = new Map();
    for (const r of rules) {
      if (r.top) for (const part of r.text.split(/,(?![^(]*\))/)) {
        if (!classesIn(part).length) say("style_global", path, r.line, `\`${part.trim()}\` would apply to the whole app.`, "Start it with a class of this file, or put it in public/style.css.");
      }
      for (const c of r.classes) if (!mine.has(c)) mine.set(c, r.line);
    }
    local.push({ path, mine });
  }
  for (const { text } of pages) for (const [, css] of text.matchAll(/<style[^>]*>([^]*?)<\/style>/gi)) for (const r of selectors(css).rules) for (const c of r.classes) everywhere.add(c);
  for (const { path, mine } of local) {
    for (const [c, line] of mine) {
      // Adjusting a class of the framework or of the whole page inside one's own is fine.
      if (everywhere.has(c)) { mine.delete(c); continue; }
      if (owner.has(c)) say("class_twice", path, line, `.${c} is also in ${place(root, owner.get(c))}, and the two would mix.`, "Rename one of them, or move it to public/style.css if both files use it.");
      else owner.set(c, path);
    }
  }
  const used = new Map(bloods.map(({ path, text }) => [path, uses(text)]));
  for (const { path, mine } of local) {
    const { maybe } = used.get(path.replace(/\.css$/, ".blood"));
    for (const [c, line] of mine) {
      if (owner.get(c) !== path || [...maybe].some((w) => matches(w, c))) continue;
      say("class_unused", path, line, `.${c} is not used in ${basename(path, ".css")}.blood.`, "Remove it, or correct the name.");
    }
  }
  for (const [path, { sure }] of used) {
    if (/_tests\.blood$/.test(path)) continue;
    const own = path.replace(/\.blood$/, ".css");
    for (const { name, line } of sure) {
      if ([...everywhere].some((c) => matches(name, c))) continue;
      const at = local.filter((l) => [...l.mine.keys()].some((c) => matches(name, c))).map((l) => l.path);
      if (at.includes(own) || name === "\0") continue;
      const shown = name.replaceAll("\0", "${...}");
      if (at.length) say("class_elsewhere", path, line, `.${shown} belongs to ${place(root, at[0])}.`, "Use the component from that file, or move the class to public/style.css if both need it.");
      else {
        const like = nearest(name, [...everywhere, ...[...owner].filter(([, p]) => p === own).map(([c]) => c)]);
        say("class_unknown", path, line, `no style sheet has a class .${shown}.${like ? ` Did you mean .${like}?` : ""}`,
          `Correct the name, or add it to ${basename(own)} beside this file. If something else needs the class, put // platelix: class on the line above.`);
      }
    }
  }
  if (local.length) {
    const page = pages.find((p) => p.path === join(root, "public", "index.html"));
    if (page && !/\bapp\.css\b/.test(page.text)) say("style_unlinked", page.path, 1, "this page does not load the app's styles.", 'Add <link rel="stylesheet" href="/app.css"> to its head.');
  }
  return found;
}
