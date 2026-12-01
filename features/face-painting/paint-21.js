// Putting paint on a moving face.
// Paint is stored in a flat picture of the face (the "paint picture"). Each triangle of the face mesh
// maps a patch of that picture onto your skin, so when your face moves, the paint moves with it.
// Painting runs the same mapping backwards: a brush mark on screen is warped into the picture.
import { UV, TRIANGLES, VERTICES } from './mesh-16.js';

export const SIZE = 1536; // the paint picture is SIZE × SIZE (fine enough for zoomed-in details)

/** The face as it is on screen right now. points: Float32Array of x, y, z per landmark (screen px). */
export class FaceShape {
  constructor(points) {
    this.p = points;
    const n = TRIANGLES.length / 3;
    this.area = new Float32Array(n);
    let total = 0;
    for (let t = 0; t < n; t++) {
      const [a, b, c] = [TRIANGLES[t * 3] * 3, TRIANGLES[t * 3 + 1] * 3, TRIANGLES[t * 3 + 2] * 3];
      this.area[t] = (points[b] - points[a]) * (points[c + 1] - points[a + 1]) - (points[c] - points[a]) * (points[b + 1] - points[a + 1]);
      total += this.area[t];
    }
    this.front = Math.sign(total) || 1; // triangles wound this way face the camera
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < VERTICES; i++) { lo = Math.min(lo, points[i * 3]); hi = Math.max(hi, points[i * 3]); }
    // cheek to cheek or forehead to chin, whichever holds up better when the head turns
    const tall = Math.hypot(points[10 * 3] - points[152 * 3], points[10 * 3 + 1] - points[152 * 3 + 1]);
    this.width = Math.max(hi - lo, tall * 0.8);
  }

  visible(t) { return this.area[t] * this.front > 0.6; }

  /** The spot on the skin under screen point (x, y), as a triangle and position inside it, or null. */
  locate(x, y) {
    const p = this.p;
    let best = null, depth = Infinity;
    for (let t = 0; t < this.area.length; t++) {
      if (!this.visible(t)) continue;
      const a = TRIANGLES[t * 3] * 3, b = TRIANGLES[t * 3 + 1] * 3, c = TRIANGLES[t * 3 + 2] * 3;
      const u = ((p[b] - x) * (p[c + 1] - y) - (p[c] - x) * (p[b + 1] - y)) / this.area[t];
      const v = ((p[c] - x) * (p[a + 1] - y) - (p[a] - x) * (p[c + 1] - y)) / this.area[t];
      const w = 1 - u - v;
      if (u < -0.001 || v < -0.001 || w < -0.001) continue;
      const z = u * p[a + 2] + v * p[b + 2] + w * p[c + 2];
      if (z < depth) { depth = z; best = { t, u, v, w }; } // the nearest layer wins
    }
    return best;
  }

  /** Where a spot found earlier is now. */
  pointOf({ t, u, v, w }) {
    const p = this.p, a = TRIANGLES[t * 3] * 3, b = TRIANGLES[t * 3 + 1] * 3, c = TRIANGLES[t * 3 + 2] * 3;
    return { x: u * p[a] + v * p[b] + w * p[c], y: u * p[a + 1] + v * p[b + 1] + w * p[c + 1] };
  }
}

