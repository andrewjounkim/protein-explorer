// main.js — wires everything together.
//
// The key idea: there is ONE shared `selected` number (which amino acid is
// picked). The 3D view, the plot, the details card and the keyboard all
// read it and can change it. That single number is what keeps everything
// linked.

import { fetchPdb } from './pdb.js';
import { computePhiPsi } from './geometry.js';
import { REGIONS, classify, summarize, compareWithExperts } from './regions.js';
import { aaName, aaNote } from './aminoAcids.js';
import { createViewer } from './viewer3d.js';
import { createRamaPlot } from './ramachandran.js';
import { createTwistDemo } from './twistDemo.js';
import { createPanels } from './panels.js';
import { TOUR } from './explain.js';
import { createIntro } from './intro.js';

const EXAMPLES = [
  { id: '1UBQ', name: 'Ubiquitin', about: 'small, a bit of everything' },
  { id: '4HHB', name: 'Hemoglobin', about: 'almost all helix' },
  { id: '1EMA', name: 'GFP', about: 'a barrel of sheets' },
  { id: '4INS', name: 'Insulin', about: 'a tiny hormone made of two short chains' },
];
const UNKNOWN_COLOR = '#b4b9bf'; // grey: amino acids whose twist we couldn't measure
const CHAIN_COLORS = ['#1d6f5f', '#e4572e', '#2e86de', '#9b59b6', '#f2a541', '#17a2b8', '#c0392b', '#6c5ce7'];
const WALK_MS = 550; // time per step when "walking the chain"
const COLOR_MODES = ['shape', 'chain', 'rainbow'];

const $ = (id) => document.getElementById(id);
const el = {
  stage: $('viewer'),
  form: $('load-form'),
  input: $('pdb-id'),
  button: $('load-btn'),
  examples: $('examples'),
  status: $('status'),
  statusText: $('status-text'),
  loader: $('loader'),
  loaderText: $('loader-text'),
  title: $('protein-title'),
  sub: $('protein-sub'),
  summary: $('summary'),
  summaryBar: $('summary-bar'),
  experts: $('experts'),
  card: $('residue-card'),
  legend: $('legend'),
  tooltip: $('tooltip'),
  play: $('play-btn'),
  spin: $('spin-btn'),
  keysBtn: $('keys-btn'),
  keys: $('keys'),
};

// ---------- Shared state ----------
let protein = null; // { id, title, residues, hasExpertLabels }
let angles = []; // one { phi, psi, ... } per residue
let regions = []; // one region key (or null) per residue
let selected = null;
let hovered = null;
let focusRegion = null; // "spotlight" one region, fading the rest
let colorMode = 'shape';
let walkTimer = null;
let loadToken = 0; // bumps on each load so a slow old download can't overwrite a newer one
let currentId = null;

// ---------- The views ----------
// While the welcome screen is open, the protein behind it is just scenery:
// you can spin it, but hovering or clicking doesn't pick an amino acid.
const viewer = createViewer(el.stage, {
  onHover: (i, e) => !intro.isOpen() && hover(i, e),
  onSelect: (i, o) => !intro.isOpen() && select(i, { zoom: o?.zoom }),
});
const plot = createRamaPlot($('rama'), { onHover: hover, onSelect: (i) => select(i) });
const panels = createPanels();
createTwistDemo($('twist'));

// ---------- Small helpers ----------
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtAngle = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}°`);
const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const resLabel = (r) => `#${r.resSeq}${r.iCode || ''}`;
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---------- Status toast ----------
let toastTimer = 0;
function setStatus(message, kind = '') {
  clearTimeout(toastTimer);
  el.statusText.textContent = message;
  el.status.className = `toast ${kind}`.trim();
  el.status.hidden = !message;
  // Good news fades away by itself; problems stay until dismissed.
  if (message && !kind) toastTimer = setTimeout(() => (el.status.hidden = true), 4000);
}
$('status-close').addEventListener('click', () => (el.status.hidden = true));

