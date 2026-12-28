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

  function change(name, loud, rate, fade) {
    for (const v of voices.values()) if (v.name === name) {
      const now = audio.currentTime, end = now + Math.max(fade, 5) / 1000, speed = v.from.playbackRate ?? v.from.frequency;
      for (const [p, to] of [[v.gain.gain, loud], [speed, v.from.playbackRate ? rate : v.pitch * rate]]) {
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
