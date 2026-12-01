// Musical Strings: camera, hand tracking, render loop and UI.
import { Harp, voiceFor, drawNeonString, drawNeonDot, drawLabel } from './harp-2.js';
import { HandPlayer } from './hands-2.js';
import { StringSynth } from './sound-2.js';

const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

const settings = { debug: params.has('debug'), darkness: 0.68 };
const harp = new Harp();
const synth = new StringSynth();
const sound = (s, strength) => synth.play(voiceFor(s.a, s.b, W, H), strength);
const player = new HandPlayer(harp, sound);

let W = 0, H = 0;
let landmarker = null;
let gestures = null; // gesture classifier shared with Fog Mirror
let delegate = '';
let cameraOn = false;
let trackerFailed = false;
let lastVideoTime = -1;

function resize() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- camera picture
function coverRect() {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const s = Math.max(W / vw, H / vh);
  return { x: (W - vw * s) / 2, y: (H - vh * s) / 2, w: vw * s, h: vh * s };
}

/** Normalized video landmark → mirrored screen pixel. */
function toScreen(p) {
  const r = coverRect();
  return { x: W - (r.x + p.x * r.w), y: r.y + p.y * r.h };
}

/** Mirrored camera, turned down to a dim, cool, low-exposure look so the neon stands out. */
function drawBackground() {
  ctx.fillStyle = '#05060d';
  ctx.fillRect(0, 0, W, H);
  if (cameraOn && video.videoWidth) {
    const r = coverRect();
    ctx.save();
    ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  ctx.fillStyle = `rgba(3, 4, 14, ${settings.darkness})`;
  ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.65)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- hands
function detect(now) {
  const res = landmarker.detectForVideo(video, now);
  const list = res?.landmarks || [];
  const aspect = video.videoWidth / video.videoHeight;
  const detections = list.map((lm) => {
    const screen = lm.map(toScreen);
    return {
      screen,
      pinch: { x: (screen[4].x + screen[8].x) / 2, y: (screen[4].y + screen[8].y) / 2 },
      tip: screen[8],
      palm: screen[9],
      size: Math.hypot(screen[0].x - screen[9].x, screen[0].y - screen[9].y) * 1.6,
    };
  });
  player.update(detections, (i, wasPinching) => gestures.classifyHand(list[i], aspect, wasPinching).gesture, W, H, now);
}

// ---------------------------------------------------------------- mouse / touch fallback
const mouse = { start: null, end: null, last: null, finger: { blocked: new Set() } };
const point = (e) => ({ x: e.clientX, y: e.clientY });

canvas.addEventListener('pointerdown', (e) => {
  synth.unlock();
  canvas.setPointerCapture(e.pointerId);
  if (e.button === 2 || e.shiftKey) { harp.eraseAt(point(e), 20, W, H); return; }
  mouse.start = mouse.end = point(e);
});
canvas.addEventListener('pointermove', (e) => {
  const p = point(e);
  if (mouse.start) mouse.end = p;
  else for (const hit of harp.touch(mouse.finger, mouse.last, p, W, H, performance.now())) sound(hit.string, hit.strength);
  mouse.last = p;
});
canvas.addEventListener('pointerup', (e) => {
  const a = mouse.start, b = point(e);
  mouse.start = null;
  if (!a || Math.hypot(a.x - b.x, a.y - b.y) < 40) return;
  const s = harp.add({ x: a.x / W, y: a.y / H }, { x: b.x / W, y: b.y / H });
  harp.block(mouse.finger, s.id);
  harp.pluck(s, 0.6, 0.5, performance.now());
  sound(s, 0.6);
});
canvas.addEventListener('pointercancel', () => (mouse.start = null));
canvas.addEventListener('pointerleave', () => (mouse.last = null));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- drawing
function drawStretching(a, b) {
  const colour = harp.nextColour();
  drawNeonString(ctx, a, b, colour);
  const v = voiceFor({ x: a.x / W, y: a.y / H }, { x: b.x / W, y: b.y / H }, W, H);
  drawLabel(ctx, v.name, (a.x + b.x) / 2, (a.y + b.y) / 2 - 22, colour);
}

function drawHands() {
  for (const h of player.hands) {
    if (!h.present) continue;
    if (settings.debug) {
      ctx.fillStyle = '#fff';
      for (const p of h.screen) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    if (h.pinching) {
      if (!player.draft?.hands.includes(h)) drawNeonDot(ctx, h.pinch, harp.nextColour(), 7); // waiting for the other hand
    } else if (h.raw === 'open') {
      drawNeonDot(ctx, h.tip, '#bfe9ff', 5);
    } else if (h.raw === 'fist') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,120,140,.9)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(h.palm.x, h.palm.y, Math.max(35, h.size * 0.6), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- UI
const ui = {
  camera: $('chip-camera'), hand: $('chip-hand'), count: $('chip-count'), debug: $('debug'),
  overlay: $('overlay'), overlayMsg: $('overlay-msg'), start: $('btn-start'), hint: $('hint'),
};
const HINT = '🤏 Pinch with both hands to stretch a string · let go to fix it · ☝️ touch to play · ✊ remove';

function setChip(el, text, cls) { el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); }
function toggleDebug(on = !settings.debug) { settings.debug = on; ui.debug.hidden = !on; $('btn-debug').classList.toggle('on', on); }
toggleDebug(settings.debug);

$('btn-debug').onclick = () => toggleDebug();
$('btn-undo').onclick = () => harp.undo();
$('btn-clear').onclick = () => harp.clear();
$('btn-settings').onclick = () => { const s = $('settings'); s.hidden = !s.hidden; $('btn-settings').classList.toggle('on', !s.hidden); };
$('set-volume').oninput = (e) => synth.setVolume(+e.target.value);
$('set-dark').oninput = (e) => (settings.darkness = +e.target.value);
document.addEventListener('click', () => synth.unlock());

window.addEventListener('keydown', (e) => {
  synth.unlock();
  if (e.key === 'Escape') ui.overlay.hidden = true;
  if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 'd') toggleDebug();
  else if (k === 'z') harp.undo();
  else if (k === 'c') harp.clear();
  else if (k === 'h') document.body.classList.toggle('hide-ui');
});

function updateHud(fps) {
  if (!cameraOn) { setChip(ui.camera, 'Camera: off', 'warn'); setChip(ui.hand, 'Mouse mode'); }
  else if (!landmarker) {
    setChip(ui.camera, trackerFailed ? 'Tracking unavailable' : 'Loading tracking…', trackerFailed ? 'warn' : ''); setChip(ui.hand, 'Hands: –');
  } else {
    const n = player.hands.filter((h) => h.present).length;
    const pinched = player.hands.filter((h) => h.present && h.pinching).length;
    setChip(ui.camera, 'Camera: on');
    setChip(ui.hand, player.draft ? 'Stretching a string 🎻' : pinched === 1 ? 'Pinch the other hand too' : `Hands: ${n}`, player.draft ? 'active' : '');
  }
  setChip(ui.count, `Strings: ${harp.strings.length}`);
  if (settings.debug) {
    ui.debug.textContent = [
      `fps      ${fps.toFixed(0)}`,
      `models   ${delegate || 'not loaded'}`,
      `audio    ${synth.ctx?.state || 'off'}`,
      ...player.hands.map((h, i) => `hand ${i + 1}   ${h.raw}${h.pinching ? ' (pinching)' : ''}`),
      ...harp.strings.map((s) => `string ${s.id}  ${voiceFor(s.a, s.b, W, H).name}`),
    ].join('\n');
  }
}

// ---------------------------------------------------------------- main loop
let lastT = performance.now(), hudT = 0, fps = 0;
function frame(now) {
  fps += ((1000 / Math.max(1, now - lastT)) - fps) * 0.05;
  lastT = now;
  if (cameraOn && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try { detect(now); } catch (err) { console.error('[strings] detection failed', err); }
  }
  drawBackground();
  harp.draw(ctx, W, H, now);
  if (player.draft) drawStretching(player.draft.a, player.draft.b);
  if (mouse.start) drawStretching(mouse.start, mouse.end);
  if (cameraOn) drawHands();
  if (now - hudT > 150) { hudT = now; updateHud(fps); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- startup
async function loadTracker() {
  try {
    const [vision, shared] = await Promise.all([
      import(`${MEDIAPIPE}/vision_bundle.mjs`),
      import('../fog-mirror/tracker.js'),
    ]);
    gestures = shared;
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
    let lastErr;
    for (const d of params.has('cpu') ? ['CPU'] : ['GPU', 'CPU']) {
      try {
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL, delegate: d },
          runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        delegate = d;
        break;
      } catch (err) { lastErr = err; console.warn(`[strings] ${d} delegate failed`, err); }
    }
    if (!landmarker) throw lastErr;
    ui.hint.textContent = HINT;
  } catch (err) {
    console.error('[strings] model load failed', err);
    trackerFailed = true;
    ui.hint.textContent = '⚠️ Hand tracking failed to load (check your internet). Mouse mode still works.';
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
  cameraOn = true;
  stream.getVideoTracks()[0].addEventListener('ended', () => { cameraOn = false; showOverlay('The camera was disconnected.'); });
}

const CAMERA_ERRORS = {
  NotAllowedError: 'Camera permission was blocked. Allow camera access in your browser’s address bar, then press Start again.',
  NotFoundError: 'No camera was found on this device.',
  NotReadableError: 'Your camera is being used by another app. Close it and try again.',
  InsecureContext: 'The camera only works on https:// or http://localhost. Run a local server (see README-2) instead of opening the file directly.',
};

function showOverlay(msg) {
  ui.overlay.hidden = false;
  ui.overlayMsg.textContent = msg;
  ui.overlayMsg.classList.add('error');
  ui.start.disabled = false; ui.start.textContent = 'Try again';
}

let trackerPromise = null;
ui.start.onclick = async () => {
  synth.unlock();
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
    console.error('[strings] camera failed', err);
    showOverlay(CAMERA_ERRORS[err?.name] || `Could not start the camera (${err?.message || err}).`);
  }
};

ui.overlay.addEventListener('click', (e) => { if (e.target === ui.overlay) ui.overlay.hidden = true; });

if (location.protocol === 'file:') {
  ui.overlayMsg.textContent = 'This page was opened as a file. Start a local server (see README-2) so the camera and tracking can load.';
  ui.overlayMsg.classList.add('error');
}
