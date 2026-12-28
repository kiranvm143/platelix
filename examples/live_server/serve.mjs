// The web server of the guest book: `node examples/live_server/serve.mjs`, after scripts/build.sh.
import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { forNode, live } from "../../js/platelix-server.js";

const at = (path) => fileURLToPath(new URL("../../" + path, import.meta.url));
const files = { "/platelix.js": "js/platelix.js", "/platelix-live.js": "js/platelix-live.js", "/start.js": "examples/live_server/start.js" };
const policy = "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export function serve(options = {}) {
  // Stands in for a database.
  const book = [{ id: 1, name: "Asha", text: "Good tea" }];
  const guests = live(new WebAssembly.Module(readFileSync(at("dist/live_server.wasm"))), {
    data: () => JSON.stringify(book),
    // A real site would read a signed cookie here.
    who: (request) => /(?:^|; )name=(\w{1,20})/.exec(request.headers.get("cookie") ?? "")?.[1] ?? "Guest",
    answer({ method, url, body }, { who }) {
      if (method !== "POST" || url !== "/api/entries") return { status: 404 };
      const text = JSON.parse(body).trim();
      // Checked here again: what a browser sends need not come from the form.
      if (!text || text.length > 200) return { status: 422, body: "Write between 1 and 200 letters." };
      const entry = { id: book.length + 1, name: who, text };
      book.push(entry);
      guests.tell("entry", JSON.stringify(entry));
      return { status: 200 };
    },
    ...options,
  });
  const handle = async (request) => {
    const answer = await guests.handle(request);
    if (answer) return answer;
    const { pathname } = new URL(request.url);
    if (Object.hasOwn(files, pathname)) return new Response(readFileSync(at(files[pathname])), { headers: { "content-type": "text/javascript" } });
    if (pathname !== "/") return new Response("Not found", { status: 404 });
    const { html, head } = await guests.page(request);
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">${head}<div id="app">${html}</div><script type="module" src="/start.js"></script></html>`, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": policy, "x-content-type-options": "nosniff", "cache-control": "no-store" } });
  };
  return { guests, server: http.createServer(forNode(handle)), book };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { server } = serve();
  server.listen(Number(process.argv[2] ?? 4173), "127.0.0.1", () => console.log(`http://localhost:${server.address().port}/`));
}
