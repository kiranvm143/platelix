// Links to pages that the app does not have. Only what is certain is reported: an address written
// out in full, in an app whose pages are all named by patterns written out in full.
import { shown, tokenize } from "./lint.mjs";
import { nearest } from "./styles.mjs";

const isP = (k, v) => k?.t === "p" && k.v === v;
const isId = (k, v) => k?.t === "id" && k.v === v;
const parts = (path) => path.split("/").filter(Boolean);

/** The text of a plain literal, or undefined if it holds a value or an escape. */
const plain = (k) => (k?.t === "lit" ? /^"([^"\\$]*)"$/.exec(k.raw ?? "")?.[1] : undefined);

/** As `match_path` in route.blood. */
export function matches(pattern, path) {
  const want = parts(pattern), have = parts(path), open = want.at(-1) === "*";
  if (open) want.pop();
  return (open ? have.length >= want.length : have.length === want.length) && want.every((w, i) => (w.startsWith(":") ? have[i] !== "" : w === have[i]));
}

/** `files` are `{ path, text }` of the project's own code, without tests. `exists(path)` tells of public/. */
export function links(root, files, exists) {
  const found = [], known = new Set(["/"]), starts = [];
  let pages = 0;
  for (const { path, text } of files) {
    if (/^\s*namespace platelix\b/m.test(text)) continue;
    const { tokens: k, away } = tokenize(text);
    for (let i = 0; i < k.length; i++) {
      // A pattern that is worked out could be any.
      if (isId(k[i], "match_path") && isP(k[i + 1], "(") && plain(k[i + 2]) === undefined) return [];
      if ((isId(k[i], "at") || isId(k[i], "param")) && isP(k[i - 1], ".") && isP(k[i + 1], "(")) {
        let deep = 0, comma = 0;
        for (let j = i + 1; j < k.length; j++) {
          if (["(", "[", "{"].some((c) => isP(k[j], c))) deep++;
          else if ([")", "]", "}"].some((c) => isP(k[j], c)) && !--deep) break;
          else if (deep === 1 && isP(k[j], ",")) { comma = j; break; }
        }
        if (!comma) continue;
        const pattern = plain(k[comma + 1]);
        if (pattern === undefined) return [];
        if (isId(k[i], "at")) pages++;
      }
      const at = plain(k[i]);
      // `"/note/${r.param(s.at, "/note/:id", "id")}"` names a pattern inside, and may itself be compared with.
      if (at === undefined && k[i].t === "lit" && k[i].raw?.includes("$")) {
        for (const [, inner] of k[i].raw.slice(1).matchAll(/"(\/[^"\\$]*)"/g)) known.add(inner.split(/[?#]/)[0]);
        const begins = /^"(\/[^"\\$]+)\$/.exec(k[i].raw)?.[1];
        if (begins && !(isP(k[i - 1], "(") && ["link", "go", "redirect"].some((w) => isId(k[i - 2], w)))) starts.push(begins);
      }
      if (!at?.startsWith("/") || at.startsWith("//")) continue;
      const called = isP(k[i - 1], "(") ? k[i - 2] : undefined;
      const leads = isP(k[i - 3], ".") && isP(k[i + 1], ")") && (isId(called, "link") ? isP(k[i + 2], "{") : (isId(called, "go") || isId(called, "redirect")) && isId(k[i - 4], "cx"));
      if (leads) {
        const line = k[i].line;
        if (!away.has(line) && !away.has(line - 1)) found.push({ path, line, at, to: at.split(/[?#]/)[0] });
      } else if (called?.v === "starts_with") starts.push(at);
      // The mark of a link says nothing of whether its page is there.
      else if (!isId(called, "current") && !within(k, i, "current")) known.add(at.split(/[?#]/)[0]);
    }
  }
  if (!pages) return [];
  const all = [...known];
  return found.filter(({ to }) => !all.some((p) => matches(p, to)) && !starts.some((s) => to.startsWith(s)) && !exists(to)).map(({ path, line, at, to }) => {
    // `/item/:id` as this link would have it.
    const like = nearest(to, all.filter((p) => p !== "/" && !p.includes("*")).map((p) => { const have = parts(to); return `/${parts(p).map((w, i) => (w.startsWith(":") ? have[i] ?? w : w)).join("/")}`; }));
    return { code: "platelix_link_lost", file: shown(root, path), line, message: `no page of this app is at ${at}.${like ? ` Did you mean ${like}?` : ""}`,
      fix: "Correct the address, or add a page with r.at(s.at, \"/...\"). If the address is right all the same, put // platelix: link on the line above." };
  });
}

/** Is token `i` a later argument of a call to `name`? */
function within(k, i, name) {
  for (let j = i - 1, deep = 0; j > 0 && j > i - 20; j--) {
    if (isP(k[j], ")")) deep++;
    else if (isP(k[j], "(") && deep-- === 0) return isId(k[j - 1], name);
  }
  return false;
}
