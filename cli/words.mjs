// Turns `words/en.json`, `words/mr.json` and so on, beside a package, into `words.blood`: one typed
// function for each message. So a message that is missing or gets the wrong values does not compile.
// How each language writes numbers and dates, and which plural form it uses, is worked out here
// from the data every Node has, checked against it, and written into the same file.
import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { shown as place } from "./lint.mjs";

const OWN = new Set(["lang_all", "lang_code", "lang_name", "lang_tag", "lang_pick", "lang_key", "lang_at", "lang_calendar", "form", "format_number", "format_date", "format_short_date"]);
const FORMS = ["zero", "one", "two", "few", "many", "other"], LETTER = { zero: "z", one: "o", two: "t", few: "f", many: "m", other: "x" };
const KINDS = { text: "str", count: "u64", number: "i64", date: "platelix.Date", short_date: "platelix.Date" };
const RTL = new Set(["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg", "Mand", "Samr"]);

// --- what a language does ---

export function pluralTable(code) {
  const rules = new Intl.PluralRules(code), of = (n) => LETTER[rules.select(n)];
  const table = Array.from({ length: 200 }, (_, n) => of(n)).join("");
  // Some languages have a form of its own for round millions.
  const million = of(1e6);
  const mine = (n) => (n > 0 && n % 1e6 === 0 ? million : table[n < 100 ? n : 100 + (n % 100)]);
  for (let n = 0; n < 20000; n++) check(code, "plurals", n, mine(n), of(n));
  for (let i = 1, n = 20011; n < 9e6; n += 1009 * i++) check(code, "plurals", n, mine(n), of(n));
  for (const n of [1e6, 2e6, 3e6, 1e6 + 1, 5e6 + 100]) check(code, "plurals", n, mine(n), of(n));
  return { table, million, forms: rules.resolvedOptions().pluralCategories };
}

function check(code, what, value, got, want) {
  if (got !== want) throw new Error(`the ${what} of "${code}" do not fit the way they are written down: ${value} came out as ${got}, not ${want}`);
}

export function numerals(code) {
  const f = new Intl.NumberFormat(code), parts = f.formatToParts(1234567890123), sizes = parts.filter((p) => p.type === "integer").map((p) => p.value.length);
  const zero = f.format(0), first = sizes.at(-1), rest = sizes.at(-2) ?? first, sep = parts.find((p) => p.type === "group")?.value ?? "";
  const least = f.formatToParts(1234).some((p) => p.type === "group") || !sep ? 1 : 2, minus = f.format(-1).slice(0, -zero.length);
  const it = { zero: zero.codePointAt(0), sep, first, rest, least, minus };
  for (const n of [0, 7, 10, 999, 1000, 9999, 10000, 99999, 100000, 1234567, 98765432, 1e12, -5, -1234, -1234567]) check(code, "numbers", n, number(it, n), f.format(n));
  return it;
}

function number(it, n) {
  const raw = String(Math.abs(n));
  let out = "";
  const grouped = it.sep && raw.length >= it.first + it.least;
  for (let i = 0; i < raw.length; i++) {
    const left = raw.length - i;
    if (i && grouped && left >= it.first && (left - it.first) % it.rest === 0) out += it.sep;
    out += String.fromCodePoint(it.zero + Number(raw[i]));
  }
  return (n < 0 ? it.minus : "") + out;
}

/** Marks that only turn text round, which a field that is typed in is better without. */
const unmarked = (s) => s.replace(/[\u200e\u200f\u061c]/g, "");

