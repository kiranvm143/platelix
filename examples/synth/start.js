import { mount } from "/js/platelix.js";
import { sound } from "/js/platelix-sound.js";
window.app = await mount(document.getElementById("app"), "/dist/synth.wasm", { widgets: { ...sound } });
