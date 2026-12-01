// Face Painting: pick up paint from the palette with the mouse and paint it onto your face.
import { FaceShape, Painter, onFace } from './paint-21.js';
import { FaceRenderer } from './render-16.js';
import { PracticeFace } from './practice-16.js';
import { VERTICES } from './mesh-16.js';
import { Zoom, MIN_ZOOM, MAX_ZOOM } from './zoom-21.js';

const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const PAINTS = [
  ['Cherry', '#e8243f'], ['Tangerine', '#ff7a1a'], ['Sunshine', '#ffd21f'], ['Lime', '#9fe02b'],
  ['Leaf', '#1fa856'], ['Lagoon', '#14c2c2'], ['Sky', '#52b6ff'], ['Ocean', '#2455d6'],
  ['Grape', '#8a3fd1'], ['Bubblegum', '#ff8fc7'], ['Magenta', '#e0218a'], ['Cocoa', '#7a4a2e'],
  ['Snow', '#ffffff'], ['Midnight', '#17131c'],
];

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('stage');
const params = new URLSearchParams(location.search);
const painter = new Painter(document.createElement('canvas'));
const practice = new PracticeFace();
let renderer = null;
try { renderer = new FaceRenderer(canvas); } catch (err) { console.error('[face-paint] graphics failed', err); }

const brush = { tool: 'paint', colour: PAINTS[9][1], name: PAINTS[9][0], size: 0.055 }; // size: fraction of face width

let W = 1, H = 1;
let landmarker = null;
let cameraOn = false, trackerFailed = false;
let lastVideoTime = -1;
let face = null;          // FaceShape for the current picture
let smooth = null, lostSince = 0;
let skinLight = 0.55;
const zoom = new Zoom();

// ---------------------------------------------------------------- picture and face
const source = () => (cameraOn ? video : practice.canvas);
const sourceSize = () => (cameraOn ? { w: video.videoWidth || 1280, h: video.videoHeight || 720 } : { w: 960, h: 720 });

function coverRect() { return zoom.rect(baseRect(), W, H); }

/** Where the camera picture sits before zooming. */
function baseRect() {
  const v = sourceSize(), s = Math.max(W / v.w, H / v.h);
  return { x: (W - v.w * s) / 2, y: (H - v.h * s) / 2, w: v.w * s, h: v.h * s };
}

function resize() {
  W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  smooth = null;
  lastVideoTime = -1;
}
new ResizeObserver(resize).observe(canvas);
resize();

/** Camera landmarks, steadied so the paint doesn't shiver. Kept in picture coordinates, so zooming never disturbs them. */
function setFace(landmarks, now) {
  if (!landmarks) {
    lostSince ||= now;
    if (now - lostSince > 250) { face = null; smooth = null; }
    return;
  }
  lostSince = 0;
  const r = baseRect();
  const next = new Float32Array(VERTICES * 3);
  for (let i = 0; i < VERTICES; i++) {
    const p = landmarks[i];
    next[i * 3] = p.x * r.w;
    next[i * 3 + 1] = p.y * r.h;
    next[i * 3 + 2] = p.z * r.w;
  }
  if (smooth) {
    // still face: average out the jitter. Moving face: follow immediately.
    let moved = 0;
    for (let i = 0; i < VERTICES * 3; i += 3) moved += Math.hypot(next[i] - smooth[i], next[i + 1] - smooth[i + 1]);
    const k = Math.min(1, 0.35 + moved / VERTICES / 5);
    for (let i = 0; i < next.length; i++) next[i] = smooth[i] + (next[i] - smooth[i]) * k;
  }
  smooth = next;
}

/** The face where it appears on screen right now, mirrored and zoomed. */
function placeFace(dt) {
  if (!smooth) { face = null; return; }
  const base = baseRect(), nose = 4 * 3;
  if (!pointer.down && !pan) zoom.track({ x: W - (base.x + smooth[nose]), y: base.y + smooth[nose + 1] }, dt);
  const r = coverRect(), k = r.w / base.w;
  const points = new Float32Array(VERTICES * 3);
  for (let i = 0; i < points.length; i += 3) {
    points[i] = W - (r.x + smooth[i] * k);
    points[i + 1] = r.y + smooth[i + 1] * k;
    points[i + 2] = smooth[i + 2] * k;
  }
  face = new FaceShape(points);
}

