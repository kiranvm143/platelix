// The fixed-shape lint: finds view calls that may run a different number of times from one pass
// to the next. It reads tokens, not types, so it knows a view by its declaration: a parameter
// typed `platelix.View<...>`, or the parameter of a closure handed to a view.

import { relative, sep } from "node:path";

/** Where a file is, seen from `root`, written the same on every system. */
export const shown = (root, path) => relative(root, path).split(sep).join("/");

const OPEN = { "(": ")", "[": "]", "{": "}" };
const LOOPS = new Set(["for", "while", "loop"]);
// Closures given to these get state and a reader or a context, never a view.
const BINDINGS = new Set(["show", "bind", "bind_opt", "value", "flag", "title", "derive"]);
const ROWS = new Set(["each", "component"]);
const READ_ONLY = new Set(["state", "frame"]);
const HEADER = new Set([".", ",", ":", "<", ">", "(", ")", "->", "[", "]"]);
const KEYWORDS = new Set(["if", "else", "for", "while", "loop", "match", "let", "return", "break", "continue", "fn", "try", "catch", "provide", "assert", "fail", "in", "is", "defer"]);

/** Tokens `{ t: "id" | "p" | "lit", v, line, end, from, to }`, the last two being places in `src`, with `raw` for a literal, and the lines marked
 *  `// platelix: fixed` and, as `free`, `// platelix: class`, and as `away`, `// platelix: link`. */