export function dateStyle(code, options, clean = (s) => s) {
  const f = new Intl.DateTimeFormat(`${code}-u-ca-gregory`, { ...(typeof options === "string" ? { dateStyle: options } : options), timeZone: "UTC" }), zero = numerals(code).zero;
  const plain = (s) => [...s].map((c) => { const d = c.codePointAt(0) - zero; return d >= 0 && d < 10 ? String(d) : c; }).join("");
  const parts = (m, d) => f.formatToParts(Date.UTC(2026, m, d)), value = (all, type) => all.find((p) => p.type === type)?.value;
  const worded = !/^\d+$/.test(plain(value(parts(4, 5), "month")));
  const months = worded ? Array.from({ length: 12 }, (_, m) => value(parts(m, 5), "month")) : [];
  // The first of March 2026 is a Sunday.
  const days = value(parts(2, 1), "weekday") ? Array.from({ length: 7 }, (_, d) => value(parts(2, 1 + d), "weekday")) : [];
  // A browser's `format` can have a plain space where its parts have one that does not break.
  const spaces = (t) => (f.format(Date.UTC(2026, 4, 5)).match(/[\u00a0\u202f]/) ? t : t.replace(/[\u00a0\u202f]/g, " "));
  const pattern = clean(spaces(parts(4, 5).map((p) => ({
    day: plain(p.value).length > 1 ? "{dd}" : "{d}", month: worded ? "{name}" : plain(p.value).length > 1 ? "{mm}" : "{m}",
    year: plain(p.value).length > 2 ? "{y}" : "{yy}", weekday: "{weekday}",
  })[p.type] ?? p.value).join("")));
  const digits = (n, wide = 1) => [...String(n).padStart(wide, "0")].map((c) => String.fromCodePoint(zero + Number(c))).join("");
  const mine = (y, m, d, w) => pattern.replace(/\{(\w+)\}/g, (_, k) => ({ d: digits(d), dd: digits(d, 2), m: digits(m + 1), mm: digits(m + 1, 2), name: months[m], y: digits(y), yy: digits(y % 100, 2), weekday: days[w] })[k]);
  for (let i = 0; i < 800; i++) {
    const day = new Date(Date.UTC(1970, 0, 1 + i * 37)), [y, m, d] = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];
    check(code, "dates", `${y}-${m + 1}-${d}`, mine(y, m, d, day.getUTCDay()), clean(f.format(day)));
  }
  return { pattern, months, days };
}

/** What a calendar shows: the title of a month, the name of a day, and what is typed in a field. */
export function calendar(code) {
  const week7 = (weekday) => { const f = new Intl.DateTimeFormat(code, { weekday, timeZone: "UTC" }); return Array.from({ length: 7 }, (_, d) => f.format(Date.UTC(2026, 2, 1 + d))); };
  // Seven columns have room for four letters each. Some languages have no short names that short.
  const brief = week7("short"), locale = new Intl.Locale(code);
  const week = locale.weekInfo ?? locale.getWeekInfo();
  return {
    title: dateStyle(code, { month: "long", year: "numeric" }), full: dateStyle(code, "full"),
    typed: dateStyle(code, { day: "2-digit", month: "2-digit", year: "numeric" }, unmarked).pattern,
    short: brief.some((s) => [...s].filter((c) => !/\p{M}/u.test(c)).length > 4) ? week7("narrow") : brief, first: week.firstDay % 7,
  };
}

export const direction = (code) => (RTL.has(new Intl.Locale(code).maximize().script) ? "rtl" : "ltr");

// --- messages ---

/** `"Hello, {name}"` as pieces; `{{` and `}}` are braces. Throws what is wrong with it. */
function pieces(text) {
  const out = [];
  let plain = "";
  for (let i = 0; i < text.length; i++) {
    if ((text[i] === "{" || text[i] === "}") && text[i + 1] === text[i]) { plain += text[i++]; continue; }
    if (text[i] === "}") throw new Error("a } has no {. For a brace in the text write }}.");
    if (text[i] !== "{") { plain += text[i]; continue; }
    const m = /^\{([a-z][a-z0-9_]*)(?::([a-z_]+))?\}/.exec(text.slice(i));
    if (!m) throw new Error("a { does not start a value such as {name} or {total:number}. For a brace in the text write {{.");
    if (m[2] && (!KINDS[m[2]] || m[2] === "count" || m[2] === "text")) throw new Error(`{${m[1]}:${m[2]}} is of no known kind. There are number, date and short_date.`);
    if (plain) out.push(plain);
    plain = "";
    out.push({ name: m[1], kind: m[2] ?? "text" });
    i += m[0].length - 1;
  }
  if (plain) out.push(plain);
  return out;
}

/** One message in one language: its forms, and the values it takes in order. */
function message(given) {
  const plural = typeof given === "object" && given !== null && !Array.isArray(given);
  const texts = plural ? Object.entries(given) : [["other", given]], forms = new Map(), holes = new Map();
  if (plural) holes.set("n", "count");
  for (const [form, text] of texts) {
    if (typeof text !== "string") throw new Error("a message is a text, or one text for each plural form.");
    const all = pieces(text).map((p) => (plural && p.name === "n" ? { name: "n", kind: "count" } : p));
    for (const p of all) if (p.name) {
      if (holes.has(p.name) && holes.get(p.name) !== p.kind) throw new Error(`{${p.name}} is a ${holes.get(p.name)} in one place and a ${p.kind} in another.`);
      holes.set(p.name, p.kind);
    }
    forms.set(form, all);
  }
  return { plural, forms, holes };
}

