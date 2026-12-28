// A bug that happened in the page of `platelix dev`, as a test: tried, kept, printed and saved.
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Stop, blood, findApp } from "./project.mjs";

const kept = (root) => join(root, ".platelix", "bug.json");
const spaceOf = (root) => { const entry = findApp(root); return entry.slice(0, entry.lastIndexOf(".")); };
/** Blood's names, by the number in the page's report. */
const KINDS = { 1: "integer_overflow", 2: "division_by_zero", 3: "shift_out_of_bounds", 4: "bounds_check", 5: "requires_violation", 6: "ensures_violation", 7: "arena_out_of_memory", 8: "step_budget_exceeded", 9: "assertion_failed", 10: "utf8_boundary", 11: "heap_budget_exceeded", 17: "empty_read", 18: "use_after_free", 19: "double_free", 20: "change_under_view", 21: "deadlock" };

/** What came of a test: `{ state, where, detail }`, where `state` is "fails", "passes" or "broken". */
function outcome({ ok, out }, kind) {
  if (ok) return { state: "passes", where: "", detail: "" };
  // `Page` ends a test with this when it does not find something, which is not the bug.
  const m = /blood trap: (\w+) in \S+(?: \S+)*? at ([^\s:]+:\d+)(?:: ([^\n]*))?/.exec(out);
  const right = m && (!KINDS[kind] || m[1] === KINDS[kind]);
  return { state: right ? "fails" : "broken", where: right ? m[2] : "", detail: right ? m[3] ?? "" : "" };
}

/**
 * Try the tests that the page wrote, the shortest first, in the copy of the project that `dev`
 * compiles. The first that fails as the page did is kept for `platelix bug`.
 */
export async function tryBug(root, { title, what, why, kind, tests }) {
  const copy = join(root, ".platelix", "inspect"), file = join("app", "platelix_bug_tests.blood");
  let best = null;
  for (const test of tests) {
    let got = { state: "broken", where: "", detail: "" };
    if (existsSync(join(copy, "app"))) {
      await writeFile(join(copy, file), `namespace ${spaceOf(root)}\n\n${test}\n`);
      try { got = outcome(await blood(["test", file], copy), kind); } finally { await rm(join(copy, file), { force: true }); }
    }
    best = got.state === "fails" || !best ? { ...got, test } : best;
    if (got.state === "fails") break;
  }
  const all = { title, what, why, kind, ...best };
  await mkdir(join(root, ".platelix"), { recursive: true });
  await writeFile(kept(root), JSON.stringify(all, null, 1));
  return all;
}

/** The last bug, for a person or an agent to read. With `save`, its test goes to app/bugs_tests.blood. */
export async function bug(root, save) {
  let last;
  try { last = JSON.parse(await readFile(kept(root), "utf8")); } catch { throw new Stop("No bug has been seen yet. Run `platelix dev`, and do in the browser what makes the app fail."); }
  const { title, what, why, where, detail, state, kind } = last;
  let { test } = last;
  const story = `The app failed: ${why}.\nAt: ${what}${where ? `\nIn: ${where}${detail ? `: ${detail}` : ""}` : ""}`;
  if (!save) return `${story}\n\n${test}\n\n${state === "fails" ? "This test fails until the bug is fixed." : "This test did not fail when it was tried, so something is missing in it."} It holds what was typed on the page.\nplatelix bug --save puts it in app/bugs_tests.blood.`;
  const name = "app/bugs_tests.blood", file = join(root, name), space = spaceOf(root);
  const before = existsSync(file) ? await readFile(file, "utf8") : `namespace ${space}\n\n// Bugs that were seen in the browser. Each test does again what led to one.\n`;
  if (before.includes(test)) return `${story}\n\nIts test is already in ${name}.`;
  // Two tests may not have one name.
  const first = test.slice(0, test.indexOf("\n")), named = (n) => first.replace(/" \{$/, ` (${n})" {`);
  for (let n = 1, line = first; before.includes(line); line = named(n)) test = named(++n) + test.slice(first.length);
  await writeFile(file, `${before.trimEnd()}\n\n${test}\n`);
  const only = test.slice(5, test.indexOf(" {\n")), got = outcome(await blood(["test", name, "-k", JSON.parse(only).replaceAll("$$", "$")], root), kind);
  return `${story}\n\nSaved in ${name}, as ${only}. It holds what was typed on the page.\n${got.state === "fails" ? "It fails now, as it should. Fix the bug, and it passes: platelix test" : got.state === "passes" ? "It passes already, so the bug may be fixed." : "It could not be run as it is. Look at it before you go on: platelix test"}`;
}