// ---------- Colours ----------
function colorsFor(mode) {
  if (!protein) return [];
  const residues = protein.residues;
  if (mode === 'chain') {
    const chains = [...new Set(residues.map((r) => r.chain))];
    return residues.map((r) => CHAIN_COLORS[chains.indexOf(r.chain) % CHAIN_COLORS.length]);
  }
  if (mode === 'rainbow') {
    // Blue at the start of each chain, red at the end: shows the path the
    // chain takes through the fold.
    const counts = {};
    residues.forEach((r) => (counts[r.chain] = (counts[r.chain] ?? 0) + 1));
    const seen = {};
    return residues.map((r) => {
      const k = (seen[r.chain] = (seen[r.chain] ?? -1) + 1);
      const hue = 240 - (240 * k) / Math.max(1, counts[r.chain] - 1);
      return `hsl(${hue.toFixed(0)}, 75%, 52%)`;
    });
  }
  return regions.map((key) => REGIONS[key]?.color ?? UNKNOWN_COLOR);
}

function setColorMode(mode) {
  colorMode = mode;
  document.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === mode)));
  if (protein) viewer.setColors(colorsFor(mode));
}

function setDrawMode(mode) {
  viewer.setMode(mode);
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
}

// ---------- Spotlight one region ----------
function setFocusRegion(key) {
  focusRegion = key && key !== focusRegion ? key : null; // clicking again turns it off
  plot.setFocus(focusRegion);
  viewer.setDim(focusRegion ? new Set(regions.flatMap((r, i) => (r === focusRegion ? [] : [i]))) : null);
  document.querySelectorAll('[data-region]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.region === focusRegion)));
}

// ---------- Selection & hover (the link between all views) ----------
function select(index, { zoom = false, fromWalk = false } = {}) {
  if (!fromWalk) stopWalk();
  selected = index ?? null;
  const r = selected !== null ? protein?.residues[selected] : null;
  const text = r ? `${aaName(r.resName)} ${resLabel(r)}` : '';
  if (zoom && selected !== null) viewer.focus(selected, text);
  else viewer.select(selected, { text });
  plot.select(selected);
  if (selected !== null) setSpin(false); // hold still so you can look
  renderCard();
}

function step(direction) {
  if (!protein) return;
  const n = protein.residues.length;
  const next = selected === null ? (direction > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, selected + direction));
  select(next);
}

function hover(index, event) {
  index = index ?? null;
  if (index !== hovered) {
    hovered = index;
    viewer.setHover(hovered);
    plot.setHover(hovered);
  }
  showTooltip(index, event);
}

function showTooltip(index, event) {
  if (index === null || !protein || !event) {
    el.tooltip.hidden = true;
    return;
  }
  const r = protein.residues[index];
  const a = angles[index];
  const region = regions[index];
  el.tooltip.innerHTML = `
    <strong>${escapeHtml(aaName(r.resName))} ${resLabel(r)}</strong>
    <span>twist before (φ) ${fmtAngle(a.phi)} · after (ψ) ${fmtAngle(a.psi)}</span>
    <span class="tt-region"><i style="background:${REGIONS[region]?.color ?? UNKNOWN_COLOR}"></i>${region ? REGIONS[region].label : 'twist unknown'}</span>`;
  el.tooltip.hidden = false;
  const box = el.tooltip.getBoundingClientRect();
  const x = Math.min(event.clientX + 16, window.innerWidth - box.width - 8);
  const y = Math.min(event.clientY + 16, window.innerHeight - box.height - 8);
  el.tooltip.style.transform = `translate(${x}px, ${y}px)`;
}

