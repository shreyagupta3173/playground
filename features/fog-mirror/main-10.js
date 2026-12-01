// Fog Mirror (version 10): breathe (open mouth) to fog the screen, pinch to write, fist to wipe.
import { FogSurface } from './fog-5.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

const settings = {
  debug: params.has('debug'),
  fistMode: 'clear',     // 'clear' = wipe fog + writing away, 'fog' = re-fog (erase writing only)
  penScale: 1,
  darkness: 0.68,        // camera low exposure, same default as Musical Strings
  edgeReach: 0.15,       // how far short of the left/right edge the hand can stop and still reach it
  mouthOpen: 0.3,        // inner-lip gap / width needed to count as "open"
  drips: true,
  evaporate: false,
};

const fog = new FogSurface({ scale: 0.75 });
let W = 0, H = 0;
let trackers = null;       // set once MediaPipe models are loaded
let trackerMod = null;     // tracker.js module (loaded dynamically so the page works even if the CDN fails)
let cameraOn = false;
let trackerFailed = false;
let lastVideoTime = -1;
let results = null;
let fps = 0;
const backdrop = makeBackdrop();

// ---------------------------------------------------------------- layout
function resize() {
  // the picture lives inside the framed window, not the whole screen
  W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
  canvas.width = W; canvas.height = H;
  fog.resize(W, H);
}
new ResizeObserver(resize).observe(canvas);
resize();

/** Cover-fit transform for the video, so landmarks map to the same pixels we draw. */
function coverRect(w, h, vw, vh) {
  const s = Math.max(w / vw, h / vh);
  const dw = vw * s, dh = vh * s;
  return { x: (w - dw) / 2, y: h - dh, w: dw, h: dh }; // anchored to the bottom: only the top gets trimmed
}

/** Draw the mirrored camera (or a fallback backdrop) filling w×h of target ctx. */
function drawCamera(c, w, h) {
  if (cameraOn && video.videoWidth) {
    const r = coverRect(w, h, video.videoWidth, video.videoHeight);
    c.save();
    c.translate(w, 0); c.scale(-1, 1);
    c.drawImage(video, r.x, r.y, r.w, r.h);
    c.restore();
  } else {
    c.drawImage(backdrop, 0, 0, w, h);
  }
}

/** Turn the whole picture down to the same dim, low-exposure look as Musical Strings. */
function dimCamera() {
  ctx.fillStyle = `rgba(3, 4, 14, ${settings.darkness})`;
  ctx.fillRect(0, 0, W, H);
}

function drawVignette() {
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.65)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

/** Normalized video landmark → mirrored screen pixel. */
function toScreen(p) {
  const r = coverRect(W, H, video.videoWidth || 16, video.videoHeight || 9);
  return { x: W - (r.x + p.x * r.w), y: r.y + p.y * r.h };
}

function makeBackdrop() {
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 720;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#0e1a2b'); grad.addColorStop(1, '#2b1d3a');
  g.fillStyle = grad; g.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 1280, y = 250 + Math.random() * 470, r = 6 + Math.random() * 30;
    const hue = [35, 200, 320, 50][i % 4];
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `hsla(${hue},90%,70%,.9)`); rg.addColorStop(1, `hsla(${hue},90%,60%,0)`);
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '600 46px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('No camera: Space to breathe, drag to write', 640, 140);
  return c;
}

// ---------------------------------------------------------------- interaction state
const mouth = { open: false, openSince: 0, ratio: 0, x: 0, y: 0, widthPx: 0, faceSeen: false };
// per-hand state, followed by position
const hands = new Map();
const drips = [];

const LOST_MS = 250;     // a hand can drop out of tracking this long without ending its stroke
const RELEASE_MS = 120;  // a pinch must read as open this long before the stroke is finished
const CLEAR_GAP = 0.65;  // …unless the fingers are this far apart, which is certainly a release
let nextHandId = 1;

/**
 * Follow each hand from frame to frame by where it is. MediaPipe's left/right label can flip
 * (often near the sides of the picture), which used to cut the stroke.
 */
