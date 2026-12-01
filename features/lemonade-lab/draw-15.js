// The things you must not squeeze, and what happens if you do.
import { drawLemon } from './draw-14.js';

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function painted(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  paint(g);
  return c;
}
const disc = (g, x, y, r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };

// both pictures use radius 100 in a 280 square
const bombPicture = painted(280, (g) => {
  const body = g.createRadialGradient(-34, -20, 6, 0, 14, 100);
  body.addColorStop(0, '#8b8f9c'); body.addColorStop(0.35, '#33353f'); body.addColorStop(1, '#0b0c10');
  disc(g, 0, 14, 90, body);
  g.fillStyle = '#4a4d58'; g.save(); g.translate(48, -62); g.rotate(0.65); g.beginPath(); g.roundRect(-26, -18, 52, 32, 6); g.fill(); g.restore();
  g.strokeStyle = '#c9a36a'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(58, -76); g.quadraticCurveTo(72, -122, 112, -104); g.stroke();
  disc(g, -40, -22, 17, 'rgba(255,255,255,.5)');
  // a face, so there's no mistaking it
  g.strokeStyle = '#ff5a4f'; g.lineWidth = 9;
  g.beginPath(); g.moveTo(-42, 2); g.lineTo(-14, 16); g.moveTo(42, 2); g.lineTo(14, 16); g.stroke();
  disc(g, -25, 28, 8, '#ff5a4f'); disc(g, 25, 28, 8, '#ff5a4f');
  g.beginPath(); g.arc(0, 74, 24, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
});

const melonPicture = painted(280, (g) => {
  g.save(); g.beginPath(); g.ellipse(0, 0, 112, 90, -0.25, 0, TAU); g.clip();
  const skin = g.createRadialGradient(-36, -34, 8, 0, 0, 130);
  skin.addColorStop(0, '#8fd45a'); skin.addColorStop(0.55, '#3f9e37'); skin.addColorStop(1, '#175a22');
  g.fillStyle = skin; g.fillRect(-140, -140, 280, 280);
  g.strokeStyle = 'rgba(10,70,20,.8)'; g.lineWidth = 13; g.rotate(-0.25);
  for (let k = -3; k <= 3; k++) {
    g.beginPath(); g.moveTo(-120, k * 6);
    for (let x = -100; x <= 120; x += 20) g.lineTo(x, k * 34 * Math.cos((x / 130) * 1.3) + ((x / 20) % 2 ? 5 : -5));
    g.stroke();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(-44, -40, 30, 14, -0.6, 0, TAU); g.fill();
  g.strokeStyle = '#6b5a22'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(96, -34); g.quadraticCurveTo(120, -58, 110, -76); g.stroke();
});

export function drawItem(ctx, item, r, highlight) {
  if (item.kind === 'lemon') return drawLemon(ctx, item, r, highlight);
  const bomb = item.kind === 'bomb';
  const bob = item.heldBy ? 0 : Math.sin(item.phase * 2.1) * r * 0.08;
  const danger = clamp01(item.armed / 0.22);
  const size = r * (bomb ? 1 : 1.12);
  ctx.save();
  ctx.translate(item.x + (danger ? Math.sin(item.phase * 70) * r * 0.07 : 0), item.y + bob);
  ctx.rotate(item.tilt * 0.6);
  ctx.shadowColor = highlight || danger ? '#ff5040' : 'rgba(0,0,0,.3)';
  ctx.shadowBlur = highlight || danger ? 30 : 14;
  ctx.scale((size / 100) * (1 + 0.14 * item.squeeze), (size / 100) * (1 - 0.18 * item.squeeze));
  ctx.drawImage(bomb ? bombPicture : melonPicture, -140, -140);
  if (bomb) { // the fizzing fuse
    ctx.shadowColor = '#ffb020'; ctx.shadowBlur = 18;
    for (let i = 0; i < 7; i++) {
      const a = item.phase * 11 + i * 0.9, d = 8 + ((item.phase * 60 + i * 13) % 20);
      disc(ctx, 112 + Math.cos(a) * d, -104 + Math.sin(a) * d, 3.5, i % 2 ? '#fff3a0' : '#ff8a1f');
    }
    disc(ctx, 112, -104, 9 + Math.sin(item.phase * 24) * 3, '#ffe36b');
  }
  ctx.restore();
}

/** How far to jolt the picture right after a mistake. */
export function shakeOffset(lab) {
  if (lab.state !== 'lost' || lab.endedFor > 0.6) return { x: 0, y: 0 };
  const power = (lab.lostTo === 'bomb' ? 22 : 9) * (1 - lab.endedFor / 0.6);
  return { x: (Math.random() - 0.5) * power, y: (Math.random() - 0.5) * power };
}

export function drawBlast(ctx, lab, W, H) {
  const b = lab.blast;
  if (!b) return;
  const t = lab.endedFor;
  ctx.save();
  if (b.kind === 'bomb') {
    if (t < 0.5) { // fireball and shock ring
      const r = 40 + t * 700;
      const fire = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
      fire.addColorStop(0, `rgba(255,250,200,${1 - t * 2})`); fire.addColorStop(0.45, `rgba(255,150,30,${0.85 * (1 - t * 2)})`); fire.addColorStop(1, 'rgba(255,50,0,0)');
      disc(ctx, b.x, b.y, r, fire);
      ctx.strokeStyle = `rgba(255,255,255,${1 - t * 2})`; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(b.x, b.y, r * 1.15, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = `rgba(40,0,0,${Math.min(0.35, t * 0.5)})`; ctx.fillRect(-30, -30, W + 60, H + 60);
  } else { // juicy splat that sticks to the screen
    const grow = clamp01(t * 7), r = lab.lemonRadius * 1.9 * grow;
    ctx.fillStyle = 'rgba(236,40,72,.82)';
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * TAU, d = r * (i % 2 ? 0.72 : 1 + 0.35 * Math.abs(Math.sin(i * 7.3)));
      ctx.lineTo(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d);
    }
    ctx.fill();
    for (let i = 0; i < 6; i++) { // drips
      const x = b.x + Math.sin(i * 4.1) * r * 0.7, len = Math.min(t, 1.6) * (50 + i * 22);
      ctx.beginPath(); ctx.roundRect(x - 5, b.y, 10, len, 5); ctx.fill();
    }
    ctx.fillStyle = '#23130f';
    for (let i = 0; i < 11; i++) { ctx.beginPath(); ctx.ellipse(b.x + Math.cos(i * 2.4) * r * 0.55 * ((i % 3) / 3 + 0.4), b.y + Math.sin(i * 2.4) * r * 0.5, 4 * grow, 7 * grow, i, 0, TAU); ctx.fill(); }
  }
  for (const p of lab.bits) {
    ctx.globalAlpha = clamp01(p.life * 1.6);
    ctx.fillStyle = p.colour;
    if (p.round) disc(ctx, p.x, p.y, p.size, p.colour);
    else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.fillRect(-p.size * 1.4, -p.size * 0.7, p.size * 2.8, p.size * 1.4); ctx.restore(); }
  }
  ctx.restore();
}