// ---------- Walking along the chain ----------
// Steps through the amino acids one by one, with the camera following:
// a guided tour of the chain from start to end.
function startWalk() {
  if (!protein) return;
  stopWalk();
  if (selected === null || selected >= protein.residues.length - 1) select(0, { fromWalk: true });
  el.play.setAttribute('aria-pressed', 'true');
  el.play.textContent = '❚❚ Pause';
  walkTimer = setInterval(() => {
    if (selected >= protein.residues.length - 1) return stopWalk();
    select(selected + 1, { fromWalk: true });
  }, WALK_MS);
}

function stopWalk() {
  if (!walkTimer) return;
  clearInterval(walkTimer);
  walkTimer = null;
  el.play.setAttribute('aria-pressed', 'false');
  el.play.textContent = '▶ Walk the chain';
}

// ---------- Details card ----------
function missingReason(index, which) {
  const res = protein.residues[index];
  const neighbour = protein.residues[which === 'phi' ? index - 1 : index + 1];
  const side = which === 'phi' ? 'before' : 'after';
  const name = which === 'phi' ? 'φ' : 'ψ';
  const chain = res.chain ? `chain ${res.chain}` : 'its chain';
  if (!neighbour || neighbour.chain !== res.chain) {
    return `${name} is missing because this is the ${which === 'phi' ? 'first' : 'last'} amino acid of ${chain}. There's no amino acid ${side} it to measure the twist against.`;
  }
  return `${name} is missing because the data has a gap right ${side} this amino acid (some atoms weren't seen in the experiment), so we can't measure that twist.`;
}

function renderCard() {
  if (selected === null || !protein) {
    el.card.innerHTML = `
      <div class="card-empty">
        <p><b>Click any part of the protein</b> or any dot on the plot to meet one amino acid.</p>
        <p class="muted small">Or press ▶ to walk along the chain from start to end.</p>
      </div>`;
    return;
  }
  const r = protein.residues[selected];
  const a = angles[selected];
  const region = regions[selected];
  const info = region ? REGIONS[region] : null;
  const missing = [];
  if (a.phi === null) missing.push(missingReason(selected, 'phi'));
  if (a.psi === null) missing.push(missingReason(selected, 'psi'));

  el.card.innerHTML = `
    <p class="card-kicker">Amino acid ${selected + 1} of ${protein.residues.length}</p>
    <h3 class="card-title">${escapeHtml(aaName(r.resName))} <span class="muted">${resLabel(r)}</span></h3>
    <p class="card-meta">${escapeHtml(r.resName)}${
      // Some old files leave the chain letter blank; then just don't mention it.
      r.chain ? ` · chain ${escapeHtml(r.chain)}` : ''
    }</p>
    <p class="note">${escapeHtml(capitalize(aaNote(r.resName)))}.</p>
    <div class="angles">
      ${angleDial('φ (phi)', 'twist before', a.phi)}
      ${angleDial('ψ (psi)', 'twist after', a.psi)}
    </div>
    ${
      info
        ? `<p><span class="tag" style="--tag:${info.color}">${info.label}</span></p>
           <p>Based on its twists, this amino acid is probably ${info.plain}.</p>`
        : `<p><span class="tag" style="--tag:${UNKNOWN_COLOR}">twist unknown</span></p>`
    }
    ${missing.map((m) => `<p class="muted small">${escapeHtml(m)}</p>`).join('')}
    ${
      protein.hasExpertLabels
        ? `<p class="muted small">Scientists' label for this one: <b>${
            r.expert === 'helix' ? 'helix' : r.expert === 'sheet' ? 'sheet' : 'neither helix nor sheet'
          }</b>.</p>`
        : ''
    }`;
  // Re-trigger the little entrance animation.
  el.card.classList.remove('pop');
  void el.card.offsetWidth;
  el.card.classList.add('pop');
}

