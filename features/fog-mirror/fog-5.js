// FogSurface: a low-res alpha mask (fog density) + a blurred/frosted copy of the camera image.
// mask alpha 1 = fully fogged, 0 = clear glass.

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w | 0);
  c.height = Math.max(1, h | 0);
  return c;
}

function makeFrostTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + Math.random() * 55;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.random() < 0.08 ? 120 + Math.random() * 120 : Math.random() * 40;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** One bead of water: darker top, bright lower edge (light refracted through it) and a glint. */
function paintDroplet(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(1, 1.15);
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, 'rgba(40,50,85,0.5)');
  g.addColorStop(0.55, 'rgba(120,135,175,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0.75)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Tileable scatter of tiny condensation beads. */
function makeDropletTexture(size = 512, count = 170) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  for (let i = 0; i < count; i++) {
    const r = 0.8 + Math.pow(Math.random(), 3) * 3.6;
    paintDroplet(ctx, r * 2 + Math.random() * (size - r * 4), r * 2 + Math.random() * (size - r * 4), r);
  }
  return c;
}

const supportsCanvasFilter = (() => {
  try {
    const ctx = makeCanvas(2, 2).getContext('2d');
    ctx.filter = 'blur(2px)';
    return ctx.filter === 'blur(2px)';
  } catch { return false; }
})();

export class FogSurface {
  constructor({ scale = 0.5 } = {}) {
    this.scale = scale; // mask/fog resolution relative to the screen
    this.mask = makeCanvas(1, 1);
    this.wet = makeCanvas(1, 1);   // where water has cleared the glass; gives strokes their wet edges
    this.edge = makeCanvas(1, 1);  // scratch canvas for those edges
    this.droplets = makeDropletTexture();
    this.fog = makeCanvas(1, 1);
    this.small = makeCanvas(1, 1);
    this.frost = makeFrostTexture();
    this.W = 1; this.H = 1;
    this.darkness = 0.68; // low-exposure look, same amount as Musical Strings
    this._evapAcc = 0;
  }

  get mctx() { return this.mask.getContext('2d'); }

  resize(W, H) {
    if (W === this.W && H === this.H) return;
    const old = this.mask;
    const w = Math.round(W * this.scale), h = Math.round(H * this.scale);
    this.mask = makeCanvas(w, h);
    this.mctx.drawImage(old, 0, 0, w, h); // keep existing fog when resizing
    const oldWet = this.wet;
    this.wet = makeCanvas(w, h);
    this.wet.getContext('2d').drawImage(oldWet, 0, 0, w, h);
    this.edge = makeCanvas(w, h);
    this.fog = makeCanvas(w, h);
    const sd = supportsCanvasFilter ? 6 : 14; // without canvas filter, blur by heavy downscale
    this.small = makeCanvas(W / sd, H / sd);
    this.W = W; this.H = H;
  }

  // ---- mask painting (all coordinates in screen px) ----
  _s(v) { return v * this.scale; }

