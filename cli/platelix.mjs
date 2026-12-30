#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { bug } from "./bug.mjs";
import { ask } from "./agent.mjs";
import { deploy } from "./deploy.mjs";
import { dev } from "./dev.mjs";
import { mcp } from "./mcp.mjs";
import { baseOf, sizeOf } from "./host.mjs";
import { Stop, build, create, findRoot, findings, print, test, trusted } from "./project.mjs";
import { asSheet, asText as lookText, live, look } from "./look.mjs";
import { findBrowser } from "./browser.mjs";
import { asHtml, asText, review } from "./review.mjs";
import { upgrade } from "./upgrade.mjs";

const HELP = `platelix new NAME       make a project in a new folder
platelix dev [PORT]     run it, and reload when a file changes
platelix check [--json] type errors, and view calls that can change the view's shape
platelix test [NAME]    run the tests, without a browser
platelix bug            the last time the app failed in the browser, as a test
    --save              put that test in app/bugs_tests.blood
platelix look [--json]  every page on one sheet: loading, empty, failed, very long, on a phone, in the dark
platelix review [BASE]  what changed since the last commit, or since BASE, that a person should look at
    --html, --json      as a page to open, or as data; --no-size skips the two builds
platelix see            the page of the app that \`dev\` runs, as text; --picture makes a picture of it
platelix do ...         use that page: do press "Add" ["text near it"], do type "Name" "Ann" [--enter], do go /about
platelix why            what the last things done on it changed, and why
platelix mcp [PATH]     the same tools and more for an agent, as an MCP server
platelix build          write dist/, ready for a web server
    --base /shop/       the folder that the site will be in; also for dev
    --most 60kb         fail if the front page needs more than this, with gzip
    --whole             keep the app in one file, where it would come in two parts
    --plain-names       leave out the hash in file names, for a server that names them itself
platelix deploy [HOST]  build, then put it online: cloudflare, netlify, vercel or github
                        (the host is remembered for next time)
    --name NAME         the site's name on the host, if not the app's
    --dry-run           build and get dist/ ready, and say what would run
platelix upgrade [PATH] give a project the version of Platelix that this command has; undone if its tests then fail
    --keep              leave the new version in place even then
platelix --version      say which version this is`;

/** Take the options that `command` knows out of `args`. */
function options(command, args) {
  const said = {}, left = [], known = { build: ["--base", "--most", "--plain-names", "--whole"], deploy: ["--base", "--most", "--whole", "--name", "--dry-run"], dev: ["--base"], bug: ["--save"], review: ["--html", "--json", "--no-size"], look: ["--json"], upgrade: ["--keep"], see: ["--picture"], do: ["--enter"] }[command] ?? [];
  for (let i = 0; i < args.length; i++) {
    const [name, given] = args[i].split(/=([^]*)/);
    if (!known.includes(name)) { left.push(args[i]); continue; }
    try {
      if (name === "--base") said.base = baseOf(given ?? args[++i]);
      else if (name === "--most") said.most = sizeOf(given ?? args[++i]);
      else if (name === "--plain-names") said.hashed = false;
      else if (name === "--name") { said.name = given ?? args[++i]; if (!said.name) throw new Error("--name needs the site's name, such as --name my-shop."); }
      else said[name.slice(2).replace("-", "_")] = true;
    } catch (e) { throw new Stop(e.message); }
  }
  return [said, left];
}

