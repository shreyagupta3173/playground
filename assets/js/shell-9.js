// The frame every experience page shares: top bar, About box, themed backdrop, music and day / night.
import { StringSynth } from '../../features/musical-strings/sound-2.js';

const theme = document.body.dataset.theme;
const home = '../../index-9.html';

document.body.insertAdjacentHTML('afterbegin', `
  <div class="backdrop" aria-hidden="true"></div>
  <header class="site">
    <a class="logo" href="${home}"><span>✦</span> Playground</a>
    <nav aria-label="Main"><a href="${home}">Home</a></nav>
    <div class="tools">
      <button id="shell-music" class="round" title="Play soft music" aria-label="Background music" aria-pressed="false">
        <svg viewBox="0 0 24 24"><path d="M9 17V5l11-2v12"/><ellipse cx="6.5" cy="17.5" rx="2.8" ry="2.3"/><ellipse cx="17.5" cy="15.5" rx="2.8" ry="2.3"/></svg>
      </button>
      <button id="shell-theme" class="switch" title="Day / night" aria-label="Day mode" aria-pressed="false">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>
        <svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>
      </button>
    </div>
  </header>
`);

// one bar for everything: the page's title and buttons join the top bar, leaving more room for the camera
const toolbar = document.querySelector('.toolbar');
if (toolbar) document.querySelector('header.site .tools').before(toolbar);

// shape the camera window like the camera's picture, so none of it (face, neck) is cropped off
const video = document.getElementById('video');
for (const event of ['loadedmetadata', 'resize']) {
  video?.addEventListener(event, () => {
    if (video.videoWidth) document.body.style.setProperty('--cam', video.videoWidth / video.videoHeight);
  });
}

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- music (off until asked for)
const synth = new StringSynth();
const SCALE = [130.81, 196, 261.63, 293.66, 329.63, 392, 440, 523.25];
let timer = null, step = 3;
$('shell-music').onclick = (e) => {
  const on = !timer;
  if (on) {
    synth.unlock();
    timer = setInterval(() => {
      if (document.hidden) return;
      step = Math.max(1, Math.min(SCALE.length - 1, step + Math.floor(Math.random() * 5) - 2));
      synth.play({ freq: SCALE[step], brightness: 0.25, pan: Math.random() - 0.5 }, 0.3);
    }, 650);
  } else { clearInterval(timer); timer = null; }
  e.currentTarget.classList.toggle('on', on);
  e.currentTarget.setAttribute('aria-pressed', on);
  document.body.dataset.music = on ? 'on' : 'off'; // pages that listen to the microphone check this
  e.currentTarget.blur();
};

// ---------------------------------------------------------------- day / night (shared with the home page)
function setDay(day) {
  document.body.classList.toggle('day', day);
  $('shell-theme').setAttribute('aria-pressed', day);
}
let saved = false;
try { saved = localStorage.getItem('playground-day') === '1'; } catch { /* storage blocked */ }
setDay(saved);
$('shell-theme').onclick = () => {
  const day = !document.body.classList.contains('day');
  setDay(day);
  try { localStorage.setItem('playground-day', day ? '1' : '0'); } catch { /* storage blocked */ }
};

