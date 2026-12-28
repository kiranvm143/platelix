// Languages in real Chromium: the words, numbers and dates a browser would write itself, the way
// the page is written, and a page that a server rendered in the reader's language.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { words, pluralTable } from "../cli/words.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));

// --- the Blood side against Intl, for many languages ---
const codes = ["en", "en-GB", "en-IN", "mr", "hi", "ar", "ar-EG", "he", "fa", "ur", "bn", "ta", "fr", "de", "de-CH", "es", "pt", "pt-PT", "it", "pl", "ru", "cs", "sl", "lt", "lv", "ro", "cy", "ga", "tr", "ja", "ko", "zh", "th", "vi", "id", "sv", "fi", "hu"];
const forms = (code) => Object.fromEntries(pluralTable(code).forms.map((f) => [f, `${f} {n}`]));
// All of it is only text, whatever Blood would make of it.
const TRICKY = `"q" \\n \\u{41} \${b} $c {x} \t\u0001 /* // */ é😀 `;
const files = codes.map((code) => ({ path: `/w/${code}.json`, text: JSON.stringify({ count: forms(code), tricky: TRICKY.replace(/[{}]/g, "$&$&") + "{who}" }) }));
const made = words({ files, main: "en", space: "many" });
assert.deepEqual(made.found, []);
const dir = mkdtempSync(tmpdir() + "/platelix-words-");
mkdirSync(`${dir}/many`);
cpSync(at("pkg/platelix"), `${dir}/platelix`, { recursive: true });
writeFileSync(`${dir}/workspace.blood`, `Workspace {\n    members: ["many", "platelix"]\n}\n`);
writeFileSync(`${dir}/many/package.blood`, `Package {\n    name: "many"\n    src: "."\n    entry: "many.main"\n    deps: [Dep { name: "platelix", caps: [] }]\n    caps: [.Stdio]\n    test_caps: []\n}\n`);
writeFileSync(`${dir}/many/words.blood`, made.code);
const counts = [...Array.from({ length: 125 }, (_, i) => i), 200, 201, 203, 211, 999, 1000, 1001, 1111, 9999, 10000, 12345, 123456, 1000000, 2000000, 1000001, 98765432];
const days = [];
for (let m = 1; m <= 12; m++) days.push([2026, m, m * 2], [1999, m, 28 - m]);
writeFileSync(`${dir}/many/many.blood`, `namespace many
pub fn main() fails { std.sys.IoError } {
    provide { std.sys.Host } {
        for l in words.lang_all() {
            let out = "\${words.tricky(l, "a{b}")}|"
            for n in [${counts.map((n) => `${n}u64`).join(", ")}] { out.push("\${words.count(l, n)}|\${words.format_number(l, 0 - n.to_i64())}|") }
            for d in [${days.map(([y, m, d]) => `platelix.Date { year: ${y}, month: ${m}, day: ${d} }`).join(", ")}] { out.push("\${words.format_date(l, d)}|\${words.format_short_date(l, d)}|") }
            // What a date picker shows: the month, the day with its name, and what is typed.
            let c = words.lang_calendar(l)
            for d in [${days.map(([y, m, d]) => `platelix.Date { year: ${y}, month: ${m}, day: ${d} }`).join(", ")}] {
                let full = platelix.DateStyle { pattern: c.full.pattern.replace("{weekday}", c.days[platelix.weekday(d)]), months: c.full.months.clone() }
                out.push("\${platelix.format_date(d, c.numerals, c.title)}|\${platelix.format_date(d, c.numerals, full)}|\${platelix.format_date(d, c.numerals, platelix.DateStyle { pattern: c.typed.clone(), months: [] })}|")
            }
            out.push("\${c.first}|")
            std.sys.Stdio.write_out("$out\\n")?
        }
    }
}
`);
execFileSync("blood", ["build", "many.main", "-o", `${dir}/many.bin`], { cwd: dir, stdio: ["ignore", "ignore", "inherit"] });
const lines = execFileSync(`${dir}/many.bin`, { encoding: "utf8" }).trimEnd().split("\n");
let compared = 0;
// words.blood puts the main language first and keeps the others in the order of their names.
const order = [...made.code.match(/The languages of this app: (.*)\./)[1].split(", ")];
order.forEach((code, i) => {
  const number = new Intl.NumberFormat(code), rules = new Intl.PluralRules(code);
  const date = (style) => new Intl.DateTimeFormat(`${code}-u-ca-gregory`, { dateStyle: style, timeZone: "UTC" });
  const want = counts.flatMap((n) => [`${rules.select(n)} ${number.format(n)}`, n ? number.format(-n) : number.format(0)])
    .concat(days.flatMap(([y, m, d]) => { const t = new Date(Date.UTC(y, m - 1, d)); return [date("long").format(t), date("medium").format(t)]; }))
    .concat(days.flatMap(([y, m, d]) => {
      const t = new Date(Date.UTC(y, m - 1, d)), as = (o) => new Intl.DateTimeFormat(`${code}-u-ca-gregory`, { ...o, timeZone: "UTC" }).format(t);
      return [as({ month: "long", year: "numeric" }), as({ dateStyle: "full" }), as({ day: "2-digit", month: "2-digit", year: "numeric" }).replace(/[\u200e\u200f\u061c]/g, "")];
    }))
    .concat(String((new Intl.Locale(code).weekInfo ?? new Intl.Locale(code).getWeekInfo()).firstDay % 7));
  const [text, ...got] = lines[i].slice(0, -1).split("|");
  assert.equal(text.replace(/[\u2068\u2069]/g, ""), TRICKY + "a{b}", code);
  assert.equal(got.length, want.length, code);
  got.forEach((g, k) => { assert.equal(g, want[k], `${code}, ${k}`); compared++; });
});
console.log(`ok: plurals, numbers and dates of ${codes.length} languages, ${compared} compared with Intl`);

