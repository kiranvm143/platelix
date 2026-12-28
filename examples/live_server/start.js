import { mount } from "/platelix.js";
import { live } from "/platelix-live.js";
window.app = await mount(document.getElementById("app"), live());
