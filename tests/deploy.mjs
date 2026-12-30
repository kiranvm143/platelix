// `platelix deploy`: the host is found, dist/ is made right for it, and GitHub Pages gets a branch.
// No host is reached: the other hosts are tried with --dry-run, and GitHub with a repository on disk.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { command, hostOf, pagesAddress, pagesBase, prepare, vercelHeaders } from "../cli/deploy.mjs";

// What is worked out without a build.
assert.deepEqual(vercelHeaders("# made\n/*\n  Content-Security-Policy: default-src 'self'\n  X-Content-Type-Options: nosniff\n/app.1234567890.wasm\n  Cache-Control: public, max-age=31536000, immutable\n/empty\n"), [
  { source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: "default-src 'self'" }, { key: "X-Content-Type-Options", value: "nosniff" }] },
  { source: "/app.1234567890.wasm", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
]);
assert.equal(pagesBase("https://github.com/ann/water.git"), "/water");
assert.equal(pagesBase("git@github.com:ann/water"), "/water");
assert.equal(pagesBase("https://github.com/ann/ann.github.io.git"), "");
assert.equal(pagesBase("https://github.com/ann/water.git", true), "");
assert.equal(pagesAddress("git@github.com:Ann/water.git", "/water"), "https://ann.github.io/water/");
assert.equal(pagesAddress("/srv/git/water.git", "/water"), null);
assert.deepEqual(command("cloudflare", "my-shop").slice(-5), ["pages", "deploy", "dist", "--project-name", "my-shop"]);

