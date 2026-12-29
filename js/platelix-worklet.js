// Runs an instrument in the browser's audio thread: a WebAssembly module with `sound_open`,
// `sound_hear` and `sound_fill`, as in examples/synth_sound/exports.blood. `platelix-sound.js`
// loads this file and gives it the module. There is no `fetch` and no TextEncoder here.
registerProcessor("platelix", class extends AudioWorkletProcessor {
  constructor({ processorOptions: { module } }) {
    super();
    this.end = Infinity;
    this.size = 0;
    this.mail = [];
    try {
      this.x = new WebAssembly.Instance(module, {}).exports;
      this.x.__wasm_call_ctors?.();
      this.handle = this.x.sound_open(sampleRate);
    } catch (e) { this.fail(e); }
    this.port.onmessage = ({ data }) => { if (typeof data === "number") this.end = data; else this.mail.push(data); };
  }
  fail(e) {
    this.end = 0;
    this.port.postMessage(String(e?.message ?? e));
  }
  hear([what, values]) {
    const { x } = this, n = what.length, words = x.blood_alloc(n || 1, 16) >>> 0, room = values.length * 8 || 8, numbers = x.blood_alloc(room, 16) >>> 0;
    new Uint8Array(x.memory.buffer, words, n).set(what);
    new Float64Array(x.memory.buffer, numbers, values.length).set(values);
    x.sound_hear(this.handle, words, n, numbers, values.length);
    x.blood_free(words, n || 1);
    x.blood_free(numbers, room);
  }
  process(_, [[left, right]]) {
    if (currentTime >= this.end) return false;
    const { x } = this, n = left.length;
    try {
      for (const told of this.mail.splice(0)) this.hear(told);
      if (n > this.size) { this.at = x.blood_alloc(n * 8, 16) >>> 0; this.size = n; }
      x.sound_fill(this.handle, this.at, n, this.at + n * 4, n);
      left.set(new Float32Array(x.memory.buffer, this.at, n));
      right.set(new Float32Array(x.memory.buffer, this.at + n * 4, n));
      return true;
    } catch (e) { this.fail(e); return false; }
  }
});
