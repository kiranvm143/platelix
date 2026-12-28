#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { dev } from "./dev.mjs";
import { Stop, build, create, findRoot, findings, print, test, trusted } from "./project.mjs";

const HELP = `platelix new NAME       make a project in a new folder
platelix dev [PORT]     run it, and reload when a file changes
platelix check [--json] type errors, and view calls that can change the view's shape
platelix test [NAME]    run the tests, without a browser
platelix build          write dist/, ready for a web server
platelix --version      say which version this is`;

const [command, arg, ...rest] = process.argv.slice(2);
try {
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
      const running = await dev(findRoot(), port).catch((e) => {
        throw e.code === "EADDRINUSE" ? new Stop(`Port ${port} is in use. Try: platelix dev ${port + 1}`) : e;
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
      const dist = await build(findRoot(), console.log);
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