const quoted = (s) => `"${s.replace(/[\\"]/g, "\\$&").replaceAll("$", "$$$$").replaceAll("\n", "\\n").replaceAll("\t", "\\t")}"`;
const variant = (code) => code.split("-").map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()).join("");

/** The line of `key` in the JSON as it was written. */
const lineOf = (text, key) => { const at = text.search(new RegExp(`"${key}"\\s*:`)); return at < 0 ? 1 : text.slice(0, at).split("\n").length; };

/**
 * `{ code, found }` for one folder of messages: the Blood source, or null, and findings.
 * `files` are `{ path, text }`, `main` the language that the others are compared with, and `used`
 * whether the app calls a message.
 */
export function words({ files, main, space, reserved = new Set(), used = () => true }) {
  const found = [], say = (code, file, line, text, fix) => found.push({ code: `platelix_words_${code}`, file: file.path, line, message: text, fix });
  const langs = [];
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const code = basename(file.path, ".json");
    let given;
    try { given = JSON.parse(file.text); } catch (e) { say("json", file, Number(/line (\d+)/.exec(e.message)?.[1] ?? 1), `this is not JSON: ${e.message}.`, "Mend the JSON."); continue; }
    if (!given || typeof given !== "object" || Array.isArray(given)) { say("json", file, 1, "this is not an object of messages.", `Write { "hello": "Hello" }.`); continue; }
    try {
      if (Intl.getCanonicalLocales(code)[0] !== code || !Intl.PluralRules.supportedLocalesOf(code).length) throw 0;
    } catch { say("language", file, 1, `"${code}" is not the code of a language that is known here.`, "Name the file after the language, such as mr.json, pt-BR.json or zh-Hant.json."); continue; }
    let rules;
    try { rules = { plural: pluralTable(code), numerals: numerals(code), long: dateStyle(code, "long"), short: dateStyle(code, "medium"), calendar: calendar(code) }; } catch (e) {
      say("language", file, 1, `${e.message}.`, "This language cannot be used yet. Please report it."); continue;
    }
    const all = new Map();
    for (const [key, text] of Object.entries(given)) {
      const line = lineOf(file.text, key);
      if (!/^[a-z][a-z0-9_]*$/.test(key) || reserved.has(key) || OWN.has(key)) { say("name", file, line, `"${key}" cannot be the name of a message.`, "Use a name of small letters, digits and _ that is not a word of Blood or one that words.blood has already."); continue; }
      try {
        const m = message(text);
        for (const name of m.holes.keys()) if (reserved.has(name) || name === "lang") throw new Error(`{${name}} cannot be the name of a value.`);
        if (m.plural) {
          const needs = rules.plural.forms, has = [...m.forms.keys()];
          const lost = needs.filter((f) => !has.includes(f)), extra = has.filter((f) => !needs.includes(f));
          if (lost.length) say("plural", file, line, `"${key}" lacks the form ${lost.map((f) => `"${f}"`).join(" and ")}, which ${code} has.`, `Give a text for each of: ${needs.join(", ")}.`);
          if (extra.length) say("plural", file, line, `"${key}" has the form ${extra.map((f) => `"${f}"`).join(" and ")}, which ${code} never uses.`, `The forms of ${code} are: ${needs.join(", ")}.`);
          if (!m.forms.has("other")) continue;
        }
        all.set(key, { ...m, line });
      } catch (e) { say("text", file, line, `"${key}": ${e.message}`, "Correct the text."); }
    }
    langs.push({ code, file, all, rules, rtl: direction(code) === "rtl" });
  }
  if (!langs.length) return { code: null, found };
  const first = langs.find((l) => l.code === main) ?? langs.find((l) => l.code === "en") ?? langs[0];
  langs.sort((a, b) => (b === first) - (a === first));

  const keys = [...first.all.keys()];
  for (const l of langs) if (l !== first) {
    for (const k of keys) if (!l.all.has(k) && !found.some((f) => f.file === l.file.path && f.message.includes(`"${k}"`))) say("missing", l.file, 1, `"${k}" is not translated.`, `${place(dirname(l.file.path), first.file.path)} says: ${show(first.all.get(k))}`);
    for (const [k, m] of l.all) {
      if (!first.all.has(k)) { say("extra", l.file, m.line, `"${k}" is not in ${basename(first.file.path)}.`, "Remove it, or correct its name."); continue; }
      const want = first.all.get(k), a = [...want.holes].map((h) => h.join(":")).sort().join(), b = [...m.holes].map((h) => h.join(":")).sort().join();
      if (want.plural !== m.plural || a !== b) {
        say("values", l.file, m.line, `"${k}" takes ${listed(m)}, but in ${basename(first.file.path)} it takes ${listed(want)}.`, "Use the same values in every language. A text with a count has plural forms in all of them.");
        l.all.delete(k);
      }
    }
  }
  for (const k of keys) if (!used(k)) say("unused", first.file, first.all.get(k).line, `"${k}" is not used in the app.`, `Remove it from every language, or use words.${k}(...).`);
  return { code: source(langs, first, keys, space), found };
}