try {
  const [command, ...args] = process.argv.slice(2), [said, [arg, ...rest]] = options(command, args);
  if (command === "review" && arg?.startsWith("-")) throw new Stop(`There is no option ${arg}.\n\n${HELP}`);
  if ((rest.length && command !== "do") || (arg !== undefined && ((command === "check" && arg !== "--json") || ["build", "bug", "look", "see", "why"].includes(command)))) throw new Stop(`Too many arguments.\n\n${HELP}`);
  switch (command) {
    case "new": {
      await create(arg);
      console.log(`Made ${arg}. Next:\n  cd ${arg}\n  platelix dev`);
      break;
    }
    case "dev": {
      const port = arg === undefined ? 4173 : Number(arg);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Stop("The port must be a number from 0 to 65535.");
      const running = await dev(findRoot(), port, console.log, said).catch((e) => {
        throw e.code === "EADDRINUSE" ? new Stop(`Port ${port} is in use. Try: platelix dev ${port + 1}${said.base ? ` --base ${said.base}/` : ""}`) : e;
      });
      for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { running.close(); process.exit(0); });
      break;
    }
    case "check": {
      const found = await findings(findRoot());
      if (arg === "--json") {
        console.log(JSON.stringify({ ok: !found.length, findings: found, trusted_html: await trusted(findRoot()) }, null, 1));
        if (found.length) process.exitCode = 1;
        break;
      }
      if (found.length) throw new Stop(print(found));
      console.log("ok");
      break;
    }
    case "test": {
      const r = await test(findRoot(), arg);
      console.log(r.out);
      if (!r.ok) process.exitCode = 1;
      break;
    }
    case "bug": {
      console.log(await bug(findRoot(), said.save));
      break;
    }
    case "review": {
      const root = findRoot(), found = await review(root, arg, { size: !said.no_size, say: (t) => console.error(t) });
      if (said.json) console.log(JSON.stringify(found, null, 1));
      else if (said.html) {
        const file = join(root, ".platelix", "review.html");
        mkdirSync(join(root, ".platelix"), { recursive: true });
        writeFileSync(file, asHtml(found));
        console.log(`Open this in your browser: ${file}`);
      } else console.log(asText(found));
      break;
    }
    case "look": {
      const root = findRoot(), say = (t) => console.error(t);
      if (!findBrowser()) {
        if (said.json) throw new Stop("Pictures need a browser: install Chrome, Edge or Chromium, or set PLATELIX_BROWSER to the path of one.");
        const it = await live(root, { say });
        console.log(`No Chrome, Edge or Chromium was found here, so there are no pictures. Open this in your browser to see the pages live:\n${it.url}\nPress Ctrl+C when you are done.`);
        for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { it.close(); process.exit(0); });
        break;
      }
      const seen = await look(root, { say }), file = join(root, ".platelix", "look.html");
      writeFileSync(file, await asSheet(root, seen));
      console.log(said.json ? JSON.stringify({ sheet: file, ...seen }, null, 1) : `${lookText(seen)}\n\nOpen this in your browser: ${file}`);
      break;
    }
    case "build": {
      const dist = await build(findRoot(), console.log, said);
      console.log(`Wrote ${relative(process.cwd(), dist) || "."}/`);
      break;
    }
    case "deploy": {
      if (arg?.startsWith("-")) throw new Stop(`There is no option ${arg}.\n\n${HELP}`);
      await deploy(findRoot(), arg, { base: said.base, most: said.most, whole: said.whole, name: said.name, dry: said.dry_run });
      break;
    }
    case "see": case "why": case "do": {
      const root = findRoot(), DO = `Say what to do: do press "Add", do type "Name" "Ann", or do go /about.`;
      const [what, given] = command !== "do" ? [command, { picture: said.picture }]
        : arg === "press" && [1, 2].includes(rest.length) ? ["press", { name: rest[0], near: rest[1] }]
        : arg === "type" && rest.length === 2 ? ["type", { label: rest[0], text: rest[1], enter: said.enter }]
        : arg === "go" && rest.length === 1 ? ["go", { address: rest[0] }] : [];
      if (!what) throw new Stop(DO);
      const got = await ask(root, what, given);
      if (!got) throw new Stop("`platelix dev` is not running for this project. Start it first, in another terminal or in the background.");
      console.log(got.text.trimEnd());
      if (got.picture) {
        const file = join(root, ".platelix", "see.jpg");
        writeFileSync(file, Buffer.from(got.picture, "base64"));
        console.log(`\nPicture: ${file}`);
      }
      break;
    }
    case "mcp": {
      if (arg && !existsSync(arg)) throw new Stop(`There is no folder ${arg}.`);
      await mcp(findRoot(arg));
      process.exit(0);
    }
    case "upgrade": {
      if (arg?.startsWith("-")) throw new Stop(`There is no option ${arg}.\n\n${HELP}`);
      if (arg && !existsSync(arg)) throw new Stop(`There is no folder ${arg}.`);
      console.log(await upgrade(findRoot(arg), { keep: said.keep, say: (t) => console.error(t) }));
      break;
    }
    case "--version": case "-v": console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version); break;
    case undefined: case "help": case "--help": case "-h": console.log(HELP); break;
    default: throw new Stop(`There is no "${command}" command.\n\n${HELP}`);
  }
} catch (e) {
  console.error(e instanceof Stop ? e.message : e);
  process.exitCode = 1;
}
