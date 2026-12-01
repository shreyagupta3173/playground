// Making a person vanish. Two things are needed:
//   1. a "plate": what the room looks like behind you, learned from every pixel you aren't covering
//   2. a dissolve map: the moment at which each part of you crumbles
// Everything here is in camera-picture coordinates (not mirrored).

export const VANISH_SECONDS = 4.5;
export const RETURN_SECONDS = 2.5;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Grow the person mask by r cells, so no outline of them is left behind. */
export function dilate(src, w, h, r, out = new Float32Array(src.length)) {
  const tmp = new Float32Array(src.length);
  for (const [from, to, step, len, lines, stride] of [[src, tmp, 1, w, h, w], [tmp, out, w, h, w, 1]]) {
    for (let line = 0; line < lines; line++) {
      const base = line * stride;
      for (let i = 0; i < len; i++) {
        let m = 0;
        for (let k = Math.max(0, i - r), end = Math.min(len - 1, i + r); k <= end; k++) m = Math.max(m, from[base + k * step]);
        to[base + i * step] = m;
      }
    }
  }
  return out;
}

export class Dissolver {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.progress = 0;   // 0 = here, 1 = gone
    this.target = 0;
    this.threshold = new Float32Array(w * h);
    this.alpha = canvas(w, h);
    this._img = this.alpha.getContext('2d').createImageData(w, h);
    // crumble from the top down, in ragged clumps with some single grains
    const coarse = Array.from({ length: 24 * 16 }, Math.random);
    const clump = (u, v) => {
      const x = u * 22, y = v * 14, i = x | 0, j = y | 0, fx = x - i, fy = y - j;
      const at = (a, b) => coarse[b * 24 + a];
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h;
        this.threshold[y * w + x] = 0.02 + 0.94 * (0.52 * v + 0.12 * u + 0.24 * clump(u, v) + 0.12 * Math.random());
      }
    }
  }

  get vanishing() { return this.target === 1; }
  toggle() { this.target = this.target ? 0 : 1; }

  /** How much of cell i has crumbled away (0..1). */
  gone(i) { return Math.min(1, Math.max(0, (this.progress - this.threshold[i]) / 0.025 + 0.5)) * (this.progress > 0 ? 1 : 0); }

  /** Advance time. Calls onCrumble(cellIndex) for each cell that has just broken off. */
  update(dt, onCrumble) {
    const before = this.progress;
    if (this.target > before) this.progress = Math.min(1, before + dt / VANISH_SECONDS);
    else if (this.target < before) this.progress = Math.max(0, before - dt / RETURN_SECONDS);
    if (this.progress > before && onCrumble) {
      const t = this.threshold;
      for (let i = 0; i < t.length; i++) if (t[i] > before && t[i] <= this.progress) onCrumble(i);
    }
  }

  /** Alpha picture of the places where the background should show instead of the person. */
  goneMask(person) {
    const d = this._img.data;
    for (let i = 0; i < person.length; i++) d[i * 4 + 3] = Math.min(1, person[i] * 2.2) * this.gone(i) * 255;
    this.alpha.getContext('2d').putImageData(this._img, 0, 0);
    return this.alpha;
  }
}

export class Plate {
  constructor(w, h) {
    this.known = canvas(w, h);   // transparent wherever the room has never been seen
    this.filled = canvas(w, h);  // the same with the gaps smoothed over
    this._tmp = canvas(w, h);
    this.captured = false;
    this._levels = [];
    for (let lw = w >> 1, lh = h >> 1; lw >= 4 && lh >= 3; lw >>= 1, lh >>= 1) this._levels.push(canvas(lw, lh));
  }

  /** Take the whole picture as the background (nobody should be in it). */
  capture(source) {
    const g = this.known.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.drawImage(source, 0, 0, this.known.width, this.known.height);
    g.globalCompositeOperation = 'source-over';
    this.captured = true;
  }

  forget() {
    this.known.getContext('2d').clearRect(0, 0, this.known.width, this.known.height);
    this.captured = false;
  }

  /** Blend in everything outside `exclude` (an alpha picture covering the person generously). */
  learn(source, exclude, rate) {
    if (this.captured) return;
    const { width: w, height: h } = this._tmp;
    const t = this._tmp.getContext('2d');
    t.globalCompositeOperation = 'copy';
    t.drawImage(source, 0, 0, w, h);
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(exclude, 0, 0, w, h);
    t.drawImage(exclude, 0, 0, w, h);
    t.globalCompositeOperation = 'source-over';
    const g = this.known.getContext('2d');
    g.globalAlpha = rate;
    g.drawImage(this._tmp, 0, 0);
    g.globalAlpha = 1;
  }

  /** Fill never-seen areas from their surroundings: blurry small copies go underneath the sharp one. */
  build() {
    let prev = this.known;
    for (const level of this._levels) {
      const g = level.getContext('2d');
      g.clearRect(0, 0, level.width, level.height);
      g.drawImage(prev, 0, 0, level.width, level.height);
      prev = level;
    }
    // coarse to fine: each level shows through the gaps in the next one
    for (let i = this._levels.length - 2; i >= 0; i--) {
      const g = this._levels[i].getContext('2d');
      g.globalCompositeOperation = 'destination-over';
      for (let k = 0; k < 3; k++) g.drawImage(this._levels[i + 1], 0, 0, this._levels[i].width, this._levels[i].height);
      g.globalCompositeOperation = 'source-over';
    }
    const f = this.filled.getContext('2d');
    f.fillStyle = '#1a1826';
    f.fillRect(0, 0, this.filled.width, this.filled.height);
    for (let k = 0; k < 3; k++) f.drawImage(this._levels[0], 0, 0, this.filled.width, this.filled.height);
    f.drawImage(this.known, 0, 0);
    return this.filled;
  }
}