function glow(g, x, y, r, colour) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, colour); f.addColorStop(1, 'transparent');
  g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
}
function disc(g, x, y, r, colour) { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
function sparkle(g, x, y, r) {
  g.save(); g.strokeStyle = 'rgba(255,240,230,.85)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - r);
  for (const [px, py] of [[r, 0], [0, r], [-r, 0], [0, -r]]) g.quadraticCurveTo(x, y, x + px, y + py);
  g.stroke(); g.restore();
}
/** Soft billows along the two bottom corners, like the clouds in the reference. */
function billows(g, W, H, colour) {
  g.save(); g.fillStyle = colour; g.filter = 'blur(2px)';
  for (const side of [0, 1]) {
    for (const [dx, dy, r] of [[0, 0, 110], [120, 40, 90], [230, 80, 75], [330, 105, 55]]) {
      g.beginPath(); g.arc(side ? W - dx : dx, H - 20 + dy, r, 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();
}
/** A spot near the left or right edge, where the card and camera don't cover it. */
const edgeX = (W, rand) => (rand() < 0.5 ? rand(0, W * 0.24) : rand(W * 0.76, W));

const ART = {
  strings(g, W, H, rand) {
    glow(g, W * 0.08, H * 0.4, W * 0.3, 'rgba(214,75,255,.35)');
    glow(g, W * 0.92, H * 0.55, W * 0.3, 'rgba(255,84,190,.3)');
    g.lineCap = 'round';
    for (const side of [0, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = (d) => (side ? W - d : d);
        const path = () => {
          g.beginPath(); g.moveTo(x(-30), H * (0.12 + i * 0.1));
          g.quadraticCurveTo(x(W * 0.09), H * (0.5 + i * 0.07), x(W * (0.2 + i * 0.012)), H * (0.8 + i * 0.05));
        };
        const colour = ['#ff7ad9', '#c46bff', '#ff9ae6', '#8f7bff', '#ff5cc0'][i];
        for (const [w, a] of [[16, 0.08], [7, 0.2], [2.2, 0.95]]) { g.strokeStyle = colour; g.lineWidth = w; g.globalAlpha = a; path(); g.stroke(); }
        g.globalAlpha = 1;
        const px = x(W * (0.045 + i * 0.022)), py = H * (0.36 + i * 0.1);
        glow(g, px, py, 22, 'rgba(255,220,250,.9)');
      }
    }
    g.font = '600 34px serif'; g.fillStyle = 'rgba(255,170,230,.85)';
    for (let i = 0; i < 9; i++) g.fillText(i % 2 ? '♪' : '♫', edgeX(W, rand), rand(H * 0.15, H * 0.75));
    billows(g, W, H, 'rgba(150,70,200,.35)');
  },
  sand(g, W, H, rand) {
    for (const cx of [W * 0.1, W * 0.9]) {
      glow(g, cx, H * 0.45, W * 0.22, 'rgba(255,176,70,.35)');
      for (let i = 0; i < 900; i++) {
        const t = rand(), spread = 4 + t * t * W * 0.07;
        g.globalAlpha = rand(0.25, 1);
        disc(g, cx + (rand() + rand() - 1) * spread, t * H * 0.9, rand(0.6, 2.2), rand() < 0.3 ? '#fff0c2' : '#ffc45e');
      }
      g.globalAlpha = 1;
      glow(g, cx, H * 0.88, W * 0.12, 'rgba(255,214,130,.55)');
    }
    for (const [lift, colour] of [[150, 'rgba(196,128,54,.55)'], [100, 'rgba(224,160,74,.7)'], [52, 'rgba(244,190,100,.75)']]) {
      g.fillStyle = colour; g.beginPath(); g.moveTo(0, H); g.lineTo(0, H - lift);
      g.bezierCurveTo(W * 0.1, H - lift * 1.5, W * 0.2, H - lift * 0.1, W * 0.35, H - lift * 0.15);
      g.lineTo(W * 0.65, H - lift * 0.15);
      g.bezierCurveTo(W * 0.8, H - lift * 0.1, W * 0.9, H - lift * 1.6, W, H - lift * 0.9);
      g.lineTo(W, H); g.fill();
    }
  },
  lemonade(g, W, H, rand) {
    glow(g, W * 0.1, H * 0.35, W * 0.3, 'rgba(255,225,70,.35)');
    glow(g, W * 0.9, H * 0.6, W * 0.3, 'rgba(255,190,40,.35)');
    const slice = (x, y, r, turn) => {
      g.save(); g.translate(x, y); g.rotate(turn);
      disc(g, 0, 0, r, '#ffc928'); disc(g, 0, 0, r * 0.86, '#fff6c4');
      for (let i = 0; i < 9; i++) {
        g.fillStyle = '#ffdf4a'; g.beginPath(); g.moveTo(0, 0);
        g.arc(0, 0, r * 0.76, (i / 9) * Math.PI * 2 + 0.07, ((i + 1) / 9) * Math.PI * 2 - 0.07); g.fill();
      }
      disc(g, 0, 0, r * 0.1, '#fff6c4'); g.restore();
    };
    slice(W * 0.055, H * 0.3, 74, 0.3); slice(W * 0.15, H * 0.62, 44, 1.2); slice(W * 0.93, H * 0.27, 52, 0.8); slice(W * 0.86, H * 0.68, 86, 2);
    for (let i = 0; i < 70; i++) {
      const x = edgeX(W, rand), y = rand(H * 0.12, H), r = rand(2, 11);
      g.strokeStyle = 'rgba(255,246,190,.55)'; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      disc(g, x - r * 0.3, y - r * 0.3, r * 0.2, 'rgba(255,255,240,.8)');
    }
    for (let i = 0; i < 8; i++) {
      g.save(); g.translate(edgeX(W, rand), rand(H * 0.12, H * 0.9)); g.rotate(rand(0, 6));
      g.fillStyle = 'rgba(150,200,70,.75)'; g.beginPath(); g.moveTo(-26, 0); g.quadraticCurveTo(0, -20, 26, 0); g.quadraticCurveTo(0, 20, -26, 0); g.fill(); g.restore();
    }
    billows(g, W, H, 'rgba(255,208,60,.32)');
  },
  face(g, W, H, rand) {
    const paints = ['#ffb3d1', '#ffd6a5', '#fff3a8', '#b8f2c8', '#a9dcff', '#d3bcff'];
    for (let i = 0; i < 6; i++) glow(g, edgeX(W, rand), rand(0, H), W * 0.2, paints[i] + '44');
    for (let i = 0; i < 16; i++) { // splats
      const x = edgeX(W, rand), y = rand(H * 0.14, H * 0.92), r = rand(12, 34), c = paints[i % 6];
      g.globalAlpha = 0.8; disc(g, x, y, r, c);
      for (let k = 0; k < 9; k++) { const a = rand(0, 6.28), d = rand(r * 0.8, r * 1.8); disc(g, x + Math.cos(a) * d, y + Math.sin(a) * d, rand(2, r * 0.4), c); }
    }
    g.globalAlpha = 0.7; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { // brush strokes
      const x = edgeX(W, rand), y = rand(H * 0.2, H * 0.9);
      g.strokeStyle = paints[(i + 2) % 6]; g.lineWidth = rand(6, 16); g.beginPath(); g.moveTo(x - 60, y);
      g.bezierCurveTo(x - 20, y - rand(20, 60), x + 20, y + rand(20, 60), x + 60, y - 10); g.stroke();
    }
    g.globalAlpha = 1;
    billows(g, W, H, 'rgba(255,170,220,.28)');
  },
};

// ---------------------------------------------------------------- backdrop art
const backdrop = document.querySelector('.backdrop');
if (theme === 'fog') {
  // misty glass, droplets and the heart, cut from the reference picture
  for (const side of ['left', 'right']) {
    const img = new Image();
    img.src = `../../assets/img/fog-${side}-8.webp`; img.alt = ''; img.className = side;
    backdrop.appendChild(img);
  }
} else {
  const canvas = document.createElement('canvas');
  backdrop.appendChild(canvas);
  const paint = () => {
    const W = (canvas.width = window.innerWidth), H = (canvas.height = window.innerHeight);
    const g = canvas.getContext('2d');
    // the same scatter every time, so resizing doesn't reshuffle the picture
    let seed = 11;
    const rand = (a = 0, b = 1) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a);
    ART[theme]?.(g, W, H, rand);
    sparkle(g, W - 150, H - 120, 16); sparkle(g, W - 195, H - 80, 11);
  };
  window.addEventListener('resize', paint);
  paint();
}
