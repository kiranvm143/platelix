// Plays what `v.sounds` says. Give it to `mount`:
//   import { sound } from "./platelix-sound.js";
//   await mount(root, "/app.wasm", { widgets: { ...sound } });
// The commands are written in pkg/platelix/sound.blood, in the format of pack.blood; change them together.

// See the same lines in platelix.js.
const BASE = "";
const under = (url) => (BASE && /^\/(?![/\\])/.test(url) ? BASE + url : url);
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);

function sounds(el) {
  let audio, level, volume = 1, last = 0, gone = false;
  const files = new Map(), voices = new Map(), waiting = [];
  const trouble = (what) => { if (!gone) console.error("Platelix: " + what); };

  function open() {
    if (audio) return audio;
    try {
      audio = new AudioContext();
    } catch (e) { trouble("this browser cannot play sounds: " + e.message); return; }
    level = audio.createGain();
    level.gain.value = volume;
    level.connect(audio.destination);
    return audio;
  }
  // Browsers allow no sound before the person has done something on the page.
  const allowed = () => navigator.userActivation?.hasBeenActive ?? false;
  const SIGNS = ["pointerup", "keydown"];
  function begin() {
    if (!allowed()) return;
    for (const s of SIGNS) removeEventListener(s, begin, true);
    for (const play of waiting.splice(0)) play();
  }
  for (const s of SIGNS) addEventListener(s, begin, true);
  // Sounds go on when the page is hidden, but some phones stop them for a call and do not start again.
  const back = () => { if (audio && !document.hidden && allowed()) audio.resume().catch(() => {}); };
  document.addEventListener("visibilitychange", back);

  function load(url) {
    if (!files.has(url)) files.set(url, (async () => {
      const r = await fetch(under(url));
      if (!r.ok) throw new Error(`the server said ${r.status}`);
      const bytes = await r.arrayBuffer();
      // Works before sounds are allowed.
      return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
    })().catch((e) => { files.delete(url); trouble(`the sound ${url.slice(0, 200)} did not load: ${e.message}`); }));
    return files.get(url);
  }

  function stop(name, fade) {
    if (name) instruments.delete(name); else instruments.clear();
    for (const [key, v] of voices) if (!name || v.name === name) {
      voices.delete(key);
      const end = audio.currentTime + Math.max(fade, 5) / 1000;
      v.gain.gain.cancelScheduledValues(audio.currentTime);
      v.gain.gain.setValueAtTime(v.gain.gain.value, audio.currentTime);
      v.gain.gain.linearRampToValueAtTime(0, end);
      v.from.stop(end);
    }
    // Also one that has not begun yet.
    for (let i = waiting.length; i--;) if (!name || waiting[i].voice === name) waiting.splice(i, 1);
  }

  let count = 0;
  const wanted = new Map(); // the newest sound of each name, for those whose file is still loading
  async function play(name, kind, source, n, asked = performance.now()) {
    const [from, to, ms, loud, rate, pan, repeat, after] = n;
    const mine = {};
    if (name) wanted.set(name, mine);
    if (!allowed()) {
      if (repeat) waiting.push(Object.assign(() => play(name, kind, source, n), { voice: name }));
      return;
    }
    if (!open()) return;
    audio.resume().catch(() => {});
    let buffer;
    if (kind === "file" || kind === "samples") {
      const held = files.get((kind === "samples" ? "made " : "") + source);
      buffer = kind === "file" ? await load(source) : await held;
      if (!buffer) { if (kind === "samples") trouble(`there is no sound called ${source}`); return; }
      if (gone || (name && wanted.get(name) !== mine)) return;
    }
    if (name) stop(name, 0);
    // What waited for its file is not late by that much more.
    const at = audio.currentTime + Math.max(0, after - (performance.now() - asked)) / 1000;
    const gain = audio.createGain(), side = audio.createStereoPanner();
    let node, until;
    if (buffer) {
      node = audio.createBufferSource();
      node.buffer = buffer;
      node.loop = !!repeat;
      node.playbackRate.value = rate;
      gain.gain.value = loud;
    } else {
      until = at + ms / 1000;
      if (kind === "noise") {
        node = audio.createBufferSource();
        const all = audio.createBuffer(1, audio.sampleRate, audio.sampleRate), d = all.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        node.buffer = all;
        node.loop = true;
        node.playbackRate.value = rate;
      } else {
        node = audio.createOscillator();
        node.type = ["square", "sawtooth", "triangle"].includes(kind) ? kind : "sine";
        node.frequency.setValueAtTime(from * rate, at);
        if (to !== from) node.frequency.exponentialRampToValueAtTime(Math.max(1, to * rate), until);
      }
      if (!repeat) {
        // In quickly and out slowly, as a wave that is cut off clicks.
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(loud, at + Math.min(0.005, ms / 4000));
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, loud * 0.001), until);
      } else { gain.gain.value = loud; until = undefined; }
    }
    side.pan.value = Math.min(1, Math.max(-1, pan));
    node.connect(gain).connect(side).connect(level);
    node.start(at);
    if (until) node.stop(until + 0.02);
    const key = ++count;
    voices.set(key, { name, from: node, gain, rate, pitch: from });
    node.onended = () => { voices.delete(key); side.disconnect(); };
  }

  // An instrument: a module that makes the samples itself, in the audio thread. See
  // platelix-worklet.js and pkg/platelix/instrument.blood.
  const instruments = new Map(); // name -> { mail, port }
  let worklet;
  const encoder = new TextEncoder();
  function complain(name, e) {
    if (gone) return;
    const what = `the instrument ${name} cannot play: ${e?.message ?? e}`;
    trouble(what);
    instruments.delete(name);
    el.dataset.value = what;
    el.dispatchEvent(new Event("trouble", { bubbles: true }));
  }
  function start(name, url) {
    const mine = { mail: [] };
    stop(name, 0);
    wanted.set(name, mine);
    instruments.set(name, mine);
    if (!globalThis.AudioWorkletNode) return complain(name, isSecureContext ? "this browser has no AudioWorklet" : "the browser allows this only over https");
    // Fetched at once, and started when sounds are allowed.
    const module = fetch(under(url)).then(async (r) => {
      if (!r.ok) throw new Error(`the server said ${r.status} to ${url}`);
      return WebAssembly.compile(await r.arrayBuffer());
    });
    module.catch(() => {});
    const go = async () => {
      if (!open()) return complain(name, "this browser cannot play sounds");
      audio.resume().catch(() => {});
      try {
        const [made] = await Promise.all([module, worklet ??= audio.audioWorklet.addModule(new URL("platelix-worklet.js", import.meta.url)).catch((e) => { worklet = undefined; throw e; })]);
        if (gone || instruments.get(name) !== mine) return;
        const node = new AudioWorkletNode(audio, "platelix", { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { module: made } });
        const gain = audio.createGain(), key = ++count;
        const end = () => { voices.delete(key); node.disconnect(); gain.disconnect(); };
        node.port.onmessage = ({ data }) => { end(); if (instruments.get(name) === mine) complain(name, data); };
        gain.gain.value = 1;
        node.connect(gain).connect(level);
        voices.set(key, { name, gain, from: { stop(at) { node.port.postMessage(at); setTimeout(end, (at - audio.currentTime) * 1000 + 50); } } });
        mine.port = node.port;
        for (const told of mine.mail.splice(0)) node.port.postMessage(told);
      } catch (e) { if (instruments.get(name) === mine) complain(name, e); }
    };
    if (allowed()) go(); else waiting.push(Object.assign(go, { voice: name }));
  }
  function tellInstrument(name, what, values) {
    const it = instruments.get(name), told = [encoder.encode(what), values];
    if (!it) trouble(`no instrument is called ${name}`);
    else if (it.port) it.port.postMessage(told);
    else if (it.mail.push(told) > 1000) it.mail.shift();
  }

  function change(name, loud, rate, fade) {
    for (const v of voices.values()) if (v.name === name) {
      const now = audio.currentTime, end = now + Math.max(fade, 5) / 1000, speed = v.from.playbackRate ?? v.from.frequency;
      for (const [p, to] of [[v.gain.gain, loud], [speed, v.from.playbackRate ? rate : v.pitch * rate]]) {
        if (!p) continue; // an instrument has no speed
        p.cancelScheduledValues(now);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(to, end);
      }
    }
  }

  function update(text) {
    let at = 0;
    const bits = () => {
      const c = (i) => text.charCodeAt(at + i);
      const n = (c(0) | (c(1) << 7) | (c(2) << 14) | (c(3) << 21) | (c(4) << 28)) >>> 0;
      at += 5;
      return n;
    };
    const num = () => { u32[0] = bits(); return f32[0]; }, nums = (n) => Array.from({ length: n }, num);
    const str = () => { const n = bits(); at += n; return text.slice(at - n, at); };
    const before = last;
    while (at < text.length) {
      const op = text.charCodeAt(at++);
      if (op === 1) {
        volume = num();
        level?.gain.setTargetAtTime(volume, audio.currentTime, 0.01);
        continue;
      }
      const id = bits(), name = str(), fresh = id > last;
      if (fresh) last = id;
      switch (op) {
        case 2: if (fresh) load(name); break;
        case 3: { const kind = str(), source = str(), n = nums(8); if (fresh) play(name, kind, source, n); break; }
        case 4: {
          const rate = num(), all = new Float32Array(bits());
          for (let i = 0; i < all.length; i++) all[i] = num();
          if (!fresh || !all.length) break;
          const b = new AudioBuffer({ length: all.length, sampleRate: rate });
          b.copyToChannel(all, 0);
          files.set("made " + name, Promise.resolve(b));
          break;
        }
        case 5: { const fade = num(); if (fresh) { wanted.delete(name); if (audio) stop(name, fade); else stop(name, 0); } break; }
        case 6: { const n = nums(3); if (fresh) change(name, ...n); break; }
        case 7: { const url = str(); if (fresh) start(name, url); break; }
        case 8: { const what = str(), values = nums(bits()); if (fresh) tellInstrument(name, what, values); break; }
        default: throw new Error("Platelix: unknown sound command. Do platelix-sound.js and the app come from the same version?");
      }
    }
    if (last > before) { el.value = String(last); el.dispatchEvent(new Event("sounded")); }
  }

  return {
    update,
    destroy() {
      gone = true;
      for (const s of SIGNS) removeEventListener(s, begin, true);
      document.removeEventListener("visibilitychange", back);
      audio?.close();
    },
  };
}

export const sound = { sounds };