/** Average brightness of the cheeks and forehead, so paint can be lit like the skin around it. */
const probe = document.createElement('canvas');
probe.width = 64; probe.height = 36;
const probeCtx = probe.getContext('2d', { willReadFrequently: true });
function measureSkin(landmarks) {
  probeCtx.drawImage(source(), 0, 0, 64, 36);
  const data = probeCtx.getImageData(0, 0, 64, 36).data;
  let sum = 0, n = 0;
  for (const i of [50, 280, 151, 101, 330, 9, 4]) {
    const x = Math.min(63, Math.max(0, Math.round(landmarks[i].x * 63))), y = Math.min(35, Math.max(0, Math.round(landmarks[i].y * 35)));
    const k = (y * 64 + x) * 4;
    sum += (data[k] * 0.299 + data[k + 1] * 0.587 + data[k + 2] * 0.114) / 255; n++;
  }
  skinLight += (sum / n - skinLight) * 0.15;
}

// ---------------------------------------------------------------- painting
const pointer = { x: 0, y: 0, inside: false, down: false, anchor: null, recorded: false };
// the brush keeps the same size on screen, so zooming in lets you paint finer details
const brushWidth = () => Math.max(3, brush.size * (face ? face.width / zoom.level : Math.min(W, H) * 0.5));

function paintToPointer() {
  if (!pointer.down || !pointer.inside || !face) { pointer.anchor = null; return; }
  const to = { x: pointer.x, y: pointer.y };
  let from = to;
  if (pointer.anchor) {
    // where the last touch has travelled to as the face moved
    from = face.pointOf(pointer.anchor);
    if (Math.hypot(from.x - to.x, from.y - to.y) > face.width * 0.5) from = to;
    else if (Math.hypot(from.x - to.x, from.y - to.y) < 1.2) return;
  }
  if (onFace(face, from, to)) {
    if (!pointer.recorded) { painter.checkpoint(); pointer.recorded = true; }
    painter.stroke(face, from, to, { tool: brush.tool, colour: brush.colour, width: brushWidth() });
  }
  pointer.anchor = face.locate(to.x, to.y);
}

function track(e) {
  const b = canvas.getBoundingClientRect();
  pointer.x = e.clientX - b.left; pointer.y = e.clientY - b.top;
  // only when the mouse is really over the picture, not a button lying on top of it
  pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= b.width && pointer.y <= b.height
    && document.elementFromPoint(e.clientX, e.clientY) === canvas;
  moveCursor(e);
}

window.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointer.down = true; pointer.anchor = null; pointer.recorded = false;
  track(e); paintToPointer();
});
window.addEventListener('pointermove', (e) => {
  track(e);
  if (pointer.down && !(e.buttons & 1)) pointer.down = false;
  paintToPointer();
});
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { pointer.down = false; pointer.anchor = null; });
// dragging from a paint pot must not select text or start an image drag
for (const type of ['dragstart', 'selectstart']) document.querySelector('.studio').addEventListener(type, (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.releasePointerCapture?.(e.pointerId); });

// ---------------------------------------------------------------- the brush that follows the mouse
const cursor = $('brush-cursor'), ring = $('brush-ring');
function moveCursor(e) {
  if (e.pointerType === 'touch') return;
  cursor.hidden = false;
  cursor.style.translate = `${e.clientX}px ${e.clientY}px`;
  ring.hidden = !pointer.inside;
  const d = brushWidth();
  ring.style.cssText = `translate:${e.clientX - d / 2}px ${e.clientY - d / 2}px;width:${d}px;height:${d}px`;
}
document.documentElement.addEventListener('pointerleave', () => { cursor.hidden = ring.hidden = true; });

// ---------------------------------------------------------------- zoom
let pan = null; // dragging the zoomed view around
const zoomLabel = $('btn-zoom-reset');

