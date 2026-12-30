// What `platelix check --json` found, made ready for the editor. Nothing here needs VS Code, so it
// can be tested with plain Node.
"use strict";
const { existsSync } = require("node:fs");
const { dirname, isAbsolute, join, resolve } = require("node:path");

/** The nearest folder up from `from` with a workspace.blood, or a lone package.blood: the root of the project. */
function projectRoot(from) {
  let lone = null;
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "workspace.blood"))) return dir;
    if (!lone && existsSync(join(dir, "package.blood"))) lone = dir;
    if (dirname(dir) === dir) return lone;
  }
}

/** Whether the project at `root` uses Platelix, as made by `platelix new`. */
const usesPlatelix = (root) => !!root && existsSync(join(root, "vendor", "platelix", "platelix.json"));

/** The comment that a finding's fix says to put on the line above, such as "// platelix: link". */
function marker(fix) {
  return /put (\/\/ platelix: \w+) on the line above/.exec(fix ?? "")?.[1] ?? null;
}

/**
 * The output of `platelix check --json` as one list for each file: `{ file, line, code, message, marker }`,
 * with `file` absolute and `line` counted from 0. A finding with no file goes under `root`.
 */
function findingsByFile(root, output) {
  let found;
  try { found = JSON.parse(output); } catch { return null; }
  if (!found || !Array.isArray(found.findings)) return null;
  const files = new Map();
  for (const f of found.findings) {
    const file = f.file ? (isAbsolute(f.file) ? f.file : join(root, f.file)) : root;
    const message = `${f.message}${f.fix ? `\n${f.fix}` : ""}`;
    if (!files.has(file)) files.set(file, []);
    files.get(file).push({ file, line: Math.max(0, (Number(f.line) || 1) - 1), code: f.code ?? "platelix", message, marker: marker(f.fix) });
  }
  return files;
}

/** The hosts that `platelix deploy` knows, as the editor offers them. */
const HOSTS = [
  { host: "netlify", label: "Netlify" },
  { host: "cloudflare", label: "Cloudflare Pages" },
  { host: "vercel", label: "Vercel" },
  { host: "github", label: "GitHub Pages" },
];

/** A command line for the terminal, with `program` quoted when it needs to be. */
function line(program, args) {
  const quoted = /[\s"'$`\\]/.test(program) ? `"${program.replace(/(["$`\\])/g, "\\$1")}"` : program;
  return [quoted, ...args].join(" ");
}

module.exports = { HOSTS, findingsByFile, line, marker, projectRoot, usesPlatelix };