function matchHands(palms) {
  const pairs = [];
  palms.forEach((p, i) => {
    for (const [key, h] of hands) pairs.push({ i, key, gap: Math.hypot(p.x - h.palm.x, p.y - h.palm.y) });
  });
  pairs.sort((a, b) => a.gap - b.gap);
  const out = [], used = new Set();
  for (const { i, key, gap } of pairs) {
    if (gap > W * 0.25 || used.has(key) || out[i]) continue;
    used.add(key); out[i] = hands.get(key);
  }
  return palms.map((p, i) => {
    if (out[i]) return out[i];
    const h = { gesture: 'none', candidate: 'none', count: 0, pos: null, last: null, stroke: null, openSince: null, palm: p, seen: 0 };
    hands.set(`hand ${nextHandId++}`, h);
    return h;
  });
}

/** Gesture debounce: a new gesture must hold for a few frames before it takes effect. */
function settleGesture(h, raw, gap, now) {
  if (h.gesture === 'pinch') {
    if (raw === 'pinch') { h.openSince = null; return; }
    h.openSince ??= now; // pen stops painting at once; the stroke can still resume if this was a glitch
    if (gap < CLEAR_GAP && now - h.openSince < RELEASE_MS) return;
    endStroke(h);
    h.gesture = 'open'; h.candidate = raw; h.count = 1; h.openSince = null; h.last = null;
    return;
  }
  if (raw === h.gesture) { h.candidate = raw; h.count = 0; return; }
  if (raw === h.candidate) h.count++; else { h.candidate = raw; h.count = 1; }
  const need = raw === 'pinch' ? 2 : 3;
  if (h.count >= need) { h.gesture = raw; h.count = 0; h.last = null; }
}

/**
 * Stretch the pen sideways near the edges, so it reaches the sides of the screen while the whole
 * hand is still in the camera's view. The middle half of the screen is left exactly as it is.
 */
function reachEdges(p) {
  const half = W / 2, u = (p.x - half) / half, m = settings.edgeReach;
  const t = Math.abs(u) - 0.5;
  if (t <= 0 || m <= 0) return p;
  // chosen so that a tip m short of the edge lands on the edge
  const stretched = Math.abs(u) + (m / ((0.5 - m) ** 2)) * t * t;
  return { x: half + Math.sign(u) * Math.min(1, stretched) * half, y: p.y };
}

function penWidth(palmPx) {
  return Math.max(12, palmPx * 0.22) * settings.penScale;
}

/** Extend the pen stroke to pt, as a smooth curve through the midpoints of the samples. */
function write(h, pt, width, now) {
  let s = h.stroke;
  if (s && Math.hypot(pt.x - s.last.x, pt.y - s.last.y) > Math.max(W, H) * 0.3) { endStroke(h); s = null; }
  if (!s) {
    h.stroke = { last: { ...pt }, mid: { ...pt }, width, length: 0 };
    fog.wipeLine(pt.x, pt.y, pt.x + 0.01, pt.y, width);
    return;
  }
  const mid = { x: (s.last.x + pt.x) / 2, y: (s.last.y + pt.y) / 2 };
  fog.wipeCurve(s.mid, s.last, mid, s.width);
  s.length += Math.hypot(pt.x - s.last.x, pt.y - s.last.y);
  s.mid = mid; s.last = { ...pt };
  if (Math.random() < 0.025) addDrip(pt.x + (Math.random() - 0.5) * s.width * 0.4, pt.y + s.width * 0.3, s.width, now);
}

/** Pen lifted: finish the line and let a bead of water collect where it stopped. */
function endStroke(h) {
  const s = h.stroke;
  if (!s) return;
  h.stroke = null;
  fog.wipeLine(s.mid.x, s.mid.y, s.last.x, s.last.y, s.width);
  if (s.length < s.width) return; // just a dab
  fog.wipeLine(s.last.x, s.last.y, s.last.x, s.last.y + s.width * 0.2, s.width * 1.3);
  if (Math.random() < 0.6) addDrip(s.last.x, s.last.y + s.width * 0.5, s.width, performance.now());
}

