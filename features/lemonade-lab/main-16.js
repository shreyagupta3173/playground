// Lemonade Lab game: squeeze lemons into your glass to win. Squeeze a bomb or a watermelon and you lose.
import { Lab } from './lab-16.js';
import { drawDrops, drawGlass, drawCheer } from './draw-14.js';
import { drawItem, drawBlast, shakeOffset } from './draw-15.js';
import { GameSounds } from './sounds-15.js';

const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

let W = Math.max(1, canvas.clientWidth), H = Math.max(1, canvas.clientHeight);
canvas.width = W; canvas.height = H;
const sounds = new GameSounds();
const lab = new Lab(Math.max(320, W), Math.max(240, H), (event) => sounds.play(event));

let landmarker = null, gestures = null;
let cameraOn = false, trackerFailed = false;
let lastVideoTime = -1;
let pinchStates = []; // last frame's hand positions and whether they were pinching

function resize() {
  W = canvas.width = Math.max(1, canvas.clientWidth);
  H = canvas.height = Math.max(1, canvas.clientHeight);
  if (W > 50 && H > 50) lab.resize(W, H);
}
new ResizeObserver(resize).observe(canvas);
resize();

// ---------------------------------------------------------------- camera picture
function coverRect() {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const s = Math.max(W / vw, H / vh);
  return { x: (W - vw * s) / 2, y: H - vh * s, w: vw * s, h: vh * s }; // bottom anchored: only the top is trimmed
}
function toScreen(p) {
  const r = coverRect();
  return { x: W - (r.x + p.x * r.w), y: r.y + p.y * r.h }; // mirrored
}

