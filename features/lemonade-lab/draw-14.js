// Drawing the lemons, the juice and the glass.

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** One lemon painted once, then reused. Radius 100 in a 280 × 240 picture. */
const lemonPicture = (() => {
  const c = document.createElement('canvas');
  c.width = 280; c.height = 240;
  const g = c.getContext('2d');
  g.translate(140, 126);
  const body = () => {
    g.beginPath();
    g.moveTo(-122, 2);
    g.bezierCurveTo(-108, -8, -92, -80, 0, -82);
    g.bezierCurveTo(92, -80, 108, -10, 124, -2);
    g.bezierCurveTo(108, 10, 92, 80, 0, 82);
    g.bezierCurveTo(-92, 80, -108, 12, -122, 2);
    g.closePath();
  };
  const skin = g.createRadialGradient(-30, -34, 8, 0, 0, 130);
  skin.addColorStop(0, '#fff9a8'); skin.addColorStop(0.45, '#ffe528'); skin.addColorStop(1, '#e6a800');
  g.fillStyle = skin; body(); g.fill();
  g.save(); body(); g.clip();
  for (let i = 0; i < 260; i++) { // peel dimples
    g.fillStyle = i % 2 ? 'rgba(190,130,0,.20)' : 'rgba(255,255,210,.35)';
    g.beginPath(); g.arc((Math.random() - 0.5) * 240, (Math.random() - 0.5) * 164, 1 + Math.random() * 1.6, 0, TAU); g.fill();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-42, -42, 34, 15, -0.45, 0, TAU); g.fill();
  g.fillStyle = '#5fa83a'; g.beginPath(); g.moveTo(14, -80); g.quadraticCurveTo(46, -128, 92, -108); g.quadraticCurveTo(62, -70, 14, -80); g.fill();
  g.strokeStyle = '#3f7d24'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, -80); g.quadraticCurveTo(48, -102, 78, -105); g.stroke();
  g.fillStyle = '#7a8f2a'; g.beginPath(); g.arc(8, -80, 7, 0, TAU); g.fill();
  return c;
})();

export function drawLemon(ctx, l, r, highlight) {
  const bob = l.heldBy ? 0 : Math.sin(l.phase * 2.1) * r * 0.08;
  const wobble = l.heldBy ? Math.sin(l.phase * 34) * 0.03 * l.squeeze * (l.juice > 0 ? 1 : 0) : 0;
  const shrink = 0.72 + 0.28 * l.juice;           // gets smaller as it empties
  ctx.save();
  ctx.globalAlpha = clamp01(l.fade);
  ctx.translate(l.x, l.y + bob);
  ctx.rotate(l.tilt * (1 - l.squeeze) + wobble);
  ctx.shadowColor = highlight ? '#fffbe0' : 'rgba(0,0,0,.3)';
  ctx.shadowBlur = highlight ? 28 : 14;
  ctx.shadowOffsetY = highlight ? 0 : 6;
  // pinched from above and below: flatter and a little wider
  ctx.scale((r / 112) * shrink * (1 + 0.16 * l.squeeze), (r / 100) * shrink * (1 - 0.3 * l.squeeze));
  if (l.juice === 0) ctx.filter = 'saturate(.55) brightness(.85)';
  ctx.drawImage(lemonPicture, -140, -126);
  ctx.restore();
  if (l.heldBy && l.juice > 0) { // how much juice is left
    ctx.save();
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(l.x, l.y, r * 1.35, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#fff27a'; ctx.beginPath(); ctx.arc(l.x, l.y, r * 1.35, -Math.PI / 2, -Math.PI / 2 + TAU * l.juice); ctx.stroke();
    ctx.restore();
  }
}

export function drawDrops(ctx, drops, splashes) {
  ctx.save();
  ctx.fillStyle = '#ffd81f';
  ctx.strokeStyle = 'rgba(190,120,0,.55)'; ctx.lineWidth = 1;
  for (const d of drops) {
    const stretch = 1 + Math.min(2.2, d.vy / 360);
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.85, d.r * stretch, 0, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,230,80,.9)';
  for (const p of splashes) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, TAU); ctx.fill(); }
  ctx.restore();
}