function addDrip(x, y, penW, now) {
  if (!settings.drips || drips.length >= 40) return;
  drips.push({ x, y, vy: 15 + Math.random() * 25, w: penW * (0.22 + Math.random() * 0.14),
    life: 0.8 + Math.random() * 2.2, start: now });
}

function updateDrips(dt) {
  for (let i = drips.length - 1; i >= 0; i--) {
    const d = drips[i];
    // wait a moment before running, then accelerate and slowly shrink
    if (performance.now() - d.start < 500) continue;
    const ny = d.y + d.vy * dt;
    const nx = d.x + (Math.random() - 0.5) * 0.6;
    fog.wipeLine(d.x, d.y, nx, ny, d.w);
    d.x = nx; d.y = ny; d.vy = Math.min(d.vy + 20 * dt, 120); d.w *= 0.995; d.life -= dt;
    if (d.life <= 0 || d.y > H) {
      fog.wipeLine(d.x, d.y, d.x, d.y + d.w * 0.3, d.w * 1.6); // the drop comes to rest
      drips.splice(i, 1);
    }
  }
}

function processFace(res, dt, now) {
  const lm = res?.faceLandmarks?.[0];
  mouth.faceSeen = !!lm;
  if (!lm) { mouth.open = false; return; }
  const aspect = video.videoWidth / video.videoHeight;
  const m = trackerMod.measureMouth(lm, aspect);
  mouth.ratio = m.ratio;
  const c = toScreen(m.center);
  mouth.x = c.x; mouth.y = c.y;
  const L = toScreen(lm[trackerMod.LIP.leftOuter]), R = toScreen(lm[trackerMod.LIP.rightOuter]);
  mouth.widthPx = Math.hypot(L.x - R.x, L.y - R.y);
  // hysteresis so talking doesn't flicker it
  const wasOpen = mouth.open;
  if (!mouth.open && m.ratio > settings.mouthOpen) mouth.open = true;
  else if (mouth.open && m.ratio < settings.mouthOpen * 0.65) mouth.open = false;
  if (mouth.open && !wasOpen) mouth.openSince = now;
  if (mouth.open) {
    const strength = Math.min(1, Math.max(0.35, (m.ratio - settings.mouthOpen * 0.6) / 0.4));
    breathe(mouth.x, mouth.y, mouth.widthPx, (now - mouth.openSince) / 1000, strength, dt);
  }
}

/** Fog spreads from the mouth: the longer the mouth stays open, the bigger the cloud. */
function breathe(x, y, mouthWidthPx, seconds, strength, dt) {
  const base = Math.max(30, mouthWidthPx);
  const radius = base * (0.9 + 3.2 * (1 - Math.exp(-seconds / 1.6)));
  const alpha = 1 - Math.pow(1 - 0.09 * strength, dt * 60);
  fog.breathe(x, y + base * 0.15, radius, alpha);
}

function processHands(res, now) {
  const list = res?.landmarks || [];
  const aspect = video.videoWidth / video.videoHeight;
  const screens = list.map((lm) => lm.map(toScreen));
  const matched = matchHands(screens.map((s) => s[9]));
  list.forEach((lm, i) => {
    const h = matched[i], screen = screens[i];
    const world = res.worldLandmarks?.[i];
    const { gesture, ratios, pinchGap } = trackerMod.classifyHand(lm, aspect, h.gesture === 'pinch' || h.raw === 'pinch', world);
    h.ratios = ratios; h.pinchGap = pinchGap; h.raw = gesture; h.seen = now;
    h.palm = screen[9]; h.screen = screen; h.present = true;
    settleGesture(h, gesture, pinchGap, now);
    const palmPx = Math.hypot(screen[0].x - screen[9].x, screen[0].y - screen[9].y);
    h.palmPx = palmPx;
    // the pen tip sits between the thumb tip and the index tip
    const tip = reachEdges({ x: (screen[4].x + screen[8].x) / 2, y: (screen[4].y + screen[8].y) / 2 });
    if (h.gesture === 'pinch') {
      h.mode = 'pinch';
      if (gesture !== 'pinch') return; // waiting to see whether this is a real release
      // light smoothing to reduce jitter without lag
      h.pos = h.stroke ? { x: h.pos.x + (tip.x - h.pos.x) * 0.6, y: h.pos.y + (tip.y - h.pos.y) * 0.6 } : tip;
      write(h, h.pos, penWidth(palmPx), now);
    } else if (h.gesture === 'fist') {
      const pts = [0, 5, 9, 13, 17].map((j) => screen[j]);
      const c = reachEdges({ x: pts.reduce((s, p) => s + p.x, 0) / 5, y: pts.reduce((s, p) => s + p.y, 0) / 5 });
      h.pos = c; h.mode = 'fist';
      wipe(h, c, palmPx * 0.8);
    } else {
      h.mode = 'idle'; h.last = null; h.pos = tip;
    }
  });
  for (const [key, h] of hands) {
    if (matched.includes(h)) continue;
    h.present = false;
    if (now - h.seen > LOST_MS) { endStroke(h); hands.delete(key); }
  }
}

