// The browser tests again, in another browser: BROWSER=firefox (or webkit) node tests/engines.mjs [NAME...]
// Run scripts/build.sh first. Ends with a table; fails if a test in MUST fails.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const browser = process.env.BROWSER;
if (!["chromium", "firefox", "webkit"].includes(browser)) throw new Error("Set BROWSER to firefox or webkit.");
const ALL = ["todo", "shop", "signup", "pages", "ranking", "kit", "log", "motion", "files", "connect", "steady", "languages", "draw", "components", "browser", "static", "offline", "islands", "access", "server", "stream", "live", "functions", "phone", "stress"];
/** These have passed, and may not stop passing. */
const not = (...left) => ALL.filter((n) => !left.includes(n));
/** What does not pass yet, and what is known about it. */
const MUST = {
  chromium: ALL,
  // steady: loading again after a second failure. The end of the test now waits for the load itself;
  // it belongs here once it has passed in Firefox.
  firefox: not("steady"),
  // Mended and tried by hand in WebKit 2.52 on Linux, but not yet seen to pass here. Take each one out
  // of this list when it has: draw (Safari takes the graphics from the oldest scene), functions (Safari
  // keeps an https cookie only from https), offline (Safari does not say that a page is loaded again),
  // stream (Safari starts a script only once it has something to show).
  webkit: not("draw", "functions", "offline", "stream"),
}[browser];
const names = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const rows = [];
for (const name of names) {
  const at = Date.now();
  const r = spawnSync(process.execPath, ["--require", fileURLToPath(new URL("engine.cjs", import.meta.url)), fileURLToPath(new URL(`${name}.mjs`, import.meta.url))], { encoding: "utf8", timeout: 300_000, env: { ...process.env, SEED: "1" } });
  const out = r.stdout + r.stderr, ok = r.status === 0;
  const why = ok ? "" : (r.error?.code === "ETIMEDOUT" ? "took longer than five minutes" : (/^(?:\w*Error[^\n]*|[^\n]*Error[ :\[][^\n]*)/m.exec(out)?.[0] ?? "")) + " " + (/tests\/\w+\.mjs:\d+/.exec(out)?.[0] ?? "");
  rows.push({ name, ok, out: out.split("\n").filter((l) => !/^\s+at (?!.*tests\/)/.test(l)).slice(-60).join("\n").slice(-4000).replaceAll("`", "'"), why: why.replaceAll("|", "/").slice(0, 260) });
  console.log(`${ok ? "ok" : "NOT OK"}: ${name} in ${browser}, ${Math.round((Date.now() - at) / 1000)} s${ok ? "" : `\n${out.split("\n").slice(-45).join("\n")}`}`);
}
const table = [`## ${browser}: ${rows.filter((r) => r.ok).length} of ${rows.length}`, "", "| Test | | Why |", "| --- | --- | --- |", ...rows.map((r) => `| ${r.name} | ${r.ok ? "ok" : "**not ok**"} | ${r.why} |`), ""].join("\n");
const more = rows.filter((r) => !r.ok).map((r) => `<details><summary>${r.name}</summary>\n\n~~~text\n${r.out}\n~~~\n\n</details>\n`).join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n${more}\n`);
const lost = rows.filter((r) => !r.ok && MUST.includes(r.name));
if (lost.length) { console.error(`Used to pass in ${browser}: ${lost.map((r) => r.name).join(", ")}`); process.exit(1); }