  breathe(x, y, radius, alpha) {
    const ctx = this.mctx, wctx = this.wet.getContext('2d');
    const sx = this._s(x), sy = this._s(y), r = Math.max(4, this._s(radius));
    ctx.save(); wctx.save();
    ctx.globalCompositeOperation = 'source-over';
    wctx.globalCompositeOperation = 'destination-out'; // new fog covers old water marks
    const blob = (bx, by, br, a) => {
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.6})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      for (const c of [ctx, wctx]) {
        c.fillStyle = g;
        c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill();
      }
    };
    blob(sx, sy, r, alpha);
    // a few jittered puffs make the edge look organic instead of a perfect circle
    for (let i = 0; i < 3; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = r * (0.35 + Math.random() * 0.45);
      blob(sx + Math.cos(ang) * d, sy + Math.sin(ang) * d * 0.8, r * (0.35 + Math.random() * 0.3), alpha * 0.7);
    }
    ctx.restore(); wctx.restore();
  }

  /** Water stroke: clears fog along a straight line. */
  wipeLine(x0, y0, x1, y1, width) {
    this._stroke(width, (c) => {
      c.moveTo(this._s(x0), this._s(y0)); c.lineTo(this._s(x1), this._s(y1));
    });
  }

  /** Same, along a quadratic curve from a to b bent towards ctrl. */
  wipeCurve(a, ctrl, b, width) {
    this._stroke(width, (c) => {
      c.moveTo(this._s(a.x), this._s(a.y));
      c.quadraticCurveTo(this._s(ctrl.x), this._s(ctrl.y), this._s(b.x), this._s(b.y));
    });
  }

  _stroke(width, path) {
    const paint = (ctx, op, color) => {
      ctx.save();
      ctx.globalCompositeOperation = op;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, this._s(width));
      ctx.beginPath(); path(ctx); ctx.stroke();
      ctx.restore();
    };
    paint(this.mctx, 'destination-out', '#000');
    paint(this.wet.getContext('2d'), 'source-over', '#fff');
  }

  /** A bead of water drawn on top of the picture (screen coordinates). */
  drawDroplet(ctx, x, y, radius) { paintDroplet(ctx, x, y, radius); }

  /** Fist: mode 'clear' wipes fog + writing away; mode 'fog' re-fogs the area (erases the writing). */
  wipeCircle(x, y, radius, mode = 'clear', strength = 1) {
    const sx = this._s(x), sy = this._s(y), r = this._s(radius);
    const paint = (ctx, op, c) => {
      ctx.save();
      ctx.globalCompositeOperation = op;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, `rgba(${c},${strength})`);
      g.addColorStop(0.7, `rgba(${c},${strength})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    if (mode === 'fog') paint(this.mctx, 'source-over', '255,255,255');
    else paint(this.mctx, 'destination-out', '0,0,0');
    paint(this.wet.getContext('2d'), 'destination-out', '0,0,0');
  }

  clear() {
    this.mctx.clearRect(0, 0, this.mask.width, this.mask.height);
    this._clearWet();
  }

  fill() {
    const c = this.mctx; c.fillStyle = '#fff'; c.fillRect(0, 0, this.mask.width, this.mask.height);
    this._clearWet();
  }

  _clearWet() { this.wet.getContext('2d').clearRect(0, 0, this.wet.width, this.wet.height); }

  /** Slowly evaporate fog. rate = fraction removed per second. Applied in chunks to beat 8-bit rounding. */
  evaporate(dt, rate) {
    this._evapAcc += dt;
    if (this._evapAcc < 0.25) return;
    const a = 1 - Math.pow(1 - rate, this._evapAcc);
    this._evapAcc = 0;
    const ctx = this.mctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0,0,0,${Math.max(a, 2 / 255)})`;
    ctx.fillRect(0, 0, this.mask.width, this.mask.height);
    ctx.restore();
    const wctx = this.wet.getContext('2d');
    wctx.save();
    wctx.globalCompositeOperation = 'destination-out';
    wctx.fillStyle = ctx.fillStyle;
    wctx.fillRect(0, 0, this.wet.width, this.wet.height);
    wctx.restore();
  }

  /** Fraction of the screen that is fogged (0..1), sampled coarsely. */
  coverage() {
    const { width: w, height: h } = this.mask;
    const data = this.mctx.getImageData(0, 0, w, h).data;
    let sum = 0, n = 0;
    for (let i = 3; i < data.length; i += 4 * 16) { sum += data[i]; n++; }
    return n ? sum / (n * 255) : 0;
  }

  /**
   * A thin band along the edges of the water marks, tinted with color.
   * It is (the wet mask shifted by each of add) minus (the wet mask shifted by cut).
   */
  _edge(add, cut, color) {
    const { edge, wet } = this;
    const e = edge.getContext('2d');
    e.save();
    e.clearRect(0, 0, edge.width, edge.height);
    for (const [dx, dy] of add) e.drawImage(wet, dx, dy);
    e.globalCompositeOperation = 'destination-out';
    e.drawImage(wet, cut[0], cut[1]);
    e.drawImage(wet, cut[0], cut[1]); // twice, to drop faded half-transparent areas
    e.globalCompositeOperation = 'source-in';
    e.fillStyle = color;
    e.fillRect(0, 0, edge.width, edge.height);
    e.restore();
    return edge;
  }

  /**
   * Render fog over ctx. drawCamera(ctx, w, h) must draw the (mirrored) camera frame filling w×h.
   */
  render(ctx, drawCamera) {
    const { fog, small, mask } = this;
    const fctx = fog.getContext('2d');
    const sctx = small.getContext('2d');
    sctx.save();
    sctx.imageSmoothingEnabled = true;
    // blur at low resolution: cheap, and gives the soft silhouette seen through steamed glass
    if (supportsCanvasFilter) sctx.filter = `blur(${Math.max(3, small.width / 70)}px) saturate(0.75) brightness(1.12)`;
    drawCamera(sctx, small.width, small.height);
    sctx.restore();

    fctx.save();
    fctx.globalCompositeOperation = 'copy';
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(small, 0, 0, fog.width, fog.height);
    // same low exposure as the clear glass…
    fctx.globalCompositeOperation = 'source-over';
    fctx.fillStyle = `rgba(3, 4, 14, ${this.darkness})`;
    fctx.fillRect(0, 0, fog.width, fog.height);
    // …then a dusky lilac mist, so fog still reads clearly against the darker glass
    fctx.fillStyle = 'rgba(160, 168, 214, 0.42)';
    fctx.fillRect(0, 0, fog.width, fog.height);
    // fine frost speckle
    fctx.globalAlpha = 0.04;
    fctx.fillStyle = fctx.createPattern(this.frost, 'repeat');
    fctx.fillRect(0, 0, fog.width, fog.height);
    // tiny beads of condensation
    fctx.globalAlpha = 0.35;
    fctx.fillStyle = fctx.createPattern(this.droplets, 'repeat');
    fctx.fillRect(0, 0, fog.width, fog.height);
    fctx.globalAlpha = 1;
    // keep fog only where the mask says so
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(mask, 0, 0);
    // bright lip where the fog piles up around water
    const d = Math.max(1.5, 3.5 * this.scale);
    fctx.globalCompositeOperation = 'source-atop';
    fctx.drawImage(this._edge([[d, 0], [-d, 0], [0, d], [0, -d]], [0, 0], 'rgba(214,220,255,0.6)'), 0, 0);
    fctx.restore();

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fog, 0, 0, this.W, this.H);
    // inside the water: shadow under the upper edge, glint along the lower edge
    ctx.drawImage(this._edge([[0, 0]], [d * 0.8, d * 1.4], 'rgba(0,0,10,0.6)'), 0, 0, this.W, this.H);
    ctx.drawImage(this._edge([[0, 0]], [-d * 0.6, -d], 'rgba(225,232,255,0.45)'), 0, 0, this.W, this.H);
    ctx.restore();
  }
}