const written = (all) => all.map((p) => (typeof p === "string" ? p : `{${p.name}${["text", "count"].includes(p.kind) ? "" : `:${p.kind}`}}`)).join("");
const show = (m) => JSON.stringify(m.plural ? Object.fromEntries([...m.forms].map(([f, t]) => [f, written(t)])) : written(m.forms.get("other")));
const listed = (m) => [...m.holes].map(([n, k]) => `{${n}}${k === "count" ? " as a count" : k === "text" ? "" : ` as a ${k}`}`).join(", ") || "no values";

function source(langs, first, keys, space) {
  const each = (f) => langs.map((l) => `        .${variant(l.code)} => ${f(l)},`).join("\n");
  const dates = (name, pick) => `    platelix.format_date(day, numerals(lang), ${name}(lang))\n}\n\npriv fn ${name}(lang: Lang) -> platelix.DateStyle {\n    match lang {\n${each((l) => `platelix.DateStyle { pattern: ${quoted(pick(l).pattern)}, months: [${pick(l).months.map(quoted).join(", ")}] }`)}\n    }\n}`;
  const names = (mine, long) => (mine.length && mine.join() === long.join() ? "long.months.clone()" : `[${mine.map(quoted).join(", ")}]`);
  const value = (l, p) => typeof p === "string" ? quoted(p).slice(1, -1) : {
    // In a line that runs from right to left, a name must not pull its neighbours along.
    text: l.rtl ? `\\u{2068}\$${p.name}\\u{2069}` : `\${${p.name}}`,
    count: `\${format_number(lang, ${p.name}.to_i64())}`, number: `\${format_number(lang, ${p.name})}`,
    date: `\${format_date(lang, ${p.name})}`, short_date: `\${format_short_date(lang, ${p.name})}`,
  }[p.kind].replace(/\$(\w+)/, "${$1}");
  const text = (l, all) => `"${all.map((p) => value(l, p)).join("")}"`;
  const arm = (l, m) => {
    if (!m.plural) return text(l, m.forms.get("other"));
    const some = [...m.forms].filter(([f]) => f !== "other");
    return some.length ? `match form(lang, n) { ${some.map(([f, t]) => `"${LETTER[f]}" => ${text(l, t)}, `).join("")}_ => ${text(l, m.forms.get("other"))} }` : text(l, m.forms.get("other"));
  };
  return `namespace ${space}.words

// Made by \`platelix\` from ${langs.map((l) => `words/${basename(l.file.path)}`).join(", ")}. Change those: this file is written again at every check.

/// The languages of this app: ${langs.map((l) => l.code).join(", ")}.
@derive(Eq)
pub enum Lang { ${langs.map((l) => variant(l.code)).join(", ")} }

pub fn lang_all() -> Vec<Lang> { [${langs.map((l) => `Lang.${variant(l.code)}`).join(", ")}] }

/// A key for \`v.each\`, which builds what is in it again when the language changes.
pub fn lang_key(lang: Lang) -> u64 {
    match lang {
${langs.map((l, i) => `        .${variant(l.code)} => ${i + 1},`).join("\n")}
    }
}

/// The language with that key.
pub fn lang_at(key: u64) -> Lang {
    match key {
${langs.slice(1).map((l, i) => `        ${i + 2} => Lang.${variant(l.code)},`).join("\n")}
        _ => Lang.${variant(langs[0].code)},
    }
}

/// Such as "mr".
pub fn lang_code(lang: Lang) -> str {
    match lang {
${each((l) => quoted(l.code))}
    }
}

/// What its speakers call it.
pub fn lang_name(lang: Lang) -> str {
    match lang {
${each((l) => quoted(new Intl.DisplayNames(l.code, { type: "language" }).of(l.code)))}
    }
}

/// For \`v.language\`: the code, and which way it is written.
pub fn lang_tag(lang: Lang) -> str {
    match lang {
${each((l) => quoted(`${l.code} ${l.rtl ? "rtl" : "ltr"}`))}
    }
}

/// The best of these for what a person asked for: a code, or a browser's "mr-IN,mr;q=0.9,en;q=0.8".
/// The first language if there is none.
pub fn lang_pick(wanted: str) -> Lang {
    let codes = [lang_code(l) for l in lang_all()]
    lang_all()[platelix.pick_language(codes, wanted)].clone()
}

${langs.some((l) => [...l.all.values()].some((m) => m.plural)) ? `/// Which form a count takes: one of zero, one, two, few, many, or x for any other.
priv fn form(lang: Lang, n: u64) -> str {
    match lang {
${each((l) => `platelix.plural(n, ${quoted(l.rules.plural.table)}, ${quoted(l.rules.plural.million)})`)}
    }
}

` : ""}pub fn format_number(lang: Lang, n: i64) -> str { platelix.format_number(n, numerals(lang)) }

priv fn numerals(lang: Lang) -> platelix.Numerals {
    match lang {
${each(({ rules: { numerals: n } }) => `platelix.Numerals { zero: ${n.zero}, sep: ${quoted(n.sep)}, first: ${n.first}, rest: ${n.rest}, least: ${n.least}, minus: ${quoted(n.minus)} }`)}
    }
}

pub fn format_date(lang: Lang, day: platelix.Date) -> str {
${dates("long_style", (l) => l.rules.long)}

pub fn format_short_date(lang: Lang, day: platelix.Date) -> str {
${dates("short_style", (l) => l.rules.short)}

/// For [[platelix.DateWords]]: the names of months and days, and how a date is typed.
pub fn lang_calendar(lang: Lang) -> platelix.Calendar {
    let long = long_style(lang)
    match lang {
${each(({ rules: { calendar: c, long } }) => `platelix.Calendar { numerals: numerals(lang), typed: ${quoted(c.typed)}, title: platelix.DateStyle { pattern: ${quoted(c.title.pattern)}, months: ${names(c.title.months, long.months)} }, full: platelix.DateStyle { pattern: ${quoted(c.full.pattern)}, months: ${names(c.full.months, long.months)} }, days: [${c.full.days.map(quoted).join(", ")}], short_days: [${c.short.map(quoted).join(", ")}], first: ${c.first} }`)}
    }
}
${keys.map((k) => {
    const m = first.all.get(k);
    return `
/// ${show(m).replaceAll("\n", " ")}
pub fn ${k}(${["lang: Lang", ...[...m.holes].map(([n, kind]) => `${n}: ${KINDS[kind]}`)].join(", ")}) -> str {
    match lang {
${langs.map((l) => { const mine = l.all.get(k); return `        .${variant(l.code)} => ${mine ? arm(l, mine) : arm(first, m)},`; }).join("\n")}
    }
}`;
  }).join("\n")}
`;
}

