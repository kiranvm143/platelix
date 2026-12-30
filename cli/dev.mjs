// The development server: build, serve, watch, reload.
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { extname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { tryBug } from "./bug.mjs";
import { PAGE_SCRIPT, inspected, notebook, openRuntime, places, takeBug, watchable } from "./inspect.mjs";
import { original } from "./pictures.mjs";
import { placeOf } from "./places.mjs";
import { door } from "./agent.mjs";
import { moved, placed } from "./host.mjs";
import { remover } from "./offline.mjs";
import { BROWSER, PARTS, check, compile, findApp, findServer, folders, offlineRuntime, pages, runtime, sheet } from "./project.mjs";
import { buildInstrument, instrumentOf } from "./instrument.mjs";
import { fileOf } from "./site.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".woff": "font/woff", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".mp4": "video/mp4", ".webm": "video/webm", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json",
};
const LOCAL = new Set(["localhost", "127.0.0.1"]);

// Runs in the page. The server's text is only ever set as text.
function client(shown) {
  const box = document.createElement("div");
  const inside = box.attachShadow({ mode: "open" });
  const pre = document.createElement("pre");
  pre.setAttribute("role", "alert");
  pre.style.cssText = "position:fixed;inset:auto 0 0 0;max-height:70vh;overflow:auto;margin:0;padding:20px;box-sizing:border-box;" +
    "background:#1a1214;color:#fff4f0;border-top:4px solid #ff4d61;font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;z-index:2147483647";
  inside.append(pre);
  new EventSource("/__platelix/events").onmessage = (e) => {
    const { id, error } = JSON.parse(e.data);
    if (id !== shown) { if (window.__platelix) __platelix.reload(); else location.reload(); return; }
    pre.textContent = error;
    if (error) document.documentElement.append(box); else box.remove();
  };
}

// What `dev` answers itself, also when the project has a server half.
const OURS = /^\/(?:__platelix\/|(?:app\.wasm|sound\.wasm|app\.css|sw\.js|offline\.js|platelix(?:-\w+)?\.js)(?:\?|$))/;

/** Safari keeps a `Secure` cookie only from https, also on this computer, where other browsers trust http. Without this nobody could sign in there while developing. */
export function forSafari(request, answer) {
  const cookies = answer.headers.getSetCookie();
  if (!cookies.length || !/AppleWebKit\/(?!.*Chrom)/.test(request.headers.get("user-agent") ?? "") || new URL(request.url).protocol === "https:") return answer;
  const headers = new Headers(answer.headers);
  headers.delete("set-cookie");
  for (const c of cookies) headers.append("set-cookie", c.replace(/;\s*secure(?=\s*(;|$))/gi, ""));
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers });
}

/** The package in server/, built and running, with `env` from server/dev.mjs. What that file made stays until it changes. */
async function serverHalf(root, old, log, file, base) {
  const it = findServer(root);
  if (!it) return null;
  const dir = join(root, ".platelix", "server"), wasm = join(dir, "worker.wasm"), script = join(root, "server", "dev.mjs");
  const wrong = await compile(root, it.entry, wasm);
  if (wrong) throw new Error(wrong);
  // A copy, as the project's own .js files need not be modules to Node.
  await mkdir(dir, { recursive: true });
  const text = placed(await readFile(runtime(root, "platelix-server.js"), "utf8"), "platelix-server.js", base), copy = join(dir, `platelix-server${base.replaceAll("/", "-")}.mjs`);
  await writeFile(copy, text);
  const { worker, forNode } = await import(pathToFileURL(copy));
  const when = existsSync(script) ? (await stat(script)).mtimeMs : 0;
  const env = old?.when === when ? old.env : when ? (await import(`${pathToFileURL(script)}?${when}`)).default ?? {} : {};
  const names = (kind) => Object.keys(env).filter((k) => kind(env[k]));
  const site = worker(await WebAssembly.compile(await readFile(wasm)), {
    settings: names((v) => typeof v === "string"), services: names((v) => typeof v?.fetch === "function"), files: (request) => file(new URL(request.url).pathname), log, tell: true,
  });
  return { when, env, node: forNode, fetch: async (request) => forSafari(request, await site.fetch(request, env)) };
}

