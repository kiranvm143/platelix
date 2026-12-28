// Loaded before a test by tests/engines.mjs: whoever asks for Chromium gets the browser in $BROWSER.
const path = require("node:path").join(__dirname, "x.js");
const all = require("node:module").createRequire(path)("playwright");
const one = all[process.env.BROWSER];
Object.defineProperty(all, "chromium", { get: () => one });
