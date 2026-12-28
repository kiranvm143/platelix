// What Cloudflare runs. STORE is a service binding: another Worker with the database.
import module from "./worker.wasm";
import { worker } from "./platelix-server.js";

export default worker(module, { services: ["STORE"] });
