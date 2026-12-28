// `platelix upgrade`: a project gets the Platelix that this command belongs to, in place of the copy
// that it was made with. Nothing that a person changed is written over, and if the project no longer
// passes its own check and tests, everything is put back.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RECORD, Stop, bring, check, hashOf, home, ours, test, version } from "./project.mjs";

const number = (v) => v.split(".").map(Number);
const older = (a, b) => { const [x, y] = [number(a), number(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };

/** What `CHANGELOG.md` says about the versions after `from`, up to `to`, newest first: `{ version, text, care }`. */
export function changes(log, from, to) {
  return log.split(/^## /m).slice(1).map((part) => {
    const at = part.indexOf("\n"), text = part.slice(at + 1).trim(), paragraphs = text.split(/\n{2,}/);
    return { version: part.slice(0, at).trim(), text: paragraphs[0], care: paragraphs.filter((p) => /upgrad|no longer|instead of before/i.test(p)).slice(0, 4) };
  }).filter((c) => /^\d+\.\d+\.\d+$/.test(c.version) && older(from, c.version) && !older(to, c.version));
}

/** The hashes of the files that version `v` came with: from its record, or from the tags of a clone of Platelix. */
async function original(root, v) {
  try { const it = JSON.parse(await readFile(join(root, RECORD), "utf8")); if (it.version === v) return it.files; } catch {}
  const show = (path) => { const r = spawnSync("git", ["-C", home, "show", `v${v}:${path}`], { maxBuffer: 1e8 }); return r.status === 0 ? r.stdout : null; };
  const list = spawnSync("git", ["-C", home, "ls-tree", "--name-only", `v${v}:pkg/platelix`], { encoding: "utf8" });
  if (list.status !== 0) return null;
  const files = {}, take = (path, from) => { const data = show(from); if (data) files[path] = hashOf(data); };
  for (const f of list.stdout.split("\n")) if (f.endsWith(".blood") && !f.endsWith("_tests.blood")) take(`vendor/platelix/${f}`, `pkg/platelix/${f}`);
  for (const [path, from] of await ours()) if (!path.endsWith(".blood")) take(path, from.slice(home.length + 1).replaceAll("\\", "/"));
  return files;
}

const indent = (text) => text.split("\n").map((l) => `  ${l}`).join("\n");

/** Upgrade the project in `root`. `keep` leaves the new version in place when the project does not pass. */
export async function upgrade(root, { keep = false, say = () => {} } = {}) {
  const vendor = join(root, "vendor", "platelix"), to = version();
  if (!existsSync(vendor)) throw new Stop("This project has no vendor/platelix, so there is no copy to upgrade.");
  const from = /\bversion:\s*"([\d.]+)"/.exec(await readFile(join(vendor, "package.blood"), "utf8").catch(() => ""))?.[1];
  if (!from) throw new Stop("vendor/platelix/package.blood does not say which version it is.");
  if (from === to) return `This project already has Platelix ${to}, the version of this command. To get a newer one, first update your copy of Platelix, such as with git pull.`;
  if (older(to, from)) throw new Stop(`This project has Platelix ${from}, and this command is from the older ${to}. Update your copy of Platelix first, such as with git pull.`);
  const was = await original(root, from);
  if (!was) throw new Stop(`This cannot tell whether vendor/platelix was changed, as it does not know how version ${from} came. Run the command from a clone of Platelix that has its tags: git clone https://github.com/kiranvm143/platelix`);
  const now = async (path) => { try { return hashOf(await readFile(join(root, path))); } catch { return null; } };
  const edited = [], leave = new Set();
  for (const f of (await readdir(vendor, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(root.length + 1).replaceAll("\\", "/"))) if (f !== RECORD && (await now(f)) !== was[f]) edited.push(f);
  for (const f of Object.keys(was)) if (f.startsWith("vendor/") && !existsSync(join(root, f))) edited.push(`${f} (it is gone)`);
  if (edited.length) throw new Stop(`These files of Platelix were changed in this project, and an upgrade would lose that:\n${edited.map((f) => `  ${f}`).join("\n")}\nMove what you need into app/, and put the files back as they were. Nothing has been changed.`);
  // These are the project's to change.
  for (const f of ["public/kit.css", "PLATELIX.md", "PLATELIX-API.md"]) { const h = await now(f); if (h !== was[f]) leave.add(f); }

  say("Checking the project as it is.");
  const before = await test(root);
  const none = (r) => /^There are no tests\./.test(r.out);
  if (!before.ok && !none(before)) throw new Stop(`The project does not pass its own check and tests before the upgrade, so nobody could tell what the upgrade did. Put this right first:\n\n${before.out}`);

  const safe = join(root, ".platelix", "before-upgrade"), touched = [...new Set([...(await ours()).map(([p]) => p), RECORD])].filter((p) => !p.startsWith("vendor/") && !leave.has(p));
  await rm(safe, { recursive: true, force: true });
  await cp(vendor, join(safe, "vendor"), { recursive: true });
  const kept = new Map();
  for (const p of touched) if (existsSync(join(root, p))) kept.set(p, await readFile(join(root, p)));
  const back = async () => {
    await rm(vendor, { recursive: true, force: true });
    await cp(join(safe, "vendor"), vendor, { recursive: true });
    for (const p of touched) if (kept.has(p)) await writeFile(join(root, p), kept.get(p)); else await rm(join(root, p), { force: true });
  };
  const log = changes(await readFile(join(home, "CHANGELOG.md"), "utf8").catch(() => ""), from, to);
  const news = log.map((c) => `${c.version}: ${c.text.split("\n")[0]}${c.care.length ? `\n${c.care.map(indent).join("\n")}` : ""}`).join("\n\n");
  let after;
  try {
    // The package may have fewer files now.
    await rm(vendor, { recursive: true, force: true });
    await mkdir(dirname(vendor), { recursive: true });
    await bring(root, leave);
    say(`Checking it with Platelix ${to}.`);
    after = none(before) ? { out: await check(root) } : await test(root);
    after.ok ??= !after.out;
  } catch (e) { await back(); throw e; }
  const stays = [...leave].length ? `\n\nLeft as they are, because you have changed them: ${[...leave].join(", ")}. Compare them with the new ones in ${home}.` : "";
  if (after.ok) {
    await rm(safe, { recursive: true, force: true });
    return `Platelix ${from} is now ${to}, and the project passes its ${none(before) ? "check (it has no tests)" : "check and tests"}.\n\nWhat is new:\n\n${news || "(CHANGELOG.md does not say)"}${stays}\n\nThe details are in CHANGELOG.md of Platelix.`;
  }
  if (!keep) await back();
  throw new Stop(`With Platelix ${to} the project does not pass:\n\n${after.out}\n\n${keep ? `The new version is in place. The old one is in .platelix/before-upgrade/vendor.` : "Everything is back as it was. To take the new version and put this right yourself, run it again with --keep."}\n\nWhat changed since ${from}:\n\n${news || "(CHANGELOG.md does not say)"}`);
}
