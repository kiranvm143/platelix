import { mount } from "/platelix.js";
window.app = await mount(document.getElementById("app"), "/app.wasm");
