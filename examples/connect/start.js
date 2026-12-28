import { mount } from "/js/platelix.js";
import { bars, spark } from "./widgets.js";
window.app = await mount(document.getElementById("app"), "/dist/connect.wasm", { widgets: { bars, spark } });
