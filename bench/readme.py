# Put the figures from results.json into docs/benchmark.md and docs/goals.md.
import json, re, pathlib
root = pathlib.Path(__file__).parent.parent
d = json.loads((root / "bench/results.json").read_text()); m, z = d["median_ms"], d["sizes"]
rows = {"create1k": "Create 1,000 rows", "replace1k": "Replace 1,000 rows", "create10k": "Create 10,000 rows", "update10th": "Change every 10th of 1,000", "update10th_of_10k": "Change every 10th of 10,000", "swap": "Swap two rows", "select": "Select a row", "remove": "Remove a row", "clear1k": "Clear 1,000 rows"}
ms = lambda x: f"{x:.2f}" if x < 10 else f"{x:.0f}"
kb = lambda a: f"{(z[a]['wasm']['gzip'] + z[a]['js']['gzip']) / 1000:.1f} KB"
s = (root / "docs/benchmark.md").read_text()
for k, n in rows.items():
    s = re.sub(rf"\| {re.escape(n)} \|.*", f"| {n} | {ms(m[k]['platelix']['script'])} | {ms(m[k]['web']['script'])} |", s)
s = re.sub(r"\| \*\*Download, gzip.*", f"| **Download, gzip** | **{kb('platelix')}** | **{kb('web')}** |", s)
s = re.sub(r"takes [\d.]+ ms against [\d.]+ ms with layout", f"takes {ms(m['create10k']['platelix']['layout'])} ms against {ms(m['create10k']['web']['layout'])} ms with layout", s)
(root / "docs/benchmark.md").write_text(s)
g = (root / "docs/goals.md").read_text()
(root / "docs/goals.md").write_text(re.sub(r"is [\d.]+ KB gzipped, against [\d.]+ KB", f"is {kb('platelix')} gzipped, against {kb('web')}", g))
