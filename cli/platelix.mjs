#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { dev } from "./dev.mjs";
import { baseOf, sizeOf } from "./host.mjs";
import { Stop, build, create, findRoot, findings, print, test, trusted } from "./project.mjs";

const HELP = `platelix new NAME       make a project in a new folder
platelix dev [PORT]     run it, and reload when a file changes
platelix check [--json] type errors, and view calls that can change the view's shape
platelix test [NAME]    run the tests, without a browser
platelix build          write dist/, ready for a web server
    --base /shop/       the folder that the site will be in; also for dev
    --most 60kb         fail if the front page needs more than this, with gzip
    --plain-names       leave out the hash in file names, for a server that names them itself
platelix --version      say which version this is`;

/** Take the options that `command` knows out of `args`. */
function options(command, args) {
  const said = {}, left = [], known = { build: ["--base", "--most", "--plain-names"], dev: ["--base"] }[command] ?? [];
  for (let i = 0; i < args.length; i++) {
    const [name, given] = args[i].split(/=([^]*)/);
    if (!known.includes(name)) { left.push(args[i]); continue; }
    try {
      if (name === "--base") said.base = baseOf(given ?? args[++i]);
      else if (name === "--most") said.most = sizeOf(given ?? args[++i]);
      else said.hashed = false;
    } catch (e) { throw new Stop(e.message); }
  }
  return [said, left];
}

try {
  const [command, ...args] = process.argv.slice(2), [said, [arg, ...rest]] = options(command, args);
  if (rest.length || (arg !== undefined && ((command === "check" && arg !== "--json") || command === "build"))) throw new Stop(`Too many arguments.\n\n${HELP}`);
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
