// Strings (version 12, for a bright camera picture): geometry, pitch, pluck detection and neon drawing.
// String ends are stored as fractions of the screen (0..1) so they stay put when the window resizes.

export const NEON = ['#00f6ff', '#ff2bd6', '#39ff14', '#fff200', '#ff7a00', '#a45cff', '#ff2965', '#2f8cff'];

const NAMES = ['C', 'D', 'E', 'G', 'A'];        // major pentatonic: any two strings sound good together
const SEMITONES = [0, 2, 4, 7, 9];
const C3 = 130.813;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * The sound of a string:
 *   length            → note (shorter = higher, like a real instrument)
 *   height on screen  → octave (top third one up, bottom third one down) and brightness
 *   left / right      → stereo position
 */
export function voiceFor(a, b, W, H) {
  const len = Math.hypot((a.x - b.x) * W, (a.y - b.y) * H) / W;
  const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
  const t = clamp(Math.log(len / 0.07) / Math.log(0.85 / 0.07), 0, 1);
  const octave = midY < 0.34 ? 1 : midY > 0.67 ? -1 : 0;
  const step = Math.round((1 - t) * 10) + octave * 5;
  const o = Math.floor(step / 5), n = ((step % 5) + 5) % 5;
  return {
    freq: C3 * Math.pow(2, o + SEMITONES[n] / 12),
    name: NAMES[n] + (3 + o),
    brightness: clamp(1 - midY, 0, 1),
    pan: clamp(midX * 2 - 1, -1, 1) * 0.8,
  };
}

/** Distance from point p to segment a–b, and how far along the segment (0..1) the closest point is. */
export function distToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return { d: Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u), u };
}

/** Where segment p→q crosses a–b: fraction along a–b, or null if it doesn't. */
export function crossing(p, q, a, b) {
  const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / den;
  const u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : null;
}

const TOUCH = 12;      // px: this close counts as touching
const REARM = 28;      // px: a finger must get this far away before it can touch the same string again

export class Harp {
  constructor({ max = 24 } = {}) {
    this.max = max;
    this.strings = [];
    this._nextId = 1;
    this._colour = 0;
  }

  nextColour() { return NEON[this._colour % NEON.length]; }

  add(a, b) {
    const s = { id: this._nextId++, a: { ...a }, b: { ...b }, colour: this.nextColour(), pluckedAt: -1e9, strength: 0, at: 0.5 };
    this._colour++;
    this.strings.push(s);
    if (this.strings.length > this.max) this.strings.shift();
    return s;
  }

  undo() { this.strings.pop(); }
  clear() { this.strings.length = 0; }

  /**
   * Move one fingertip from `from` to `to` (screen px) and return the strings it touched.
   * `finger.blocked` remembers strings it is still resting on, so each touch sounds once.
   */
  touch(finger, from, to, W, H, now) {
    const hits = [];
    for (const s of this.strings) {
      const a = { x: s.a.x * W, y: s.a.y * H }, b = { x: s.b.x * W, y: s.b.y * H };
      const near = distToSegment(to, a, b);
      const cross = from ? crossing(from, to, a, b) : null;
      if (finger.held?.has(s.id)) { // placed by this finger: it has to leave first
        if (near.d > REARM) finger.held.delete(s.id);
        continue;
      }
      if (finger.blocked.has(s.id)) {
        // a fast swipe back across the string counts again, even if no frame saw the finger far away
        const swipedBack = cross !== null && near.d > TOUCH && now - s.pluckedAt > 120;
        if (!swipedBack) { if (near.d > REARM) finger.blocked.delete(s.id); continue; }
      }
      if (cross === null && near.d > TOUCH) continue;
      const speed = from ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
      const strength = clamp(0.45 + speed / 80, 0.45, 1);
      this.pluck(s, strength, cross ?? near.u, now);
      if (near.d <= REARM) finger.blocked.add(s.id); else finger.blocked.delete(s.id);
      hits.push({ string: s, strength });
    }
    return hits;
  }

  /** Stop a finger from sounding strings it is already on (e.g. right after placing one). */
  block(finger, id) { (finger.held ??= new Set()).add(id); }

  pluck(s, strength, at, now) { s.pluckedAt = now; s.strength = strength; s.at = clamp(at, 0.12, 0.88); }

  /** Remove strings within radius of a point. Returns how many went. */
  eraseAt(p, radius, W, H) {
    const before = this.strings.length;
    this.strings = this.strings.filter((s) =>
      distToSegment(p, { x: s.a.x * W, y: s.a.y * H }, { x: s.b.x * W, y: s.b.y * H }).d > radius);
    return before - this.strings.length;
  }

  draw(ctx, W, H, now) {
    for (const s of this.strings) {
      const a = { x: s.a.x * W, y: s.a.y * H }, b = { x: s.b.x * W, y: s.b.y * H };
      const age = (now - s.pluckedAt) / 1000;
      const energy = age < 2.5 ? s.strength * Math.exp(-age / 0.55) : 0;
      drawNeonString(ctx, a, b, s.colour, energy, s.at, age);
      if (age < 1.2) {
        const v = voiceFor(s.a, s.b, W, H);
        drawLabel(ctx, v.name, (a.x + b.x) / 2, (a.y + b.y) / 2 - 22, s.colour, 1 - age / 1.2);
      }
    }
  }
}

/** Glow is built from stacked translucent strokes, which is much faster than shadowBlur. */
export function drawNeonString(ctx, a, b, colour, energy = 0, at = 0.5, age = 0) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
  const amp = energy * Math.min(26, len * 0.08);
  const wave = Math.cos(age * 2 * Math.PI * 13); // visible wobble, far slower than the audible pitch
  const path = (swing) => {
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      // fundamental plus a bump where the finger hit
      const shape = Math.sin(Math.PI * u) * 0.75 + (u < at ? u / at : (1 - u) / (1 - at)) * 0.25;
      const off = amp * shape * swing;
      const x = a.x + (b.x - a.x) * u + nx * off, y = a.y + (b.y - a.y) * u + ny * off;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
  };
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = colour; ctx.fillStyle = colour;
  const layer = (width, alpha) => { ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.stroke(); };
  if (amp > 0.5) { // faint blur of the vibration
    for (const swing of [1, -1]) { path(swing); layer(3, 0.25 * Math.min(1, energy * 2)); }
  }
  path(wave);
  ctx.strokeStyle = '#000';
  layer(11, 0.28); // soft dark edge, so the colour stands out against a bright room
  ctx.strokeStyle = colour;
  layer(22 + energy * 18, 0.12);
  layer(12 + energy * 8, 0.35);
  layer(6.5, 1);
  ctx.strokeStyle = '#fff';
  layer(1.8, 0.9);
  for (const p of [a, b]) drawNeonDot(ctx, p, colour, 6);
  ctx.restore();
}

export function drawNeonDot(ctx, p, colour, r) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = colour;
  for (const [k, alpha] of [[2.6, 0.12], [1.7, 0.25], [1, 0.95]]) {
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 0.9; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawLabel(ctx, text, x, y, colour, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '600 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = colour; ctx.fillText(text, x, y);
  ctx.restore();
}