export function tokenize(src) {
  const out = [], fixed = new Set(), free = new Set(), away = new Set();
  let i = 0, line = 1;
  const step = (n) => { for (; n > 0; n--) if (src[i++] === "\n") line++; };
  // Past a string whose opening quote is at `i`. `${...}` can hold more strings and braces.
  function string(quote, raw) {
    step(quote.length);
    while (i < src.length) {
      if (src.startsWith(quote, i)) return step(quote.length);
      if (!raw && src[i] === "\\") step(2);
      else if (!raw && src.startsWith("$$", i)) step(2);
      else if (!raw && src.startsWith("${", i)) { step(2); hole(); }
      else step(1);
    }
  }
  function hole() {
    for (let depth = 1; i < src.length && depth > 0;) {
      if (literal()) continue;
      if (src[i] === "{") depth++;
      if (src[i] === "}") depth--;
      step(1);
    }
  }
  function literal() {
    const raw = /^r(#*)"/.exec(src.slice(i, i + 12));
    const wordBefore = i > 0 && /\w/.test(src[i - 1]);
    if (raw && !wordBefore) {
      const close = '"' + raw[1];
      step(1 + raw[1].length);
      step(1);
      const to = src.indexOf(close, i);
      step((to < 0 ? src.length : to + close.length) - i);
    } else if (src.startsWith('"""', i)) string('"""', false);
    else if (src[i] === '"') string('"', false);
    else if (src[i] === "'") {
      const c = /^'(\\.|[^\\\n])'/.exec(src.slice(i, i + 5));
      if (!c) return false;
      step(c[0].length);
    } else return false;
    return true;
  }
  while (i < src.length) {
    const at = line, c = src[i];
    if (/\s/.test(c)) { step(1); continue; }
    if (src.startsWith("//", i)) {
      const to = src.indexOf("\n", i), text = src.slice(i, to < 0 ? src.length : to);
      if (/^\/\/\s*platelix:\s*fixed\b/.test(text)) fixed.add(line);
      if (/^\/\/\s*platelix:\s*class\b/.test(text)) free.add(line);
      if (/^\/\/\s*platelix:\s*link\b/.test(text)) away.add(line);
      step(text.length);
      continue;
    }
    const begin = i;
    if (literal()) { out.push({ t: "lit", v: "", raw: src.slice(begin, i), line: at, end: line, from: begin, to: i }); continue; }
    const word = /^(?:r#)?[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i, i + 200)) ?? /^\d[\w.]*?(?=\.\.|\.\D|[^\w.]|$)/.exec(src.slice(i, i + 200));
    if (word) {
      out.push({ t: /^\d/.test(word[0]) ? "lit" : "id", v: word[0], line, end: line, from: begin, to: begin + word[0].length });
      step(word[0].length);
      continue;
    }
    const two = src.slice(i, i + 2), v = two === "=>" || two === "->" || two === ".." || two === "==" ? two : c;
    out.push({ t: "p", v, line, end: line, from: begin, to: begin + v.length });
    step(v.length);
  }
  return { tokens: out, fixed, free, away };
}

/** Which bracket closes each opening one. */
export function pairs(tokens) {
  const to = new Map(), stack = [];
  tokens.forEach((k, i) => {
    if (k.t !== "p") return;
    if (OPEN[k.v]) stack.push(i);
    else if (k.v === ")" || k.v === "]" || k.v === "}") {
      const from = stack.pop();
      if (from !== undefined) to.set(from, i);
    }
  });
  for (const i of stack) to.set(i, tokens.length);
  return to;
}

const isP = (k, v) => k?.t === "p" && k.v === v;
const isId = (k, v) => k?.t === "id" && (v === undefined || k.v === v);

function split(k, close, from, to) {
  const parts = [];
  let start = from;
  for (let i = from; i < to; i++) {
    if (k[i].t === "p" && OPEN[k[i].v]) i = close.get(i);
    else if (isP(k[i], ",")) { parts.push([start, i]); start = i + 1; }
  }
  if (start < to) parts.push([start, to]);
  return parts;
}

/** Does this range spell `platelix.View<...>`? Other libraries have a `View` with other rules. */
function viewType(k, from, to) {
  let i = from;
  while (isId(k[i], "mut") || isId(k[i], "view") || isId(k[i], "move")) i++;
  return i + 2 < to && isId(k[i], "platelix") && isP(k[i + 1], ".") && isId(k[i + 2], "View");
}

/** `{ name, view, closure }` for each parameter; a closure parameter's `view` says it is given one. */
function params(k, close, from, to) {
  const parts = [];
  let depth = 0, start = from;
  for (let i = from; i < to; i++) {
    if (k[i].t === "p" && OPEN[k[i].v]) i = close.get(i);
    else if (isP(k[i], "<")) depth++;
    else if (isP(k[i], ">")) depth--;
    else if (isP(k[i], ",") && depth <= 0) { parts.push([start, i]); start = i + 1; }
  }
  if (start < to) parts.push([start, to]);
  return parts.map(([a, b]) => {
    let i = a;
    while (isId(k[i], "mut") || isId(k[i], "move") || isId(k[i], "view")) i++;
    const colon = i + 1, type = colon + 1;
    if (!isP(k[colon], ":")) return { name: k[i]?.v, view: false };
    let arrow = false;
    for (let j = type; j < b; j++) if (isP(k[j], "->")) arrow = true;
    const first = isP(k[type], "(") ? type + 1 : type;
    return { name: k[i].v, closure: arrow, view: viewType(k, first, b) };
  });
}

function functions(k, close) {
  const list = [];
  for (let i = 0; i < k.length; i++) {
    if (!isId(k[i], "fn") || !isId(k[i + 1])) continue;
    let j = i + 1, name = "";
    while (isId(k[j]) || isP(k[j], ".")) { if (k[j].t === "id") name = k[j].v; j++; }
    if (isP(k[j], "<")) for (let d = 0; j < k.length; j++) { if (isP(k[j], "<")) d++; if (isP(k[j], ">") && --d === 0) { j++; break; } }
    if (!isP(k[j], "(")) continue;
    const end = close.get(j), given = params(k, close, j + 1, end);
    // The body is the first brace that is not part of a `needs { }`, `fails { }` or contract.
    let b = end + 1;
    while (b < k.length && !isId(k[b], "fn") && !isId(k[b], "namespace")) {
      if (isP(k[b], "{")) {
        if (["needs", "fails", "ensures", "from"].includes(k[b - 1].v)) { b = close.get(b) + 1; continue; }
        break;
      }
      if (isP(k[b], ";")) break;
      b++;
    }
    list.push({ name, params: given, body: isP(k[b], "{") ? b : null });
  }
  return list;
}

/** Signatures of every function in the project, so that components can be recognised. */
export function signatures(files) {
  const all = new Map();
  for (const { text } of files) {
    const { tokens } = tokenize(text);
    for (const f of functions(tokens, pairs(tokens))) {
      all.set(f.name, all.has(f.name) ? null : f.params);
    }
  }
  return all;
}

/** Findings `{ line, message }` for one file. */
export function lint(text, known = signatures([{ text }])) {
  const { tokens: k, fixed } = tokenize(text);
  if (isId(k.find((x, i) => i && isId(k[i - 1], "namespace")), "platelix")) return [];
  const close = pairs(k), found = [];
  const excused = (line) => fixed.has(line) || fixed.has(line - 1);

  /** End of the parameter list if `{` at `i` opens a closure, or -1. */
  function closure(i) {
    if (!isP(k[i], "{")) return -1;
    for (let j = i + 1; j < close.get(i); j++) {
      if (isP(k[j], "=>")) return j;
      if (k[j].t === "lit" || (k[j].t === "p" && !HEADER.has(k[j].v)) || KEYWORDS.has(k[j].v)) return -1;
    }
    return -1;
  }
  function names(from, to) {
    const list = [];
    for (const [a, b] of split(k, close, isP(k[from], "(") ? from + 1 : from, to)) {
      let i = a;
      while (i < b && (isId(k[i], "mut") || isId(k[i], "move"))) i++;
      list.push(k[i]?.v);
    }
    return list;
  }
  /** Lowercase names in a pattern: the ones it binds. */
  function bound(from, to) {
    const list = [];
    for (let i = from; i < to; i++) if (isId(k[i]) && !isP(k[i - 1], ".") && /^[\p{Ll}_]/u.test(k[i].v)) list.push(k[i].v);
    return list;
  }
  const without = (views, gone) => { const s = new Set(views); for (const n of gone) s.delete(n); return s; };

  function report(line, why, message) {
    if (why.done) return;
    why.done = true;
    if (!excused(line) && !excused(why.line)) found.push({ line, message });
  }
  function viewCall(at, cx, what) {
    const line = k[at].line;
    if (cx.why) {
      const w = cx.why.word;
      const fix = cx.why.loop
        ? "Show a list with v.each, which takes the keys and builds one row for each."
        : "Use v.when to show it only sometimes, or put the condition inside the binding's closure.";
      report(line, cx.why, `${what} is inside ${w}, so the view's shape can change. ${fix}`);
    } else if (cx.frame.left) {
      report(cx.frame.left.line, cx.frame.left, `This return can skip ${what} on line ${line}, so the view's shape can change. Use v.when instead.`);
    }
  }
  /** A closure found as an argument: a new view body, or something that never sees a view. */
  function argument(open, cx, kind) {
    const arrow = closure(open), end = close.get(open), given = names(open + 1, arrow);
    if (kind === "view") {
      const views = without(cx.views, given);
      if (given[0]) views.add(given[0]);
      walk(arrow + 1, end, { views, why: null, frame: {} });
    } else if (kind === "binding") walk(arrow + 1, end, { views: new Set(), why: null, frame: {} });
    else {
      walk(arrow + 1, end, { views: without(cx.views, given), why: cx.why ?? { word: `a closure passed to ${kind}`, loop: true, line: k[open].line }, frame: {} });
    }
  }
  /** Arguments in parentheses and the closure that may trail them, before `to`. Answers where the
   *  call ends. */
  function call(i, to, cx, kindOf) {
    let n = 0, last = i - 1;
    const after = i < to && isP(k[i], "(") ? close.get(i) + 1 : i;
    const trails = after < to && isP(k[after], "{") && k[after].line === k[after - 1]?.end && closure(after) >= 0;
    if (i < to && isP(k[i], "(")) {
      const parts = split(k, close, i + 1, close.get(i));
      for (const [a, b] of parts) {
        if (closure(a) >= 0 && close.get(a) === b - 1) argument(a, cx, kindOf(n, names(a + 1, closure(a)), !trails && n === parts.length - 1));
        else walk(a, b, cx);
        n++;
      }
      last = close.get(i);
      i = last + 1;
    }
    if (trails) {
      argument(i, cx, kindOf(n, names(i + 1, closure(i)), true));
      last = close.get(i);
    }
    return last;
  }
  /** The body brace of an `if`, `for`, `while`, `loop` or `match` that starts at `i`. */
  function body(i, to) {
    for (let j = i + 1; j < to; j++) {
      if (isP(k[j], "{")) return j;
      if (k[j].t === "p" && OPEN[k[j].v]) j = close.get(j);
    }
    return -1;
  }
  function arms(open, cx, why) {
    const end = close.get(open);
    let i = open + 1;
    while (i < end) {
      let j = i;
      while (j < end && !isP(k[j], "=>")) j = k[j].t === "p" && OPEN[k[j].v] ? close.get(j) + 1 : j + 1;
      if (j >= end) return;
      const inner = { views: without(cx.views, bound(i, j)), why, frame: cx.frame };
      let stop = j + 1;
      if (isP(k[stop], "{")) stop = close.get(stop) + 1;
      while (stop < end && !isP(k[stop], ",") && !(isP(k[j + 1], "{") && stop === close.get(j + 1) + 1)) {
        stop = k[stop].t === "p" && OPEN[k[stop].v] ? close.get(stop) + 1 : stop + 1;
      }
      walk(j + 1, stop, inner);
      i = isP(k[stop], ",") ? stop + 1 : stop;
    }
  }

  function walk(from, to, cx, list = false) {
    if (!cx.views.size) return;
    for (let i = from; i < to; i++) {
      const x = k[i];
      if (x.t === "id") {
        const member = isP(k[i - 1], ".");
        if (!member && !list && (x.v === "if" || LOOPS.has(x.v) || x.v === "match" || x.v === "catch")) {
          const open = body(i, to);
          if (open < 0) continue;
          walk(i + 1, open, cx);
          const loop = LOOPS.has(x.v);
          const why = cx.why ?? { word: x.v === "if" ? "an if" : `a ${x.v}`, loop, line: x.line };
          if (x.v === "match" || x.v === "catch") arms(open, cx, why);
          else {
            let gone = [];
            if (x.v === "for") {
              let j = i + 1;
              while (j < open && !isId(k[j], "in")) j++;
              gone = bound(i + 1, j);
            } else for (let j = i + 1; j < open; j++) if (isId(k[j], "is")) gone.push(...bound(j + 1, open));
            walk(open + 1, close.get(open), { views: without(cx.views, gone), why, frame: cx.frame });
          }
          i = close.get(open);
          continue;
        }
        if (!member && x.v === "else" && isP(k[i + 1], "{")) {
          walk(i + 2, close.get(i + 1), { ...cx, why: cx.why ?? { word: "an else", loop: false, line: x.line } });
          i = close.get(i + 1);
          continue;
        }
        if (!member && x.v === "return" && cx.why && !cx.frame.left) { cx.frame.left = { line: x.line }; continue; }
        if (!member && x.v === "let") {
          let j = i + 1;
          while (j < to && !isP(k[j], "=") && !isP(k[j], ":")) j++;
          const gone = bound(i + 1, j).filter((n) => cx.views.has(n));
          if (gone.length) cx = { ...cx, views: without(cx.views, gone) };
          i = j - 1;
          continue;
        }
        if (!member && cx.views.has(x.v) && isP(k[i + 1], ".") && isId(k[i + 2])) {
          const method = k[i + 2].v;
          if (READ_ONLY.has(method)) { i += 2; continue; }
          viewCall(i, cx, `${x.v}.${method}`);
          const inner = cx.why ? { ...cx, why: null, frame: {} } : cx;
          // Every call that takes more than one closure takes the view's body last, if it takes one.
          // A closure of two is a handler, `{ s, cx => }`, except in the calls that give a row.
          i = call(i + 3, to, inner, (_, given, final) =>
            BINDINGS.has(method) || method === "on" || method.startsWith("on_") || !final || (given.length > 1 && !ROWS.has(method)) ? "binding" : "view");
          continue;
        }
        if (isP(k[i + 1], "(") || (i + 1 < to && isP(k[i + 1], "{") && closure(i + 1) >= 0)) {
          const args = isP(k[i + 1], "(") ? split(k, close, i + 2, close.get(i + 1)) : [];
          const passes = args.some(([a, b]) => b - a === 2 && isId(k[a], "mut") && cx.views.has(k[a + 1].v));
          if (passes) {
            viewCall(i, cx, `${x.v}(mut ${k[args.find(([a, b]) => b - a === 2 && isId(k[a], "mut"))[0] + 1].v})`);
            const sig = known.get(x.v), inner = cx.why ? { ...cx, why: null, frame: {} } : cx;
            // Without a signature, a closure that names its parameter like the view is taken for one.
            i = call(i + 1, to, inner, (n, given) => (sig?.[n] ? sig[n].view : cx.views.has(given[0])) ? "view" : "binding");
          } else i = call(i + 1, to, cx, () => x.v);
          continue;
        }
      } else if (x.t === "p" && OPEN[x.v]) {
        const end = close.get(i);
        if (x.v === "[") {
          // `[f(x) for x in xs if ok(x)]` runs its first part once for each item.
          let at = -1;
          for (let j = i + 1; j < end; j++) {
            if (k[j].t === "p" && OPEN[k[j].v]) j = close.get(j);
            else if (j > i + 1 && isId(k[j], "for")) { at = j; break; }
          }
          if (at < 0) walk(i + 1, end, cx);
          else {
            let j = at + 1;
            while (j < end && !isId(k[j], "in")) j++;
            walk(i + 1, end, { views: without(cx.views, bound(at + 1, j)), why: cx.why ?? { word: "a for", loop: true, line: k[at].line }, frame: cx.frame }, true);
          }
        } else if (x.v === "{" && closure(i) >= 0) argument(i, cx, "another function");
        else walk(i + 1, end, cx, false);
        i = end;
      }
    }
  }

  for (const f of functions(k, close)) {
    const views = new Set(f.params.filter((p) => p.view && !p.closure).map((p) => p.name));
    if (f.body !== null && views.size) walk(f.body + 1, close.get(f.body), { views, why: null, frame: {} });
  }
  return found.sort((a, b) => a.line - b.line);
}
