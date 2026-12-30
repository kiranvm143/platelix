// Write docs/PLATELIX.md, the hand-written head and the cookbook apps, and docs/PLATELIX-API.md,
// every public function with its comment. `--check` fails if either is out of date, if a public
// function is used nowhere in the examples, or if a page mentions a call that does not exist.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const at = (p) => new URL("../" + p, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");

// Pages that print compiled examples: a line `<!-- file: PATH -->` and then the file, in a block.
const PRINTED = ["docs/from-blood-web.md"];
const printed = (page) => read(page).replace(/(<!-- file: ([\w./-]+) -->\n```blood\n)[^]*?\n```/g, (_, head, file) => `${head}${read(file).trimEnd()}\n\`\`\``);

const files = readdirSync(at("pkg/platelix")).filter((f) => f.endsWith(".blood") && !f.endsWith("_tests.blood") && f !== "package.blood");
const types = [], fns = new Map(), tags = [];
for (const f of files) {
  const lines = read(`pkg/platelix/${f}`).split("\n");
  let doc = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("///")) { doc.push(l.slice(4)); continue; }
    if (l.startsWith("@derive")) continue;
    const made = /^pub fn (?:(\w+)\.)?(\w+)/.exec(l);
    if (made) {
      let sig = l;
      while (!/\{(\s*$|\s.*\}\s*$)/.test(sig)) sig += " " + lines[++i].trim();
      const tag = /v\.el\("(\w+)", body\)/.exec(sig);
      if (tag) { tags.push(made[2]); doc = []; continue; }
      sig = sig.replace(/\s*\{(\s.*)?$/, "").replace(/^pub fn /, "").replaceAll(": std.Storable", "").replace(/ needs$| needs \{ std\.test\.Asserts \}/, "").replace(/\(\s+/, "(").replace(/,\s*\)/, ")");
      const owner = made[1] ?? "platelix";
      // Written as it is called: v.when(...), not View.when<S>(mut v: View<S>, ...).
      const dot = { Pen: "p", Gpu: "g", View: "v", Reader: "r", Cx: "cx", Page: "p", Parts: "parts", Names: "n" }[owner];
      sig = sig.replace(/^(\w+)\.(\w+)(?:<[^>]*>)?\((mut )?_?\w+: (?:Pen|Gpu|View|Reader|Cx|Page|Parts|Names)(?:<\w+>)?(?:, )?/, (_, o, n) => `${dot}.${n}(`);
      if (!fns.has(owner)) fns.set(owner, []);
      fns.get(owner).push({ name: made[2], sig, doc: doc.join(" ") });
    }
    const type = /^pub (struct|enum) (\w+)/.exec(l);
    if (type && true) {
      const fields = [];
      while (!l.includes("}") && lines[++i] !== "}") { const x = lines[i].trim(); if (x.startsWith("pub ")) fields.push(x.slice(4)); }
      types.push({ name: type[2], doc: doc.join(" "), fields });
    }
    doc = [];
  }
}
// The engine's own doors, which exports.blood and the driver use.
const INNER = new Set(["View.with_data", "View.mount", "View.event", "View.frame", "View.new", "View.state", "Cx.new",
  "Watched.open", "Watched.begin", "Watched.event", "Watched.frame", "Watched.ask", "Watched.answer"]);
const link = (s) => s.replace(/\[\[([\w.]+)\]\]/g, "`$1`");
const GROUPS = [
  ["View", "`v`: building the page", "Elements: `" + tags.map((t) => "v." + t).join("`, `") + "`, each with a body `{ v => ... }`. For any other, `v.el(\"tag\") { v => ... }`."],
  ["Reader", "`r`: reading, in bindings and `derive`", ""],
  ["Cx", "`cx`: changing things, in `init`, handlers and `derive`", ""],
  ["Parts", "`Parts`: state of a component's copies", ""],
  ["Pen", "`p` in a `v.canvas`: drawing", "Colours, lines and what is moved hold for all that follows, until the end of a `p.with`."],
  ["Gpu", "`g` in a `v.scene`: WebGL 2", "What `make` makes has a name, and `draw` uses it."],
  ["Matrix", "`Matrix`: moving and turning in space", ""],
  ["Sound", "`Sound`: what `cx.play` plays", ""],
  ["platelix", "Plain functions, called as `platelix.name(...)`", ""],
  ["Names", "`Names`: what `p.watch` gives you, to name signals", ""],
  ["Page", "`Page`: driving an app in a test", "The page an app shows, used by the names a person sees."],
];
let out = read("docs/reference.head.md");
for (const [name, title] of [["shelf", "A list: adding, ticking, filtering, totals and a dialog"], ["poll", "Components with their own state, radio buttons, announcements"], ["notes", "Pages, data from a server, and a form that saves"]]) {
  out += `### ${title}\n\n\`\`\`blood\n${read(`examples/cookbook/${name}.blood`).trim()}\n\`\`\`\n\nIts test:\n\n\`\`\`blood\n${read(`examples/cookbook/${name}_tests.blood`).split("\n").slice(2).join("\n").trim()}\n\`\`\`\n\n`;
}
const guide = out.trimEnd() + "\n";
out = `# Platelix: every function

Made from the source. Search it for a name; there is no need to read it through. [PLATELIX.md](PLATELIX.md) explains how to use them. \`mut s\`, \`mut cx\` and \`mut r\` are passed as they are written here.

`;
out += "## Types\n\n";
for (const t of types.filter((t) => !["View", "Reader", "Cx", "Page", "Watched"].includes(t.name))) out += `- \`${t.name}\`: ${link(t.doc)}${t.fields.length ? ` Fields: \`${t.fields.join("`, `")}\`.` : ""}\n`;
for (const [owner, title, note] of GROUPS) {
  out += `\n## ${title}\n\n${note ? note + "\n\n" : ""}`;
  for (const f of fns.get(owner) ?? []) if (!INNER.has(`${owner}.${f.name}`)) out += `- \`${f.sig}\`${f.doc ? `  \n  ${link(f.doc)}` : ""}\n`;
}

