// White sand that falls, bounces off whatever is "solid", and the dust a dissolving person turns into.

const GRAVITY = 1100;   // px/s²
const MAX_FALL = 850;   // px/s
const BOUNCE = 0.34;    // how springy a hit is

export class SandShower {
  constructor(max = 7000) {
    this.max = max;
    this.n = 0;
    for (const k of ['x', 'y', 'vx', 'vy', 'age', 'size']) this[k] = new Float32Array(max);
    this.through = new Uint8Array(max); // grain passing in front of the person
    this._owed = 0;
  }

  clear() { this.n = 0; this._owed = 0; }

  _spawn(x, y) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y;
    this.vx[i] = (Math.random() - 0.5) * 30; this.vy[i] = 120 + Math.random() * 180;
    this.age[i] = 0; this.through[i] = 0;
    this.size[i] = 1.4 + Math.random() * Math.random() * 2.4;
  }

  _remove(i) {
    const j = --this.n;
    for (const k of ['x', 'y', 'vx', 'vy', 'age', 'size', 'through']) this[k][i] = this[k][j];
  }

  /**
   * amount: the slider, 0..1. headX: where the shower is aimed (screen px).
   * solid(x, y): 0..1, how much of the person is at that point.
   */
  update(dt, amount, W, H, headX, solid) {
    this._owed += amount * amount * 2600 * dt + (amount > 0 ? 25 * dt : 0);
    while (this._owed >= 1) {
      this._owed--;
      // most of it pours over the head, the rest drizzles across the screen
      const spread = W * (0.035 + 0.06 * amount);
      const x = Math.random() < 0.75 ? headX + gauss() * spread : Math.random() * W;
      this._spawn(x, -10 - Math.random() * 40);
    }

    const drag = Math.pow(0.82, dt);
    for (let i = this.n - 1; i >= 0; i--) {
      let x = this.x[i], y = this.y[i];
      let vx = this.vx[i] * drag, vy = Math.min(MAX_FALL, this.vy[i] + GRAVITY * dt);
      let nx = x + vx * dt, ny = y + vy * dt;
      this.age[i] += dt;

      if (this.through[i]) {
        if (solid(nx, ny) < 0.5) this.through[i] = 0;
      } else if (solid(nx, ny) > 0.5) {
        const wasInside = solid(x, y) > 0.5;
        const norm = normalAt(solid, nx, ny);
        if (wasInside) { // you moved into the grain: push it out, or let it fall in front of you
          let out = false;
          for (let s = 0; norm && s < 8 && !out; s++) { x += norm.x * 4; y += norm.y * 4; out = solid(x, y) <= 0.5; }
          if (out) { vx = norm.x * 90; vy = norm.y * 90; } else this.through[i] = 1;
          nx = x; ny = y;
        } else {
          const n = norm || { x: 0, y: -1 };
          const into = vx * n.x + vy * n.y;
          if (into < 0) {
            vx -= (1 + BOUNCE) * into * n.x; vy -= (1 + BOUNCE) * into * n.y;
            // grains scatter as they hit, and slide off to the sides
            const kick = Math.min(1, -into / 300);
            vx += (Math.random() - 0.5) * 170 * kick + n.x * 25;
            vy += (n.y * Math.random() * 90 - Math.random() * 40) * kick;
          }
          nx = x; ny = y;
        }
      }

      this.x[i] = nx; this.y[i] = ny; this.vx[i] = vx; this.vy[i] = vy;
      if (ny > H + 10 || nx < -40 || nx > W + 40 || this.age[i] > 9) this._remove(i);
    }
  }

  draw(ctx) {
    ctx.save();
    // a faint shadow under each grain, so white sand still shows against a light wall
    ctx.fillStyle = 'rgba(60,45,35,.38)';
    ctx.beginPath();
    for (let i = 0; i < this.n; i++) {
      const s = this.size[i];
      ctx.rect(this.x[i] - s / 2 + 1.2, this.y[i] - s / 2 + 1.2, s, s);
    }
    ctx.fill();
    // three brightness groups, each filled in one go
    for (const [group, colour] of [[0, 'rgba(255,255,255,.95)'], [1, 'rgba(236,238,255,.75)'], [2, 'rgba(255,246,232,.55)']]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (let i = group; i < this.n; i += 3) {
        const s = this.size[i];
        const streak = Math.min(4, Math.abs(this.vy[i]) * 0.005); // faster grains look longer
        ctx.rect(this.x[i] - s / 2, this.y[i] - s / 2 - streak, s, s + streak);
      }
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Which way is "out" of the person here, from how the mask changes around the point. */
export function normalAt(solid, x, y, r = 9) {
  let gx = 0, gy = 0;
  for (const k of [1, 2]) {
    gx += solid(x + r * k, y) - solid(x - r * k, y);
    gy += solid(x, y + r * k) - solid(x, y - r * k);
    gx += (solid(x + r * k, y + r * k) - solid(x - r * k, y - r * k) + solid(x + r * k, y - r * k) - solid(x - r * k, y + r * k)) * 0.5;
    gy += (solid(x + r * k, y + r * k) - solid(x - r * k, y - r * k) - solid(x + r * k, y - r * k) + solid(x - r * k, y + r * k)) * 0.5;
  }
  const len = Math.hypot(gx, gy);
  return len < 0.05 ? null : { x: -gx / len, y: -gy / len };
}

function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15; }

/** Specks that drift away on the air and fade. */
export class Dust {
  constructor(max = 7000) { this.max = max; this.list = []; }

  add(x, y, colour) {
    if (this.list.length >= this.max) return;
    this.list.push({
      x, y, colour, size: 1.5 + Math.random() * 2.8,
      vx: 15 + Math.random() * 70, vy: -10 - Math.random() * 55,
      life: 0, ttl: 1.2 + Math.random() * 2, phase: Math.random() * 7,
    });
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life += dt;
      if (p.life >= p.ttl) { l[i] = l[l.length - 1]; l.pop(); continue; }
      p.vx += (35 + Math.sin(p.phase + p.life * 4) * 90) * dt; // breeze plus swirl
      p.vy += Math.cos(p.phase + p.life * 3) * 80 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }

  draw(ctx) {
    ctx.save();
    for (const p of this.list) {
      const left = 1 - p.life / p.ttl;
      ctx.globalAlpha = Math.min(1, left * 1.4);
      ctx.fillStyle = p.colour;
      const s = p.size * (0.4 + 0.6 * left);
      ctx.fillRect(p.x, p.y, s, s);
    }
    ctx.restore();
  }
}
