// ramachandran.js — the Ramachandran plot: a map of twist settings.
//
// Each amino acid becomes one dot: across = φ (twist before it),
// up = ψ (twist after it). Dots cluster in a few islands because most
// combinations would make atoms crash into each other.
//
// Interactive extras: a crosshair that reads out φ/ψ and names the region
// under your cursor (so you can explore the map itself), dots that pop in
// when a protein loads, and "focus" to fade everything except one region.

import { REGIONS, classify } from './regions.js';

const PAD = { left: 46, right: 12, top: 12, bottom: 40 };
const HIT_RADIUS = 9; // px
const SELECTED_COLOR = '#ffd400';
const UNKNOWN = '#999999';
const INTRO_MS = 900;

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// "Back" easing: overshoots slightly, so dots pop into place.
const easeOutBack = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

export function createRamaPlot(canvas, { onHover, onSelect } = {}) {
  const ctx = canvas.getContext('2d');
  let angles = [];
  let points = []; // [{ i, x, y, color, region, order }] for drawing + hit-testing
  let selected = null;
  let hovered = null;
  let lastHover = null; // what the tooltip shows; a click selects exactly this
  let focusRegion = null;
  let mouse = null; // cursor position inside the canvas, for the crosshair
  let introStart = 0;
  let width = 0;
  let height = 0;
  let frame = 0;

  const cssVar = (name, fallback) => getComputedStyle(canvas).getPropertyValue(name).trim() || fallback;
  const plotW = () => width - PAD.left - PAD.right;
  const plotH = () => height - PAD.top - PAD.bottom;
  // ψ goes UP, canvas y goes DOWN, hence (180 − ψ).
  const xOf = (phi) => PAD.left + ((phi + 180) / 360) * plotW();
  const yOf = (psi) => PAD.top + ((180 - psi) / 360) * plotH();
  const phiOf = (x) => ((x - PAD.left) / plotW()) * 360 - 180;
  const psiOf = (y) => 180 - ((y - PAD.top) / plotH()) * 360;
  const inPlot = (m) => m && m.x >= PAD.left && m.x <= PAD.left + plotW() && m.y >= PAD.top && m.y <= PAD.top + plotH();

  // Redraw at most once per animation frame, however many events arrive.
  function requestRedraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function resize() {
    // Draw at up to 2× pixels on retina screens, then scale so our maths
    // still works in normal CSS pixels.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildPoints();
    requestRedraw();
  }

  function buildPoints() {
    points = [];
    for (const a of angles) {
      if (a.phi === null || a.psi === null) continue; // unknown twist → no dot
      const region = classify(a.phi, a.psi);
      points.push({
        i: a.index,
        x: xOf(a.phi),
        y: yOf(a.psi),
        color: REGIONS[region]?.color ?? UNKNOWN,
        region,
        order: points.length,
      });
    }
  }

  function draw(now = performance.now()) {
    frame = 0;
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const ink = cssVar('--ink', '#222');
    const muted = cssVar('--muted', '#777');
    const grid = cssVar('--grid', '#ddd');
    const panel = cssVar('--panel', '#fff');

    // 1. Region boxes (the SAME boxes classify() uses). The focused region
    //    is drawn stronger; the region under the cursor gets a soft glow.
    const cursorRegion = inPlot(mouse) ? classify(phiOf(mouse.x), psiOf(mouse.y)) : null;
    for (const [key, region] of Object.entries(REGIONS)) {
      const strong = key === focusRegion || key === cursorRegion;
      ctx.fillStyle = region.color + (strong ? '40' : '22');
      for (const box of region.boxes) {
        const x0 = xOf(box.phi[0]);
        const y0 = yOf(box.psi[1]);
        ctx.fillRect(x0, y0, xOf(box.phi[1]) - x0, yOf(box.psi[0]) - y0);
      }
    }

    // 2. Grid and tick labels every 60°.
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = muted;
    ctx.font = '11px system-ui, sans-serif';
    for (let a = -180; a <= 180; a += 60) {
      const x = xOf(a);
      const y = yOf(a);
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + plotH());
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + plotW(), y);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${a}°`, x, PAD.top + plotH() + 4);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${a}°`, PAD.left - 5, y);
    }
    ctx.strokeStyle = muted;
    ctx.strokeRect(PAD.left, PAD.top, plotW(), plotH());

    // 3. Axis titles.
    ctx.fillStyle = ink;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('φ (phi) — twist before the amino acid', PAD.left + plotW() / 2, height - 4);
    ctx.save();
    ctx.translate(12, PAD.top + plotH() / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText('ψ (psi) — twist after', 0, 0);
    ctx.restore();

    // 4. Dots, popping in one after another when a protein first loads.
    const elapsed = reduceMotion() ? Infinity : now - introStart;
    let animating = false;
    for (const p of points) {
      const delay = (p.order / Math.max(1, points.length)) * INTRO_MS * 0.6;
      const t = Math.min(1, Math.max(0, (elapsed - delay) / 300));
      if (t < 1) animating = true;
      if (t <= 0) continue;
      const faded = focusRegion && p.region !== focusRegion;
      ctx.globalAlpha = faded ? 0.12 : 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3 * easeOutBack(t), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Crosshair: dashed lines to both axes with live φ/ψ read-outs.
    //    It snaps to the hovered dot, otherwise follows the cursor.
    const snap = points.find((p) => p.i === hovered);
    const cross = snap ? { x: snap.x, y: snap.y } : inPlot(mouse) ? mouse : null;
    if (cross) {
      ctx.save();
      ctx.strokeStyle = muted;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.left, cross.y);
      ctx.lineTo(cross.x, cross.y);
      ctx.moveTo(cross.x, PAD.top + plotH());
      ctx.lineTo(cross.x, cross.y);
      ctx.stroke();
      ctx.restore();
      const phi = snap ? angles[snap.i].phi : phiOf(cross.x);
      const psi = snap ? angles[snap.i].psi : psiOf(cross.y);
      pill(`φ ${Math.round(phi)}°`, cross.x, PAD.top + plotH() - 11, ink, panel);
      pill(`ψ ${Math.round(psi)}°`, PAD.left + 28, cross.y, ink, panel);
      if (!snap && cursorRegion) {
        // Name the island under the cursor: you can explore the map itself.
        const r = REGIONS[cursorRegion];
        pill(`${r.label} zone`, Math.min(cross.x + 50, width - 60), Math.max(cross.y - 16, PAD.top + 10), r.color, panel);
      }
    }

    // 6. Hovered and selected dots last, so they sit on top of the crowd.
    const special = (index, r, fill, glow) => {
      const p = points.find((pt) => pt.i === index);
      if (!p) return;
      if (glow) {
        ctx.fillStyle = SELECTED_COLOR + '55';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = fill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    if (hovered !== selected) {
      const p = points.find((pt) => pt.i === hovered);
      if (p) special(hovered, 5.5, p.color, false);
    }
    special(selected, 7, SELECTED_COLOR, true);

    if (animating) requestRedraw();
  }

  // A small rounded label with a coloured outline.
  function pill(text, cx, cy, color, bg) {
    ctx.font = '600 11px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 12;
    const x = Math.max(PAD.left, Math.min(cx - w / 2, width - PAD.right - w));
    ctx.fillStyle = bg;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, cy - 9, w, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, cy + 0.5);
  }

  function hitTest(mx, my) {
    let best = null;
    let bestD = HIT_RADIUS;
    for (const p of points) {
      if (focusRegion && p.region !== focusRegion) continue; // faded dots aren't clickable
      const d = Math.hypot(p.x - mx, p.y - my);
      if (d <= bestD) {
        bestD = d;
        best = p.i;
      }
    }
    return best;
  }

  const local = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  canvas.addEventListener('pointermove', (e) => {
    mouse = local(e);
    lastHover = hitTest(mouse.x, mouse.y);
    onHover?.(lastHover, e);
    requestRedraw();
  });
  canvas.addEventListener('pointerleave', (e) => {
    mouse = null;
    lastHover = null;
    onHover?.(null, e);
    requestRedraw();
  });
  // Select exactly what the tooltip shows, so overlapping dots never disagree.
  canvas.addEventListener('click', (e) => {
    const m = local(e);
    onSelect?.(lastHover ?? hitTest(m.x, m.y), { source: 'plot' });
  });

  new ResizeObserver(resize).observe(canvas);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', requestRedraw);

  return {
    setData(newAngles) {
      angles = newAngles;
      selected = hovered = lastHover = null;
      introStart = performance.now();
      buildPoints();
      requestRedraw();
    },
    select(i) {
      selected = i ?? null;
      requestRedraw();
    },
    setHover(i) {
      if ((i ?? null) === hovered) return;
      hovered = i ?? null;
      requestRedraw();
    },
    setFocus(region) {
      focusRegion = region || null;
      requestRedraw();
    },
    redraw: requestRedraw,
  };
}
