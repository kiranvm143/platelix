import { mount } from "/js/platelix.js";
import { drawing } from "/js/platelix-draw.js";
import { sound } from "/js/platelix-sound.js";
window.app = await mount(document.getElementById("app"), "/dist/draw.wasm", { widgets: { ...drawing, ...sound } });
