// Local preview server. Unknown paths under an example fall back to its page, so app links
// survive a reload. Usage: node scripts/serve.mjs [example] [port]
import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const types = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".css": "text/css", ".png": "image/png", ".wav": "audio/wav" };

export function serve(app, port = 0) {
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      let file = resolve(root, "." + path);
      if (!file.startsWith(root + sep) || !types[extname(file)]) {
        if (extname(path)) throw new Error("not found");
        file = resolve(root, "examples", app, "index.html");
      }
      const body = await readFile(file);
      res.writeHead(200, { "content-type": types[extname(file)], "cache-control": "no-store" }).end(body);
    } catch { res.writeHead(404).end("Not found"); }
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = process.argv[2] ?? "todo";
  const server = await serve(app, Number(process.argv[3] ?? 4173));
  console.log(`${app}: http://localhost:${server.address().port}/`);
}
