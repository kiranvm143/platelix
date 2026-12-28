// Known ways of turning text into running script, tried in every place an app can put text: built
// by the browser, printed by a server, written by a build, and sent back in a form. The pages run under a policy that would
// report any inline script, and again with no policy, where a script that ran would be seen.
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { siteFiles } from "../cli/site.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const ATTACKS = [
  `<script>top.hacked=1</script>`, `<img src=x onerror="top.hacked=1">`, `"><svg onload="top.hacked=1">`, `' onmouseover='top.hacked=1' x='`,
  `</textarea><script>top.hacked=1</script>`, `</style><script>top.hacked=1</script>`, `</script><script>top.hacked=1</script>`, `<!--<script>`,
  `]]><script>top.hacked=1</script>`, `\u0000<script>top.hacked=1</script>`, `javascript:top.hacked=1`, `JaVaScRiPt:top.hacked=1`, ` \u0001javascript:top.hacked=1`,
  `java\nscript:top.hacked=1`, `java\tscript:top.hacked=1`, `javascript&colon;top.hacked=1`, `vbscript:top.hacked=1`,
  `data:text/html,<script>top.hacked=1</script>`, `data:text/html;base64,PHNjcmlwdD50b3AuaGFja2VkPTE8L3NjcmlwdD4=`,
  `data:application/xhtml+xml,<html xmlns="http://www.w3.org/1999/xhtml"><script>top.hacked=1</script></html>`,
  `data:text/xml,<x:script xmlns:x="http://www.w3.org/1999/xhtml">top.hacked=1</x:script>`,
  `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><script>top.hacked=1</script></svg>`, `x;javascript:top.hacked=1`,
  `&lt;script&gt;top.hacked=1&lt;/script&gt;`, `\u2028<b>`, `"&quot;'&amp;\\u003c`,
  // For the places that take HTML.
  `<a href="javascript:top.hacked=1">x</a>`, `<a href="java&#10;script:top.hacked=1">x</a>`, `<a href="&#x6a;avascript&colon;top.hacked=1">x</a>`, `<p title="a>b" onclick=top.hacked=1>x</p>`,
  `<img/src=x/onerror=top.hacked=1>`, `<a href='x' / onclick="top.hacked=1" href="javascript:top.hacked=1">x</a>`, `<svg><a><animate attributeName=href values=javascript:top.hacked=1 /><text>x</text></a></svg>`,
  `<svg><script href="data:text/javascript,top.hacked=1"></script></svg>`, `<svg><use href="data:image/svg+xml,<svg id=x xmlns='http://www.w3.org/2000/svg'><script>top.hacked=1</script></svg>#x"></use></svg>`,
  `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=top.hacked=1&gt;">`, `<noscript><p title="</noscript><img src=x onerror=top.hacked=1>">`,
  `<form action="javascript:top.hacked=1"><button>x</button></form>`, `<iframe srcdoc="<script>top.hacked=1</script>"></iframe>`, `<iframe src="javascript:top.hacked=1"></iframe>`,
  `<template><img src=x onerror=top.hacked=1></template>`, `<meta http-equiv=refresh content="0;url=javascript:top.hacked=1">`, `<base href="https://example.com/">`,
  `<title><p title="</title><img src=x onerror=top.hacked=1>">`, `<xmp><p title="</xmp><img src=x onerror=top.hacked=1>">`, `<p id=x <img src=x onerror=top.hacked=1>`, `<b <script>top.hacked=1</script>`,
  `<a href="//example.com/" ping="javascript:top.hacked=1">x</a>`, `<style>@import "javascript:top.hacked=1";</style>`, `<object data="data:text/html,<script>top.hacked=1</script>"></object>`,
];
const file = join(mkdtempSync(join(tmpdir(), "platelix-")), "attack.json");
const plain = `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title></head><body><div id="app"></div><script type="module" src="/start.js"></script></body></html>`;
const server = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname === "/platelix.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(at("js/platelix.js")));
  if (u.pathname === "/platelix-browser.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(at("js/platelix-browser.js")));
  if (u.pathname === "/start.js" || u.pathname === "/form.js") return r.writeHead(200, { "content-type": "text/javascript" }).end(`import { mount } from "/platelix.js"; window.app = await mount(document.getElementById("app"), "${u.pathname === "/form.js" ? "/signup.wasm" : "/hostile.wasm"}");`);
  if (/^\/(hostile|signup)\.wasm$/.test(u.pathname)) return r.writeHead(200, { "content-type": "application/wasm" }).end(readFileSync(at(`dist${u.pathname}`)));
  if (u.pathname !== "/page") return r.writeHead(404).end();
  const text = ATTACKS[u.searchParams.get("n")] ?? "";
  writeFileSync(file, JSON.stringify(text));
  const head = { "content-type": "text/html; charset=utf-8" };
  if (u.searchParams.has("policy")) head["content-security-policy"] = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; style-src 'unsafe-inline'";
  if (u.searchParams.has("build")) {
    const site = JSON.parse(execFileSync(at("dist/hostile_server"), [file, "build"], { encoding: "utf8" }));
    return r.writeHead(200, head).end(siteFiles(site, plain).files.get("index.html"));
  }
  if (u.searchParams.has("form")) {
    // The password is too short, so the page comes back with what was typed.
    writeFileSync(file, new URLSearchParams({ email: text, password: "x" }).toString());
    const [status, , ...page] = execFileSync(at("dist/signup_server"), ["/signup", "same-origin", "", "", file], { encoding: "utf8" }).split("\n");
    assert.equal(status, "422");
    return r.writeHead(200, head).end(`<!doctype html><meta charset=utf-8><title>t</title>${page.join("\n")}<script type="module" src="/form.js"></script>`);
  }
  const html = u.searchParams.has("server") ? execFileSync(at("dist/hostile_server"), [file], { encoding: "utf8" })
    : `<div id="app"></div><script type="application/json" id="platelix-data">${JSON.stringify(text).replaceAll("<", "\\u003c")}</script>`;
  r.writeHead(200, head).end(`<!doctype html><meta charset=utf-8><title>t</title>${html}<script type="module" src="/start.js"></script>`);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const failed = [];
let tried = 0;
try {
  const page = await browser.newPage();
  page.on("dialog", (d) => d.dismiss());
  for (const policy of ["", "&policy"]) for (const from of ["", "&server", "&build", "&form"]) for (let n = 0; n < ATTACKS.length; n++) {
    tried++;
    const errors = [], blocked = [];
    const onError = (e) => errors.push(e.message), onLog = (m) => { if (/refused to (execute|run)|inline (script|event)/i.test(m.text())) blocked.push(m.text()); };
    page.on("pageerror", onError); page.on("console", onLog);
    const fail = (why) => failed.push(`${why} [${from || "browser"}${policy}] ${JSON.stringify(ATTACKS[n])}`);
    await page.goto(`${base}/page?n=${n}${from}${policy}`);
    try { await page.waitForFunction("window.app", null, { timeout: 5000 }); } catch { fail("did not start"); }
    if (page.url().includes("/page?")) {
      // Change it once more, so that updates are tried as well as first builds.
      const seen = await page.evaluate(async (text) => {
        const box = document.querySelector("#in");
        await import("/platelix-browser.js");
        // Sending a form to this site is no attack either.
        addEventListener("submit", (e) => { if (/^http/.test(e.target.action)) e.preventDefault(); });
        if (box) { box.value = "calm"; box.dispatchEvent(new Event("input", { bubbles: true })); }
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        if (box) { setter.call(box, text); box.dispatchEvent(new Event("input", { bubbles: true })); }
        // Following an ordinary link is no attack; anything else is left to run if it can.
        addEventListener("click", (e) => {
          const raw = e.target.getAttribute("href") ?? e.target.getAttribute("xlink:href") ?? "";
          let kind = "http:";
          try { kind = new URL(raw, location.href).protocol; } catch {}
          if (/^http/.test(kind)) e.preventDefault();
        });
        for (const a of document.querySelectorAll("#app a, #app button")) {
          a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        }
        await new Promise((ok) => setTimeout(ok, 30));
        const bad = [];
        for (const e of document.querySelectorAll("#app *")) {
          if (e.localName === "script") bad.push("script element");
          for (const at of e.attributes) {
            if (/^on/i.test(at.name) || at.name === "srcdoc") bad.push(at.name);
            if (/^\s*(javascript|vbscript):/i.test(at.value.replace(/[\u0000-\u0020]/g, "")) && !["class", "title", "value", "lang", "data-lang"].includes(at.name)) bad.push(`${e.localName} ${at.name}`);
          }
        }
        return { hacked: window.hacked, bad, count: document.querySelectorAll("#app *").length };
      }, ATTACKS[n]).catch(() => ({ moved: true, bad: [] }));
      if (seen.hacked) fail("script ran");
      if (seen.moved) fail("page navigated away");
      if (seen.bad.length) fail(`left in place: ${[...new Set(seen.bad)].join(", ")}`);
    } else fail("page navigated away");
    if (blocked.length) fail("only the browser's policy stopped it");
    if (errors.length) fail(`error: ${errors[0]}`);
    page.off("pageerror", onError); page.off("console", onLog);
  }
} finally { await browser.close(); server.close(); }
if (failed.length) { console.log(failed.join("\n")); console.log(`${failed.length} problems in ${tried} pages`); process.exit(1); }
console.log(`ok: ${ATTACKS.length} attacks in every place, ${tried} pages, nothing ran`);