// A small dial: the needle points at the angle, like a clock hand.
function angleDial(name, sub, value) {
  const known = value !== null && value !== undefined;
  const rad = known ? ((value - 90) * Math.PI) / 180 : 0;
  const x = 20 + 14 * Math.cos(rad);
  const y = 20 + 14 * Math.sin(rad);
  return `
    <div class="angle">
      <svg class="dial" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="17" />
        ${known ? `<line x1="20" y1="20" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" /><circle class="hub" cx="20" cy="20" r="2.5" />` : ''}
      </svg>
      <div>
        <span class="angle-label">${name} <small>${sub}</small></span>
        <span class="angle-value">${fmtAngle(value)}</span>
      </div>
    </div>`;
}

// ---------- Summary, legend ----------
function countUp(node, to, suffix = '') {
  if (reduceMotion()) return (node.textContent = `${to}${suffix}`);
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / 900);
    node.textContent = `${Math.round(to * (1 - (1 - p) ** 3))}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderSummary() {
  const counts = summarize(angles);
  const measured = Object.values(counts).reduce((s, n) => s + n, 0);
  const chains = new Set(protein.residues.map((r) => r.chain)).size;
  const pct = (n) => (measured ? Math.round((100 * n) / measured) : 0);

  el.title.textContent = protein.id;
  el.sub.textContent = titleCase(protein.title || 'Untitled protein');
  el.summary.innerHTML = `
    <span class="stat"><b data-to="${protein.residues.length}">0</b> amino acids</span>
    <span class="stat"><b data-to="${chains}">0</b> chain${chains === 1 ? '' : 's'}</span>
    <span class="stat" style="--c:${REGIONS.helix.color}"><b data-to="${pct(counts.helix)}" data-suffix="%">0</b> helix</span>
    <span class="stat" style="--c:${REGIONS.sheet.color}"><b data-to="${pct(counts.sheet)}" data-suffix="%">0</b> sheet</span>`;
  el.summary.querySelectorAll('b[data-to]').forEach((b) => countUp(b, Number(b.dataset.to), b.dataset.suffix || ''));

  // Stacked bar: each slice grows to its share, and is clickable.
  el.summaryBar.innerHTML = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `<button type="button" data-region="${key}" aria-pressed="false" style="--c:${REGIONS[key].color};--grow:${n}" title="${REGIONS[key].label}: ${n}. Click to spotlight." aria-label="${REGIONS[key].label}: ${n}"></button>`)
    .join('');
  requestAnimationFrame(() => el.summaryBar.classList.add('grown'));

  const cmp = protein.hasExpertLabels ? compareWithExperts(protein.residues, angles) : null;
  el.experts.innerHTML = cmp
    ? `Our classification agrees with the scientists' labels for <b>${Math.round(cmp.percent)}%</b> of amino acids.
       <span class="muted">(They label whole stretches; we judge each amino acid on its own twists, so the ends of helices and some loops come out differently.)</span>`
    : '';

  const unknown = protein.residues.length - measured;
  el.legend.innerHTML =
    Object.entries(REGIONS)
      .map(([key, r]) => `<button type="button" class="legend-item" data-region="${key}" aria-pressed="false"><span class="swatch" style="background:${r.color}"></span>${r.label} <b>${counts[key]}</b></button>`)
      .join('') +
    (unknown ? `<span class="legend-item static"><span class="swatch" style="background:${UNKNOWN_COLOR}"></span>unknown <b>${unknown}</b></span>` : '');

  document.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => setFocusRegion(b.dataset.region)));
}

