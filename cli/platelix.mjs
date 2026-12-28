#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { bug } from "./bug.mjs";
import { dev } from "./dev.mjs";
import { baseOf, sizeOf } from "./host.mjs";
import { Stop, build, create, findRoot, findings, print, test, trusted } from "./project.mjs";
import { asHtml, asText, review } from "./review.mjs";

const HELP = `platelix new NAME       make a project in a new folder
platelix dev [PORT]     run it, and reload when a file changes
platelix check [--json] type errors, and view calls that can change the view's shape
platelix test [NAME]    run the tests, without a browser
platelix bug            the last time the app failed in the browser, as a test
    --save              put that test in app/bugs_tests.blood
platelix review [BASE]  what changed since the last commit, or since BASE, that a person should look at
    --html, --json      as a page to open, or as data; --no-size skips the two builds
platelix build          write dist/, ready for a web server
    --base /shop/       the folder that the site will be in; also for dev
    --most 60kb         fail if the front page needs more than this, with gzip
    --plain-names       leave out the hash in file names, for a server that names them itself
platelix --version      say which version this is`;

/** Take the options that `command` knows out of `args`. */
function options(command, args) {
  const said = {}, left = [], known = { build: ["--base", "--most", "--plain-names"], dev: ["--base"], bug: ["--save"], review: ["--html", "--json", "--no-size"] }[command] ?? [];
  for (let i = 0; i < args.length; i++) {
    const [name, given] = args[i].split(/=([^]*)/);
    if (!known.includes(name)) { left.push(args[i]); continue; }
    try {
      if (name === "--base") said.base = baseOf(given ?? args[++i]);
      else if (name === "--most") said.most = sizeOf(given ?? args[++i]);
      else if (name === "--plain-names") said.hashed = false;
      else said[name.slice(2).replace("-", "_")] = true;
    } catch (e) { throw new Stop(e.message); }
  }
  return [said, left];
}

try {
  const [command, ...args] = process.argv.slice(2), [said, [arg, ...rest]] = options(command, args);
  if (command === "review" && arg?.startsWith("-")) throw new Stop(`There is no option ${arg}.\n\n${HELP}`);
  if (rest.length || (arg !== undefined && ((command === "check" && arg !== "--json") || command === "build" || command === "bug"))) throw new Stop(`Too many arguments.\n\n${HELP}`);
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
    case "build": {
      const dist = await build(findRoot(), console.log, said);
      console.log(`Wrote ${relative(process.cwd(), dist) || "."}/`);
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
