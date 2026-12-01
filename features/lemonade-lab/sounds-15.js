// Little game sounds made on the spot with Web Audio, so there are no sound files.

export class GameSounds {
  constructor() { this.ctx = null; }

  /** Browsers only allow sound after a click or key press, so call this from one. */
  unlock() {
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state !== 'running') this.ctx.resume();
    } catch { /* no sound available */ }
  }

  play(event) {
    if (this.ctx?.state !== 'running') return;
    if (event === 'squeeze') this._tone(520, 180, 0.18, 'triangle', 0.18);
    else if (event === 'bomb') { this._noise(1.1, 900, 60, 0.9); this._tone(120, 32, 0.9, 'sine', 0.8); }
    else if (event === 'melon') { this._noise(0.4, 2600, 200, 0.5); this._tone(240, 60, 0.35, 'sine', 0.45); }
    else if (event === 'win') [523, 659, 784, 1047].forEach((f, i) => this._tone(f, f, 0.45, 'triangle', 0.22, i * 0.13));
  }

  _tone(from, to, seconds, type, volume, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const osc = c.createOscillator(), gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(c.destination);
    osc.start(t); osc.stop(t + seconds);
  }

  _noise(seconds, from, to, volume) {
    const c = this.ctx, t = c.currentTime;
    const buffer = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
  }
}