function setZoom(level, at) {
  zoom.to(level, at, baseRect(), W, H);
  pointer.anchor = null; // a change of view must not drag paint across the face
  zoomLabel.textContent = `${zoom.level.toFixed(1).replace(/\.0$/, '')}×`;
  $('btn-zoom-out').disabled = zoom.level <= MIN_ZOOM;
  $('btn-zoom-in').disabled = zoom.level >= MAX_ZOOM;
  placeFace(0);
}
function movePicture(dx, dy) { zoom.pan(dx, dy, baseRect(), W, H); pointer.anchor = null; placeFace(0); }

$('btn-zoom-in').onclick = (e) => { setZoom(zoom.level * 1.35); e.currentTarget.blur(); };
$('btn-zoom-out').onclick = (e) => { setZoom(zoom.level / 1.35); e.currentTarget.blur(); };
zoomLabel.onclick = (e) => { zoom.reset(); setZoom(1); e.currentTarget.blur(); };

// scroll or pinch on the picture zooms towards the mouse
window.addEventListener('wheel', (e) => {
  if (document.elementFromPoint(e.clientX, e.clientY) !== canvas) return;
  e.preventDefault();
  const b = canvas.getBoundingClientRect();
  const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
  setZoom(zoom.level * Math.exp(-delta * (e.ctrlKey ? 0.012 : 0.0025)), { x: e.clientX - b.left, y: e.clientY - b.top });
  track(e);
}, { passive: false });

// right-button drag moves around while zoomed
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => { if (e.button === 2) pan = { x: e.clientX, y: e.clientY }; });
window.addEventListener('pointermove', (e) => {
  if (!pan) return;
  if (!(e.buttons & 2)) { pan = null; return; }
  movePicture(e.clientX - pan.x, e.clientY - pan.y);
  pan = { x: e.clientX, y: e.clientY };
});
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => (pan = null));

// ---------------------------------------------------------------- palette and tools
function refreshBrush() {
  const erasing = brush.tool === 'eraser';
  document.body.style.setProperty('--paint', erasing ? '#f2e9ee' : brush.colour);
  cursor.dataset.tool = brush.tool;
  for (const b of document.querySelectorAll('.pot')) b.setAttribute('aria-pressed', !erasing && b.dataset.colour === brush.colour);
  for (const b of document.querySelectorAll('[data-tool-button]')) b.setAttribute('aria-pressed', b.dataset.toolButton === brush.tool);
}

function pick(colour, name) {
  brush.colour = colour; brush.name = name;
  if (brush.tool === 'eraser') brush.tool = 'paint';
  refreshBrush();
}

PAINTS.forEach(([name, colour], i) => {
  const pot = document.createElement('button');
  pot.className = 'pot';
  pot.style.setProperty('--pot', colour);
  pot.dataset.colour = colour;
  pot.title = name; pot.setAttribute('aria-label', name);
  pot.addEventListener('pointerdown', () => pick(colour, name)); // pointerdown, so you can drag straight to your face
  pot.addEventListener('click', () => pick(colour, name));
  pot.style.rotate = `${((i * 47) % 40) - 20}deg`;
  $('pots').appendChild(pot);
});
$('mix').addEventListener('input', (e) => pick(e.target.value, 'My mix'));
for (const b of document.querySelectorAll('[data-tool-button]')) b.onclick = () => { brush.tool = b.dataset.toolButton; refreshBrush(); };
$('size').addEventListener('input', (e) => (brush.size = e.target.value / 1000));
$('btn-undo').onclick = () => painter.undo();
$('btn-clear').onclick = () => painter.clear();
refreshBrush();

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ui.overlay.hidden = true;
  const k = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && k === 'z') { painter.undo(); e.preventDefault(); return; }
  if (e.metaKey || e.ctrlKey || e.target.type === 'color') return;
  const arrows = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
  if (e.key === '+' || e.key === '=') setZoom(zoom.level * 1.35);
  else if (e.key === '-') setZoom(zoom.level / 1.35);
  else if (e.key === '0') { zoom.reset(); setZoom(1); }
  else if (arrows[e.key] && e.target.type !== 'range') { movePicture(...arrows[e.key]); e.preventDefault(); }
  else if (k === 'z') painter.undo();
  else if (k === 'c') painter.clear();
  else if (k === 'b' || k === 'g' || k === 'e') { brush.tool = { b: 'paint', g: 'glitter', e: 'eraser' }[k]; refreshBrush(); }
  else if (k === 'h') document.body.classList.toggle('hide-ui');
});

