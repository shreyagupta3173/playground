// Zooming the camera view. It stays on your face as you move, and everything (picture, face mesh,
// paint) goes through the same rectangle, so the paint stays exactly in place.

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Zoom {
  constructor() { this.reset(); }

  reset() {
    this.level = 1;
    this.follow = null;                // where the face is, in unzoomed screen px
    this.offset = { x: 0, y: 0 };      // where you've chosen to look, relative to the face
  }

  /** Drift towards the face. Not called while painting, so the picture holds still under the brush. */
  track(face, dt) {
    if (!this.follow) { this.follow = { ...face }; return; }
    const k = Math.min(1, dt * 5);
    this.follow.x += (face.x - this.follow.x) * k;
    this.follow.y += (face.y - this.follow.y) * k;
  }

  /** The unzoomed point shown in the middle of the screen. base: unzoomed picture rectangle. */
  focus(base, W, H) {
    const cx = W / 2, cy = H / 2, z = this.level;
    const target = this.follow || { x: cx, y: cy };
    // ease in from the ordinary view, so the first bit of zoom doesn't jump
    const ease = clamp((z - 1) / 0.5, 0, 1);
    const x = cx + (target.x + this.offset.x - cx) * ease, y = cy + (target.y + this.offset.y - cy) * ease;
    // never show past the edge of the camera picture (it is mirrored left to right)
    return {
      x: clamp(x, W - base.x - base.w + cx / z, W - base.x - cx / z),
      y: clamp(y, base.y + cy / z, base.y + base.h - cy / z),
    };
  }

  /** Where the camera picture goes on screen, in the same form as the unzoomed rectangle. */
  rect(base, W, H) {
    const f = this.focus(base, W, H), z = this.level;
    return { x: W / 2 - (W - base.x - f.x) * z, y: H / 2 + (base.y - f.y) * z, w: base.w * z, h: base.h * z };
  }

  /** Change zoom, keeping whatever is under screen point `at` where it is. */
  to(level, at, base, W, H) {
    const next = clamp(level, MIN_ZOOM, MAX_ZOOM);
    const f = this.focus(base, W, H);
    const point = at || { x: W / 2, y: H / 2 };
    const under = { x: f.x + (point.x - W / 2) / this.level, y: f.y + (point.y - H / 2) / this.level };
    this.level = next < 1.02 ? 1 : next;
    this._look({ x: under.x - (point.x - W / 2) / this.level, y: under.y - (point.y - H / 2) / this.level }, base, W, H);
  }

  /** Slide the view by a distance in screen px. */
  pan(dx, dy, base, W, H) {
    if (this.level === 1) return;
    const f = this.focus(base, W, H);
    this._look({ x: f.x - dx / this.level, y: f.y - dy / this.level }, base, W, H);
  }

  _look(point, base, W, H) {
    if (this.level === 1) { this.offset = { x: 0, y: 0 }; return; }
    const from = this.follow || { x: W / 2, y: H / 2 };
    this.offset = { x: point.x - from.x, y: point.y - from.y };
    const kept = this.focus(base, W, H); // forget any part that was beyond the picture's edge
    if (this.level >= 1.5) this.offset = { x: kept.x - from.x, y: kept.y - from.y };
  }
}
