// Drawing, WebGL and sound in real Chromium under a strict content policy: real pixels, and what
// really reaches the loudspeaker. Run after scripts/build.sh.
import http from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const until = async (f, why) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail(why); };

// The names and numbers that the native tests have checked against pkg/platelix/draw.blood and the
// others. Commands written here go to the browser's half, so all of them are compared.
const page_blood = readFileSync(at("pkg/platelix/draw_page.blood"), "utf8");
const table = (name) => new RegExp(`const ${name}: str = "([^"]+)"`).exec(page_blood)[1].split(" ").map((w) => w.split(":"));
const f = new Float32Array(1), u = new Uint32Array(f.buffer);
const bits = (n) => String.fromCharCode(n & 127, (n >>> 7) & 127, (n >>> 14) & 127, (n >>> 21) & 127, n >>> 28);
const num = (n) => { f[0] = n; return bits(u[0]); };
const pack = (words, all) => all.map(([name, ...given]) => {
  const i = words.findIndex(([w]) => w === name);
  assert.ok(i >= 0, name);
  let out = String.fromCharCode(i + 1);
  for (const kind of words[i][1]) {
    const x = given.shift();
    if (kind === "n") out += num(x);
    if (kind === "i") out += bits(x);
    if (kind === "s") out += bits(x.length) + x;
    if (kind === "l") out += bits(x.length) + x.map(num).join("");
    if (kind === "d") { out += bits(x.length); for (let k = 0; k < x.length; k += 4) out += bits((x[k] | ((x[k + 1] ?? 0) << 8) | ((x[k + 2] ?? 0) << 16) | ((x[k + 3] ?? 0) << 24)) >>> 0); }
    if (kind === "t") out += bits(x.length) + x.map(([where, color]) => num(where) + bits(color.length) + color).join("");
    if (kind === "p") { const within = pack(words, x); out += bits(within.length) + within; }
  }
  assert.equal(given.length, 0, name);
  return out;
}).join("");
const draw = (...all) => pack(table("DRAW_WORDS"), all), gpu = (...all) => pack(table("SCENE_WORDS"), all), play = (...all) => pack(table("SOUND_WORDS"), all);

