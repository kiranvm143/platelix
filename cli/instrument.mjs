// An instrument: the package in the project's sound/ folder, which makes samples in the browser's
// audio thread. It is served as /sound.wasm. See pkg/platelix/instrument.blood.
import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";

/** The file that runs it, which only a project with an instrument needs. */
export const PLAYER = "platelix-worklet.js";

/** The entry of the package in sound/, or "" if there is none. */
export function instrumentOf(root) {
  try { return /\bentry:\s*"([A-Za-z_][\w.]*)"/.exec(readFileSync(join(root, "sound", "package.blood"), "utf8"))?.[1] ?? ""; } catch { return ""; }
}

/** Build it to `out` with `compile` of project.mjs, or see that there is none there. Answers what went wrong, or "". */
export async function buildInstrument(root, out, compile, small = false) {
  const entry = instrumentOf(root);
  if (entry) return compile(root, entry, out, small);
  if (existsSync(out)) await rm(out);
  return "";
}