/** s = lab.glassShape(); juice already inside is drawn between the back and front of the glass. */
export function drawGlass(ctx, lab, time, highlight) {
  const g = lab.glass, s = lab.glassShape();
  const { x, y, h, top, bottom, rim } = s;
  const lip = top * 0.11; // how round the openings look
  const halfAt = (py) => (bottom + (top - bottom) * clamp01((y - py) / h)) / 2;
  const walls = (inset = 0) => {
    ctx.beginPath();
    ctx.moveTo(x - top / 2 + inset, rim);
    ctx.lineTo(x - bottom / 2 + inset, y - lip * 0.6);
    ctx.quadraticCurveTo(x, y + lip * 0.7 - inset, x + bottom / 2 - inset, y - lip * 0.6);
    ctx.lineTo(x + top / 2 - inset, rim);
  };
  ctx.save();
  // shadow and the back of the glass
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(x, y + lip * 0.25, bottom * 0.62, lip * 0.5, 0, 0, TAU); ctx.fill();
  walls(); ctx.ellipse(x, rim, top / 2, lip, 0, 0, Math.PI, true);
  ctx.fillStyle = 'rgba(220,244,255,.16)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, rim, top / 2, lip, 0, Math.PI, TAU); ctx.stroke();

  // lemonade
  if (g.fill > 0.004) {
    const level = y - lip * 0.5 - g.fill * h * 0.88;
    const lean = g.slosh * h, half = halfAt(level) - 4;
    const wave = Math.sin(time * 14) * g.ripple * 4;
    ctx.save();
    walls(4); ctx.closePath(); ctx.clip();
    const liquid = ctx.createLinearGradient(0, level, 0, y);
    liquid.addColorStop(0, 'rgba(255,240,130,.9)'); liquid.addColorStop(1, 'rgba(255,196,20,.92)');
    ctx.fillStyle = liquid;
    ctx.beginPath();
    ctx.moveTo(x - half - 20, level + lean + wave);
    ctx.quadraticCurveTo(x, level - wave * 2, x + half + 20, level - lean + wave);
    ctx.lineTo(x + top, y + h * 0.2); ctx.lineTo(x - top, y + h * 0.2); ctx.fill();
    // surface
    ctx.fillStyle = 'rgba(255,250,190,.85)';
    ctx.beginPath(); ctx.ellipse(x, level, half, lip * 0.7, Math.atan2(-lean, half), 0, TAU); ctx.fill();
    // ice cubes bob once there's something to float in
    if (g.fill > 0.18) {
      for (const [dx, dy, turn] of [[-0.22, 0.045, 0.4], [0.2, 0.075, -0.3], [-0.02, 0.15, 0.15]]) {
        const size = h * 0.13;
        ctx.save();
        ctx.translate(x + dx * top, level + dy * h + Math.sin(time * 2 + dx * 20) * 3 - lean * dx * 2);
        ctx.rotate(turn + g.slosh * 2);
        ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.25); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    // rising bubbles
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 14; i++) {
      const t = (time * (0.12 + (i % 5) * 0.03) + i * 0.137) % 1;
      const by = y - lip - t * (y - lip - level);
      ctx.beginPath(); ctx.arc(x + Math.sin(i * 12.9) * halfAt(by) * 0.75, by, 1.4 + (i % 3), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // a straw and a slice of lemon once it's full
  if (g.fill >= 1) {
    const grow = clamp01(g.fullFor * 2.5);
    ctx.save();
    ctx.globalAlpha = grow;
    ctx.strokeStyle = '#ff5f8f'; ctx.lineWidth = h * 0.045; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - bottom * 0.15, y - h * 0.18); ctx.lineTo(x + top * 0.22, rim - h * 0.3); ctx.stroke();
    ctx.translate(x - top / 2 + 4, rim + 2); ctx.scale(grow, grow); ctx.rotate(-0.5);
    const r = h * 0.17;
    const disc = (rr, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill(); };
    disc(r, '#ffc61a'); disc(r * 0.84, '#fff7c9');
    for (let i = 0; i < 8; i++) { ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r * 0.74, (i / 8) * TAU + 0.08, ((i + 1) / 8) * TAU - 0.08); ctx.fill(); }
    ctx.restore();
  }

  // front of the glass
  if (highlight) { ctx.shadowColor = '#d9ff7a'; ctx.shadowBlur = 24; }
  ctx.strokeStyle = highlight ? '#efffc0' : 'rgba(255,255,255,.9)'; ctx.lineWidth = highlight ? 4 : 3; ctx.lineJoin = 'round';
  walls(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, rim, top / 2, lip, 0, 0, Math.PI); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineCap = 'round';
  ctx.lineWidth = h * 0.035; ctx.beginPath(); ctx.moveTo(x - top * 0.36, rim + h * 0.16); ctx.lineTo(x - bottom * 0.37, y - h * 0.2); ctx.stroke();
  ctx.lineWidth = h * 0.015; ctx.beginPath(); ctx.moveTo(x + top * 0.38, rim + h * 0.2); ctx.lineTo(x + top * 0.36, rim + h * 0.4); ctx.stroke();
  ctx.restore();
}

/** Words that float above a full glass. */
export function drawCheer(ctx, lab, time) {
  const g = lab.glass;
  if (g.fill < 1) return;
  const s = lab.glassShape(), y = Math.max(40, s.rim - s.h * 0.45), a = clamp01(g.fullFor * 2);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = `700 ${Math.round(s.h * 0.13)}px Outfit, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(60,45,0,.75)'; ctx.strokeText('Lemonade ready! 🍋', s.x, y);
  ctx.fillStyle = '#fff59a'; ctx.fillText('Lemonade ready! 🍋', s.x, y);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 10; i++) {
    const t = (time * 0.5 + i * 0.1) % 1, px = s.x + Math.cos(i * 2.4) * s.h * (0.45 + t * 0.35), py = s.y - s.h * 0.55 + Math.sin(i * 2.4) * s.h * (0.35 + t * 0.25);
    ctx.globalAlpha = a * Math.sin(t * Math.PI);
    ctx.beginPath(); ctx.moveTo(px, py - 9);
    for (const [dx, dy] of [[9, 0], [0, 9], [-9, 0], [0, -9]]) ctx.quadraticCurveTo(px, py, px + dx, py + dy);
    ctx.fill();
  }
  ctx.restore();
}
