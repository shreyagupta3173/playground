// A stand-in face for when there's no camera: a simple shaded head that slowly turns and sways,
// so you can paint it and see the paint stay put.
import { MODEL, TRIANGLES, VERTICES } from './mesh-16.js';

export class PracticeFace {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 960; this.canvas.height = 720;
    /** Same shape as camera landmarks: x, y as fractions of the picture, z relative to its width. */
    this.landmarks = Array.from({ length: VERTICES }, () => ({ x: 0, y: 0, z: 0 }));
  }

  update(seconds) {
    const g = this.canvas.getContext('2d');
    const yaw = Math.sin(seconds * 0.7) * 0.38, roll = Math.sin(seconds * 0.45) * 0.09;
    const cx = 480 + Math.sin(seconds * 0.55) * 50, cy = 350 + Math.sin(seconds * 0.9) * 14, scale = 31;
    const pts = [];
    for (let i = 0; i < VERTICES; i++) {
      const x0 = MODEL[i * 3], y0 = MODEL[i * 3 + 1], z0 = MODEL[i * 3 + 2];
      const x1 = x0 * Math.cos(yaw) + z0 * Math.sin(yaw), z1 = z0 * Math.cos(yaw) - x0 * Math.sin(yaw);
      const x = x1 * Math.cos(roll) + y0 * Math.sin(roll), y = y0 * Math.cos(roll) - x1 * Math.sin(roll);
      pts.push({ x: cx + x * scale, y: cy - y * scale, z: -z1 * scale });
      Object.assign(this.landmarks[i], { x: pts[i].x / 960, y: pts[i].y / 720, z: -z1 * scale / 960 });
    }
    const back = g.createLinearGradient(0, 0, 0, 720);
    back.addColorStop(0, '#6d4a68'); back.addColorStop(1, '#3b2a45');
    g.fillStyle = back; g.fillRect(0, 0, 960, 720);
    // neck and hair behind the face
    g.fillStyle = '#3a2420'; g.beginPath(); g.ellipse(cx, cy - 40, 285, 330, roll, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b98069'; g.fillRect(cx - 105, cy + 150, 210, 460);
    const tris = [];
    for (let t = 0; t < TRIANGLES.length; t += 3) {
      const [a, b, c] = [pts[TRIANGLES[t]], pts[TRIANGLES[t + 1]], pts[TRIANGLES[t + 2]]];
      tris.push({ a, b, c, z: a.z + b.z + c.z });
    }
    tris.sort((p, q) => q.z - p.z); // far ones first
    for (const { a, b, c } of tris) {
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const lit = 0.55 + 0.45 * Math.abs((nx * -0.25 + ny * -0.35 + nz * 0.9) / len);
      g.fillStyle = g.strokeStyle = `rgb(${236 * lit}, ${178 * lit}, ${152 * lit})`;
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); g.fill(); g.stroke();
    }
    // eyes and lips
    const ring = (ids, fill) => { g.fillStyle = fill; g.beginPath(); ids.forEach((i, k) => (k ? g.lineTo(pts[i].x, pts[i].y) : g.moveTo(pts[i].x, pts[i].y))); g.closePath(); g.fill(); };
    ring([33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], '#2c1c1c');
    ring([263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466], '#2c1c1c');
    ring([61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146], '#a9505a');
    ring([78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191], '#5a2029');
  }
}