export class Painter {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = canvas.height = SIZE;
    this.ctx = canvas.getContext('2d');
    this.history = [];
    this.dirty = true; // needs sending to the graphics card again
    this.empty = true;
  }

  /** Remember the picture so the next stroke can be undone. */
  checkpoint() {
    const copy = document.createElement('canvas');
    copy.width = copy.height = SIZE;
    copy.getContext('2d').drawImage(this.canvas, 0, 0);
    this.history.push({ copy, empty: this.empty });
    if (this.history.length > 15) this.history.shift();
  }

  undo() {
    const last = this.history.pop();
    if (!last) return;
    this.ctx.clearRect(0, 0, SIZE, SIZE);
    this.ctx.drawImage(last.copy, 0, 0);
    this.empty = last.empty; this.dirty = true;
  }

  clear() {
    if (this.empty) return;
    this.checkpoint();
    this.ctx.clearRect(0, 0, SIZE, SIZE);
    this.empty = true; this.dirty = true;
  }

  /**
   * Brush from screen point `from` to `to` on the face.
   * brush: { tool: 'paint' | 'glitter' | 'eraser', colour, width (screen px) }
   */
  stroke(face, from, to, brush) {
    const half = brush.width / 2;
    const minX = Math.min(from.x, to.x) - half, maxX = Math.max(from.x, to.x) + half;
    const minY = Math.min(from.y, to.y) - half, maxY = Math.max(from.y, to.y) + half;
    const specks = brush.tool === 'glitter' ? makeGlitter(from, to, brush) : null;
    const p = face.p, ctx = this.ctx;
    let touched = 0;
    for (let t = 0; t < face.area.length; t++) {
      if (!face.visible(t)) continue;
      const i = [TRIANGLES[t * 3], TRIANGLES[t * 3 + 1], TRIANGLES[t * 3 + 2]];
      const s = i.map((k) => ({ x: p[k * 3], y: p[k * 3 + 1] }));
      if (Math.max(s[0].x, s[1].x, s[2].x) < minX || Math.min(s[0].x, s[1].x, s[2].x) > maxX
        || Math.max(s[0].y, s[1].y, s[2].y) < minY || Math.min(s[0].y, s[1].y, s[2].y) > maxY) continue;
      const d = i.map((k) => ({ x: UV[k * 2] * SIZE, y: (1 - UV[k * 2 + 1]) * SIZE }));
      const m = affine(s, d);
      // skin seen almost edge-on would smear a dot across a huge patch, so leave it alone
      if (!m || Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])) > SIZE * 10 / face.width) continue;
      ctx.save();
      clipTriangle(ctx, d);
      ctx.setTransform(...m); // from here on we draw in screen coordinates
      if (specks) {
        for (const g of specks) { ctx.fillStyle = g.colour; ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.fill(); }
      } else {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.globalCompositeOperation = brush.tool === 'eraser' ? 'destination-out' : 'source-over';
        ctx.strokeStyle = brush.tool === 'eraser' ? '#000' : brush.colour;
        const line = (width, alpha) => {
          ctx.globalAlpha = alpha; ctx.lineWidth = width;
          ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x + 0.01, to.y); ctx.stroke();
        };
        line(brush.width, brush.tool === 'eraser' ? 0.7 : 0.4); // soft edge
        line(brush.width * 0.74, 1);
      }
      ctx.restore();
      touched++;
    }
    if (touched) { this.dirty = true; if (brush.tool !== 'eraser') this.empty = false; }
    return touched;
  }
}

/** Does the segment touch the face at all? Used so a stroke is only recorded if it paints something. */
export function onFace(face, from, to) {
  return !!(face.locate(to.x, to.y) || face.locate(from.x, from.y) || face.locate((from.x + to.x) / 2, (from.y + to.y) / 2));
}

function makeGlitter(from, to, brush) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const half = brush.width / 2;
  const count = Math.min(220, Math.ceil(5 + length * 0.9));
  return Array.from({ length: count }, () => {
    const t = Math.random(), a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * half;
    const shine = Math.random();
    return {
      x: from.x + (to.x - from.x) * t + Math.cos(a) * d, y: from.y + (to.y - from.y) * t + Math.sin(a) * d,
      r: Math.max(0.6, brush.width * (0.025 + Math.random() * 0.055)),
      colour: shine < 0.22 ? '#ffffff' : shine < 0.34 ? '#fff0a8' : brush.colour,
    };
  });
}

/** The transform taking triangle s onto triangle d, as canvas setTransform values. */
export function affine(s, d) {
  const x1 = s[1].x - s[0].x, y1 = s[1].y - s[0].y, x2 = s[2].x - s[0].x, y2 = s[2].y - s[0].y;
  const det = x1 * y2 - x2 * y1;
  if (Math.abs(det) < 1e-6) return null;
  const X1 = d[1].x - d[0].x, Y1 = d[1].y - d[0].y, X2 = d[2].x - d[0].x, Y2 = d[2].y - d[0].y;
  const a = (X1 * y2 - X2 * y1) / det, c = (X2 * x1 - X1 * x2) / det;
  const b = (Y1 * y2 - Y2 * y1) / det, e = (Y2 * x1 - Y1 * x2) / det;
  return [a, b, c, e, d[0].x - a * s[0].x - c * s[0].y, d[0].y - b * s[0].x - e * s[0].y];
}

/** Clip to a triangle grown very slightly, so no hairline gaps show between neighbours. */
function clipTriangle(ctx, d) {
  const cx = (d[0].x + d[1].x + d[2].x) / 3, cy = (d[0].y + d[1].y + d[2].y) / 3;
  ctx.beginPath();
  d.forEach((q, i) => {
    const len = Math.hypot(q.x - cx, q.y - cy) || 1;
    const x = q.x + ((q.x - cx) / len) * 1.1, y = q.y + ((q.y - cy) / len) * 1.1;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
}
