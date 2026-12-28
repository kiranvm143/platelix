// Make the home page, dist/site.html, as one file. `page/homepage.blood` has all that it says; here
// it gets its style, the figures of the benchmark, and the to-do app that runs in it.
import { execFileSync } from "node:child_process";
import { readFileSync as read, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => new URL("../" + p, import.meta.url), text = (p) => read(at(p), "utf8");
const { median_ms: ms, sizes } = JSON.parse(text("bench/results.json"));
const size = (a) => (sizes[a].wasm.gzip + sizes[a].js.gzip) / 1000, time = (k) => [ms[k].platelix.script, ms[k].web.script, "ms"];
const figures = [
  ["Download, gzipped", size("platelix"), size("web"), "KB"], ["Create 10,000 rows", ...time("create10k")],
  ["Change every 10th of 10,000 rows", ...time("update10th_of_10k")], ["Create 1,000 rows", ...time("create1k")],
].map((f) => f.join("|")).join("\n");
execFileSync("blood", ["build", "homepage.main", "-o", "dist/homepage"], { cwd: fileURLToPath(at(".")), stdio: ["ignore", "ignore", "inherit"] });
const page = execFileSync(fileURLToPath(at("dist/homepage")), [[figures, text("site/sample.app.txt").trimEnd(), text("site/sample.test.txt").trimEnd()].join("\n---\n")], { encoding: "utf8" });
const logo = Buffer.from(text("brand/platelix-wordmark-dark.svg").replaceAll("#ff4d61", "#1a1214")).toString("base64");
const fill = {
  ICON: read(at("brand/platelix-mark.svg")).toString("base64"),
  PAGE: page.replace('src="logo.svg"', `src="data:image/svg+xml;base64,${logo}"`),
  RUNTIME: text("js/platelix.js").replace("export async function", "async function"),
  WASM: read(at("dist/todo.wasm")).toString("base64"),
};
writeFileSync(at("dist/site.html"), text("site/page.html").replace(/@@(\w+)@@/g, (_, k) => fill[k]));
