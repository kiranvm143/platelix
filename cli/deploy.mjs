// `platelix deploy`: build the app, make dist/ right for one host, and put it online with that host's
// own tool. Nothing here holds a password or a key: each host's tool signs in by itself.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Stop, build, findApp, findServer } from "./project.mjs";

export const HOSTS = ["cloudflare", "netlify", "vercel", "github"];
const NAMES = { cloudflare: "Cloudflare Pages", netlify: "Netlify", vercel: "Vercel", github: "GitHub Pages" };
const WHERE = `Say where it goes: platelix deploy cloudflare, netlify, vercel or github.`;
const KEPT = join(".platelix", "deploy.json");

/** The host: the one named, else the one that this project went to last, else the one its files point to. */
export function hostOf(root, named) {
  if (named !== undefined) {
    const host = named.toLowerCase().replace(/[\s_-]*pages$/, "").replace(/^gh$/, "github");
    if (!HOSTS.includes(host)) throw new Stop(`There is no host called "${named}". ${WHERE}`);
    return host;
  }
  try { const { host } = JSON.parse(readFileSync(join(root, KEPT), "utf8")); if (HOSTS.includes(host)) return host; } catch {}
  const has = (...files) => files.some((f) => existsSync(join(root, f)));
  if (has("wrangler.toml", "wrangler.json", "wrangler.jsonc")) return "cloudflare";
  if (has("netlify.toml", ".netlify/state.json")) return "netlify";
  if (has("vercel.json", ".vercel/project.json")) return "vercel";
  throw new Stop(WHERE);
}

/** The name of the project on the host: the app's name, with "-" for "_". */
export const siteName = (root) => findApp(root).split(".")[0].replaceAll("_", "-");

/** Keep credentials, query strings and fragments out of the built site and the preview. */
function repository(remote = "") {
  if (/^[\w+.-]+:\/\//.test(remote)) {
    try {
      const { hostname, pathname } = new URL(remote);
      return { hostname, pathname };
    } catch { return {}; }
  }
  const path = (remote ?? "").split(/[?#]/, 1)[0];
  const ssh = /^(?:[^/@:]+@)?github\.com:(.+)$/i.exec(path);
  return ssh ? { hostname: "github.com", pathname: `/${ssh[1]}` } : { pathname: path };
}

/** Where a GitHub repository is served: "/NAME" for a project, "" for USER.github.io or a site with its own domain. */
export function pagesBase(remote, ownDomain = false) {
  const name = /([^/:]+?)(?:\.git)?\/?$/.exec(repository(remote).pathname ?? "")?.[1];
  if (!name) throw new Stop("GitHub Pages needs the address of the repository. Add it with: git remote add origin https://github.com/YOU/REPOSITORY.git");
  return ownDomain || /\.github\.io$/i.test(name) ? "" : `/${name}`;
}

/** The address of a site on GitHub Pages, if `remote` is on github.com. */
export function pagesAddress(remote, base) {
  const { hostname, pathname } = repository(remote);
  if (hostname?.toLowerCase() !== "github.com") return null;
  const m = /^\/([a-z0-9-]+)\//i.exec(pathname);
  return m ? `https://${m[1].toLowerCase()}.github.io${base}/` : null;
}

/** The lines of a `_headers` file, as Vercel's `headers`: "/*" becomes "/(.*)". */
export function vercelHeaders(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (/^\S/.test(line)) { out.push({ source: line.trim().replaceAll("*", "(.*)"), headers: [] }); continue; }
    const m = /^\s+([\w-]+)\s*:\s*(.*)$/.exec(line);
    if (m && out.length) out.at(-1).headers.push({ key: m[1], value: m[2].trim() });
  }
  return out.filter((r) => r.headers.length);
}

/** Make dist/ right for `host`: what it needs to answer every address of the app, and its headers. Answers what to say. */
export function prepare(dist, host) {
  const has = (f) => existsSync(join(dist, f)), notes = [];
  // An app whose pages are not all HTML files needs index.html for any address; a site with 404.html shows that.
  const spa = !has("404.html");
  if (host === "netlify" && spa && !has("_redirects")) {
    writeFileSync(join(dist, "_redirects"), "/* /index.html 200\n");
    notes.push("Every address that is not a file gets index.html (dist/_redirects).");
  }
  if (host === "vercel") {
    if (has("vercel.json")) notes.push("dist/vercel.json is your own, so it is left as it is.");
    else {
      const config = { headers: has("_headers") ? vercelHeaders(readFileSync(join(dist, "_headers"), "utf8")) : [], ...(spa ? { rewrites: [{ source: "/(.*)", destination: "/index.html" }] } : {}) };
      writeFileSync(join(dist, "vercel.json"), `${JSON.stringify(config, null, 1)}\n`);
      notes.push("The headers of dist/_headers are in dist/vercel.json, which Vercel reads.");
    }
  }
  if (host === "github") {
    if (!has(".nojekyll")) writeFileSync(join(dist, ".nojekyll"), "");
    if (spa) {
      cpSync(join(dist, "index.html"), join(dist, "404.html"));
      notes.push("Every address that is not a file gets index.html (dist/404.html).");
    }
    notes.push("GitHub Pages cannot send headers, so browsers keep each file for ten minutes and the content policy in _headers is not used.");
  }
  return notes;
}

/** The command that puts `dist` on `host`, as [program, ...arguments]. GitHub Pages is done with git here. */
export function command(host, name, dist = "dist") {
  return {
    cloudflare: ["npx", "--yes", "--package=wrangler", "wrangler", "pages", "deploy", dist, "--project-name", name],
    netlify: ["npx", "--yes", "--package=netlify-cli", "netlify", "deploy", "--prod", "--dir", dist],
    vercel: ["npx", "--yes", "--package=vercel", "vercel", "deploy", dist, "--prod"],
  }[host];
}

const git = (cwd, ...args) => spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });

