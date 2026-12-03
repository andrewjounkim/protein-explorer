// intro.js — the animated welcome screen.
//
// It sits ON TOP of the real 3D viewer, which is already spinning a protein
// behind it. So the intro isn't a picture of the app: when you press Start,
// the text slides away and the protein you were looking at becomes the app.
//
// This file only builds and animates the intro's own HTML. Loading proteins
// is main.js's job; we just tell it what the visitor picked via onEnter().

// A little chain of amino acids drawn under the title. The colours follow
// the app's own colour code: red = spiral (helix), blue = sheet,
// purple = left-handed, grey = loop. Reading left to right it goes
// helix → loop → sheet → loop → helix, like a real protein.
const BEADS = 'hhhhhhllssssslpllhhhhh';
const BEAD_COLOR = { h: '#e4572e', s: '#2e86de', l: '#8c949c', p: '#9b59b6' };

/** Build the SVG for the bead chain: a wavy line with beads along it. */
function chainSvg() {
  const w = 440;
  const n = BEADS.length;
  const pts = [...BEADS].map((_, i) => {
    const x = 12 + (i * (w - 24)) / (n - 1);
    // A sine wave whose height changes along the chain, so it looks
    // tightly coiled in places and stretched out in others.
    const y = 26 + Math.sin(i * 0.9) * (BEADS[i] === 's' ? 6 : 14);
    return [x, y];
  });
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const beads = pts
    .map(
      ([x, y], i) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${BEAD_COLOR[BEADS[i]]}" style="--i:${i}"/>`
    )
    .join('');
  return `<svg class="intro-chain" viewBox="0 0 ${w} 52" aria-hidden="true">
    <path d="${d}" pathLength="1"/>${beads}</svg>`;
}

/**
 * @param {object} opts
 * @param {Array<{id, name, about}>} opts.examples proteins to offer as cards
 * @param {(id: string|null, how: {tour?: boolean}) => void} opts.onEnter
 *        id = null means "keep the protein that's already showing".
 */
export function createIntro({ examples, onEnter }) {
  const root = document.getElementById('intro');
  const title = root.querySelector('.intro-title');

  // Split the title into one <span> per letter so each can rise in on its
  // own. Letters are grouped by word, so a line can never break mid-word.
  const text = title.textContent.trim();
  title.setAttribute('aria-label', text);
  let i = 0;
  title.innerHTML = text
    .split(' ')
    .map(
      (word) =>
        `<span class="intro-word" aria-hidden="true">${[...word]
          .map((ch) => `<span style="--i:${i++}">${ch}</span>`)
          .join('')}</span>`
    )
    .join(' ');

  root.querySelector('.intro-chain-slot').innerHTML = chainSvg();

  // One card per example protein.
  const cards = root.querySelector('.intro-cards');
  examples.forEach((ex, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'intro-card';
    card.style.setProperty('--i', i);
    card.innerHTML = `<b>${ex.id}</b><span class="intro-card-name">${ex.name}</span><span class="intro-card-about">${ex.about}</span>`;
    card.addEventListener('click', () => onEnter(ex.id, {}));
    cards.append(card);
  });

  root.querySelector('[data-intro="start"]').addEventListener('click', () => onEnter(null, {}));
  root.querySelector('[data-intro="tour"]').addEventListener('click', () => onEnter(null, { tour: true }));
  root.querySelector('.intro-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = e.target.elements.id.value.trim();
    if (id) onEnter(id, {});
  });

  let open = false;
  let hideTimer = 0;

  function show() {
    clearTimeout(hideTimer);
    open = true;
    root.hidden = false;
    document.body.classList.remove('intro-exit');
    // Next frame, so the browser sees the change and plays the animations.
    requestAnimationFrame(() => document.body.classList.add('intro-open'));
    // Focus Start so Enter works right away, without drawing a focus ring on page load.
    root.querySelector('[data-intro="start"]').focus({ preventScroll: true, focusVisible: false });
  }

  function hide() {
    if (!open) return;
    open = false;
    // 'intro-exit' staggers the app's panels sliding in (see style.css).
    document.body.classList.add('intro-exit');
    document.body.classList.remove('intro-open');
    hideTimer = setTimeout(() => {
      root.hidden = true;
      document.body.classList.remove('intro-exit');
    }, 1100);
  }

  return { show, hide, isOpen: () => open };
}
