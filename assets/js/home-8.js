// Home page: feature cards, navigation, background music and the day / night switch.
import { FEATURES } from './features-8.js';
import { StringSynth } from '../../features/musical-strings/sound-2.js';

const $ = (id) => document.getElementById(id);
const cards = $('cards');

for (const f of FEATURES) {
  const ready = f.status === 'ready';
  const el = document.createElement(f.href ? 'a' : 'article');
  el.className = `card ${f.id}${ready ? '' : ' soon'}`;
  if (f.href) el.href = f.href;
  el.innerHTML = `<img src="assets/img/card-${f.id}-5.jpg" alt=""><h2></h2><p></p>
    <span class="open">${ready ? 'Open <b aria-hidden="true">→</b>' : 'Coming soon'}</span>`;
  el.querySelector('h2').textContent = f.title;
  el.querySelector('p').textContent = f.description;
  cards.appendChild(el);
}

// ---------------------------------------------------------------- navigation
function select(button) {
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b === button);
}
$('nav-home').onclick = (e) => { select(e.currentTarget); window.scrollTo({ top: 0, behavior: 'smooth' }); };
$('nav-experiences').onclick = (e) => {
  select(e.currentTarget);
  cards.scrollIntoView({ behavior: 'smooth', block: 'center' });
  cards.classList.remove('wave'); void cards.offsetWidth; cards.classList.add('wave');
};
$('nav-about').onclick = (e) => { select(e.currentTarget); $('about').showModal(); };
$('about').addEventListener('close', () => select($('nav-home')));

// the other pages' top bar links here with #experiences
if (location.hash === '#experiences') $('nav-experiences').click();

// ---------------------------------------------------------------- background music (off until asked for)
const synth = new StringSynth();
const SCALE = [130.81, 196, 261.63, 293.66, 329.63, 392, 440, 523.25];
let timer = null, step = 3;
function playNote() {
  if (document.hidden) return;
  step = Math.max(1, Math.min(SCALE.length - 1, step + Math.floor(Math.random() * 5) - 2));
  synth.play({ freq: SCALE[step], brightness: 0.25, pan: Math.random() - 0.5 }, 0.35);
  if (Math.random() < 0.2) synth.play({ freq: SCALE[0], brightness: 0.1, pan: 0 }, 0.3);
}
$('btn-music').onclick = (e) => {
  const on = !timer;
  if (on) { synth.unlock(); timer = setInterval(playNote, 650); } else { clearInterval(timer); timer = null; }
  e.currentTarget.classList.toggle('on', on);
  e.currentTarget.setAttribute('aria-pressed', on);
};

// ---------------------------------------------------------------- day / night
function setDay(day) {
  document.body.classList.toggle('day', day);
  $('btn-theme').setAttribute('aria-pressed', day);
}
let saved = false;
try { saved = localStorage.getItem('playground-day') === '1'; } catch { /* storage blocked */ }
setDay(saved);
$('btn-theme').onclick = () => {
  const day = !document.body.classList.contains('day');
  setDay(day);
  try { localStorage.setItem('playground-day', day ? '1' : '0'); } catch { /* storage blocked */ }
};
