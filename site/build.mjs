// Put the runtime, the to-do app, the logo and the measured figures into one page: dist/site.html.
import { readFileSync as read, writeFileSync } from "node:fs";
const at = (p) => new URL("../" + p, import.meta.url);
const { median_ms: ms, sizes } = JSON.parse(read(at("bench/results.json"), "utf8"));
const size = (a) => (sizes[a].wasm.gzip + sizes[a].js.gzip) / 1000;
const bars = [["Download, gzipped", size("platelix"), size("web"), "KB"],
  ...[["Create 1,000 rows", "create1k"], ["Change every 10th of 10,000 rows", "update10th_of_10k"], ["Select a row", "select"]]
    .map(([n, k]) => [n, ms[k].platelix.script, ms[k].web.script, "ms"])]
  .map(([n, a, b, u]) => {
    const f = (x) => `${x < 10 ? x.toFixed(2) : x.toFixed(1)} ${u}`, max = Math.max(a, b);
    return `<div><strong>${n}</strong><i style="width:${(a / max) * 100}%"></i><i style="width:${(b / max) * 100}%"></i><small>Platelix ${f(a)}, Blood Web ${f(b)}</small></div>`;
  }).join("");
const fill = {
  ICON: read(at("brand/platelix-mark.svg")).toString("base64"),
  LOGO: read(at("brand/platelix-wordmark-dark.svg"), "utf8").replaceAll("#ff4d61", "#1a1214"),
  RUNTIME: read(at("js/platelix.js"), "utf8").replace("export async function", "async function"),
  WASM: read(at("dist/todo.wasm")).toString("base64"),
  SAVE: Math.round((1 - size("platelix") / size("web")) * 100) + "%",
  BARS: bars,
};
writeFileSync(at("dist/site.html"), read(at("site/page.html"), "utf8").replace(/@@(\w+)@@/g, (_, k) => fill[k]));
