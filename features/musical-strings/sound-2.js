// Plucked-string synth (Karplus–Strong) with a little reverb. No audio files needed.

/** Samples of one pluck. A burst of noise loops through a short delay line and slowly mellows. */
export function renderPluck(freq, brightness, sampleRate, seconds = 2.8) {
  const period = sampleRate / freq;
  const n = Math.max(2, Math.round(period + 0.5));
  const ring = new Float32Array(n);
  const soft = 0.25 + 0.7 * brightness; // 1 = raw noise (bright), lower = rounder
  let prev = 0, mean = 0;
  for (let i = 0; i < n; i++) { prev += soft * (Math.random() * 2 - 1 - prev); ring[i] = prev; mean += prev; }
  let peak = 1e-6;
  for (let i = 0; i < n; i++) { ring[i] -= mean / n; peak = Math.max(peak, Math.abs(ring[i])); }
  for (let i = 0; i < n; i++) ring[i] /= peak;

  const out = new Float32Array(Math.floor(sampleRate * seconds));
  const gain = Math.pow(10, -3 / (freq * seconds)); // fades by 60 dB over the whole buffer
  const fade = Math.floor(sampleRate * 0.05);
  for (let i = 0, j = 0; i < out.length; i++, j = (j + 1) % n) {
    const v = ring[j];
    out[i] = v * Math.min(1, (out.length - i) / fade);
    ring[j] = (v + ring[(j + 1) % n]) * 0.5 * gain;
  }
  // the loop repeats every n - 0.5 samples; playing at this rate puts it exactly in tune
  return { samples: out, rate: freq / (sampleRate / (n - 0.5)) };
}

export class StringSynth {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.cache = new Map();
  }

  /** Browsers only allow sound after a click or key press, so call this from one. */
  unlock() {
    if (!this.ctx) this._build();
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  get ready() { return this.ctx?.state === 'running'; }

  _build() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const limiter = ctx.createDynamicsCompressor(); // keeps many strings at once from clipping
    this.master.connect(limiter).connect(ctx.destination);

    const impulse = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    this.reverb.connect(wet).connect(this.master);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  play({ freq, brightness, pan }, strength = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const b = Math.round(brightness * 4) / 4;
    const key = `${freq.toFixed(1)}:${b}`;
    let note = this.cache.get(key);
    if (!note) {
      const { samples, rate } = renderPluck(freq, b, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      note = { buffer, rate };
      this.cache.set(key, note);
    }
    const src = ctx.createBufferSource();
    src.buffer = note.buffer;
    src.playbackRate.value = note.rate;
    const gain = ctx.createGain();
    gain.gain.value = 0.5 * strength;
    let tail = src.connect(gain);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      tail = tail.connect(p);
    }
    tail.connect(this.master);
    tail.connect(this.reverb);
    src.onended = () => tail.disconnect();
    src.start();
  }
}