/** Put dist/ on the gh-pages branch of origin, after what is there already. Answers false when nothing changed. */
function toPages(root, dist, remote, say) {
  const work = join(root, ".platelix", "pages");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const run = (...args) => {
    const r = git(work, ...args);
    if (r.status === 0) return r.stdout;
    // Both the command and git's own error can quote the address of origin.
    if (["remote", "push"].includes(args[0]) && /[?#]|:\/\/[^/]*@/.test(remote)) {
      throw new Stop(`git ${args[0]} failed. Check the address of origin and your access to the repository.`);
    }
    throw new Stop(`git ${args.join(" ")} failed:\n${(r.stderr || r.stdout).trim()}`);
  };
  run("init", "-q");
  run("remote", "add", "origin", remote);
  if (git(work, "fetch", "-q", "--depth", "1", "origin", "gh-pages").status === 0) run("checkout", "-q", "-b", "gh-pages", "FETCH_HEAD");
  else run("checkout", "-q", "--orphan", "gh-pages");
  for (const f of readdirSync(work)) if (f !== ".git") rmSync(join(work, f), { recursive: true, force: true });
  cpSync(dist, work, { recursive: true });
  run("add", "-A");
  if (!run("status", "--porcelain").trim()) return false;
  // The commit is the person's own, as git in the project knows them.
  const who = ["user.name", "user.email"].flatMap((k) => { const v = git(root, "config", k).stdout.trim(); return v ? ["-c", `${k}=${v}`] : []; });
  const made = spawnSync("git", ["-C", work, ...who, "commit", "-q", "-m", "Deploy with platelix deploy"], { encoding: "utf8" });
  if (made.status !== 0) throw new Stop(`git commit failed:\n${(made.stderr || made.stdout).trim()}\nTell git who you are with: git config user.name "Your Name" and git config user.email you@example.com`);
  say("Sending it to the gh-pages branch...");
  run("push", "-q", "origin", "HEAD:gh-pages");
  return true;
}

/**
 * Build `root` and put it online at `host`. `dry` builds and prepares, and says what would run.
 * `run` runs a host's tool; tests give their own.
 */
export async function deploy(root, named, { base, most, whole, name, dry = false, say = console.log, run } = {}) {
  const host = hostOf(root, named);
  if (findServer(root)) throw new Stop(`This project has a server in server/. platelix deploy puts dist/ online, and the server has to go on its own host: see "Cloudflare Workers" and "Rendering on a server" in the guide. platelix build makes both.`);
  let remote = null;
  if (host === "github") {
    remote = git(root, "remote", "get-url", "origin").stdout.trim() || null;
    if (!remote) throw new Stop("GitHub Pages needs this project in a GitHub repository, with a remote called origin. Add it with: git remote add origin https://github.com/YOU/REPOSITORY.git");
    base ??= pagesBase(remote, existsSync(join(root, "public", "CNAME")));
  }
  const site = name ?? siteName(root);
  if (!/^[a-z0-9][a-z0-9-]{0,57}$/.test(site)) throw new Stop(`--name ${JSON.stringify(site)}: use lowercase letters, digits and "-".`);
  const dist = await build(root, say, { base: base ?? "", most: most ?? Infinity, whole: whole ?? false });
  for (const note of prepare(dist, host)) say(note);
  mkdirSync(join(root, ".platelix"), { recursive: true });
  writeFileSync(join(root, KEPT), `${JSON.stringify({ host }, null, 1)}\n`);
  if (host === "github") {
    const address = pagesAddress(remote, base ?? "");
    if (dry) return say(`Would send dist/ to the gh-pages branch of origin${address ? `, for ${address}` : ""}.`);
    if (!toPages(root, dist, remote, say)) return say("Nothing has changed since the last deploy.");
    return say(`Sent to the gh-pages branch.${address ? ` It will be at ${address} in a minute or two.` : ""}\nThe first time, turn it on in the repository on GitHub: Settings, Pages, "Deploy from a branch", gh-pages.`);
  }
  const it = command(host, site, "dist");
  if (dry) return say(`Would run, in ${root}:\n  ${it.join(" ")}`);
  say(`Putting it on ${NAMES[host]} with: ${it.slice(3).join(" ")}\nThe first time, ${NAMES[host]} asks you to sign in and to pick or make the site.`);
  const done = (run ?? ((args) => spawnSync(args[0], args.slice(1), { cwd: root, stdio: "inherit", shell: process.platform === "win32" })))(it);
  if (done.error?.code === "ENOENT") throw new Stop("npx is not on your PATH. It comes with Node.js: https://nodejs.org");
  if (done.status !== 0) throw new Stop(`${NAMES[host]}'s tool stopped with an error. Nothing else was changed, and dist/ is ready, so you can run it again.`);
}