// --- the page ---
const KINDS = { js: "text/javascript", wasm: "application/wasm", css: "text/css" };
const server = http.createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  if (/^\/(js|dist|css)\/[\w.]+$/.test(path)) return r.writeHead(200, { "content-type": KINDS[path.split(".").pop()] }).end(readFileSync(at(path)));
  r.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  if (path === "/served") return r.end(execFileSync(at("dist/languages_server"), [q.headers["accept-language"] ?? ""], { encoding: "utf8" })
    + (new URL(q.url, "http://x").search ? "" : `<script type=module>import { mount } from "/js/platelix.js"; window.app = await mount(document.getElementById("app"), "/dist/languages.wasm");</script>`));
  r.end(readFileSync(at("examples/languages/index.html")));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const errors = [];
  const open = async (locale, path = "/") => {
    const page = await (await browser.newContext({ locale, viewport: { width: 390, height: 700 } })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/favicon/.test(m.location().url)) errors.push(m.text()); });
    await page.goto(base + path);
    await page.getByRole("tab").first().waitFor();
    return page;
  };
  const html = (page) => page.evaluate(() => `${document.documentElement.lang} ${document.documentElement.dir}`);
  const text = (page) => page.locator("main").innerText();

  let page = await open("mr-IN");
  assert.equal(await html(page), "mr ltr");
  assert.equal(await page.title(), "बाजाराची यादी");
  assert.match(await text(page), /३ वस्तू घ्यायच्या आहेत/);
  assert.match(await text(page), new RegExp("₹" + new Intl.NumberFormat("mr").format(123450)));
  const x = async (name) => (await page.getByRole("tab", { name }).boundingBox()).x;
  assert.ok(await x("यादी") < await x("माहिती"));

  // The whole page turns round, in one step, and the person stays where they were.
  await page.getByRole("combobox").focus();
  await page.getByRole("combobox").selectOption("ar");
  assert.equal(await html(page), "ar rtl");
  assert.equal(await page.title(), "قائمة السوق");
  assert.equal(await page.evaluate(() => document.activeElement.tagName), "SELECT");
  assert.ok(await x("القائمة") > await x("معلومات"), "the first tab is on the right");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing sticks out");
  await page.getByRole("tab", { name: "القائمة" }).focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "معلومات");
  assert.match(await text(page), new RegExp(new Intl.DateTimeFormat("ar-u-ca-gregory", { dateStyle: "long", timeZone: "UTC" }).format(Date.UTC(2027, 0, 5))));
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "إزالة: أرز 1" }).click();
  await page.getByRole("region", { name: "الرسائل" }).getByText("تمت إزالة").waitFor();
  await page.getByRole("region", { name: "الرسائل" }).getByRole("button", { name: "إغلاق" }).waitFor();
  assert.match(await text(page), /غرضان للشراء/);
  await page.getByRole("combobox").selectOption("en");
  assert.equal(await html(page), "en ltr");
  assert.match(await text(page), /2 things to buy/);
  await page.getByRole("tab", { name: "List" }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "About");

  // The choice is kept, and other tabs follow it.
  await page.reload();
  await page.getByText("3 things to buy").waitFor();
  const other = await page.context().newPage();
  await other.goto(base);
  await other.getByText("3 things to buy").waitFor();
  await page.getByRole("combobox").selectOption("mr");
  await other.getByRole("heading", { name: "बाजाराची यादी" }).waitFor();
  assert.equal(await html(other), "mr ltr");

  // A language that the app does not have.
  assert.equal(await html(await open("ja-JP")), "en ltr");

  // From a server: the right language before any code has run, and then taken over as it is.
  page = await open("ar-EG", "/served?still");
  assert.equal(await html(page), "ar rtl");
  assert.match(await text(page), /أغراض للشراء/);
  page = await open("ar-EG", "/served");
  await page.waitForFunction(() => window.app && window.app !== document.getElementById("app"));
  await page.getByRole("combobox").selectOption("mr");
  assert.equal(await html(page), "mr ltr");
  assert.deepEqual(errors, []);
  console.log("ok: three languages in the browser, both ways of writing, and from a server");
} finally {
  await browser.close();
  server.close();
}
