// Draws what `v.canvas` and `v.scene` say. Give it to `mount`:
//   import { drawing } from "./platelix-draw.js";
//   await mount(root, "/app.wasm", { widgets: { ...drawing } });
// The commands are written in pkg/platelix/draw.blood and scene.blood; change their numbers together.

// See the same lines in platelix.js.
const BASE = "";
const under = (url) => (BASE && /^\/(?![/\\])/.test(url) ? BASE + url : url);
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
// The format is described in pkg/platelix/pack.blood.
function reader(text) {
  let at = 0;
  const bits = () => {
    const c = (i) => text.charCodeAt(at + i);
    const n = (c(0) | (c(1) << 7) | (c(2) << 14) | (c(3) << 21) | (c(4) << 28)) >>> 0;
    at += 5;
    return n;
  };
  const num = () => { u32[0] = bits(); return f32[0]; };
  const list = () => { const all = new Float32Array(bits()); for (let i = 0; i < all.length; i++) all[i] = num(); return all; };
  return {
    more: () => at < text.length,
    op: () => text.charCodeAt(at++),
    from: () => at,
    since: (from) => text.slice(from, at),
    num, list,
    nums: (n) => Array.from({ length: n }, num),
    str() { const n = bits(); at += n; return text.slice(at - n, at); },
    stops: () => Array.from({ length: bits() }, () => [num()]),
    data() {
      const n = bits(), words = new Uint32Array(Math.ceil(n / 4));
      for (let i = 0; i < words.length; i++) words[i] = bits();
      return new Uint8Array(words.buffer, 0, n);
    },
    each(f) { for (let n = bits(); n; n--) f(); },
  };
}

