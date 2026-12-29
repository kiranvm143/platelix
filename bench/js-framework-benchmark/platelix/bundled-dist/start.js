import { mount } from "./platelix.js";

await mount(document.getElementById("main"), new URL("table.wasm", import.meta.url));
