// Home screen: one card for each experience.
import { FEATURES, ICONS } from './features-13.js';

const cards = document.getElementById('cards');
for (const f of FEATURES) {
  const el = document.createElement('a');
  el.className = `card ${f.id}`;
  el.dataset.theme = f.id;
  el.href = f.href;
  el.innerHTML = `
    <div class="art">
      <img class="for-light" src="assets/img/card-${f.id}-light-13.webp" alt="">
      <img class="for-dark" src="assets/img/card-${f.id}-dark-13.webp" alt="">
      ${f.soon ? '<span class="badge">Coming soon</span>' : ''}
    </div>
    <h2><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[f.icon]}</svg><span></span></h2>
    <p></p>
    <span class="open">Open <b aria-hidden="true">→</b></span>`;
  el.querySelector('h2 span').textContent = f.title;
  el.querySelector('p').textContent = f.description;
  cards.appendChild(el);
}