function drawBackground() {
  if (cameraOn && video.videoWidth) {
    const r = coverRect();
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, r.x, r.y, r.w, r.h);
    ctx.restore();
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#42502a'); g.addColorStop(0.75, '#6f7a35'); g.addColorStop(0.76, '#8a6a3a'); g.addColorStop(1, '#5e4526');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------- hands
function detect(now) {
  const res = landmarker.detectForVideo(video, now);
  const aspect = video.videoWidth / video.videoHeight;
  const states = [];
  const inputs = (res?.landmarks || []).map((lm, i) => {
    const palm = toScreen(lm[9]);
    // pinch has different start / stop distances, so remember how this hand was a moment ago
    const prev = pinchStates.find((p) => Math.hypot(p.x - palm.x, p.y - palm.y) < W * 0.25);
    const { gesture } = gestures.classifyHand(lm, aspect, !!prev?.pinching, res.worldLandmarks?.[i]);
    states.push({ ...palm, pinching: gesture === 'pinch' });
    const thumb = toScreen(lm[4]), index = toScreen(lm[8]);
    // a pinch acts where the fingertips meet; a fist acts at the middle of the hand
    const at = gesture === 'fist' ? palm : { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
    return { grip: gesture === 'open' ? null : gesture, x: at.x, y: at.y };
  });
  pinchStates = states;
  lab.setHands(inputs, now);
}

// ---------------------------------------------------------------- mouse / touch
let mouse = null;
function mouseHands() {
  if (!cameraOn) lab.setHands(mouse ? [mouse] : [], performance.now());
}
canvas.addEventListener('pointerdown', (e) => {
  if (cameraOn) return;
  canvas.setPointerCapture(e.pointerId);
  mouse = { id: 'mouse', grip: 'pinch', x: e.offsetX, y: e.offsetY };
  sounds.unlock();
  lab.setHands([{ ...mouse, fresh: true }], performance.now());
});
canvas.addEventListener('pointermove', (e) => { if (mouse) { mouse.x = e.offsetX; mouse.y = e.offsetY; mouseHands(); } });
for (const type of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(type, () => {
    if (!mouse) return;
    mouse = null;
    // let go at once: there's no tracking flicker to wait out with a mouse
    for (const h of lab.hands) h.openSince = -1e9;
    lab.setHands([{ id: 'mouse', grip: null, x: 0, y: 0 }], performance.now());
    lab.setHands([], performance.now() + 1000);
  });
}

// ---------------------------------------------------------------- drawing
function drawHands() {
  if (!cameraOn) return;
  for (const h of lab.hands) {
    if (!h.present) continue;
    ctx.save();
    ctx.beginPath(); ctx.arc(h.x, h.y, h.grip ? 9 : 13, 0, Math.PI * 2);
    ctx.fillStyle = h.grip ? '#e4ff8a' : 'rgba(255,255,255,.25)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6; ctx.stroke();
    ctx.restore();
  }
}

function draw(time) {
  ctx.save();
  const shake = shakeOffset(lab);
  ctx.translate(shake.x, shake.y);
  drawBackground();
  // glow on whatever an open hand is ready to take
  const free = lab.state === 'playing' ? lab.hands.filter((h) => h.present && !h.holding) : [];
  const near = new Set(free.map((h) => lab.itemAt(h.x, h.y)).filter(Boolean));
  const glassGlow = !!lab.glass.heldBy || free.some((h) => !lab.itemAt(h.x, h.y) && lab.overGlass(h.x, h.y));
  // things in a hand are drawn last, on top
  const order = [...lab.items].sort((a, b) => !!a.heldBy - !!b.heldBy);
  for (const l of order) if (!l.heldBy) drawItem(ctx, l, lab.lemonRadius, near.has(l));
  drawDrops(ctx, lab.drops.filter((d) => d.inside), []);
  drawGlass(ctx, lab, time, glassGlow);
  drawDrops(ctx, lab.drops.filter((d) => !d.inside), lab.splashes);
  for (const l of order) if (l.heldBy) drawItem(ctx, l, lab.lemonRadius, false);
  drawCheer(ctx, lab, time);
  drawBlast(ctx, lab, W, H);
  ctx.restore();
  drawHands();
}

// ---------------------------------------------------------------- end of a round
const result = { box: $('result'), title: $('result-title'), text: $('result-text'), again: $('btn-again') };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let pinchedBefore = new Set();

function restart() {
  lab.reset();
  result.box.hidden = true;
}

function showResult() {
  // give the explosion (or the cheer) a moment first
  const due = lab.state !== 'playing' && lab.endedFor > (lab.state === 'won' ? 2.2 : 1.1);
  if (due && result.box.hidden) {
    result.box.hidden = false;
    result.box.dataset.state = lab.state;
    if (lab.state === 'won') {
      let best = null;
      try { best = +localStorage.getItem('lemonade-best-8') || null; } catch { /* storage blocked */ }
      const record = !best || lab.time < best;
      if (record) try { localStorage.setItem('lemonade-best-8', lab.time.toFixed(1)); } catch { /* storage blocked */ }
      result.title.textContent = 'You win! 🍋';
      result.text.textContent = `Lemonade made in ${clock(lab.time)}. ${record ? 'New best time!' : `Best: ${clock(best)}.`}`;
    } else {
      result.title.textContent = lab.lostTo === 'bomb' ? 'Boom! 💥 You lose' : 'Splat! 🍉 You lose';
      result.text.textContent = `${lab.lostTo === 'bomb' ? 'That was a bomb.' : 'That was a watermelon.'} Only squeeze lemons! Your glass reached ${Math.floor(lab.glass.fill * 100)}%.`;
    }
  }
  // with the camera on, pinching the button presses it
  const now = new Set(lab.hands.filter((h) => h.present && h.grip === 'pinch'));
  if (cameraOn && !result.box.hidden && lab.endedFor > 2) {
    const stage = canvas.getBoundingClientRect(), b = result.again.getBoundingClientRect(), pad = 24;
    for (const h of now) {
      const x = h.x + stage.left, y = h.y + stage.top;
      if (!pinchedBefore.has(h) && x > b.left - pad && x < b.right + pad && y > b.top - pad && y < b.bottom + pad) { restart(); break; }
    }
  }
  pinchedBefore = now;
}

// ---------------------------------------------------------------- UI
const ui = {
  camera: $('chip-camera'), hand: $('chip-hand'), glass: $('chip-glass'), count: $('chip-count'),
  overlay: $('overlay'), overlayMsg: $('overlay-msg'), start: $('btn-start'), hint: $('hint'), time: $('chip-time'),
};
const HINT_HTML = ui.hint.innerHTML;
function setChip(el, text, cls) { el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); }

$('btn-restart').onclick = (e) => { restart(); e.currentTarget.blur(); };
$('btn-again').onclick = restart;
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ui.overlay.hidden = true;
  if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 'r') restart();
  else if (k === 'h') document.body.classList.toggle('hide-ui');
});