// The size a canvas has when no style sheet gives it one. A layer, so that any rule goes before it.
let styled;
function style() {
  if (styled) return;
  styled = new CSSStyleSheet();
  styled.replaceSync("@layer platelix-draw { canvas[data-size] { display: block; width: 100%; height: auto } }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, styled];
}

const still = matchMedia("(prefers-reduced-motion: reduce)");

/** What a canvas has whatever draws in it: its size on the page, frames, the pointer and trouble. */
function board(el, redraw) {
  style();
  const [width, height] = el.dataset.size.split(" ").map(Number);
  el.style.aspectRatio = `${width} / ${height}`;
  let gone = false, drawn = false;
  // The app hears it as an event whose value is the text.
  const tell = (type, value) => { if (!gone) { el.value = value; el.dispatchEvent(new Event(type)); } };
  const said = new Set();
  const it = {
    width, height, scale: 1, left: 0, top: 0,
    trouble(what) {
      if (gone || said.has(what)) return;
      said.add(what);
      console.error("Platelix: " + what);
      // Never in the middle of a drawing.
      queueMicrotask(() => tell("trouble", what));
    },
    // Fit `w` by `h` units into the canvas, in the middle, as large as they go.
    fit(w, h) {
      it.scale = Math.min(el.width / w, el.height / h);
      it.left = (el.width - w * it.scale) / 2;
      it.top = (el.height - h * it.scale) / 2;
    },
    draw() { drawn = true; if (el.width && el.height) redraw(); },
    destroy() {
      gone = true;
      sizes.disconnect();
      still.removeEventListener("change", calm);
    },
  };

  const measure = (w, h) => {
    // Within what every browser can hold.
    const by = Math.min(1, 8192 / Math.max(w, h, 1)), to = [Math.round(w * by), Math.round(h * by)];
    if (el.width === to[0] && el.height === to[1]) return;
    [el.width, el.height] = to;
    if (drawn) it.draw();
  };
  const sizes = new ResizeObserver(([e]) => {
    const exact = e.devicePixelContentBoxSize?.[0], w = e.contentRect.width * devicePixelRatio, h = e.contentRect.height * devicePixelRatio;
    // Exact where the browser knows. One that only pretends to be another device does not.
    if (exact && Math.abs(exact.inlineSize - w) < 2 && Math.abs(exact.blockSize - h) < 2) measure(exact.inlineSize, exact.blockSize); else measure(w, h);
  });
  try { sizes.observe(el, { box: "device-pixel-content-box" }); } catch { sizes.observe(el); }
  const box = el.getBoundingClientRect();
  measure(box.width * devicePixelRatio, box.height * devicePixelRatio);

  if ("point" in el.dataset) {
    // Otherwise a finger would scroll the page instead.
    el.style.touchAction = "none";
    const point = (what) => (e) => {
      if (what === "down") { try { el.setPointerCapture(e.pointerId); } catch {} }
      const box = el.getBoundingClientRect(), by = el.width / (box.width || 1);
      const x = ((e.clientX - box.left) * by - it.left) / it.scale, y = ((e.clientY - box.top) * by - it.top) / it.scale;
      tell("point", `${what} ${x.toFixed(2)} ${y.toFixed(2)} ${what !== "up" && (what === "down" || e.buttons) ? 1 : 0}`);
    };
    for (const what of ["down", "move", "up"]) el.addEventListener("pointer" + what, point(what));
    el.addEventListener("pointercancel", point("up"));
  }

  const calm = () => tell("still", String(still.matches));
  still.addEventListener("change", calm);
  if (still.matches) queueMicrotask(calm);
  return it;
}

// --- two dimensions ---

// One for each command, by number: what to call or set on the canvas, and what follows the command.
const DRAW = [
  0, "size nn", "clearRect nnnn", "fillRect nnnn", "strokeRect nnnn", "beginPath ", "closePath ", "moveTo nn", "lineTo nn", "quadraticCurveTo nnnn",
  "bezierCurveTo nnnnnn", "arc nnnnn", "ellipse nnnnnnn", "rect nnnn", "roundRect nnnnn", "fill ", "stroke ", "clip ", "save ", "restore ",
  "translate nn", "rotate n", "scale nn", "transform nnnnnn", "fillStyle =s", "strokeStyle =s", "lineWidth =n", "lineCap =s", "lineJoin =s", "setLineDash l",
  "globalAlpha =n", "globalCompositeOperation =s", "font =s", "textAlign =s", "textBaseline =s", "fillText snn", "strokeText snn", "shadow snnn", "linear nnnn", "radial nnn",
  "image snnnn", "part snnnnnnnn", "pixels nnnnnn", "rects l", "layer snns", "stamp snnnn", "reset ",
].map((x) => x && x.split(" "));

function canvas(el) {
  const c = el.getContext("2d"), images = new Map(), layers = new Map(), sheets = new Map();
  let text = "", used;
  const it = board(el, () => {
    c.reset();
    it.fit(it.width, it.height);
    used = new Set();
    run(c, text, true);
    // What the last drawing did not use is let go.
    for (const all of [images, layers, sheets]) for (const k of all.keys()) if (!used.has(k)) all.delete(k);
  });

  function image(url) {
    used.add(url);
    let n = images.get(url);
    if (!n) {
      images.set(url, (n = new Image()));
      n.onload = () => { if (images.get(url) === n) it.draw(); };
      n.onerror = () => it.trouble(`the image ${url.slice(0, 200)} did not load`);
      n.src = under(url);
    }
    return n.complete && n.naturalWidth ? n : null;
  }
  function sheet(columns, rows, data) {
    // The same pixels again need no new sheet.
    let hash = columns * 31 + rows;
    for (const b of data) hash = (Math.imul(hash, 31) + b) | 0;
    used.add(hash);
    let n = sheets.get(hash);
    if (!n || n.$of.some((b, i) => b !== data[i])) {
      n = new OffscreenCanvas(columns, rows);
      n.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data.slice().buffer), columns, rows), 0, 0);
      n.$of = data;
      sheets.set(hash, n);
    }
    return n;
  }
  function layer(name, w, h, within) {
    const key = "layer " + name, old = layers.get(key), pw = Math.max(1, Math.ceil(w * it.scale)), ph = Math.max(1, Math.ceil(h * it.scale));
    used.add(key);
    // One with an image in it may have been drawn before that had loaded.
    const { width, height } = old?.on.canvas ?? {};
    if (old?.within === within && width === pw && height === ph && old.whole) { for (const u of old.uses) used.add(u); return; }
    const on = new OffscreenCanvas(pw, ph).getContext("2d"), before = used;
    used = new Set();
    const whole = run(on, within, false);
    layers.set(key, { on, within, whole, uses: used });
    for (const u of used) before.add(u);
    used = before;
  }

  // Answers whether every image was there.
  function run(c, text, fit) {
    const r = reader(text);
    let whole = true;
    const base = () => fit ? c.setTransform(it.scale, 0, 0, it.scale, it.left, it.top) : c.setTransform(it.scale, 0, 0, it.scale, 0, 0);
    base();
    while (r.more()) {
      const [what, kinds] = DRAW[r.op()] ?? [];
      if (!what) throw new Error("Platelix: unknown drawing command. Do platelix-draw.js and the app come from the same version?");
      if (kinds[0] === "=") { c[what] = kinds[1] === "s" ? r.str() : r.num(); continue; }
      const v = [...kinds].map((k) => (k === "n" ? r.num() : k === "s" ? r.str() : r.list()));
      switch (what) {
        case "size": it.fit(...v); base(); break;
        case "reset": base(); break;
        case "arc": c.arc(...v, v[4] < v[3]); break;
        case "ellipse": c.ellipse(...v, v[6] < v[5]); break;
        // Shadows are in pixels of the screen, whatever the drawing's own units.
        case "shadow": [c.shadowColor, c.shadowBlur, c.shadowOffsetX, c.shadowOffsetY] = [v[0] || "transparent", v[1] * it.scale, v[2] * it.scale, v[3] * it.scale]; break;
        case "linear": case "radial": {
          const g = what === "linear" ? c.createLinearGradient(...v) : c.createRadialGradient(v[0], v[1], 0, ...v);
          r.each(() => g.addColorStop(Math.min(1, Math.max(0, r.num())), r.str()));
          c.fillStyle = g;
          break;
        }
        case "image": { const n = image(v[0]); if (n) c.drawImage(n, ...v.slice(1)); else whole = false; break; }
        case "part": { const n = image(v[0]); if (n) c.drawImage(n, ...v.slice(1)); else whole = false; break; }
        case "pixels": c.drawImage(sheet(v[4], v[5], r.data()), ...v.slice(0, 4)); break;
        case "rects": for (let i = 0; i < v[0].length; i += 4) c.fillRect(v[0][i], v[0][i + 1], v[0][i + 2], v[0][i + 3]); break;
        case "layer": layer(...v); break;
        case "stamp": { const l = layers.get("layer " + v[0]); if (l) c.drawImage(l.on.canvas, ...v.slice(1)); else it.trouble(`there is no layer called ${v[0]}`); whole &&= !l || l.whole; break; }
        default: c[what](...v);
      }
    }
    return whole;
  }

  return { update(now) { text = now; it.draw(); }, destroy: it.destroy };
}

