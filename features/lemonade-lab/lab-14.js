// The lemonade world: floating lemons, the glass, falling juice, and which hand is holding what.
// Everything is in screen pixels. No drawing happens here.

export const LEMONS = 5;
const SQUEEZE_SECONDS = 4;     // one lemon pours for this long
const LEMONS_PER_GLASS = 3;    // roughly this many fill the glass
const DROPS_PER_SECOND = 70;
const GRAVITY = 1300;
const RELEASE_MS = 140;        // a grip must be gone this long to count as let go
const LOST_MS = 350;           // a hand can drop out of tracking this long without letting go
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Lab {
  constructor(W, H) {
    this.W = W; this.H = H;
    this.lemons = [];
    this.drops = [];
    this.splashes = [];
    this.hands = [];
    this.glass = { x: W / 2, y: H * 0.965, fill: 0, slosh: 0, sloshSpeed: 0, ripple: 0, lastX: W / 2, lastY: H * 0.965, heldBy: null, fullFor: 0 };
    this.squeezed = 0;
    this._id = 1;
    for (let i = 0; i < LEMONS; i++) this.lemons.push(this._newLemon((i + 0.5) / LEMONS));
  }

  get lemonRadius() { return clamp(Math.min(this.H * 0.085, this.W * 0.08), 24, 80); }

  /** Size and corners of the glass. x is its middle, y its base. */
  glassShape() {
    const h = clamp(Math.min(this.H * 0.36, this.W * 0.42), 110, 330);
    const top = h * 0.68, bottom = h * 0.5;
    return { h, top, bottom, x: this.glass.x, y: this.glass.y, rim: this.glass.y - h };
  }

  _newLemon(across = Math.random(), fromSide = false) {
    const r = this.lemonRadius;
    const side = Math.random() < 0.5 ? -1 : 1;
    return {
      id: this._id++,
      x: fromSide ? (side < 0 ? -r : this.W + r) : clamp(across * this.W, r, this.W - r),
      y: this.H * (0.14 + Math.random() * 0.3),
      vx: fromSide ? -side * 60 : (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 24,
      phase: Math.random() * 7, tilt: (Math.random() - 0.5) * 0.6,
      juice: 1, squeeze: 0, heldBy: null, fade: 1, spentFor: 0, owed: 0,
    };
  }

  resize(W, H) {
    const sx = W / this.W, sy = H / this.H;
    for (const l of this.lemons) { l.x *= sx; l.y *= sy; }
    for (const k of ['x', 'lastX']) this.glass[k] *= sx;
    for (const k of ['y', 'lastY']) this.glass[k] *= sy;
    this.drops.length = 0;
    this.W = W; this.H = H;
  }

  empty() { this.glass.fill = 0; this.glass.fullFor = 0; this.drops = this.drops.filter((d) => !d.inside); }

  // ---------------------------------------------------------------- hands
  /** inputs: [{ id?, grip: 'pinch'|'fist'|null, x, y }] for every hand seen this frame. */
  setHands(inputs, now) {
    const unused = new Set(this.hands);
    for (const input of inputs) {
      // follow each hand by where it is (left / right labels can flip)
      let hand = null, best = this.W * 0.3;
      for (const h of unused) {
        const d = input.id !== undefined ? (h.id === input.id ? 0 : Infinity) : Math.hypot(h.x - input.x, h.y - input.y);
        if (d < best) { best = d; hand = h; }
      }
      if (hand) unused.delete(hand);
      else { hand = { id: input.id, x: input.x, y: input.y, holding: null, openSince: null }; this.hands.push(hand); }
      hand.x = input.x; hand.y = input.y; hand.grip = input.grip; hand.seen = now; hand.present = true;

      if (input.grip) {
        hand.openSince = null;
        // a fist only takes the glass; changing a pinch into a fist lets go of a lemon
        if (hand.holding?.lemon && input.grip !== 'pinch') this._release(hand);
        if (!hand.holding) this._grab(hand);
      } else if (hand.holding) {
        hand.openSince ??= now;
        if (now - hand.openSince >= RELEASE_MS) this._release(hand);
      }
    }
    for (const h of unused) {
      h.present = false;
      if (now - h.seen > LOST_MS) { this._release(h); this.hands.splice(this.hands.indexOf(h), 1); }
    }
  }

  lemonAt(x, y) {
    let found = null, best = this.lemonRadius * 1.35;
    for (const l of this.lemons) {
      const d = Math.hypot(l.x - x, l.y - y);
      if (!l.heldBy && l.juice > 0 && d < best) { best = d; found = l; }
    }
    return found;
  }

  overGlass(x, y) {
    const g = this.glassShape(), pad = g.h * 0.16;
    return Math.abs(x - g.x) < g.top / 2 + pad && y > g.rim - pad && y < g.y + pad;
  }

  _grab(hand) {
    const lemon = hand.grip === 'pinch' ? this.lemonAt(hand.x, hand.y) : null;
    if (lemon) {
      lemon.heldBy = hand;
      hand.holding = { lemon };
    } else if (!this.glass.heldBy && this.overGlass(hand.x, hand.y)) {
      this.glass.heldBy = hand;
      hand.holding = { glass: true, dx: this.glass.x - hand.x, dy: this.glass.y - hand.y };
    }
  }

  _release(hand) {
    const held = hand.holding;
    if (!held) return;
    if (held.lemon) { held.lemon.heldBy = null; held.lemon.vx = (Math.random() - 0.5) * 40; held.lemon.vy = -20; }
    else this.glass.heldBy = null;
    hand.holding = null; hand.openSince = null;
  }

  // ---------------------------------------------------------------- time
  update(dt) {
    this._moveGlass(dt);
    this._moveLemons(dt);
    this._moveDrops(dt);
  }

  _moveGlass(dt) {
    const g = this.glass, hand = g.heldBy;
    // while an open-handed moment is being waited out, the glass stays where it is
    if (hand && hand.grip && hand.present) {
      const s = this.glassShape(), k = Math.min(1, dt * 22);
      const tx = clamp(hand.x + hand.holding.dx, s.top / 2, this.W - s.top / 2);
      const ty = clamp(hand.y + hand.holding.dy, s.h + 4, this.H - 4);
      g.x += (tx - g.x) * k; g.y += (ty - g.y) * k;
    }
    // the liquid leans away from a sudden move, then settles
    const push = (g.x - g.lastX) / this.glassShape().h;
    g.lastX = g.x; g.lastY = g.y;
    g.sloshSpeed += (-push * 9 - g.slosh * 60 - g.sloshSpeed * 5) * dt;
    g.slosh = clamp(g.slosh + g.sloshSpeed * dt - push * 0.25, -0.16, 0.16);
    g.ripple = Math.max(0, g.ripple - dt * 1.6);
    g.fullFor = g.fill >= 1 ? g.fullFor + dt : 0;
  }

  _moveLemons(dt) {
    const r = this.lemonRadius;
    for (let i = this.lemons.length - 1; i >= 0; i--) {
      const l = this.lemons[i], hand = l.heldBy;
      l.phase += dt;
      l.squeeze += ((hand && hand.grip === 'pinch' ? 1 : 0) - l.squeeze) * Math.min(1, dt * 12);
      if (hand) {
        if (hand.present) { const k = Math.min(1, dt * 18); l.x += (hand.x - l.x) * k; l.y += (hand.y - l.y) * k; }
        if (hand.grip === 'pinch' && hand.present && l.juice > 0 && l.squeeze > 0.5) this._pour(l, dt);
      } else {
        l.x += l.vx * dt; l.y += (l.vy + Math.sin(l.phase * 1.7) * 14) * dt;
        // drift back into the upper part of the picture, clear of the glass's resting place
        if (l.x < r) l.vx += 90 * dt; else if (l.x > this.W - r) l.vx -= 90 * dt;
        if (l.y < r * 1.2) l.vy += 90 * dt; else if (l.y > this.H * 0.52) l.vy -= 70 * dt;
        l.vx *= Math.pow(0.9, dt); l.vy *= Math.pow(0.85, dt);
        if (Math.abs(l.vx) < 12) l.vx += (l.vx < 0 ? -1 : 1) * 14 * dt;
        for (const o of this.lemons) { // don't pile up
          if (o === l || o.heldBy) continue;
          const dx = l.x - o.x, dy = l.y - o.y, d = Math.hypot(dx, dy) || 1;
          if (d < r * 2.4) { l.vx += (dx / d) * 60 * dt; l.vy += (dy / d) * 60 * dt; }
        }
      }
      if (l.juice <= 0) { // squeezed dry: fade away and let a fresh one float in
        l.spentFor += dt;
        if (l.spentFor > 0.8) l.fade -= dt * 1.6;
        if (l.fade <= 0) {
          if (l.heldBy) l.heldBy.holding = null;
          this.lemons[i] = this._newLemon(Math.random(), true);
        }
      }
    }
  }

  _pour(l, dt) {
    const used = Math.min(l.juice, dt / SQUEEZE_SECONDS);
    l.juice -= used;
    if (l.juice < 1e-6) { l.juice = 0; this.squeezed++; }
    l.owed += used * SQUEEZE_SECONDS * DROPS_PER_SECOND;
    const each = 1 / (SQUEEZE_SECONDS * DROPS_PER_SECOND * LEMONS_PER_GLASS);
    while (l.owed >= 0.999) {
      l.owed--;
      const r = this.lemonRadius;
      this.drops.push({ x: l.x + (Math.random() - 0.5) * r * 0.28, y: l.y + r * 0.55, vx: (Math.random() - 0.5) * 22,
        vy: 90 + Math.random() * 90, r: 2.4 + Math.random() * 2.8, volume: each, inside: false });
    }
  }

  _moveDrops(dt) {
    const g = this.glass, s = this.glassShape();
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      const before = d.y;
      d.vy = Math.min(1100, d.vy + GRAVITY * dt);
      d.y += d.vy * dt;
      if (d.inside) {
        d.x += g.x - d.glassX; d.glassX = g.x; // carried along with the glass
        if (d.y >= g.y - g.fill * s.h * 0.88 - s.h * 0.05) {
          g.fill = Math.min(1, g.fill + d.volume);
          g.ripple = Math.min(1, g.ripple + 0.12);
          this.drops.splice(i, 1);
        }
        continue;
      }
      d.x += d.vx * dt;
      if (before <= s.rim && d.y >= s.rim && Math.abs(d.x - s.x) < s.top / 2 - 2) {
        d.inside = true; d.glassX = g.x;
        if (g.fill >= 1) { this._splash(d.x, s.rim); this.drops.splice(i, 1); }
      } else if (d.y > this.H) {
        this._splash(d.x, this.H - 3);
        this.drops.splice(i, 1);
      }
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const p = this.splashes[i];
      p.life -= dt; p.vy += GRAVITY * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) this.splashes.splice(i, 1);
    }
  }

  _splash(x, y) {
    if (this.splashes.length > 120) return;
    for (let i = 0; i < 2; i++) this.splashes.push({ x, y, vx: (Math.random() - 0.5) * 140, vy: -80 - Math.random() * 120, life: 0.35 });
  }
}