function wipe(h, c, radius) {
  const r = Math.max(40, radius);
  // sweep from last position so fast moves don't leave gaps
  if (h.last) {
    const d = Math.hypot(c.x - h.last.x, c.y - h.last.y);
    const steps = Math.min(30, Math.ceil(d / (r * 0.4)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      fog.wipeCircle(h.last.x + (c.x - h.last.x) * t, h.last.y + (c.y - h.last.y) * t, r, settings.fistMode, 0.9);
    }
  } else fog.wipeCircle(c.x, c.y, r, settings.fistMode, 0.9);
  h.last = { ...c };
}

// ---------------------------------------------------------------- mouse / touch fallback
const pointer = { down: false, wiping: false, h: { last: null, stroke: null }, x: 0, y: 0, breathing: false, breathSince: 0 };
canvas.addEventListener('pointerdown', (e) => {
  pointer.down = true; pointer.wiping = e.shiftKey || e.button === 2; pointer.h.last = null;
  canvas.setPointerCapture(e.pointerId); onPointer(e);
});
canvas.addEventListener('pointermove', onPointer);
function releasePointer() { endStroke(pointer.h); pointer.down = false; pointer.h.last = null; }
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function onPointer(e) {
  pointer.x = e.offsetX; pointer.y = e.offsetY;
  if (!pointer.down) return;
  if (pointer.wiping) wipe(pointer.h, { x: e.offsetX, y: e.offsetY }, 70);
  else write(pointer.h, { x: e.offsetX, y: e.offsetY }, 24 * settings.penScale, performance.now());
}

// ---------------------------------------------------------------- UI
const ui = {
  face: $('chip-face'), mouth: $('chip-mouth'), hand: $('chip-hand'), debug: $('debug'),
  overlay: $('overlay'), overlayMsg: $('overlay-msg'), start: $('btn-start'), hint: $('hint'),
};
const HINT_HTML = ui.hint.innerHTML; // the icon version written in the page
function setChip(el, text, cls) { el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); }
function toggleDebug(on = !settings.debug) { settings.debug = on; ui.debug.hidden = !on; $('btn-debug').classList.toggle('on', on); }
toggleDebug(settings.debug);