// --- the graphics processor ---

const SCENE = [
  0, "program", "screen", "buffer", "indices", "texture", "picture", "volume", "target", "clear", "use", "attribute", "uniform", "int", "matrix", "uniforms",
  "sampler", "blend", "depth", "draw", "elements", "all", "to", "viewport",
];
const SHAPES = { points: 0, lines: 1, line_loop: 2, line_strip: 3, triangles: 4, triangle_strip: 5, triangle_fan: 6 };
const SCREEN = "out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(uv * 2.0 - 1.0, 0, 1); }";

// How many scenes are on the page now.
let living = 0;

function scene(el) {
  const parts = el.previousElementSibling;
  let gl = null, text = null, made = new Map(), again = 0, made_from, lose, gone = false;
  const it = board(el, draw);
  living++;
  // Safari still counts scenes that have gone, and takes the graphics from the oldest once there have
  // been 16, even from one that is on the page. It gives them back only when asked. With many on the
  // page, asking would only take them from another.
  el.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    gl = null;
    if (!gone) setTimeout(() => { if (!gone && !gl && living <= 8) lose?.restoreContext(); }, 100);
  });
  el.addEventListener("webglcontextrestored", () => { if (!gone) { start(); it.draw(); } });
  function start() {
    gl = el.getContext("webgl2");
    made = new Map();
    made_from = undefined;
    if (!gl) return it.trouble("this browser has no WebGL 2 to draw with");
    lose = gl.getExtension("WEBGL_lose_context");
  }
  start();
  // When both have changed the drawing comes right after, and the old one may not fit what there is now.
  let stale = false;
  parts.$changed = () => { stale = true; queueMicrotask(() => { if (stale) it.draw(); }); };

  const get = (kind, name) => {
    const x = made.get(kind + " " + name)?.is;
    if (!x) it.trouble(`the scene has no ${kind} called ${name}`);
    return x;
  };
  function free({ is, kind }) {
    if (!is) return;
    if (kind === "program") gl.deleteProgram(is.on);
    if (kind === "buffer" || kind === "indices") gl.deleteBuffer(is.on);
    if (kind === "texture") { gl.deleteTexture(is.on); if (is.frame) { gl.deleteFramebuffer(is.frame); gl.deleteRenderbuffer(is.deep); } }
  }
  // The same words make the same thing, so only what has changed is made again.
  function keep(kind, name, from, make) {
    const key = kind + " " + name, old = made.get(key);
    if (old?.from === from) { old.at = again; return; }
    if (old) free(old);
    made.set(key, { kind, from, at: again, is: make() });
  }

  function program(name, vertex, fragment) {
    const on = gl.createProgram();
    for (const [type, stage, code] of [[gl.VERTEX_SHADER, "vertex", vertex], [gl.FRAGMENT_SHADER, "fragment", fragment]]) {
      const s = gl.createShader(type), own = /^\s*#version/.test(code);
      gl.shaderSource(s, own ? code.trimStart() : `#version 300 es\n${/^\s*precision\s/m.test(code) ? "" : "precision highp float; precision highp int; precision highp sampler3D;\n"}#line 1\n${code}`);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        it.trouble(`the ${stage} shader of ${name} has a mistake.\n${(gl.getShaderInfoLog(s) ?? "").replace(/\0/g, "").trim()}`);
        gl.deleteProgram(on);
        return null;
      }
      gl.attachShader(on, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(on);
    if (!gl.getProgramParameter(on, gl.LINK_STATUS) && !gl.isContextLost()) {
      it.trouble(`the shaders of ${name} do not fit together.\n${gl.getProgramInfoLog(on)}`);
      gl.deleteProgram(on);
      return null;
    }
    return { on, places: new Map() };
  }
  function buffer(type, data) {
    const on = gl.createBuffer();
    // One for indices must not end up in the state of anything else.
    gl.bindBuffer(type, on);
    gl.bufferData(type, data, gl.DYNAMIC_DRAW);
    return { on, count: data.length };
  }
  function texture(type, how, fill) {
    const on = gl.createTexture(), smooth = /\bsmooth\b/.test(how) ? gl.LINEAR : gl.NEAREST, edge = /\brepeat\b/.test(how) ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(type, on);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(type, k, smooth);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(type, k, edge);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    fill();
    return { on, type };
  }
  const flat = (w, h, data) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  function picture(url, how) {
    const x = texture(gl.TEXTURE_2D, how, () => flat(1, 1, new Uint8Array(4))), n = new Image(), mine = gl;
    n.crossOrigin = "anonymous";
    n.onload = () => {
      if (gl !== mine || !gl.isTexture(x.on)) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, x.on);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, n);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      it.draw();
    };
    n.onerror = () => it.trouble(`the image ${url.slice(0, 200)} did not load`);
    n.src = under(url);
    return x;
  }
  function target(w, h, how) {
    const x = texture(gl.TEXTURE_2D, how, () => flat(w, h, null));
    x.frame = gl.createFramebuffer();
    x.deep = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, x.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.on, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, x.deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, x.deep);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return Object.assign(x, { w, h });
  }

  function run(text) {
    const r = reader(text);
    let now = null, unit = 0, size = [el.width, el.height], part = [0, 0, 1, 1];
    const place = (name) => {
      if (!now) return null;
      if (!now.places.has(name)) now.places.set(name, gl.getUniformLocation(now.on, name));
      return now.places.get(name);
    };
    const ready = () => {
      if (!now) return false;
      gl.viewport(...[part[0] * size[0], part[1] * size[1], part[2] * size[0], part[3] * size[1]].map(Math.round));
      gl.uniform2f(place("u_size"), part[2] * size[0], part[3] * size[1]);
      return true;
    };
    while (r.more()) {
      const from = r.from(), what = SCENE[r.op()];
      switch (what) {
        case "program": { const name = r.str(), a = r.str(), b = r.str(); keep(what, name, r.since(from), () => program(name, a, b)); break; }
        case "screen": { const name = r.str(), b = r.str(); keep("program", name, r.since(from), () => program(name, SCREEN, /\bin\s+vec2\s+uv\b/.test(b) ? b : "in vec2 uv; " + b)); break; }
        case "buffer": { const name = r.str(), all = r.list(); keep(what, name, r.since(from), () => buffer(gl.ARRAY_BUFFER, all)); break; }
        case "indices": { const name = r.str(), all = Uint32Array.from(r.list()); keep(what, name, r.since(from), () => buffer(gl.ELEMENT_ARRAY_BUFFER, all)); break; }
        case "texture": { const name = r.str(), [w, h] = r.nums(2), how = r.str(), d = r.data(); keep("texture", name, r.since(from), () => texture(gl.TEXTURE_2D, how, () => flat(w, h, d))); break; }
        case "picture": { const name = r.str(), url = r.str(), how = r.str(); keep("texture", name, r.since(from), () => picture(url, how)); break; }
        case "volume": {
          const name = r.str(), [w, h, deep] = r.nums(3), how = r.str(), d = r.data();
          keep("texture", name, r.since(from), () => texture(gl.TEXTURE_3D, how, () => gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, w, h, deep, 0, gl.RED, gl.UNSIGNED_BYTE, d)));
          break;
        }
        case "target": { const name = r.str(), [w, h] = r.nums(2), how = r.str(); keep("texture", name, r.since(from), () => target(w, h, how)); break; }
        case "clear": gl.clearColor(...r.nums(4)); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); break;
        case "use":
          now = get("program", r.str());
          gl.useProgram(now?.on ?? null);
          unit = 0;
          for (let i = 0; i < limits; i++) { gl.disableVertexAttribArray(i); gl.vertexAttribDivisor(i, 0); }
          break;
        case "attribute": {
          const name = r.str(), b = get("buffer", r.str()), [n, stride, offset, each] = r.nums(4);
          const at = now && b ? gl.getAttribLocation(now.on, name) : -1;
          if (at < 0) break;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.on);
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, n, gl.FLOAT, false, stride * 4, offset * 4);
          gl.vertexAttribDivisor(at, each);
          break;
        }
        case "uniform": { const at = place(r.str()), v = r.list(); if (at) gl[`uniform${v.length}fv`](at, v); break; }
        case "int": { const at = place(r.str()), v = r.num(); if (at) gl.uniform1i(at, v); break; }
        case "matrix": { const at = place(r.str()), v = r.list(); if (at) gl.uniformMatrix4fv(at, false, v); break; }
        case "uniforms": { const at = place(r.str()), n = r.num(), v = r.list(); if (at) gl[`uniform${n}fv`](at, v); break; }
        case "sampler": {
          const at = place(r.str()), x = get("texture", r.str());
          if (!at || !x) break;
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(x.type, x.on);
          gl.uniform1i(at, unit++);
          break;
        }
        case "blend": {
          const how = r.str();
          if (how === "none") { gl.disable(gl.BLEND); break; }
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, how === "add" ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          break;
        }
        case "depth": gl[r.num() ? "enable" : "disable"](gl.DEPTH_TEST); break;
        case "draw": { const s = SHAPES[r.str()], [first, count, copies] = r.nums(3); if (ready()) gl.drawArraysInstanced(s, first, count, copies); break; }
        case "elements": {
          const s = SHAPES[r.str()], x = get("indices", r.str()), copies = r.num();
          if (!x || !ready()) break;
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, x.on);
          gl.drawElementsInstanced(s, x.count, gl.UNSIGNED_INT, 0, copies);
          break;
        }
        case "all": if (ready()) gl.drawArrays(gl.TRIANGLES, 0, 3); break;
        case "to": {
          const name = r.str(), x = name && get("texture", name);
          gl.bindFramebuffer(gl.FRAMEBUFFER, x?.frame ?? null);
          size = x?.frame ? [x.w, x.h] : [el.width, el.height];
          part = [0, 0, 1, 1];
          break;
        }
        case "viewport": part = r.nums(4); break;
        default: throw new Error("Platelix: unknown scene command. Do platelix-draw.js and the app come from the same version?");
      }
    }
  }
  let limits = 0;
  function draw() {
    // The two texts come one after the other, and the drawing may be here before what it draws.
    stale = false;
    if (!gl || gl.isContextLost() || parts.$parts === undefined || text === null) return;
    limits ||= Math.min(16, gl.getParameter(gl.MAX_VERTEX_ATTRIBS));
    if (made_from !== parts.$parts) {
      made_from = parts.$parts;
      again++;
      run(made_from);
      for (const [key, x] of made) if (x.at !== again) { free(x); made.delete(key); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    run(text);
  }

  return {
    update(now) { text = now; it.draw(); },
    destroy() {
      it.destroy();
      gone = true;
      living--;
      parts.$changed = undefined;
      if (!gl || gl.isContextLost()) return;
      for (const x of made.values()) free(x);
      // WebKit still evicts contexts lost by hand, reporting a second loss as an error.
      // Give back the drawing buffer there and leave the loss to the browser.
      if (navigator.vendor === "Apple Computer, Inc.") el.width = el.height = 0;
      else lose?.loseContext();
      gl = null;
    },
  };
}

export const drawing = {
  canvas,
  scene,
  "scene-parts": (el) => ({ update(text) { el.$parts = text; el.$changed?.(); } }),
};