/** Folders called `words` beside a package.blood, under `root`. */
async function folders(root, skip, dir = root, out = [], top = true) {
  if (!top && existsSync(join(dir, "workspace.blood"))) return out;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith(".") || skip.has(e.name)) continue;
    const path = join(dir, e.name);
    if (e.name === "words" && existsSync(join(dir, "package.blood"))) out.push(path); else await folders(root, skip, path, out, false);
  }
  return out;
}

/** Write every `words.blood` that is out of date, and answer the findings. */
export async function makeWords(root, skip, reserved) {
  const found = [];
  for (const dir of await folders(root, skip)) {
    const own = dirname(dir), space = /\bname:\s*"(\w+)"/.exec(await readFile(join(own, "package.blood"), "utf8"))?.[1];
    const files = await Promise.all((await readdir(dir)).filter((f) => f.endsWith(".json")).map(async (f) => ({ path: join(dir, f), text: await readFile(join(dir, f), "utf8") })));
    if (!files.length || !space) continue;
    let html = "", calls = "";
    for (const p of [join(root, "public", "index.html"), join(own, "index.html")]) html ||= await readFile(p, "utf8").catch(() => "");
    for (const f of await readdir(own, { recursive: true })) if (f.endsWith(".blood") && f !== "words.blood" && !f.endsWith("_tests.blood")) calls += await readFile(join(own, f), "utf8");
    const main = /<html[^>]*\slang=["']?([\w-]+)/i.exec(html)?.[1] ?? "en";
    const made = words({ files, main, space, reserved, used: (k) => new RegExp(`\\bwords\\s*\\.\\s*${k}\\b`).test(calls) });
    found.push(...made.found.map((f) => ({ ...f, file: place(root, f.file) })));
    const to = join(own, "words.blood");
    if (made.code !== null && made.code !== await readFile(to, "utf8").catch(() => null)) await writeFile(to, made.code);
  }
  return found;
}