/** `extra` is for `platelix look`: `script` goes before everything else in each page, and `take(req, res)` may answer a request to /__platelix/. */
export async function dev(root, port, log = console.log, { base = "", extra = null, watching = true } = {}) {
  const entry = findApp(root), pub = await realpath(join(root, "public"));
  const wasm = join(root, ".platelix", "app.wasm");
  await rm(wasm, { force: true });
  const boot = randomUUID(), open = new Set(), key = randomUUID(), book = notebook(key);
  let agent = null, version = 0, error = "", good = false, site = null, half = null;
  const state = () => `data: ${JSON.stringify({ id: `${boot}-${version}`, error })}\n\n`;
  const tell = () => { for (const res of open) res.write(state()); };

  let running = null, again = null;
  /** `code` is false when only files in public/ changed. */
  function rebuild(code) {
    if (running) { again = again || code; return running; }
    return running = (async () => {
      // Without this, a round with nothing to wait for would end before `running` is set, and
      // leave it set for good.
      await null;
      do {
        code = again ?? code;
        again = null;
        if (code) {
          const t = performance.now();
          try { error = await check(root, { typing: true }) || await inspected(root, entry, wasm, log);
            if (!error) error = await buildInstrument(root, join(root, ".platelix", "sound.wasm"), compile);
            if (!error) site = await pages(root, entry, pub, base);
            if (!error) half = await serverHalf(root, half, log, (path) => given(path), base); } catch (e) { error = e.message; }
          if (error) { log(`\n${error}\n\n${good ? "Still showing the last version that worked." : "Waiting for a fix."}`); tell(); continue; }
          good = true;
          for (const note of site?.notes ?? []) log(note);
          log(`Built in ${((performance.now() - t) / 1000).toFixed(1)} s`);
        }
        version++;
        tell();
      } while (again !== null);
      running = null;
    })();
  }

  async function find(path) {
    if (path === "/app.wasm") return wasm;
    if (path === "/sound.wasm" && instrumentOf(root)) return join(root, ".platelix", "sound.wasm");
    if (path === "/__platelix/inspector.js") return PAGE_SCRIPT;
    const file = resolve(pub, "." + path);
    if (file !== pub && !file.startsWith(pub + sep)) return null;
    // A link may not lead out of public/ either.
    const real = await realpath(file).catch(() => null);
    if (real && real.startsWith(pub + sep) && (await stat(real)).isFile()) return real;
    // `build` makes the smaller copies of a photo. Here the photo itself will do.
    if (!real && original(path) !== path) return find(original(path));
    return real === pub || !extname(path) ? join(pub, "index.html") : null;
  }

  /** The contents of a file, as the folder that the site is in has them. */
  async function sent(file, path = "/" + relative(pub, file).split(sep).join("/")) {
    if (!base || !/\.(html?|m?js|css|webmanifest)$/i.test(file) || !file.startsWith(pub + sep)) return readFile(file);
    return moved(await readFile(file, "utf8"), path, base);
  }

  /** A file for the server half's `WebAnswer.file`, as the real host would find it. */
  async function given(path) {
    let file = null;
    try { file = await find(decodeURIComponent(path)); } catch {}
    if (!file || (file === join(pub, "index.html") && !["/", "/index.html"].includes(path))) return new Response("Not found", { status: 404 });
    return new Response(await sent(file), { headers: { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" } });
  }

  /** What the server half answers. In a page it adds what `dev` needs, and allows just that in the page's policy. */
  async function served(request) {
    const res = await half.fetch(request);
    if (!/^text\/html/.test(res.headers.get("content-type") ?? "")) return res;
    const html = whole(await res.text()), headers = new Headers(res.headers), policy = headers.get("content-security-policy");
    if (policy) headers.set("content-security-policy", policy.replace(/script-src/, `script-src 'sha256-${createHash("sha256").update(script()).digest("base64")}'`).replace(/(frame-ancestors)[^;]*/, "$1 'self'"));
    // The inspector shows the page as it was, in a frame of the page itself.
    if (headers.has("x-frame-options")) headers.set("x-frame-options", "SAMEORIGIN");
    headers.delete("content-length");
    return new Response(request.method === "HEAD" ? null : html, { status: res.status, headers });
  }

  // One at a time, and not while the app is built: both use the same copy of the project.
  let trying = Promise.resolve();
  function failed(report) {
    const mine = trying.then(async () => {
      while (running) await running;
      const got = await tryBug(root, report);
      log(`\nThe app failed: ${got.why}.${got.where ? ` In ${got.where}${got.detail ? `: ${got.detail}` : ""}.` : ""}\nplatelix bug shows a test for it.`);
      return got;
    });
    trying = mine.catch(() => {});
    return mine;
  }

  const script = () => `(${client})(${JSON.stringify(`${boot}-${version}`)})`;
  const whole = (html) => {
    const add = `<script>${script()}</script>`, page = watchable(html, key, extra?.scripts), at = page.search(/<\/body>/i);
    return at < 0 ? page + add : page.slice(0, at) + add + page.slice(at);
  };

  /** The page that a build would write for this address. */
  async function ready(path) {
    if (!site) return null;
    let name = "";
    try { name = fileOf(path); } catch {}
    if (site.files.has(name)) return { code: 200, text: moved(site.files.get(name), `/${name}`, base) };
    return site.files.has("404.html") && !extname(path) && await find(decodeURIComponent(path)) === join(pub, "index.html") ? { code: 404, text: moved(site.files.get("404.html"), "/404.html", base) } : null;
  }

  const server = http.createServer(async (req, res) => {
    const send = (code, type, body) => res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" })
      .end(req.method === "HEAD" ? undefined : body);
    const give = (code, html) => send(code, TYPES[".html"], whole(html));
    try {
      // Another site can point its own name at this machine; only answer to the local ones.
      if (!LOCAL.has((req.headers.host ?? "").replace(/:\d+$/, ""))) return send(403, "text/plain", "Open this server as localhost.");
      if (extra && req.url.startsWith("/__platelix/") && await extra.take(req, res)) return;
      if (req.url === "/__platelix/agent") return agent ? await agent.take(req, res) : send(503, "text/plain", "Starting.");
      if (req.method === "POST" && req.url === "/__platelix/why") return book.take(req, res, server.address().port);
      if (req.method === "POST" && req.url === "/__platelix/bug") return takeBug(req, res, server.address().port, key, failed);
      if (base && !req.url.startsWith("/__platelix/")) {
        const [, path, query] = /^([^?#]*)([^]*)$/.exec(req.url);
        if (path === "/" || path === base) return res.writeHead(302, { location: `${base}/${query}` }).end();
        if (!path.startsWith(`${base}/`)) return send(404, "text/plain", `This site is in ${base}/.`);
        if (!half || OURS.test(req.url.slice(base.length))) req.url = req.url.slice(base.length);
      }
      if (half && !OURS.test(req.url)) return await half.node(served)(req, res);
      if (req.method !== "GET" && req.method !== "HEAD") return send(405, "text/plain", "Only GET works here.");
      const path = decodeURIComponent(req.url.split(/[?#]/)[0]);
      if (path === "/__platelix/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" }).write(state());
        open.add(res);
        res.on("close", () => open.delete(res));
        return;
      }
      if (!path.startsWith("/") || path.includes("\0") || path.includes("\\") || path.split("/").includes("..")) return send(400, "text/plain", "Bad path.");
      if (path === "/__platelix/place") {
        if (req.headers["x-platelix-key"] !== key) return send(403, "text/plain", "Only the page itself can ask.");
        const q = new URL(req.url, "http://x").searchParams;
        let words = [];
        try { words = JSON.parse(q.get("words")).map(String); } catch {}
        return send(200, TYPES[".json"], JSON.stringify(await placeOf(root, q.get("at"), q.get("inside") === "1", words, places.get(root) ?? new Set()).catch(() => null)));
      }
      if (path === "/__platelix/why") return send(200, TYPES[".json"], book.give());
      if (path === "/platelix.js") return send(200, TYPES[".js"], placed(await openRuntime(root), "platelix.js", base));
      if ([...BROWSER.slice(1), ...PARTS].includes(path.slice(1))) return send(200, TYPES[".js"], placed(await readFile(runtime(root, path.slice(1)), "utf8"), path.slice(1), base).replaceAll(`"/app.wasm"`, `"${base}/app.wasm"`));
      if (path === "/offline.js") return send(200, TYPES[".js"], placed(await readFile(offlineRuntime(root), "utf8"), "offline.js", base));
      if (path === "/sw.js") return send(200, TYPES[".js"], remover(base));
      if (path === "/app.css") return send(200, TYPES[".css"], moved(await sheet(root), "/app.css", base));
      if (path === "/sitemap.xml" && site?.files.has("sitemap.xml")) return send(200, TYPES[".xml"], site.files.get("sitemap.xml"));
      const made = await ready(req.url.split(/[?#]/)[0]);
      const file = made ? null : await find(path);
      if (made) return give(made.code, made.text);
      if (!file) return send(404, "text/plain", "Not found");
      const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
      if (extname(file) !== ".html") return send(200, type, await sent(file));
      give(200, String(await sent(file)));
    } catch (e) {
      if (e instanceof URIError) return send(400, "text/plain", "Bad path.");
      if (!res.headersSent) send(e.code === "ENOENT" ? 404 : 500, "text/plain", e.code === "ENOENT" ? "Not found" : "Could not read that file.");
    }
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(port, "127.0.0.1", ok));
  log(`http://localhost:${server.address().port}${base}/`);
  if (!extra) agent = await door(root, { port: server.address().port, url: `http://localhost:${server.address().port}${base}/`, ready: async () => { await running; return error; } });
  log("Alt+Shift+P on the page opens the inspector. /__platelix/why has the same as JSON.");

  let timer, code = false;
  const watchers = !watching ? [] : [...new Set(["app", ...folders(root), "vendor"])].map((d) => [d, true]).concat([["public", false]]).filter(([d]) => existsSync(join(root, d))).map(([dir, isCode]) =>
    watch(join(root, dir), { recursive: true }, (_, name) => {
      if (isCode && name && !/\.(blood|m?js|css|json)$/.test(name)) return;
      code ||= isCode;
      clearTimeout(timer);
      timer = setTimeout(() => { const c = code; code = false; rebuild(c); }, 80);
    }));
  await rebuild(true);
  return {
    port: server.address().port,
    /** What is wrong with the project, or "". */
    get error() { return error; },
    /** The addresses of the pages that are written as HTML files. */
    get files() { return [...(site?.files.keys() ?? [])]; },
    close() { clearTimeout(timer); agent?.close(); for (const w of watchers) w.close(); for (const res of open) res.end(); server.close(); server.closeAllConnections(); },
  };
}