// ---------- Loading ----------
// `quiet` is for the protein behind the welcome screen: load it without
// changing the URL or popping up a "Loaded!" message.
async function load(rawId, { quiet = false } = {}) {
  const token = ++loadToken;
  const shown = String(rawId ?? '').trim().toUpperCase();
  currentId = shown;
  el.input.value = shown;
  el.button.disabled = true;
  stopWalk();
  el.status.hidden = true;
  el.loaderText.textContent = `Downloading ${shown || '…'} from the Protein Data Bank…`;
  el.loader.hidden = false;

  try {
    const result = await fetchPdb(shown);
    if (token !== loadToken) return; // a newer load started; drop this one

    protein = result;
    angles = computePhiPsi(protein.residues);
    regions = angles.map((a) => classify(a.phi, a.psi));
    selected = hovered = null;
    focusRegion = null;
    el.summaryBar.classList.remove('grown');

    viewer.load(protein.residues, colorsFor(colorMode), regions);
    setSpin(true);
    plot.setData(angles);
    plot.setFocus(null);
    renderSummary();
    renderCard();

    if (quiet) return;
    announceLoaded();
    if (angles.every((a) => a.phi === null && a.psi === null)) {
      setStatus(
        `Loaded ${protein.id}, but we couldn't measure any twists. This file may only list the central atom of each amino acid, so there's nothing to put on the plot.`,
        'warning'
      );
    } else {
      setStatus(`Loaded ${protein.id}. Click anything to explore, or press ▶ to walk the chain.`);
    }
  } catch (err) {
    if (token !== loadToken) return;
    currentId = protein?.id ?? null;
    if (protein) el.input.value = protein.id; // the page still shows the old protein
    setStatus(err.message, 'error');
  } finally {
    if (token === loadToken) {
      el.button.disabled = false;
      el.loader.hidden = true;
    }
  }
}

// Put the protein's ID in the URL (a shareable link) and the tab title.
function announceLoaded() {
  if (location.hash !== `#${protein.id}`) location.hash = protein.id;
  document.title = `${protein.id} · Protein Explorer`;
}

el.form.addEventListener('submit', (e) => {
  e.preventDefault();
  load(el.input.value);
});

for (const ex of EXAMPLES) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'chip';
  chip.innerHTML = `<b>${ex.id}</b> ${ex.name}`;
  chip.title = `${ex.name}: ${ex.about}`;
  chip.addEventListener('click', () => load(ex.id));
  el.examples.append(chip);
}

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1).toUpperCase();
  if (!id) {
    // Back button to the bare address: show the welcome screen again.
    if (!intro.isOpen()) showIntro();
    return;
  }
  if (intro.isOpen()) intro.hide();
  if (id !== currentId) load(id);
});

// ---------- Dock controls ----------
function setSpin(on) {
  viewer.setAutoRotate(on);
  el.spin.setAttribute('aria-pressed', String(on));
}
el.spin.addEventListener('click', () => setSpin(!viewer.isAutoRotating()));
$('reset-btn').addEventListener('click', () => viewer.resetView());
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setDrawMode(b.dataset.mode)));
document.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => setColorMode(b.dataset.color)));
$('prev-btn').addEventListener('click', () => step(-1));
$('next-btn').addEventListener('click', () => step(1));
el.play.addEventListener('click', () => (walkTimer ? stopWalk() : startWalk()));

function toggleKeys(show = el.keys.hidden) {
  el.keys.hidden = !show;
  el.keysBtn.setAttribute('aria-expanded', String(show));
}
el.keysBtn.addEventListener('click', () => toggleKeys());

// Fog in the 3D scene must match the page background (light or dark mode).
const syncTheme = () => {
  viewer.setBackground(cssVar('--fog') || '#ece8df');
  plot.redraw();
};
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', syncTheme);
syncTheme();

// ---------- Tour ----------
const tour = {
  box: $('tour'),
  title: $('tour-title'),
  body: $('tour-body'),
  count: $('tour-count'),
  bar: $('tour-bar'),
  back: $('tour-back'),
  next: $('tour-next'),
  step: 0,
};

function clearFocus() {
  document.querySelectorAll('.focus').forEach((n) => n.classList.remove('focus'));
}

function showTourStep(i) {
  tour.step = i;
  const step = TOUR[i];
  tour.title.textContent = step.title;
  tour.body.innerHTML = step.body;
  tour.count.textContent = `${i + 1} / ${TOUR.length}`;
  tour.bar.style.width = `${((i + 1) / TOUR.length) * 100}%`;
  tour.back.disabled = i === 0;
  tour.next.textContent = i === TOUR.length - 1 ? 'Start exploring' : 'Next';
  tour.box.hidden = false;
  // Don't sit on top of the panel being explained: the twist panel lives at
  // the bottom, so move the tour card to the top for that step.
  tour.box.dataset.pos = step.focus === 'twist' ? 'top' : 'bottom';
  clearFocus();
  if (step.focus) {
    panels.open(step.focus); // make sure the panel being explained is visible
    $(step.focus)?.classList.add('focus');
  }
}

