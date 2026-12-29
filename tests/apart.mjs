// A folder with one of the examples in it, as `platelix build` would leave it, whole or in parts.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { needed, shorter, split } from "../cli/parts.mjs";

const home = fileURLToPath(new URL("..", import.meta.url));

/** Writes `to`/whole and `to`/parts. Answers what `split` does, or fails. */
export async function apart(app, to) {
  const own = join(home, "examples", app, "index.html"), page = await readFile(existsSync(own) ? own : join(home, "examples/todo/index.html"), "utf8");
  const html = page.replaceAll("/js/", "/").replace(/\/dist\/\w+\.wasm/, "/app.wasm"), bytes = await readFile(join(home, "dist", `${app}.wasm`));
  for (const form of ["whole", "parts"]) {
    await rm(join(to, form), { recursive: true, force: true });
    await mkdir(join(to, form), { recursive: true });
    await writeFile(join(to, form, "index.html"), html);
    for (const f of ["platelix.js", "platelix-browser.js"]) await writeFile(join(to, form, f), await readFile(join(home, "js", f)));
  }
  await writeFile(join(to, "whole", "app.wasm"), shorter(bytes));
  const { ran, why } = await needed(join(to, "parts"), [{ path: "/", html }], bytes), both = why ? { why } : split(bytes, ran, "app-rest.wasm", app);
  if (both.why) throw new Error(`${app} stays whole: ${both.why}`);
  await writeFile(join(to, "parts", "app.wasm"), both.first);
  await writeFile(join(to, "parts", "app-rest.wasm"), both.rest);
  return both;
}
