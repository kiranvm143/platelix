// What Cloudflare runs. `wrangler dev` tries it here, and `wrangler deploy` puts it online.
import module from "./worker.wasm";
import { worker } from "./platelix-server.js";

export default worker(module, { settings: ["SHOP", "RATES", "RATES_KEY"] });