function closeTour() {
  tour.box.hidden = true;
  clearFocus();
}

$('tour-btn').addEventListener('click', () => showTourStep(0));
$('tour-close').addEventListener('click', closeTour);
tour.back.addEventListener('click', () => showTourStep(Math.max(0, tour.step - 1)));
tour.next.addEventListener('click', () => (tour.step === TOUR.length - 1 ? closeTour() : showTourStep(tour.step + 1)));

// ---------- Keyboard shortcuts ----------
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest('input, textarea, select, [contenteditable]')) return; // typing an ID
  if (intro.isOpen()) {
    if (e.key === 'Escape') enterApp(null); // Esc skips the welcome screen
    return;
  }
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const actions = {
    Escape: () => {
      if (!tour.box.hidden) closeTour();
      else if (!el.keys.hidden) toggleKeys(false);
      else if (focusRegion) setFocusRegion(null);
      else select(null);
    },
    ArrowRight: () => step(1),
    ArrowLeft: () => step(-1),
    Enter: () => selected !== null && select(selected, { zoom: true }),
    ' ': () => setSpin(!viewer.isAutoRotating()),
    r: () => viewer.resetView(),
    m: () => setDrawMode(viewer.getMode() === 'cartoon' ? 'beads' : 'cartoon'),
    c: () => setColorMode(COLOR_MODES[(COLOR_MODES.indexOf(colorMode) + 1) % COLOR_MODES.length]),
    p: () => panels.toggle('plot'),
    d: () => panels.toggle('details'),
    t: () => panels.toggle('twist'),
    '?': () => toggleKeys(),
  };
  const action = actions[key];
  if (!action) return;
  // Space and Enter would otherwise also "click" a focused button.
  if (key === ' ' || key === 'Enter') {
    if (e.target.closest('button, a')) return;
    e.preventDefault();
  }
  action();
});

// ---------- Welcome screen ----------
const BACKDROP_ID = '1EMA'; // GFP: a striking barrel shape to spin behind the welcome text
const intro = createIntro({ examples: EXAMPLES, onEnter: enterApp });

function showIntro() {
  stopWalk();
  closeTour();
  select(null);
  setFocusRegion(null);
  history.replaceState(null, '', location.pathname + location.search); // drop the #ID
  document.title = 'Protein Explorer';
  setColorMode('rainbow');
  setSpin(true);
  viewer.resetView();
  intro.show();
  if (!protein) load(BACKDROP_ID, { quiet: true });
}

/**
 * Leave the welcome screen. id = a protein to load, or null to keep exploring
 * the one already spinning in the background: it simply becomes the app.
 */
function enterApp(id, { tour: startTour = false } = {}) {
  intro.hide();
  setColorMode('shape'); // rainbow fades into the "shape" colours
  const wanted = id ? String(id).trim().toUpperCase() : null;
  if (wanted && wanted !== protein?.id) load(wanted);
  else if (protein) {
    announceLoaded();
    setStatus(`Exploring ${protein.id}. Click anything, or press ▶ to walk the chain.`);
  } else load(currentId || '1UBQ'); // backdrop still downloading (or failed): load it properly
  if (startTour) setTimeout(() => showTourStep(0), 900);
}

$('home-link').addEventListener('click', (e) => {
  e.preventDefault();
  showIntro();
});

// ---------- Start ----------
renderCard();
// A shared link (#4HHB) goes straight to that protein; otherwise say hello first.
if (location.hash.length > 1) load(location.hash.slice(1));
else showIntro();