$('btn-debug').onclick = () => toggleDebug();
$('btn-clear').onclick = () => fog.clear();
$('btn-fog').onclick = () => fog.fill();
$('btn-settings').onclick = () => { const s = $('settings'); s.hidden = !s.hidden; $('btn-settings').classList.toggle('on', !s.hidden); };
$('set-fist').onchange = (e) => (settings.fistMode = e.target.value);
$('set-pen').oninput = (e) => (settings.penScale = +e.target.value);
$('set-reach').oninput = (e) => (settings.edgeReach = +e.target.value);
$('set-dark').oninput = (e) => (settings.darkness = +e.target.value);
$('set-mouth').oninput = (e) => (settings.mouthOpen = +e.target.value);
$('set-drips').onchange = (e) => (settings.drips = e.target.checked);
$('set-evap').onchange = (e) => (settings.evaporate = e.target.checked);

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'd') toggleDebug();
  else if (k === 'c') fog.clear();
  else if (k === 'f') fog.fill();
  else if (k === 'h') document.body.classList.toggle('hide-ui');
  else if (e.code === 'Space') { if (!pointer.breathing) { pointer.breathing = true; pointer.breathSince = performance.now(); } e.preventDefault(); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') pointer.breathing = false; });

function updateHud() {
  if (!cameraOn) {
    setChip(ui.face, 'Camera: off', 'warn'); setChip(ui.mouth, 'Mouth: –'); setChip(ui.hand, 'Mouse mode');
  } else if (!trackers) {
    setChip(ui.face, trackerFailed ? 'Tracking unavailable' : 'Loading tracking…', trackerFailed ? 'warn' : ''); setChip(ui.mouth, 'Mouth: –'); setChip(ui.hand, 'Hand: –');
  } else {
    setChip(ui.face, mouth.faceSeen ? 'Face: found' : 'Face: not found', mouth.faceSeen ? '' : 'warn');
    setChip(ui.mouth, mouth.open ? 'Mouth: open, fogging' : 'Mouth: closed', mouth.open ? 'active' : '');
    const active = [...hands.values()].filter((h) => h.mode && h.mode !== 'gone');
    const label = { pinch: 'writing', fist: 'wiping', idle: 'open (paused)' };
    if (!active.length) setChip(ui.hand, 'Hand: not seen');
    else setChip(ui.hand, 'Hand: ' + active.map((h) => label[h.mode] || h.mode).join(', '), active.some((h) => h.mode !== 'idle') ? 'active' : '');
  }
  if (settings.debug) {
    const lines = [
      `fps          ${fps.toFixed(0)}`,
      `camera       ${cameraOn ? `${video.videoWidth}×${video.videoHeight}` : 'off'}`,
      `models       ${trackers ? trackers.delegate : 'not loaded'}`,
      `mouth ratio  ${mouth.ratio.toFixed(3)} (open > ${settings.mouthOpen.toFixed(2)})`,
      `mouth open   ${mouth.open}`,
      `fog coverage ${(fog.coverage() * 100).toFixed(1)}%`,
      `drips        ${drips.length}`,
    ];
    for (const [k, h] of hands) {
      if (h.mode === 'gone' || !h.ratios) continue;
      const r = h.ratios;
      lines.push(`${k.padEnd(12)} ${h.mode} (raw ${h.raw})`,
        `  idx ${r.index.toFixed(2)} mid ${r.middle.toFixed(2)} ring ${r.ring.toFixed(2)} pinky ${r.pinky.toFixed(2)}`,
        `  pinch gap ${h.pinchGap.toFixed(2)} (start < ${trackerMod.PINCH.start}, stop > ${trackerMod.PINCH.release})`);
    }
    ui.debug.textContent = lines.join('\n');
  }
}

// ---------------------------------------------------------------- overlays drawn on the canvas
function drawOverlays() {
  for (const h of hands.values()) {
    if (!h.pos || h.mode === 'gone') continue;
    ctx.save();
    if (h.mode === 'pinch') {
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(h.pos.x, h.pos.y, penWidth(h.palmPx) / 2 + 4, 0, Math.PI * 2); ctx.stroke();
    } else if (h.mode === 'idle') {
      // pen hovering: shows where writing will start
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.strokeStyle = 'rgba(30,40,70,.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(h.pos.x, h.pos.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (h.mode === 'fist') {
      ctx.strokeStyle = 'rgba(143,211,255,.8)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(h.pos.x, h.pos.y, Math.max(40, h.palmPx * 0.8), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  if (!settings.debug || !results) return;
  ctx.save();
  // hand skeletons
  for (const h of hands.values()) {
    if (!h.screen || h.mode === 'gone') continue;
    ctx.strokeStyle = h.mode === 'pinch' ? '#8fd3ff' : h.mode === 'fist' ? '#ffb86b' : '#b6f5c9';
    ctx.lineWidth = 2;
    for (const [a, b] of trackerMod.HAND_CONNECTIONS) {
      ctx.beginPath(); ctx.moveTo(h.screen[a].x, h.screen[a].y); ctx.lineTo(h.screen[b].x, h.screen[b].y); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    for (const p of h.screen) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
  }
  // lips
  const lm = results.face?.faceLandmarks?.[0];
  if (lm) {
    ctx.fillStyle = mouth.open ? '#ff8f8f' : '#ffe08f';
    for (const i of Object.values(trackerMod.LIP)) { const p = toScreen(lm[i]); ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- main loop
let lastT = performance.now(), hudT = 0, fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

  if (cameraOn && trackers && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try {
      const r = trackers.detect(video, now);
      results = r;
      processHands(r.hand, now);
    } catch (err) { console.error('[fog-mirror] detection failed', err); }
  }
  if (cameraOn && trackers && results) processFace(results.face, dt, now);
  if (pointer.breathing) breathe(pointer.x, pointer.y, 60, (now - pointer.breathSince) / 1000, 1, dt);
  updateDrips(dt);
  if (settings.evaporate) fog.evaporate(dt, 0.06);

  drawCamera(ctx, W, H);
  dimCamera();
  fog.darkness = settings.darkness;
  fog.render(ctx, drawCamera);
  drawVignette();
  for (const d of drips) fog.drawDroplet(ctx, d.x, d.y, d.w * 0.85);
  drawOverlays();

  if (now - hudT > 150) { hudT = now; updateHud(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- startup
async function startCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('insecure'), { name: 'InsecureContext' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  cameraOn = true;
  stream.getVideoTracks()[0].addEventListener('ended', () => { cameraOn = false; showOverlay('The camera was disconnected.', true); });
}

function cameraErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError': case 'SecurityError':
      return 'Camera permission was blocked. Allow camera access in your browser’s address bar, then press Start again.';
    case 'NotFoundError': case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
      return 'Your camera is being used by another app. Close it and try again.';
    case 'InsecureContext':
      return 'The camera only works on https:// or http://localhost. Run a local server (see README) instead of opening the file directly.';
    default:
      return `Could not start the camera (${err?.message || err}).`;
  }
}

function showOverlay(msg, isError) {
  ui.overlay.hidden = false;
  ui.overlayMsg.textContent = msg;
  ui.overlayMsg.classList.toggle('error', !!isError);
  ui.start.disabled = false; ui.start.textContent = 'Try again';
}

async function loadTrackers() {
  try {
    trackerMod = await import('./tracker-3.js');
    trackers = await trackerMod.createTrackers({ preferCpu: params.has('cpu') });
    ui.hint.innerHTML = HINT_HTML;
  } catch (err) {
    console.error('[fog-mirror] model load failed', err);
    trackerFailed = true;
    ui.hint.textContent = '⚠️ Hand/face tracking failed to load (check your internet). Mouse mode still works.';
  }
}

let trackersPromise = null;
ui.start.onclick = async () => {
  ui.start.disabled = true; ui.start.textContent = 'Starting…';
  ui.overlayMsg.classList.remove('error');
  ui.overlayMsg.textContent = 'Waiting for camera permission…';
  trackersPromise ??= loadTrackers(); // download models in parallel with the permission prompt
  try {
    await startCamera();
    ui.overlay.hidden = true;
    if (!trackers && !trackerFailed) ui.hint.textContent = 'Loading hand & face tracking…';
    await trackersPromise;
  } catch (err) {
    console.error('[fog-mirror] camera failed', err);
    showOverlay(cameraErrorMessage(err), true);
  }
};

// Clicking outside the card (or pressing Escape) dismisses the overlay into mouse mode.
ui.overlay.addEventListener('click', (e) => { if (e.target === ui.overlay) ui.overlay.hidden = true; });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') ui.overlay.hidden = true; });

if (location.protocol === 'file:') {
  ui.overlayMsg.textContent = 'This page was opened as a file. Start a local server (see README) so the camera and tracking can load.';
  ui.overlayMsg.classList.add('error');
}

// test hook
window.__fogMirror = { fog, settings, mouth, hands, get trackers() { return trackers; }, get cameraOn() { return cameraOn; } };