if (process.argv.includes("--check")) {
  const wrong = [];
  for (const [name, text] of [["PLATELIX", guide], ["PLATELIX-API", out]]) if (read(`docs/${name}.md`) !== text) wrong.push(`docs/${name}.md is out of date. Run: node scripts/reference.mjs`);
  for (const page of PRINTED) if (read(page) !== printed(page)) wrong.push(`${page} does not show the examples as they are. Run: node scripts/reference.mjs`);
  let used = "";
  for (const d of readdirSync(at("examples"))) for (const f of readdirSync(at(`examples/${d}`))) if (f.endsWith(".blood")) used += read(`examples/${d}/${f}`);
  for (const f of files.length ? readdirSync(at("pkg/platelix")).filter((f) => f.endsWith("_tests.blood")) : []) used += read(`pkg/platelix/${f}`);
  for (const [owner, list] of fns) for (const f of list) {
    if (INNER.has(`${owner}.${f.name}`)) continue;
    if (!new RegExp(`\\b${f.name}\\b\\s*[({<]`).test(used)) wrong.push(`${owner}.${f.name} is used in no example or test.`);
    if (!f.doc) wrong.push(`${owner}.${f.name} has no comment.`);
  }
  // What the hand-written pages call has to exist.
  const owners = { v: "View", r: "Reader", cx: "Cx", p: "Page" };
  for (const page of ["README.md", "docs/guide.md", "docs/reference.head.md", "docs/how-it-works.md", ...PRINTED]) {
    for (const [, who, name] of read(page).matchAll(/\b(v|r|cx|p)\.(\w+)(?=\(| \{|`)/g)) {
      if (!tags.includes(name) && !fns.get(owners[who]).some((f) => f.name === name) && !(who === "p" && fns.get("Pen").some((f) => f.name === name))) wrong.push(`${page} mentions ${who}.${name}, which does not exist.`);
    }
  }
  if (wrong.length) { console.log(wrong.join("\n")); process.exit(1); }
  console.log(`ok: reference covers ${[...fns.values()].flat().length + tags.length} functions, all used in compiled examples or tests`);
} else {
  for (const page of PRINTED) writeFileSync(at(page), printed(page));
  writeFileSync(at("docs/PLATELIX.md"), guide);
  writeFileSync(at("docs/PLATELIX-API.md"), out);
}