const tmp = mkdtempSync(join(tmpdir(), "platelix-deploy-")), cli = fileURLToPath(new URL("../cli/platelix.mjs", import.meta.url));
const platelix = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
const run = (cwd, ...args) => { const r = platelix(cwd, ...args); assert.equal(r.status, 0, `platelix ${args.join(" ")}\n${r.stdout}${r.stderr}`); return r.stdout + r.stderr; };
const git = (cwd, ...args) => { const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" }); assert.equal(r.status, 0, `git ${args.join(" ")}\n${r.stderr}`); return r.stdout; };
try {
  // The host comes from the files of the project, or is asked for.
  const bare = join(tmp, "bare");
  mkdirSync(bare);
  assert.throws(() => hostOf(bare), /Say where it goes/);
  assert.throws(() => hostOf(bare, "heroku"), /no host called "heroku"/);
  assert.equal(hostOf(bare, "GitHub-Pages"), "github");
  writeFileSync(join(bare, "netlify.toml"), "");
  assert.equal(hostOf(bare), "netlify");

  // Each host gets what it needs in dist/, without a build.
  const dist = join(tmp, "dist");
  const fresh = () => { rmSync(dist, { recursive: true, force: true }); mkdirSync(dist); writeFileSync(join(dist, "index.html"), "<p>hi</p>"); writeFileSync(join(dist, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n"); };
  fresh(); prepare(dist, "netlify");
  assert.equal(readFileSync(join(dist, "_redirects"), "utf8"), "/* /index.html 200\n");
  fresh(); writeFileSync(join(dist, "404.html"), "gone"); prepare(dist, "netlify");
  assert.ok(!existsSync(join(dist, "_redirects")), "a site with 404.html shows it for an unknown address");
  fresh(); prepare(dist, "vercel");
  assert.deepEqual(JSON.parse(readFileSync(join(dist, "vercel.json"), "utf8")), { headers: [{ source: "/(.*)", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] }], rewrites: [{ source: "/(.*)", destination: "/index.html" }] });
  fresh(); writeFileSync(join(dist, "vercel.json"), "{}"); assert.match(prepare(dist, "vercel").join(), /your own/);
  assert.equal(readFileSync(join(dist, "vercel.json"), "utf8"), "{}");
  fresh(); prepare(dist, "github");
  assert.ok(existsSync(join(dist, ".nojekyll")));
  assert.equal(readFileSync(join(dist, "404.html"), "utf8"), "<p>hi</p>");

  // A real project, with a build.
  run(tmp, "new", "water_log");
  const root = join(tmp, "water_log");
  assert.match(platelix(root, "deploy").stderr, /Say where it goes/);
  assert.match(platelix(root, "deploy", "netlify", "--name", "Bad Name").stderr, /--name "Bad Name": use lowercase/);
  let said = run(root, "deploy", "vercel", "--dry-run");
  assert.match(said, /Would run, in .*:\n  npx --yes --package=vercel vercel deploy dist --prod/);
  const vercel = JSON.parse(readFileSync(join(root, "dist", "vercel.json"), "utf8"));
  assert.ok(vercel.headers[0].headers.some((h) => h.key === "Content-Security-Policy" && h.value.includes("'wasm-unsafe-eval'")), "the content policy goes to Vercel too");
  // The host is remembered.
  said = run(root, "deploy", "--dry-run");
  assert.match(said, /vercel deploy dist --prod/);
  said = run(root, "deploy", "cloudflare", "--dry-run");
  assert.match(said, /wrangler pages deploy dist --project-name water-log/);

  // GitHub Pages: a branch called gh-pages in the repository, with the site in its folder.
  assert.match(platelix(root, "deploy", "github").stderr, /remote called origin/);
  const origin = join(tmp, "water_log.git");
  spawnSync("git", ["init", "-q", "--bare", origin]);
  git(root, "init", "-q");
  git(root, "config", "user.name", "Ann");
  git(root, "config", "user.email", "ann@example.com");
  // Only the repository name belongs in the site. The preview can show its public Pages address.
  const remote = "https://fakeuser:fakepassword@github.com/Ann/water_log.git?token=fakequery#fakefragment";
  const privateParts = /fakeuser|fakepassword|fakequery|fakefragment/;
  git(root, "remote", "add", "origin", remote);
  said = run(root, "deploy", "github", "--dry-run");
  assert.doesNotMatch(said, privateParts);
  assert.match(said, /https:\/\/ann\.github\.io\/water_log\//);
  assert.doesNotMatch(readFileSync(join(root, ".platelix", "deploy.json"), "utf8"), privateParts);
  const site = join(root, "dist");
  for (const file of readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) assert.doesNotMatch(readFileSync(join(file.parentPath, file.name), "latin1"), privateParts, file.name);
  }
  assert.match(readFileSync(join(site, "index.html"), "utf8"), /\/water_log\/app\.[0-9a-f]{10}\.css/);
  git(root, "remote", "set-url", "origin", remote.replace("github.com", "github.com:badport"));
  const malformed = platelix(root, "deploy", "github", "--dry-run");
  assert.equal(malformed.status, 1);
  assert.doesNotMatch(malformed.stdout + malformed.stderr, privateParts);
  // A missing repository on disk lets git fail without contacting a host.
  git(root, "remote", "set-url", "origin", join(tmp, "missing.git?token=fakequery"));
  const refused = platelix(root, "deploy", "github");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /git push failed/);
  assert.doesNotMatch(refused.stdout + refused.stderr, privateParts);
  git(root, "remote", "set-url", "origin", origin);
  said = run(root, "deploy", "github");
  assert.match(said, /Sent to the gh-pages branch/);
  const show = (file) => git(origin, "show", `gh-pages:${file}`);
  assert.match(show("index.html"), /\/water_log\/app\.[0-9a-f]{10}\.css/, "the site is in the folder of the repository");
  assert.equal(show("404.html"), show("index.html"));
  assert.equal(show(".nojekyll"), "");
  assert.equal(git(origin, "log", "-1", "--format=%an %s", "gh-pages").trim(), "Ann Deploy with platelix deploy");
  // Again with nothing new, and again after a change, which comes after the first on the branch.
  assert.match(run(root, "deploy"), /Nothing has changed/);
  writeFileSync(join(root, "public", "notes.txt"), "Water at eight.\n");
  assert.match(run(root, "deploy", "github"), /Sent to the gh-pages branch/);
  assert.equal(git(origin, "rev-list", "--count", "gh-pages").trim(), "2");
  assert.equal(show("notes.txt"), "Water at eight.\n");
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log("ok: deploy finds the host, gets dist/ ready for it, and sends a site to GitHub Pages");
