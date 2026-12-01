// Sand Shower (version 11): raise your hand to pour sand over your head, snap your fingers to crumble into dust.
import { SandShower, Dust } from './sand-6.js';
import { Dissolver, Plate, dilate } from './dissolve-6.js';
import { SnapDetector } from './snap-6.js';
import { HandLevel, levelAt } from './hand-level-11.js';

const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const HAND_MODEL = `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;
const PERSON_MODEL = `${MODELS}/image_segmenter/selfie_segmenter_landscape/float16/latest/selfie_segmenter_landscape.tflite`;

const $ = (id) => document.getElementById(id);
const video = $('video');
const stage = $('stage');
const ctx = stage.getContext('2d');
const params = new URLSearchParams(location.search);

const settings = { amount: 0, darkness: 0.68 }; // darkness matches the other camera features
const sand = new SandShower();
const dust = new Dust();
const snaps = new SnapDetector();
const level = new HandLevel();
let palms = []; // where each visible hand is on screen
let lastSnapAt = -1e9;

function trySnap() {
  const now = performance.now();
  if (!ui.overlay.hidden || countdownUntil || now - lastSnapAt < 1500) return; // one snap, counted once
  lastSnapAt = now;
  snap();
}

const GW = 256; // width of the person mask
let GH = 144;
let W = 0, H = 0;
let cameraOn = false;
let hands = null, segmenter = null, delegate = '';
let trackerFailed = false;
let lastVideoTime = -1;

// ---------------------------------------------------------------- buffers, sized to the camera picture
let person, grown, dissolver, plate, frameCanvas, patch, small, excludeCanvas, headX = 0;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** vw × vh: size of the picture coming in (camera, or the stand-in scene). */
function setupSource(vw, vh) {
  GH = Math.round(GW * vh / vw);
  person = new Float32Array(GW * GH);
  grown = new Float32Array(GW * GH);
  dissolver = new Dissolver(GW, GH);
  plate = new Plate(640, Math.round(640 * vh / vw));
  frameCanvas = makeCanvas(vw, vh);
  patch = makeCanvas(plate.known.width, plate.known.height);
  small = makeCanvas(GW, GH);
  excludeCanvas = makeCanvas(GW, GH);
  dust.list.length = 0;
}

const source = () => (cameraOn ? video : demo.picture);

function coverRect() {
  const vw = frameCanvas.width, vh = frameCanvas.height;
  const s = Math.max(W / vw, H / vh);
  return { x: (W - vw * s) / 2, y: H - vh * s, w: vw * s, h: vh * s };
}

/** How much of the (still present) person is at screen point x, y. */
let cover = null;
function solid(x, y) {
  const gx = ((W - x - cover.x) / cover.w) * (GW - 1); // the picture is mirrored
  const gy = ((y - cover.y) / cover.h) * (GH - 1);
  if (gx < 0 || gy < 0 || gx >= GW - 1 || gy >= GH - 1) return 0;
  const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * GW + i;
  const v = (person[k] * (1 - fx) + person[k + 1] * fx) * (1 - fy) + (person[k + GW] * (1 - fx) + person[k + GW + 1] * fx) * fy;
  return dissolver.progress > 0 ? v * (1 - dissolver.gone(k)) : v;
}

// ---------------------------------------------------------------- stand-in scene for use without a camera
const demo = makeDemo();
function makeDemo() {
  const room = makeCanvas(640, 360);
  const g = room.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 360);
  sky.addColorStop(0, '#4a5a86'); sky.addColorStop(1, '#8a6a8c');
  g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#caa27a';
  for (const [x, y, w, h] of [[60, 70, 90, 120], [480, 50, 110, 80], [0, 300, 640, 60]]) g.fillRect(x, y, w, h);
  const shape = (c) => {
    c.beginPath(); c.ellipse(320, 160, 62, 80, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(170, 360); c.bezierCurveTo(180, 250, 250, 235, 320, 235); c.bezierCurveTo(390, 235, 460, 250, 470, 360); c.fill();
  };
  const picture = makeCanvas(640, 360);
  const p = picture.getContext('2d');
  p.drawImage(room, 0, 0);
  p.fillStyle = '#e0b4a0'; shape(p);
  const mask = makeCanvas(256, 144);
  const m = mask.getContext('2d');
  m.scale(0.4, 0.4); m.fillStyle = '#fff'; shape(m);
  const alpha = m.getImageData(0, 0, 256, 144).data;
  return { room, picture, person: Float32Array.from({ length: 256 * 144 }, (_, i) => alpha[i * 4 + 3] / 255) };
}

function useDemo() {
  setupSource(640, 360);
  person.set(demo.person);
  plate.capture(demo.room);
  onMask();
}

// ---------------------------------------------------------------- per camera frame
const excludeImage = () => excludeCanvas.getContext('2d').createImageData(GW, GH);
let excludeData = null;

/** Called whenever the person mask has changed. */
function onMask() {
  dilate(person, GW, GH, 5, grown);
  // aim the shower at the top of the head: the average position of the highest rows of the person
  let top = -1, sum = 0, n = 0;
  for (let y = 0; y < GH && (top < 0 || y < top + GH * 0.14); y++) {
    let count = 0, xs = 0;
    for (let x = 0; x < GW; x++) if (person[y * GW + x] > 0.6) { count++; xs += x; }
    if (top < 0 && count > 5) top = y;
    if (top >= 0) { sum += xs; n += count; }
  }
  const r = coverRect();
  const target = n ? W - (r.x + (sum / n / GW) * r.w) : W / 2;
  headX = headX ? headX + (target - headX) * 0.15 : target;
}

function learnBackground() {
  if (!excludeData || excludeData.width !== GW || excludeData.height !== GH) excludeData = excludeImage();
  const d = excludeData.data;
  for (let i = 0; i < grown.length; i++) d[i * 4 + 3] = grown[i] > 0.15 ? 255 : 0;
  excludeCanvas.getContext('2d').putImageData(excludeData, 0, 0);
  // learn quickly while you're here; cautiously once you're crumbling
  plate.learn(video, excludeCanvas, dissolver.progress > 0 ? 0.08 : 0.35);
}

function detect(now) {
  small.getContext('2d').drawImage(video, 0, 0, GW, GH);
  segmenter.segmentForVideo(small, now, (result) => {
    const masks = result.confidenceMasks;
    if (!masks?.length) return;
    // one mask = "person"; with several, the first is "background"
    const data = masks[0].getAsFloat32Array();
    if (data.length !== person.length) return;
    const flip = masks.length > 1;
    for (let i = 0; i < person.length; i++) person[i] = person[i] * 0.3 + (flip ? 1 - data[i] : data[i]) * 0.7;
  });
  onMask();
  learnBackground();
  const found = hands.detectForVideo(video, now);
  const list = found.landmarks || [];
  if (snaps.update(list, video.videoWidth / video.videoHeight, now)) trySnap();
  // the middle knuckle (point 9) marks the height of each hand
  const r = coverRect();
  palms = list.map((lm) => ({ x: W - (r.x + lm[9].x * r.w), y: r.y + lm[9].y * r.h }));
  // snapping must not change the sand, so hold the level while a snap is being made
  level.update(palms.map((p) => p.y / H), snaps.primed(now) || performance.now() - lastSnapAt < 900);
}

// ---------------------------------------------------------------- the snap
let pixels = null; // colours of the picture at mask resolution, for the dust

function snap() {
  if (countdownUntil) return;
  if (!dissolver.vanishing) {
    const g = small.getContext('2d', { willReadFrequently: true });
    g.drawImage(source(), 0, 0, GW, GH);
    pixels = g.getImageData(0, 0, GW, GH).data;
  }
  dissolver.toggle();
  flashAt = performance.now();
}

function crumble(i) {
  if (person[i] < 0.5 || Math.random() > 0.55) return;
  const x = i % GW, y = (i / GW) | 0, r = coverRect();
  // dimmed like the picture, then lifted towards white so each speck catches the light
  const dim = 1 - settings.darkness * 0.6;
  const c = [0, 1, 2].map((k) => Math.round(((pixels?.[i * 4 + k] ?? 200) * dim) * 0.65 + 255 * 0.35));
  dust.add(W - (r.x + ((x + Math.random()) / GW) * r.w), r.y + ((y + Math.random()) / GH) * r.h, `rgb(${c})`);
}

// ---------------------------------------------------------------- drawing
let flashAt = -1e9, countdownUntil = 0;

function drawScene() {
  const f = frameCanvas.getContext('2d');
  const vw = frameCanvas.width, vh = frameCanvas.height;
  f.drawImage(source(), 0, 0, vw, vh);
  if (dissolver.progress > 0) {
    // paint the room over the parts of you that have crumbled
    const p = patch.getContext('2d');
    p.globalCompositeOperation = 'copy';
    p.drawImage(plate.build(), 0, 0);
    p.globalCompositeOperation = 'destination-in';
    p.drawImage(dissolver.goneMask(grown), 0, 0, patch.width, patch.height);
    f.drawImage(patch, 0, 0, vw, vh);
  }
  const r = coverRect();
  ctx.save();
  ctx.translate(W, 0); ctx.scale(-1, 1);
  ctx.drawImage(frameCanvas, r.x, r.y, r.w, r.h);
  ctx.restore();

  // same low exposure as Musical Strings
  ctx.fillStyle = `rgba(3, 4, 14, ${settings.darkness})`;
  ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.65)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

function drawMessages(now) {
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  // a glowing ring on the controlling hand, showing how much sand it is asking for
  const hand = cameraOn && dissolver.progress === 0 && palms.length ? palms.reduce((a, b) => (b.y < a.y ? b : a)) : null;
  if (hand) {
    ctx.lineCap = 'round'; ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.2)';
    ctx.beginPath(); ctx.arc(hand.x, hand.y, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffcb74'; ctx.shadowColor = '#ffcb74'; ctx.shadowBlur = 10;
    if (level.value > 0.005) { ctx.beginPath(); ctx.arc(hand.x, hand.y, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * level.value); ctx.stroke(); }
    ctx.shadowBlur = 4; ctx.shadowColor = '#000';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText(`${Math.round(level.value * 100)}%`, hand.x, hand.y);
    ctx.shadowBlur = 0;
  }
  if (countdownUntil) {
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.fillText('Step out of the picture', W / 2, H / 2 - 70);
    ctx.font = '700 96px system-ui, sans-serif';
    ctx.fillText(String(Math.max(1, Math.ceil((countdownUntil - now) / 1000))), W / 2, H / 2 + 20);
  }
  const flash = Math.min(1, 1 - (now - flashAt) / 350);
  if (flash > 0) { ctx.globalAlpha = flash * 0.18; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

// ---------------------------------------------------------------- UI
const ui = {
  camera: $('chip-camera'), hand: $('chip-hand'), you: $('chip-you'), overlay: $('overlay'),
  overlayMsg: $('overlay-msg'), start: $('btn-start'), hint: $('hint'), sand: $('chip-sand'),
};
const HINT_HTML = ui.hint.innerHTML; // the icon version written in the page

function setChip(el, text, cls) { el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); }

// no camera? drag up and down on the picture instead
const drag = (e) => { if (!cameraOn && e.buttons) level.set(levelAt(e.offsetY / H)); };
stage.addEventListener('pointerdown', drag);
stage.addEventListener('pointermove', drag);
$('btn-snap').onclick = () => snap();
function stopSand() { level.set(0); sand.clear(); }
$('btn-clear').onclick = stopSand;
$('btn-capture').onclick = () => {
  if (!cameraOn) return;
  dissolver.target = dissolver.progress = 0;
  countdownUntil = performance.now() + 4000;
};
$('btn-settings').onclick = () => { const s = $('settings'); s.hidden = !s.hidden; $('btn-settings').classList.toggle('on', !s.hidden); };
$('set-dark').oninput = (e) => (settings.darkness = +e.target.value);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ui.overlay.hidden = true;
  if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 's') snap();
  else if (k === 'b') $('btn-capture').click();
  else if (k === 'c') stopSand();
  else if (k === 'h') document.body.classList.toggle('hide-ui');
  else if (e.key === 'ArrowUp') level.set(level.target + 0.1);
  else if (e.key === 'ArrowDown') level.set(level.target - 0.1);
});

function updateHud(now) {
  const pct = Math.round(settings.amount * 100);
  setChip(ui.sand, `Sand: ${pct}%`, pct ? 'active' : '');
  if (!cameraOn) { setChip(ui.camera, 'Camera: off', 'warn'); setChip(ui.hand, 'Press S to snap'); }
  else if (!segmenter) {
    setChip(ui.camera, trackerFailed ? 'Tracking unavailable' : 'Loading tracking…', trackerFailed ? 'warn' : ''); setChip(ui.hand, 'Hand: –');
  } else {
    setChip(ui.camera, plate.captured ? 'Background: captured' : 'Camera: on');
    const ready = snaps.primed(now);
    setChip(ui.hand, ready ? 'Ready… snap!' : snaps.hands.length ? 'Hand: seen' : 'Hand: not seen', ready ? 'active' : '');
  }
  const p = dissolver.progress;
  setChip(ui.you, p === 0 ? 'You: here' : p === 1 ? 'You: gone' : dissolver.vanishing ? 'Vanishing…' : 'Returning…', p ? 'active' : '');
}

// ---------------------------------------------------------------- main loop
function resize() {
  W = stage.width = Math.max(1, stage.clientWidth);
  H = stage.height = Math.max(1, stage.clientHeight);
  headX = 0;
  if (person) onMask();
}
new ResizeObserver(resize).observe(stage);
resize();
useDemo();

function step(now, dt) {
  if (cameraOn && video.videoWidth) {
    if (video.videoWidth !== frameCanvas.width || video.videoHeight !== frameCanvas.height) {
      setupSource(video.videoWidth, video.videoHeight);
    }
    if (segmenter && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      try { detect(now); } catch (err) { console.error('[sand] detection failed', err); }
    }
    if (countdownUntil && now >= countdownUntil) { plate.capture(video); countdownUntil = 0; }
  }
  cover = coverRect();
  settings.amount = level.step(dt);
  dissolver.update(dt, crumble);
  sand.update(dt, settings.amount, W, H, headX || W / 2, solid);
  dust.update(dt);
  drawScene();
  sand.draw(ctx);
  dust.draw(ctx);
  drawMessages(now);
}

let lastT = performance.now(), hudT = 0;
function frame(now) {
  const dt = Math.min(0.033, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  step(now, dt);
  if (now - hudT > 150) { hudT = now; updateHud(now); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- startup
async function createTask(Cls, fileset, options) {
  let lastErr;
  for (const d of params.has('cpu') ? ['CPU'] : ['GPU', 'CPU']) {
    try {
      const task = await Cls.createFromOptions(fileset, { ...options, baseOptions: { ...options.baseOptions, delegate: d } });
      delegate = d;
      return task;
    } catch (err) { lastErr = err; console.warn(`[sand] ${d} delegate failed`, err); }
  }
  throw lastErr;
}

async function loadTrackers() {
  try {
    const vision = await import(`${MEDIAPIPE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
    const [h, s] = await Promise.all([
      createTask(vision.HandLandmarker, fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
      }),
      createTask(vision.ImageSegmenter, fileset, {
        baseOptions: { modelAssetPath: PERSON_MODEL }, runningMode: 'VIDEO',
        outputConfidenceMasks: true, outputCategoryMask: false,
      }),
    ]);
    hands = h; segmenter = s;
    ui.hint.innerHTML = HINT_HTML;
  } catch (err) {
    console.error('[sand] model load failed', err);
    trackerFailed = true;
    ui.hint.textContent = '⚠️ Tracking failed to load (check your internet). The sand still falls.';
  }
}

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
  setupSource(video.videoWidth || 1280, video.videoHeight || 720);
  cameraOn = true;
  stream.getVideoTracks()[0].addEventListener('ended', () => { cameraOn = false; palms = []; useDemo(); showOverlay('The camera was disconnected.'); });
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
  ui.start.disabled = true; ui.start.textContent = 'Starting…';
  ui.overlayMsg.classList.remove('error');
  ui.overlayMsg.textContent = 'Waiting for camera permission…';
  trackerPromise ??= loadTrackers(); // download the models while the permission prompt is up
  try {
    await startCamera();
    ui.overlay.hidden = true;
    if (!segmenter && !trackerFailed) ui.hint.textContent = 'Loading tracking…';
    await trackerPromise;
  } catch (err) {
    console.error('[sand] camera failed', err);
    showOverlay(CAMERA_ERRORS[err?.name] || `Could not start the camera (${err?.message || err}).`);
  }
};
ui.overlay.addEventListener('click', (e) => { if (e.target === ui.overlay) ui.overlay.hidden = true; });
if (location.protocol === 'file:') showOverlay('This page was opened as a file. Start a local server so the camera and tracking can load.');
