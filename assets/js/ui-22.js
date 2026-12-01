// The parts every page shares: top bar, soft waves behind, music, and light / dark mode.
import { StringSynth } from '../../features/musical-strings/sound-2.js';

const onHome = document.body.dataset.theme === 'home';
const home = new URL('../../index-22.html', import.meta.url).href;
const $ = (id) => document.getElementById(id);

// experience pages: just words over the camera
const plain = `
  <header class="site">
    <nav aria-label="Main"><a href="${home}">home</a></nav>
    <div class="tools"><button id="btn-music" title="Play soft music" aria-pressed="false">music</button></div>
  </header>`;

document.body.insertAdjacentHTML('afterbegin', !onHome ? plain : `
  <svg class="waves" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
    <path class="w1" d="M0 0H430C380 110 250 90 180 170S60 270 0 255Z"/>
    <path class="w2" d="M1600 140C1520 250 1420 270 1340 210S1220 150 1180 60 1210 0 1240 0H1600Z"/>
    <path class="w3" d="M0 810C130 750 230 800 340 850S560 880 700 840 960 830 1100 865 1420 800 1600 760V900H0Z"/>
  </svg>
  <header class="site">
    <a class="logo" href="${home}"><span aria-hidden="true">✦</span>Playground</a>
    <div class="tools">
      <button id="btn-music" class="round" title="Play soft music" aria-label="Background music" aria-pressed="false">
        <svg viewBox="0 0 24 24"><path d="M9 17V5l11-2v12"/><ellipse cx="6.5" cy="17.5" rx="2.8" ry="2.3"/><ellipse cx="17.5" cy="15.5" rx="2.8" ry="2.3"/></svg>
      </button>
      <div class="switch" role="group" aria-label="Colour mode">
        <button data-mode="light" title="Light mode" aria-label="Light mode">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>
        </button>
        <button data-mode="dark" title="Dark mode" aria-label="Dark mode">
          <svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>
        </button>
      </div>
    </div>
  </header>`);

// on experience pages the title and buttons share the top bar, leaving more room for the camera
const toolbar = document.querySelector('.toolbar');
if (toolbar) document.querySelector('header.site .tools').before(toolbar);

// the camera window follows the shape of the camera's picture
const video = $('video');
for (const event of ['loadedmetadata', 'resize']) {
  video?.addEventListener(event, () => {
    if (video.videoWidth) document.body.style.setProperty('--cam', video.videoWidth / video.videoHeight);
  });
}

// ---------------------------------------------------------------- light / dark
function setMode(mode) {
  document.documentElement.dataset.mode = mode;
  for (const b of document.querySelectorAll('.switch button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
}
let saved = null;
try { saved = localStorage.getItem('playground-mode'); } catch { /* storage blocked */ }
setMode(saved === 'light' ? 'light' : 'dark');
for (const b of document.querySelectorAll('.switch button')) {
  b.onclick = () => {
    setMode(b.dataset.mode);
    try { localStorage.setItem('playground-mode', b.dataset.mode); } catch { /* storage blocked */ }
    b.blur();
  };
}

// ---------------------------------------------------------------- music (off until asked for)
const synth = new StringSynth();
const SCALE = [130.81, 196, 261.63, 293.66, 329.63, 392, 440, 523.25];
let timer = null, step = 3;
$('btn-music').onclick = (e) => {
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
  e.currentTarget.blur();
};
