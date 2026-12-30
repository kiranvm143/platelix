// What `platelix build` adds for an app that works without a connection: a service worker that keeps
// the files of one version together, and a manifest, with which browsers offer to install the app.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FOR_HOST, filesIn } from "./host.mjs";

/** Larger files, such as films, come from the server each time. */
const LARGEST = 2e6;

/** Does the app load `/offline.js`? */
export async function wanted(pub) {
  for (const { path, file } of await filesIn(pub)) if (/\.(m?js|html)$/.test(path) && /["']\/offline\.js["']/.test(await readFile(file, "utf8"))) return true;
  return false;
}

const attr = (tag, name) => new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((x) => x !== undefined);

/** Before the files get their names: the manifest, and the address of the service worker in `offline.js`. */
export async function installable(dir, script, name, base = "") {
  const page = join(dir, "index.html");
  let html = await readFile(page, "utf8");
  const paths = new Set((await filesIn(dir)).map((f) => f.path));
  if (!/<link\b[^>]*\brel=["']?manifest\b/i.test(html)) {
    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim() || name;
    const icons = [["/icon.svg", "any", "image/svg+xml"], ["/icon-192.png", "192x192", "image/png"], ["/icon-512.png", "512x512", "image/png"]].filter(([p]) => paths.has(p));
    await writeFile(join(dir, "app.webmanifest"), JSON.stringify({ name: title, short_name: title, id: "/", start_url: "/", scope: "/", display: "standalone", icons: icons.map(([src, sizes, type]) => ({ src, sizes, type })) }, null, 1) + "\n");
    const link = `<link rel="manifest" href="/app.webmanifest">`, at = /<\/title>/i.exec(html) ?? /<meta\b[^>]*>/i.exec(html);
    html = at ? html.slice(0, at.index + at[0].length) + link + html.slice(at.index + at[0].length) : link + html;
    await writeFile(page, html);
  }
  if (!script.includes('const WORKER = "";')) throw new Error("offline.js is not from this version of Platelix.");
  await writeFile(join(dir, "offline.js"), script.replace('const WORKER = "";', `const WORKER = "${base}/sw.js";`));
}

/** After it: the service worker, which knows every file by name and contents. */
export async function keeper(dir, base = "") {
  const html = await readFile(join(dir, "index.html"), "utf8"), files = {};
  for (const { path, file } of await filesIn(dir)) {
    const body = await readFile(file);
    if (!FOR_HOST.has(path) && (/^\/app(-rest)?\.(\w+\.)?wasm$/.test(path) || body.length <= LARGEST)) files[base + path] = createHash("sha256").update(body).digest("hex");
  }
  const server = ["/api/"];
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) if (attr(tag, "name") === "platelix-server") server.push(...(attr(tag, "content") ?? "").split(/\s+/).filter(Boolean));
  for (const p of server) if (!p.startsWith("/") || p === "/") throw new Error(`platelix-server in index.html: "${p}" is not the start of a path, such as /auth/.`);
  const given = [files, server.map((p) => base + p), base];
  const version = createHash("sha256").update(JSON.stringify([...given, String(worker)])).digest("hex").slice(0, 16);
  await writeFile(join(dir, "sw.js"), `// Made by \`platelix build\`.\n(${worker})(${JSON.stringify(version)}, ${JSON.stringify(files, null, 1)}, ${JSON.stringify(given[1])}, ${JSON.stringify(base)});\n`);
}

// Runs in the browser, on its own.
function worker(version, files, server, base) {
  // An app in another folder of this site has files of its own.
  const START = `platelix${base} `, NAME = START + version, PAGE = `${base}/index.html`;
  const hash = async (body) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].map((b) => b.toString(16).padStart(2, "0")).join("");

  // The right file or none: while a server is being updated it can send some old ones.
  async function bring(cache, path) {
    const from = [() => caches.match(path), () => fetch(path, { cache: "no-cache" }), () => fetch(path, { cache: "reload" })];
    // Some servers send index.html for "/" only.
    if (path === PAGE) from.push(() => fetch(`${base}/`, { cache: "reload" }));
    for (const get of from) {
      const res = await get();
      if (!res?.ok) continue;
      const body = await res.arrayBuffer();
      if (await hash(body) !== files[path]) continue;
      const headers = new Headers(res.headers);
      // The body is no longer compressed.
      for (const h of ["content-encoding", "content-length"]) headers.delete(h);
      // Safari can reuse a response from memory even after another worker takes over.
      // Keep it in this version's cache alone, including when its name never changes.
      headers.set("cache-control", "no-store");
      return cache.put(path, new Response(body, { headers }));
    }
    throw new Error(`Platelix: the server does not send ${path} as it was built, so this version is not kept.`);
  }
  self.addEventListener("install", (e) => e.waitUntil((async () => {
    const cache = await caches.open(NAME);
    try { await Promise.all(Object.keys(files).map((path) => bring(cache, path))); } catch (error) {
      await caches.delete(NAME);
      throw error;
    }
  })()));
  self.addEventListener("activate", (e) => e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(START) && name !== NAME) await caches.delete(name);
  })()));
  let latest = "", changing = false;
  self.addEventListener("message", (e) => {
    if (e.data === "platelix-start") self.skipWaiting();
    if (e.data === "platelix-again") e.waitUntil(alone(e.source.id).then((yes) => {
      const next = self.registration.waiting;
      if (!yes || !next || (latest && latest !== e.source.id)) return;
      changing = true;
      next.postMessage("platelix-start");
    }));
  });
  // Is one page all there is? One that has just gone counts a moment longer.
  // Never change while another page, even a reload of this one, is still starting.
  async function alone(id) {
    for (let i = 0; i < 10; i++) {
      const pages = await self.clients.matchAll({ type: "window" });
      if (!pages.some((p) => p.id === id)) return false;
      if (pages.length === 1) return true;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return false;
  }

  // In the empty page between two versions. It starts the new one and loads the app when that is in
  // charge. Loading sooner can reach the old one as it ends, and then nothing answers.
  function change() {
    const load = () => location.reload();
    navigator.serviceWorker.addEventListener("controllerchange", load, { once: true });
    setTimeout(load, 5000);
    navigator.serviceWorker.getRegistration().then((r) => (r?.waiting ? r.waiting.postMessage("platelix-start") : load()));
  }
  let asked = false;
  async function answer(request, path, page) {
    // A page that is loaded again, with no other open, starts the version that waits. Nothing of
    // the old one may follow, so the page is asked for once more when the new one is in charge.
    // The page that goes still counts; when a new tab opens, the one that counts is staying.
    // Safari does not say which of the two it is. There the page itself asks, in offline.js.
    const next = self.registration.waiting, going = (request.isReloadNavigation ?? request.cache !== "default") ? 1 : 0;
    // A second reload during the handover must not start the old script with the new app.
    if (page && (changing || (next && !asked && (await self.clients.matchAll({ type: "window" })).length <= going))) {
      asked = true;
      return new Response(`<!doctype html><script>(${change})()</script>`, { headers: { "content-type": "text/html" } });
    }
    return (await (await caches.open(NAME)).match(path)) ?? fetch(request);
  }
  self.addEventListener("fetch", (e) => {
    const { method, url, mode } = e.request, { origin, pathname } = new URL(url);
    if (method !== "GET" || origin !== location.origin) return;
    const page = mode === "navigate", bare = pathname.replace(/\/$/, "");
    // A page that the build has made as HTML is itself, and not the front page.
    const file = [pathname, ...(page ? [`${bare}/index.html`, `${bare}.html`] : [])].find((p) => Object.hasOwn(files, p)), own = file !== undefined;
    if (!own && (!page || server.some((p) => pathname.startsWith(p)) || /\.[^/]+$/.test(pathname))) return;
    if (page) latest = e.resultingClientId;
    e.respondWith(answer(e.request, file ?? PAGE, page));
  });
}

/** For `/sw.js` while developing: takes off one that a build left on this address. */
export const remover = (base = "") => `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("platelix${base} ")) await caches.delete(name);
  await self.registration.unregister();
  for (const page of await self.clients.matchAll({ type: "window" })) page.navigate(page.url);
})()));
`;
