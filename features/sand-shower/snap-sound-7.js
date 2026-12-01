// Hearing a finger snap. A snap is a very sudden, bright click that dies away almost at once.
// Voices and music build up more slowly, sit lower in pitch, or keep going.
// (A sharp clap or tap looks much the same, so those can trigger it too.)

const FRAME_SECONDS = 0.004;
const DECIDE_AFTER = 0.12;   // wait this long to see that the sound has died away
const REFRACTORY = 0.5;      // ignore echoes and double triggers

export class SnapListener {
  constructor(sampleRate, sensitivity = 0.6) {
    this.rate = sampleRate;
    this.frame = Math.round(sampleRate * FRAME_SECONDS);
    this.sensitivity = sensitivity;
    // one-pole high-pass, applied twice, keeps roughly everything above 1.2 kHz
    this.k = Math.exp(-2 * Math.PI * 1200 / sampleRate);
    this.x1 = this.y1 = this.x2 = this.y2 = 0;
    this.sumHigh = this.sumAll = this.count = 0;
    this.time = 0;
    this.floor = 0.002;       // usual loudness of the room
    this.recent = [0, 0, 0];  // the last few frames, to measure how sudden a sound is
    this.event = null;
    this.quietUntil = 0.15;   // let the microphone settle
    this.level = 0;
  }

  /** Feed any number of samples (-1..1). Returns true if a snap was just confirmed. */
  feed(samples) {
    let snapped = false;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const h1 = this.k * (this.y1 + x - this.x1); this.x1 = x; this.y1 = h1;
      const h2 = this.k * (this.y2 + h1 - this.x2); this.x2 = h1; this.y2 = h2;
      this.sumHigh += h2 * h2; this.sumAll += x * x;
      if (++this.count === this.frame) {
        if (this._frame(Math.sqrt(this.sumHigh / this.frame), Math.sqrt(this.sumAll / this.frame))) snapped = true;
        this.sumHigh = this.sumAll = this.count = 0;
      }
    }
    return snapped;
  }

  _frame(high, all) {
    this.time += FRAME_SECONDS;
    this.level = Math.max(high, this.level * 0.97);
    const s = this.sensitivity;
    const minimum = 0.12 * Math.pow(0.05, s);   // 0.12 (needs a loud snap) … 0.006 (picks up soft ones)
    const jump = 9 - 5 * s;                     // how far above the room noise it must be
    let snapped = false;
    const e = this.event;

    if (e) {
      const age = this.time - e.start;
      if (age < 0.024) { e.peak = Math.max(e.peak, high); }
      else if (age > 0.05) { e.tail += high * high; e.tailFrames++; }
      if (age >= DECIDE_AFTER) {
        // died away? what's left must be much weaker than the first hit
        snapped = Math.sqrt(e.tail / e.tailFrames) < e.peak * 0.3;
        this.event = null;
        this.quietUntil = this.time + (snapped ? REFRACTORY : 0.15);
      }
    } else if (this.time >= this.quietUntil) {
      const before = Math.max(...this.recent);
      const sudden = high > before * 2.5;
      const loud = high > minimum && high > this.floor * jump;
      const bright = high > all * 0.4;
      if (sudden && loud && bright) this.event = { start: this.time, peak: high, tail: 0, tailFrames: 0 };
    }

    // follow the room noise: quick to fall, slow to rise
    this.floor += (high - this.floor) * (high < this.floor ? 0.05 : 0.004);
    this.recent.push(high); this.recent.shift();
    return snapped;
  }
}