// A page that hands commands to the widgets, as Platelix would.
const LAB = `import { drawing } from "/js/platelix-draw.js"; import { sound } from "/js/platelix-sound.js";
window.told = [];
window.board = (kind, w, h, set = {}) => {
  const out = {};
  if (kind === "scene") { const s = document.createElement("span"); s.hidden = true; document.body.append(s); out.parts = drawing["scene-parts"](s); }
  const c = document.createElement("canvas"); c.dataset.size = w + " " + h; Object.assign(c.dataset, set);
  for (const t of ["point", "still", "trouble"]) c.addEventListener(t, () => told.push([t, c.value]));
  document.body.append(c);
  out.el = c; out.it = drawing[kind](c);
  return out;
};
window.at = (c, x, y) => { const s = c.getBoundingClientRect(), k = c.width / s.width; return [...c.getContext("2d").getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data]; };
window.pixel = (c, x, y) => { const g = c.getContext("webgl2"), d = new Uint8Array(4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1, g.RGBA, g.UNSIGNED_BYTE, d); return [...d]; };
window.sound = sound; window.ready = true;`;
// What reaches the loudspeaker, on both sides.
const EARS = `const plain = AudioNode.prototype.connect; window.ears = [];
AudioNode.prototype.connect = function (to, ...more) {
  if (to instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
    const split = this.context.createChannelSplitter(2), [l, r] = [0, 1].map(() => { const a = this.context.createAnalyser(); a.fftSize = 2048; return a; });
    plain.call(this, split); plain.call(split, l, 0); plain.call(split, r, 1);
    window.ears = [l, r]; window.audio = this.context;
  }
  return plain.call(this, to, ...more);
};
window.loud = () => ears.map((a) => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); });
window.pitch = () => { const a = ears[0], d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let n = 0; for (let i = 1; i < d.length; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n * a.context.sampleRate / a.fftSize; };`;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", wasm: "application/wasm", css: "text/css", png: "image/png", wav: "audio/wav" };
let slow = null, hums = "";
const asked = [];
const server = http.createServer(async (q, r) => {
  const path = new URL(q.url, "http://x").pathname, policy = { "content-security-policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'" };
  // Playwright inserts this empty rule to sync animations before a WebKit screenshot.
  if (path === "/" && chromium.name() === "webkit") {
    const hash = createHash("sha256").update("body {}").digest("base64");
    policy["content-security-policy"] += `; style-src 'self' 'sha256-${hash}'`;
  }
  asked.push(path);
  const send = (type, body) => r.writeHead(200, { "content-type": type, ...policy }).end(body);
  if (path === "/lab.js") return send(TYPES.js, LAB);
  if (path === "/lab") return send(TYPES.html, `<!doctype html><html lang=en><title>Lab</title><body><script type=module src=/lab.js></script>`);
  if (path === "/hums") return send("text/plain; charset=utf-8", hums);
  if (path === "/untouched.js") return send(TYPES.js, `${LAB}
    const n = document.createElement("span"); document.body.append(n); n.addEventListener("sounded", () => { window.done = n.value; });
    window.s = sound.sounds(n); window.kept = await (await fetch("/hums")).text(); s.update(kept);
    setTimeout(() => { window.early = [navigator.userActivation.hasBeenActive, typeof window.audio, window.done]; }, 300);`);
  if (path === "/untouched") return send(TYPES.html, `<!doctype html><html lang=en><title>Lab</title><body><script type=module src=/untouched.js></script>`);
  if (path === "/slow.png") { slow = () => send(TYPES.png, readFileSync(at("examples/draw/public/stars.png"))); return; }
  try {
    const file = path === "/" ? "examples/draw/index.html" : path.slice(1);
    if (file.includes("..")) throw 0;
    send(TYPES[file.split(".").pop()], readFileSync(at(file)));
  } catch { r.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const errors = [], blocked = [];
  const open = async (path, options = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 900 }, deviceScaleFactor: 2, ...options })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (/content security policy/i.test(m.text())) blocked.push(m.text()); else if (m.type() === "error" && !/favicon/.test(m.location().url) && (browser.browserType().name() === "chromium" || !/^Failed to load resource/.test(m.text()))) errors.push(m.text()); });
    await page.addInitScript(EARS);
    await page.goto(base + path);
    return page;
  };
  // Only Chromium writes a line of its own for a file that is not there.
  const chromiumOnly = browser.browserType().name() === "chromium";
  const said = (what) => { const i = errors.findIndex((e) => what.test(e)); assert.ok(i >= 0, `${what} in ${JSON.stringify(errors)}`); errors.splice(i, 1); };

  // --- two dimensions, by pixel ---
  let page = await open("/lab");
  await page.waitForFunction(() => window.ready);
  const RED = [255, 0, 0, 255], BLUE = [0, 0, 255, 255], NONE = [0, 0, 0, 0];
  const width = await page.evaluate(() => { window.a = board("canvas", 100, 50); return document.body.clientWidth; });
  const k = width / 100; // how large a unit of the drawing is on the page
  const show = async (...all) => page.evaluate((text) => a.it.update(text), draw(...all));
  const looks = async (what, all) => { for (const [x, y, want] of all) assert.deepEqual((await page.evaluate(([x, y]) => at(a.el, x, y), [x * k, y * k])).map((n) => Math.round(n / 4)), want.map((n) => Math.round(n / 4)), `${what} at ${x}, ${y}`); };
  assert.equal(await page.evaluate(() => a.el.getBoundingClientRect().height / a.el.getBoundingClientRect().width), 0.5);
  assert.equal(await page.evaluate(() => a.el.width), width * 2, "a pixel for each of the screen's");
  await show(["fill_style", "#f00"], ["fill_rect", 0, 0, 50, 50], ["clear_rect", 10, 10, 10, 10], ["fill_style", "#00f"], ["fill_rects", [60, 0, 10, 10, 80, 0, 10, 10]]);
  await looks("rectangles", [[5, 5, RED], [15, 15, NONE], [65, 5, BLUE], [75, 5, NONE], [85, 5, BLUE]]);
  await show(["fill_style", "#f00"], ["begin_path"], ["move_to", 0, 0], ["line_to", 40, 0], ["line_to", 40, 40], ["close_path"], ["fill"],
    ["fill_style", "#00f"], ["begin_path"], ["arc", 70, 25, 20, 0, 3.14159], ["fill"], ["begin_path"], ["arc", 20, 40, 5, 0, -3.14159], ["fill"]);
  await looks("paths and arcs, both ways round", [[35, 5, RED], [5, 35, NONE], [70, 35, BLUE], [70, 15, NONE], [20, 37, BLUE], [20, 43, NONE]]);
  await show(["begin_path"], ["ellipse", 50, 25, 40, 5, 1.5708, 0, 6.3], ["fill_style", "#f00"], ["fill"], ["begin_path"], ["round_rect", 0, 0, 20, 20, 10], ["fill"],
    ["begin_path"], ["rect", 80, 0, 20, 20], ["stroke_style", "#00f"], ["line_width", 4], ["line_cap", "round"], ["line_join", "bevel"], ["line_dash", []], ["stroke"]);
  await looks("ellipse, round corners and lines", [[50, 5, RED], [60, 25, NONE], [1, 1, NONE], [10, 10, RED], [80, 10, BLUE], [90, 10, NONE]]);
  await show(["begin_path"], ["move_to", 0, 0], ["quadratic_curve_to", 50, 100, 100, 0], ["fill_style", "#f00"], ["fill"], ["begin_path"], ["move_to", 0, 50], ["bezier_curve_to", 0, 20, 30, 20, 30, 50], ["fill_style", "#00f"], ["fill"], ["stroke_rect", 90, 40, 5, 5]);
  await looks("curves", [[50, 40, RED], [15, 40, BLUE], [70, 49, NONE], [90, 42, [0, 0, 0, 255]]]);
  await show(["save"], ["begin_path"], ["rect", 0, 0, 10, 10], ["clip"], ["translate", 5, 5], ["scale", 2, 2], ["fill_style", "#f00"], ["fill_rect", 0, 0, 50, 50], ["restore"],
    ["fill_rect", 90, 40, 10, 10], ["rotate", 1.5708], ["fill_style", "#00f"], ["fill_rect", 20, -60, 5, 10], ["reset_transform"], ["transform", 1, 0, 0, 1, 30, 0], ["fill_rect", 0, 0, 5, 5]);
  await looks("clipping, moving, turning, and back again", [[7, 7, RED], [12, 12, NONE], [2, 2, NONE], [95, 45, [0, 0, 0, 255]], [55, 22, BLUE], [32, 2, BLUE]]);
  // The first stop is pure red only at the centre. Put it at the centre of the pixel we read.
  const centre = (x) => (Math.floor(x * k * 2) + 0.5) / (k * 2);
  await show(["fill_linear", 0, 0, 100, 0, [[0, "#f00"], [1, "#00f"]]], ["fill_rect", 0, 0, 100, 20], ["fill_radial", centre(50), centre(40), 10, [[0, "#f00"], [1, "#00f"]]], ["fill_rect", 0, 30, 100, 20],
    ["alpha", 0.5], ["fill_style", "#0f0"], ["fill_rect", 0, 22, 10, 6], ["alpha", 1], ["blend", "destination-out"], ["fill_rect", 90, 0, 10, 20]);
  await looks("colours that run, see-through and blended", [[50, 5, [127, 0, 127, 255]], [50, 40, RED], [55, 40, [127, 0, 127, 255]], [70, 40, BLUE], [5, 25, [0, 255, 0, 128]], [95, 5, NONE]]);
  await show(["shadow", "#f00", 0, 10, 0], ["fill_rect", 0, 0, 10, 10], ["shadow", "", 0, 0, 0], ["fill_rect", 0, 20, 10, 10]);
  await looks("a shadow, as far away as it was told", [[15, 5, RED], [15, 25, NONE]]);
  const ink = () => page.evaluate(() => { const d = a.el.getContext("2d").getImageData(0, 0, a.el.width, a.el.height).data; let n = 0, left = 1e9; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) { n++; left = Math.min(left, (i >> 2) % a.el.width); } return [n, left / a.el.width]; });
  await show(["font", "20px sans-serif"], ["text_baseline", "top"], ["text_align", "end"], ["fill_text", "नमस्कार 😀", 100, 0]);
  const [inked, left] = await ink();
  assert.ok(inked > 200 && left > 0.05, "a text that ends at the right edge");
  await show(["font", "20px sans-serif"], ["stroke_text", "M", 10, 30]);
  assert.ok((await ink())[0] > 50);
  await show(["pixels", 0, 0, 20, 10, 2, 1, [255, 0, 0, 255, 0, 0, 255, 255]], ["layer", "l", 10, 10, [["fill_style", "#00f"], ["fill_rect", 0, 0, 5, 10]]], ["use_layer", "l", 50, 0, 10, 10], ["use_layer", "l", 70, 0, 20, 20]);
  await looks("pixels and a layer used twice", [[3, 5, RED], [17, 5, BLUE], [52, 5, BLUE], [57, 5, NONE], [72, 15, BLUE], [85, 15, NONE]]);
  await show(["size", 200, 200], ["fill_rect", 0, 0, 200, 200]);
  await looks("other units, in the middle", [[50, 25, [0, 0, 0, 255]], [10, 25, NONE], [90, 25, NONE]]);

  // An image that comes late is drawn when it is there, once asked for however often it is drawn.
  const late = [["draw_image", "/slow.png", 0, 0, 64, 32], ["draw_image_part", "/slow.png", 16, 0, 16, 16, 68, 0, 32, 32]];
  await show(...late);
  await show(...late, ["fill_rect", 0, 40, 5, 5]);
  await looks("before the image", [[16, 16, NONE]]);
  await until(() => slow, "the image is asked for");
  slow();
  await until(() => page.evaluate(([x, y]) => at(a.el, x, y)[3] === 255, [16 * k, 16 * k]), "the image shows when it has loaded");
  await looks("both figures", [[16, 16, [255, 200, 40, 255]], [84, 16, [255, 90, 110, 255]], [2, 42, [0, 0, 0, 255]]]);
  assert.equal(asked.filter((p) => p === "/slow.png").length, 1);
  await show(["draw_image", "/none.png", 0, 0, 1, 1]);
  await until(() => page.evaluate(() => told.some(([t, v]) => t === "trouble" && v.includes("/none.png"))), "a missing image is told");
  if (chromiumOnly) said(/404/); said(/the image \/none\.png did not load/);

  // Its size follows the page, and the picture with it.
  await show(["fill_rect", 0, 0, 50, 50]);
  await page.setViewportSize({ width: 400, height: 900 });
  await until(() => page.evaluate(() => a.el.width === document.body.clientWidth * 2), "as sharp as before when the page is narrower");
  assert.deepEqual(await page.evaluate(() => [at(a.el, a.el.clientWidth * 0.25, 5)[3], at(a.el, a.el.clientWidth * 0.75, 5)[3]]), [255, 0]);
  await page.setViewportSize({ width: 640, height: 900 });

  // The pointer.
  await page.evaluate((text) => { a.it.destroy(); a.el.remove(); told.length = 0; window.b = board("canvas", 10, 10, { point: "" }); b.it.update(text); b.el.style.width = "200px"; }, draw(["fill_rect", 0, 0, 1, 1]));
  await page.waitForTimeout(100);
  const spot = await b(page);
  await page.mouse.move(spot.x + 100, spot.y + 50);
  await page.mouse.down();
  await page.mouse.move(spot.x + 150, spot.y + 50);
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => told.filter(([t]) => t === "point").map(([, v]) => v)), ["move 5.00 2.50 0", "down 5.00 2.50 1", "move 7.50 2.50 1", "up 7.50 2.50 0"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await until(() => page.evaluate(() => told.some(([t, v]) => t === "still" && v === "true")), "a wish for less motion is heard");
  await page.evaluate(() => { b.it.destroy(); b.el.remove(); told.length = 0; });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(50);
  assert.deepEqual(await page.evaluate(() => told), [], "nothing is heard from one that is gone");
  console.log("ok: every drawing command by its pixels, images, sizes and the pointer");

  // --- the graphics processor ---
  // A machine without one, such as those that test in Firefox, has done all it can.
  if (browser.browserType().name() === "firefox") { console.log("left out: Firefox without a window has no WebGL 2 on the machine that tests it"); process.exit(0); }
  await page.evaluate(() => { window.c = board("scene", 100, 100); });
  const scene = (parts, frame, ...spots) => page.evaluate(([p, f, spots]) => { if (p) c.parts.update(p); c.it.update(f); return spots.map(([x, y]) => pixel(c.el, x, y)); }, [parts, frame, spots]);
  const FLAT = "uniform vec4 color; out vec4 o; void main() { o = color; }";
  const PLACE = "in vec2 at; in float across; void main() { gl_Position = vec4(at.x + across, at.y, 0, 1); }";
  const base2 = [["program", "flat", PLACE, FLAT], ["buffer", "corner", [-1, -1, 0, -1, -1, 1]], ["buffer", "places", [0, 1]], ["indices", "all", [0, 1, 2]]];
  const use = (color) => [["use_program", "flat"], ["uniform", "color", color], ["attribute", "at", "corner", 2, 2, 0, 0], ["attribute", "across", "places", 1, 1, 0, 1]];
  assert.deepEqual(await scene(gpu(...base2), gpu(["clear", 0, 0, 1, 1], ...use([1, 0, 0, 1]), ["draw", "triangles", 0, 3, 1]), [0.1, 0.1], [0.6, 0.1], [0.45, 0.9]), [RED, BLUE, BLUE]);
  assert.deepEqual(await scene(null, gpu(["clear", 0, 0, 1, 1], ...use([1, 0, 0, 1]), ["draw", "triangles", 0, 3, 2]), [0.1, 0.1], [0.6, 0.1]), [RED, RED], "one for each place");
  const mixed = await scene(null, gpu(["clear", 0, 0, 1, 1], ...use([1, 0, 0, 0.5]), ["blend", "alpha"], ["draw_indices", "triangles", "all", 1]), [0.1, 0.1], [0.6, 0.1]);
  // Half of 255 is 127 on some graphics drivers and 128 on others.
  assert.ok([128, 0, 127, 255].every((n, i) => Math.abs(mixed[0][i] - n) <= 1), `blended, by index: ${mixed[0]}`);
  assert.deepEqual(mixed[1], BLUE, "blended, by index");
  assert.deepEqual(await scene(null, gpu(["clear", 0, 0, 1, 1], ...use([1, 0, 0, 1]), ["draw", "triangles", 0, 3, 1]), [0.1, 0.1]), [RED], "blending ends with the frame");
  const TINT = "uniform sampler2D from; uniform vec2 u_size; uniform float list[3]; uniform int plus; uniform mat4 m; out vec4 o; void main() { o = texture(from, uv); o.g = list[2]; if (plus == 2) o.b = u_size.x > 1.0 ? (m * vec4(1, 0, 0, 0)).y : 0.0; }";
  const pictures = gpu(["screen_program", "tint", TINT], ["texture", "two", 2, 1, "", [255, 0, 0, 255, 0, 0, 0, 255]], ["target", "small", 4, 4, "smooth"], ["screen_program", "copy", "uniform sampler2D from; out vec4 o; void main() { o = texture(from, uv); }"],
    ["volume", "deep", 1, 1, 2, "", [0, 255]], ["screen_program", "cut", "uniform sampler3D from; out vec4 o; void main() { o = vec4(texture(from, vec3(0.5, 0.5, uv.x)).r, 0, 0, 1); }"], ["picture", "stars", "/examples/draw/public/stars.png", ""]);
  const tint = [["use_program", "tint"], ["sampler", "from", "two"], ["uniform_array", "list", 1, [0, 0, 1]], ["uniform_int", "plus", 2], ["uniform_matrix", "m", [0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], ["draw_screen"]];
  assert.deepEqual(await scene(pictures, gpu(...tint), [0.2, 0.5], [0.8, 0.5]), [[255, 255, 255, 255], [0, 255, 255, 255]], "a texture and every kind of input");
  assert.deepEqual(await scene(null, gpu(["draw_to", "small"], ...tint, ["draw_to", ""], ["clear", 0, 0, 0, 1], ["viewport", 0.5, 0, 0.5, 1], ["use_program", "copy"], ["sampler", "from", "small"], ["draw_screen"]), [0.2, 0.5], [0.55, 0.5], [0.95, 0.5]),
    [[0, 0, 0, 255], [255, 255, 255, 255], [0, 255, 255, 255]], "drawn to a texture, and from it to half of the canvas");
  assert.deepEqual(await scene(null, gpu(["use_program", "cut"], ["sampler", "from", "deep"], ["draw_screen"]), [0.2, 0.5], [0.8, 0.5]), [[0, 0, 0, 255], RED], "a texture with depth");
  const stars = gpu(["clear", 0, 0, 0, 1], ["use_program", "copy"], ["sampler", "from", "stars"], ["draw_screen"]);
  await until(async () => (await scene(null, stars, [0.25, 0.5]))[0][0] === 255, "an image as a texture");
  assert.deepEqual(await scene(gpu(...base2, ["program", "far", "uniform float z; in vec2 at; void main() { gl_Position = vec4(at, z, 1); }", FLAT]), gpu(["clear", 0, 0, 0, 1], ["depth", 1], ["use_program", "far"], ["attribute", "at", "corner", 2, 2, 0, 0],
    ["uniform", "color", [1, 0, 0, 1]], ["uniform", "z", [-0.5]], ["draw", "triangles", 0, 3, 1], ["uniform", "color", [0, 0, 1, 1]], ["uniform", "z", [0.5]], ["draw", "triangles", 0, 3, 1]), [0.1, 0.1]), [RED], "the nearer one is in front");

  // The browser may take the graphics away. The scene asks for them back.
  const simple = gpu(["clear", 0, 0, 1, 1], ...use([1, 0, 0, 1]), ["draw", "triangles", 0, 3, 1]);
  await scene(gpu(...base2), simple);
  await page.evaluate(() => { window.lose = c.el.getContext("webgl2").getExtension("WEBGL_lose_context"); lose.loseContext(); });
  await scene(null, simple);
  await until(() => page.evaluate((t) => { c.it.update(t); return pixel(c.el, 0.1, 0.1)[0] === 255 && pixel(c.el, 0.6, 0.1)[2] === 255; }, simple), "everything is made again");
  assert.deepEqual(errors, []);

  // Mistakes are said, with the line, once, and the page goes on.
  await page.evaluate(() => { told.length = 0; });
  const wrong = gpu(...base2, ["program", "bad", PLACE, "out vec4 o;\nvoid main() { o = colour; }"]);
  await scene(wrong, simple);
  await scene(null, gpu(...use([1, 0, 0, 1]), ["use_program", "bad"], ["draw_screen"], ["use_program", "none"]));
  await until(() => page.evaluate(() => told.length >= 3), "three mistakes are told");
  const mistakes = await page.evaluate(() => told.map(([t, v]) => `${t}: ${v}`));
  assert.match(mistakes[0], /trouble: the fragment shader of bad has a mistake\.\n.*0:2.*colour/s);
  assert.deepEqual(mistakes.slice(1), ["trouble: the scene has no program called bad", "trouble: the scene has no program called none"]);
  said(/fragment shader of bad/); said(/no program called bad/); said(/no program called none/);
  await page.evaluate(() => { c.it.destroy(); c.el.remove(); });
  const none = await page.evaluate((t) => {
    const plain = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (k, ...m) { return k === "webgl2" ? null : plain.call(this, k, ...m); };
    told.length = 0;
    const d = board("scene", 10, 10); d.parts.update(t); d.it.update(t); d.it.destroy();
    HTMLCanvasElement.prototype.getContext = plain;
    return new Promise((ok) => setTimeout(() => ok(d.el.isConnected), 20));
  }, simple);
  assert.equal(none, true);
  said(/no WebGL 2/);
  // Browsers keep only 16 of these, so those that are gone must let go. Safari counts them even so, says
  // so, and takes the graphics from the oldest: one that is still on the page must get them back.
  await page.evaluate((t) => {
    window.e = board("scene", 10, 10);
    e.el.addEventListener("webglcontextrestored", () => { window.back = pixel(e.el, 0.1, 0.1); });
    e.parts.update(t); e.it.update(t);
    for (let i = 0; i < 40; i++) { const d = board("scene", 10, 10); d.parts.update(""); d.it.update(""); d.it.destroy(); d.el.remove(); }
  }, gpu(["clear", 0, 0, 1, 1]));
  await page.waitForTimeout(500);
  const kept = await page.evaluate(() => [e.el.getContext("webgl2").isContextLost(), window.back ?? null]);
  assert.equal(kept[0], false, "a scene on the page keeps its graphics when many others have gone");
  if (kept[1]) assert.deepEqual(kept[1], BLUE, "and is drawn again");
  await page.evaluate(() => { e.it.destroy(); e.el.remove(); });
  if (!chromiumOnly) for (let i = errors.length; i--;) if (/too many active WebGL contexts/i.test(errors[i])) errors.splice(i, 1);
  assert.deepEqual(errors, []);
  console.log("ok: every scene command by its pixels, lost graphics come back, and mistakes are named");

  // --- sound, on a page that nobody has touched yet ---
  // Asking the page anything counts as a touch here, so it has to write down by itself what happened.
  hums = play(["play", 1, "", "sine", "", 440, 440, 300, 0.5, 1, 0, 0, 0], ["play", 2, "hum", "sine", "", 440, 440, 300, 0.5, 1, 0, 1, 0]);
  page = await open("/untouched");
  await page.waitForTimeout(1000);
  assert.deepEqual(await page.evaluate(() => early), [false, "undefined", "2"], "no sound before the person has done something");
  let id = 2, level = 1;
  // Each is told together with all before it, as when the app has not answered yet.
  const hear = (name, ...more) => page.evaluate(([first, t]) => { kept += t; s.update(first + kept); }, [play(["volume", level]), play([name, ++id, ...more])]);
  const loud = () => page.evaluate(() => loud());
  const tone = (name, repeat, more = {}) => { const n = { from: 440, to: 440, ms: 300, volume: 0.5, rate: 1, pan: 0, after: 0, kind: "sine", source: "", ...more }; return hear("play", name, n.kind, n.source, n.from, n.to, n.ms, n.volume, n.rate, n.pan, repeat, n.after); };
  await page.mouse.click(5, 5);
  await until(async () => (await loud())[0] > 0.2, "what repeats begins with the first press");
  await page.waitForTimeout(150);
  assert.ok(Math.abs(await page.evaluate(() => pitch()) - 440) < 40, "the right pitch");
  await hear("change", "hum", 0.1, 2, 20);
  await until(async () => { const [l] = await loud(); return l > 0.02 && l < 0.12; }, "quieter");
  await page.waitForTimeout(150);
  assert.ok(Math.abs(await page.evaluate(() => pitch()) - 880) < 60, "and an octave higher");
  await hear("stop", "hum", 20);
  const silent = () => until(async () => Math.max(...await loud()) < 0.001, "silence");
  await silent();
  await tone("", 0, { pan: -1 });
  await until(async () => { const [l, r] = await loud(); return l > 0.2 && r < 0.01; }, "on the left");
  await silent();
  await hear("make", "half", 48000, Array.from({ length: 24000 }, () => 0.5));
  await tone("", 0, { kind: "samples", source: "half", volume: 1 });
  await until(async () => (await loud())[0] > 0.3, "a sound made from numbers");
  await silent();
  await tone("bell", 0, { kind: "file", source: "/examples/draw/public/bell.wav", volume: 1 });
  await until(async () => (await loud())[0] > 0.05, "a file");
  await silent();
  await tone("", 0, { kind: "noise", volume: 1 });
  await until(async () => (await loud())[0] > 0.2, "noise");
  await silent();
  await tone("", 1);
  await until(async () => (await loud())[0] > 0.2, "before muting");
  level = 0;
  await hear("load", "/examples/draw/public/bell.wav");
  await silent();
  assert.equal(asked.filter((p) => p.endsWith("bell.wav")).length, 1, "a file is loaded once");
  const missing = page.waitForResponse(base + "/none.wav");
  await hear("load", "/none.wav");
  assert.equal((await missing).status(), 404);
  await until(() => errors.length === (chromiumOnly ? 2 : 1), "a missing file is told");
  said(/the sound \/none\.wav did not load: the server said 404/);
  if (chromiumOnly) said(/404/);
  assert.equal(await page.evaluate(() => { s.destroy(); return new Promise((ok) => setTimeout(() => ok(audio.state), 50)); }), "closed");
  console.log("ok: tones, noise, files and made sounds at the loudspeaker, none before the first press");

  // --- the example ---
  page = await open("/");
  await page.getByRole("img", { name: /Stars fall/ }).waitFor();
  assert.equal(await page.getByRole("img").count(), 3);
  const game = page.getByRole("img", { name: /Stars fall/ }), cube = page.getByRole("img", { name: /cube/ });
  const still = await cube.screenshot();
  await page.waitForTimeout(150);
  assert.ok(still.equals(await cube.screenshot()), "nothing moves before the game");
  await page.getByRole("button", { name: "Play" }).click();
  await until(async () => !still.equals(await cube.screenshot()), "the cube turns");
  await game.scrollIntoViewIfNeeded();
  await until(async () => Number(/missed (\d+)/.exec(await page.getByRole("status").textContent())[1]) > 0 || Number(/Caught (\d+)/.exec(await page.getByRole("status").textContent())[1]) > 0, "a star arrives");
  await until(async () => Math.max(...await page.evaluate(() => loud())) > 0.02, "and is heard");
  // Sweep until one is caught, at places that never repeat, so that no rhythm of the stars can always miss.
  const g = await game.boundingBox();
  await page.mouse.move(g.x + 20, g.y + 20);
  await page.mouse.down();
  for (let i = 0; i < 300 && !/Caught [1-9]/.test(await page.getByRole("status").textContent()); i++) { await page.mouse.move(g.x + 5 + (i * 0.618034 % 1) * (g.width - 10), g.y + g.height - 5, { steps: 3 }); await page.waitForTimeout(120); }
  await page.mouse.up();
  assert.match(await page.getByRole("status").textContent(), /Caught [1-9]/);
  await page.getByRole("button", { name: "Pause" }).click();
  const calm = await cube.screenshot();
  await page.waitForTimeout(150);
  assert.ok(calm.equals(await cube.screenshot()), "and stops");
  const quiet = await open("/", { reducedMotion: "reduce" });
  const stands = quiet.getByRole("img", { name: /cube/ });
  await stands.waitFor();
  await quiet.waitForTimeout(200);
  const before = await stands.screenshot();
  await quiet.getByRole("button", { name: "Play" }).click();
  await quiet.waitForTimeout(300);
  assert.ok(before.equals(await stands.screenshot()), "the cube stands still for those who ask for less motion");
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  console.log("ok: the game, the chart and the cube, under a strict content policy");
} finally { await browser.close(); server.close(); }

async function b(page) { return page.evaluate(() => { const { x, y } = window.b.el.getBoundingClientRect(); return { x, y }; }); }