// ---------------------------------------------------------------- HUD
const ui = {
  camera: $('chip-camera'), face: $('chip-face'), brush: $('chip-brush'),
  overlay: $('overlay'), overlayMsg: $('overlay-msg'), start: $('btn-start'), hint: $('hint'),
};
const HINT_HTML = ui.hint.innerHTML;
function setChip(el, text, cls) { el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); }
function updateHud() {
  if (!cameraOn) setChip(ui.camera, 'Camera: off', 'warn');
  else if (!landmarker) setChip(ui.camera, trackerFailed ? 'Tracking unavailable' : 'Loading tracking…', trackerFailed ? 'warn' : '');
  else setChip(ui.camera, 'Camera: on');
  setChip(ui.face, !cameraOn ? 'Practice face' : face ? 'Face: found' : 'Face: not found', cameraOn && landmarker && !face ? 'warn' : '');
  const what = { paint: brush.name, glitter: `${brush.name} glitter`, eraser: 'Eraser' }[brush.tool];
  setChip(ui.brush, `Brush: ${what}`);
}

// ---------------------------------------------------------------- main loop
let hudT = 0, lastStep = 0;
function step(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastStep) / 1000));
  lastStep = now;
  if (!cameraOn) {
    practice.update(now / 1000);
    renderer?.setCamera(practice.canvas);
    setFace(practice.landmarks, now);
    measureSkin(practice.landmarks);
  } else if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    // the picture and the face found in it are updated together, so paint never lags behind
    lastVideoTime = video.currentTime;
    renderer?.setCamera(video);
    if (landmarker) {
      try {
        const found = landmarker.detectForVideo(video, now).faceLandmarks?.[0];
        setFace(found, now);
        if (found) measureSkin(found);
      } catch (err) { console.error('[face-paint] detection failed', err); }
    }
  }
  placeFace(dt);
  paintToPointer(); // holding still while your face moves still draws, like a real brush
  if (renderer) {
    if (painter.dirty) { renderer.setPaint(painter.canvas); painter.dirty = false; }
    renderer.draw({ w: W, h: H }, coverRect(), face, skinLight);
  }
  if (now - hudT > 150) { hudT = now; updateHud(); }
}
function frame(now) {
  step(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setZoom(1);

// ---------------------------------------------------------------- startup
async function loadTracker() {
  try {
    const vision = await import(`${MEDIAPIPE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
    let lastErr;
    for (const delegate of params.has('cpu') ? ['CPU'] : ['GPU', 'CPU']) {
      try {
        landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1,
          minFaceDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        break;
      } catch (err) { lastErr = err; console.warn(`[face-paint] ${delegate} delegate failed`, err); }
    }
    if (!landmarker) throw lastErr;
    lastVideoTime = -1;
    ui.hint.innerHTML = HINT_HTML;
  } catch (err) {
    console.error('[face-paint] model load failed', err);
    trackerFailed = true;
    ui.hint.textContent = '⚠️ Face tracking failed to load (check your internet).';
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
  cameraOn = true;
  face = null; smooth = null; lastVideoTime = -1;
  zoom.reset(); setZoom(1);
  stream.getVideoTracks()[0].addEventListener('ended', () => { cameraOn = false; smooth = null; showOverlay('The camera was disconnected.'); });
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
  trackerPromise ??= loadTracker(); // download the model while the permission prompt is up
  try {
    await startCamera();
    ui.overlay.hidden = true;
    if (!landmarker && !trackerFailed) ui.hint.textContent = 'Loading face tracking…';
    await trackerPromise;
  } catch (err) {
    console.error('[face-paint] camera failed', err);
    showOverlay(CAMERA_ERRORS[err?.name] || `Could not start the camera (${err?.message || err}).`);
  }
};
if (!renderer) showOverlay('This browser could not start the graphics needed for face painting (WebGL).');
if (location.protocol === 'file:') showOverlay('This page was opened as a file. Start a local server so the camera and tracking can load.');