function updateHud() {
  if (!cameraOn) { setChip(ui.camera, 'Camera: off', 'warn'); setChip(ui.hand, 'Mouse mode'); }
  else if (!landmarker) {
    setChip(ui.camera, trackerFailed ? 'Tracking unavailable' : 'Loading tracking…', trackerFailed ? 'warn' : ''); setChip(ui.hand, 'Hands: –');
  } else {
    setChip(ui.camera, 'Camera: on');
    const seen = lab.hands.filter((h) => h.present);
    const doing = [lab.items.some((l) => l.heldBy) && 'squeezing', lab.glass.heldBy && 'holding glass'].filter(Boolean).join(' + ');
    setChip(ui.hand, doing ? `Hands: ${doing}` : `Hands: ${seen.length}`, doing ? 'active' : '');
  }
  const pct = Math.floor(lab.glass.fill * 100 + 0.001);
  setChip(ui.glass, pct >= 100 ? 'Glass: full!' : `Glass: ${pct}%`, pct ? 'active' : '');
  setChip(ui.count, `Lemons squeezed: ${lab.squeezed}`);
  setChip(ui.time, `Time: ${clock(lab.time)}`);
}

// ---------------------------------------------------------------- main loop
let lastT = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.min(0.033, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  if (cameraOn && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try { detect(now); } catch (err) { console.error('[lemonade] detection failed', err); }
  }
  lab.update(dt);
  draw(now / 1000);
  showResult();
  if (now - hudT > 150) { hudT = now; updateHud(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- startup
async function loadTracker() {
  try {
    const [vision, shared] = await Promise.all([
      import(`${MEDIAPIPE}/vision_bundle.mjs`),
      import('../fog-mirror/tracker-3.js'), // pinch / fist recognition shared with Fog Mirror
    ]);
    gestures = shared;
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
    let lastErr;
    for (const delegate of params.has('cpu') ? ['CPU'] : ['GPU', 'CPU']) {
      try {
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.35,
        });
        break;
      } catch (err) { lastErr = err; console.warn(`[lemonade] ${delegate} delegate failed`, err); }
    }
    if (!landmarker) throw lastErr;
    ui.hint.innerHTML = HINT_HTML;
  } catch (err) {
    console.error('[lemonade] model load failed', err);
    trackerFailed = true;
    ui.hint.textContent = '⚠️ Hand tracking failed to load (check your internet).';
  }
}

async function startCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('insecure'), { name: 'InsecureContext' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
  });
  video.srcObject = stream;
  await video.play();
  lab.setHands([], performance.now() + 1000); // forget the mouse
  cameraOn = true;
  restart(); // a clean game for the camera
  stream.getVideoTracks()[0].addEventListener('ended', () => { cameraOn = false; lab.setHands([], performance.now() + 1000); showOverlay('The camera was disconnected.'); });
}

const CAMERA_ERRORS = {
  NotAllowedError: 'Camera permission was blocked. Allow camera access in your browser’s address bar, then press Start again.',
  NotFoundError: 'No camera was found on this device.',
  NotReadableError: 'Your camera is being used by another app. Close it and try again.',
  InsecureContext: 'The camera only works on https:// or http://localhost. Run a local server instead of opening the file directly.',
};

function showOverlay(msg) {
  ui.overlay.hidden = false;
  ui.overlayMsg.textContent = msg;
  ui.overlayMsg.classList.add('error');
  ui.start.disabled = false; ui.start.textContent = 'Try again';
}

let trackerPromise = null;
ui.start.onclick = async () => {
  sounds.unlock();
  ui.start.disabled = true; ui.start.textContent = 'Starting…';
  ui.overlayMsg.classList.remove('error');
  ui.overlayMsg.textContent = 'Waiting for camera permission…';
  trackerPromise ??= loadTracker(); // download the model while the permission prompt is up
  try {
    await startCamera();
    ui.overlay.hidden = true;
    if (!landmarker && !trackerFailed) ui.hint.textContent = 'Loading hand tracking…';
    await trackerPromise;
  } catch (err) {
    console.error('[lemonade] camera failed', err);
    showOverlay(CAMERA_ERRORS[err?.name] || `Could not start the camera (${err?.message || err}).`);
  }
};
if (location.protocol === 'file:') showOverlay('This page was opened as a file. Start a local server so the camera and tracking can load.');
