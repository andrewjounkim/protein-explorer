// viewer3d.js — the 3D stage: the protein fills the screen.
//
// Two ways to draw it ("representations"):
//   cartoon → one smooth ribbon: spirals for helices, arrows for sheets (default)
//   beads   → one ball per amino acid at its CA atom, sticks between neighbours
// Both are built on load; switching just shows one and hides the other.
//
// Motion: the chain "grows" from start to end when it loads, the camera
// glides to whatever you pick, and the picked amino acid gets a pulsing
// marker plus a floating name label.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildCartoon } from './cartoon.js';

const BEAD_RADIUS = 0.75; // Å
const MAX_CA_CA = 4.2; // Å: farther apart than this = a gap, no stick
const SELECTED_COLOR = '#ffd400';
const HOVER_SCALE = 1.6;
const CLICK_SLOP = 5; // px: moving more than this is a drag, not a click

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;

export function createViewer(container, { onHover, onSelect } = {}) {
  // ---------- Renderer, scene, camera, lights ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // filmic, softer highlights
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Fog fades the far side of the protein into the background: an instant
  // sense of depth, so you can tell front from back without rotating.
  scene.fog = new THREE.Fog(0xffffff, 10, 100);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 5000);
  scene.add(camera);

  // Sky/ground light gives soft overall shading; a key light rides with the
  // camera so the side facing you is always lit; a rim light from behind
  // outlines the edges.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f6a, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(1.5, 2, 3);
  camera.add(key);
  const rim = new THREE.DirectionalLight(0xbfe6ff, 0.9);
  rim.position.set(-2, -1, -3);
  camera.add(rim);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.7;
  controls.addEventListener('start', () => {
    setAutoRotate(false);
    stopFly();
  });

  const world = new THREE.Group();
  scene.add(world);

  // ---------- Tiny animation system ("tweens") ----------
  // A tween runs `update(progress)` every frame for `ms` milliseconds.
  const tweens = new Set();
  function tween(ms, update, ease = easeInOut) {
    const t = { start: performance.now(), ms: reduceMotion() ? 1 : ms, update, ease };
    tweens.add(t);
    return t;
  }
  function runTweens(now) {
    for (const t of tweens) {
      const p = Math.min(1, (now - t.start) / t.ms);
      t.update(t.ease(p));
      if (p >= 1) tweens.delete(t);
    }
  }

  // ---------- State ----------
  let residues = [];
  let positions = []; // per residue: centred CA [x,y,z] or null
  let baseColors = [];
  let dimmed = null; // Set of residue indices to fade out, or null
  let selected = null;
  let hovered = null;
  let mode = 'cartoon';
  let radius = 10;
  let homeDistance = 30;

  let cartoon = null; // { mesh, vertexResidue, residueRanges }
  let beads = null; // { mesh, sticks, instToRes, resToInst }
  let flyTween = null;

  const tmpColor = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  const selectedColor = new THREE.Color(SELECTED_COLOR);
  const dimColor = new THREE.Color('#d8d4cc');

  // ---------- Selection marker + floating label ----------
  const marker = new THREE.Group();
  const markerCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 32, 20),
    new THREE.MeshStandardMaterial({ color: SELECTED_COLOR, emissive: '#ffb000', emissiveIntensity: 0.6, roughness: 0.3 })
  );
  const markerHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 32, 20),
    new THREE.MeshBasicMaterial({ color: SELECTED_COLOR, transparent: true, opacity: 0.25, depthWrite: false, fog: false })
  );
  const markerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.1, 2.35, 48),
    new THREE.MeshBasicMaterial({ color: SELECTED_COLOR, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false })
  );
  marker.add(markerCore, markerHalo, markerRing);
  marker.visible = false;
  world.add(marker);

  const label = document.createElement('div');
  label.className = 'sel-label';
  label.hidden = true;
  container.appendChild(label);

  // ---------- Colours ----------
  // What colour should residue i be right now?
  function displayColor(i, out) {
    if (i === selected) return out.copy(selectedColor);
    out.set(baseColors[i] || '#999999');
    if (dimmed && dimmed.has(i)) out.lerp(dimColor, 0.82);
    if (i === hovered) out.lerp(white, 0.45);
    return out;
  }

  function paint(i) {
    if (i === null || i === undefined || !residues[i]) return;
    displayColor(i, tmpColor);
    if (cartoon) {
      const attr = cartoon.mesh.geometry.getAttribute('color');
      for (const [start, end] of cartoon.residueRanges[i]) {
        for (let v = start; v < end; v++) attr.setXYZ(v, tmpColor.r, tmpColor.g, tmpColor.b);
      }
      attr.needsUpdate = true;
    }
    if (beads) {
      const inst = beads.resToInst[i];
      if (inst >= 0) {
        beads.mesh.setColorAt(inst, tmpColor);
        const s = i === hovered || i === selected ? HOVER_SCALE : 1;
        beads.mesh.setMatrixAt(inst, new THREE.Matrix4().compose(
          new THREE.Vector3(...positions[i]), new THREE.Quaternion(), new THREE.Vector3(s, s, s)
        ));
        beads.mesh.instanceColor.needsUpdate = true;
        beads.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
  const paintAll = () => residues.forEach((_, i) => paint(i));

  // ---------- Building the two representations ----------
  function disposeAll() {
    world.traverse((obj) => {
      if (obj === marker || marker.children.includes(obj)) return;
      obj.geometry?.dispose();
      obj.material?.dispose?.();
    });
    for (const obj of [cartoon?.mesh, beads?.mesh, beads?.sticks]) if (obj) world.remove(obj);
    cartoon = beads = null;
  }

  const material = () =>
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0,
      clearcoat: 0.55, // a glossy top coat, like a candy shell
      clearcoatRoughness: 0.35,
    });

  function buildCartoonRep(regions) {
    const { geometry, vertexResidue, residueRanges } = buildCartoon(positions, residues, regions);
    const mesh = new THREE.Mesh(geometry, material());
    world.add(mesh);
    cartoon = { mesh, vertexResidue, residueRanges };
  }

  function buildBeadsRep() {
    const instToRes = [];
    const resToInst = residues.map(() => -1);
    residues.forEach((r, i) => {
      if (positions[i]) {
        resToInst[i] = instToRes.length;
        instToRes.push(i);
      }
    });
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(BEAD_RADIUS, 20, 14), material(), instToRes.length);
    mesh.material.vertexColors = false;
    const linePos = [];
    for (let k = 1; k < instToRes.length; k++) {
      const a = instToRes[k - 1];
      const b = instToRes[k];
      const pa = positions[a];
      const pb = positions[b];
      if (residues[a].chain !== residues[b].chain) continue;
      if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) >= MAX_CA_CA) continue;
      linePos.push(...pa, ...pb);
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
    const sticks = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ color: '#8a8f96', transparent: true, opacity: 0.6 })
    );
    world.add(mesh, sticks);
    beads = { mesh, sticks, instToRes, resToInst };
  }

  function applyMode() {
    if (cartoon) cartoon.mesh.visible = mode === 'cartoon';
    if (beads) {
      beads.mesh.visible = mode === 'beads';
      beads.sticks.visible = mode === 'beads';
    }
  }

  // ---------- Loading a protein ----------
  /**
   * @param newResidues parsed residues
   * @param colors      one CSS colour per residue
   * @param regions     one region key (or null) per residue, for the ribbon shape
   */
  function load(newResidues, colors, regions) {
    disposeAll();
    tweens.clear();
    residues = newResidues;
    baseColors = colors.slice();
    selected = hovered = null;
    dimmed = null;
    marker.visible = false;
    label.hidden = true;

    // Centre the protein at its centroid (average CA position), so it
    // spins around its middle.
    const withCA = residues.filter((r) => r.atoms.CA);
    if (withCA.length === 0) return;
    const c = [0, 0, 0];
    for (const r of withCA) for (let k = 0; k < 3; k++) c[k] += r.atoms.CA[k] / withCA.length;
    positions = residues.map((r) => (r.atoms.CA ? r.atoms.CA.map((v, k) => v - c[k]) : null));
    radius = Math.max(4, ...positions.filter(Boolean).map((p) => Math.hypot(...p)));

    buildCartoonRep(regions);
    buildBeadsRep();
    paintAll();
    applyMode();

    // Frame the camera, and set fog so the far side gently fades.
    const fov = (camera.fov * Math.PI) / 180;
    // ×1.3 leaves room for the floating panels on either side.
    homeDistance = ((radius + 3) / Math.sin(fov / 2)) * 1.3;
    camera.near = homeDistance / 200;
    camera.far = homeDistance * 10;
    camera.updateProjectionMatrix();
    scene.fog.near = homeDistance - radius * 0.3;
    scene.fog.far = homeDistance + radius * 2.2;
    controls.target.set(0, 0, 0);
    controls.minDistance = 4;
    controls.maxDistance = homeDistance * 4;

    // Intro: the camera swoops in while the chain grows from its first
    // amino acid to its last, so you see the order it's built in.
    const startDir = new THREE.Vector3(0.35, 0.25, 1).normalize();
    const endDir = new THREE.Vector3(0, 0, 1);
    tween(1400, (p) => {
      const dir = startDir.clone().lerp(endDir, p).normalize();
      camera.position.copy(dir.multiplyScalar(homeDistance * (1.7 - 0.7 * p)));
      controls.update();
    }, easeOut);

    const cartoonIndexCount = cartoon.mesh.geometry.getIndex().count;
    const beadCount = beads.instToRes.length;
    const stickCount = beads.sticks.geometry.getAttribute('position').count;
    const growMs = Math.min(2600, 900 + residues.length * 2.5);
    tween(growMs, (p) => {
      cartoon.mesh.geometry.setDrawRange(0, Math.floor((cartoonIndexCount * p) / 3) * 3);
      beads.mesh.count = Math.ceil(beadCount * p);
      beads.sticks.geometry.setDrawRange(0, Math.floor((stickCount * p) / 2) * 2);
    }, (t) => t);
  }

  /** New base colours (e.g. a different colour scheme), animated as a cross-fade. */
  function setColors(colors) {
    const from = baseColors.map((c) => new THREE.Color(c || '#999999'));
    const to = colors.map((c) => new THREE.Color(c || '#999999'));
    tween(450, (p) => {
      baseColors = from.map((c, i) => '#' + c.clone().lerp(to[i], p).getHexString());
      paintAll();
    });
    baseColors = colors.slice();
  }

  function setDim(set) {
    dimmed = set && set.size ? set : null;
    paintAll();
  }

  // ---------- Camera moves ----------
  function stopFly() {
    if (flyTween) tweens.delete(flyTween);
    flyTween = null;
  }

  /** Glide the camera so `point` becomes the centre of rotation. */
  function flyTo(point, distance = null, ms = 700) {
    stopFly();
    const fromTarget = controls.target.clone();
    const fromPos = camera.position.clone();
    const offset = fromPos.clone().sub(fromTarget);
    if (distance) offset.setLength(distance);
    const toTarget = point.clone();
    const toPos = toTarget.clone().add(offset);
    flyTween = tween(ms, (p) => {
      controls.target.lerpVectors(fromTarget, toTarget, p);
      camera.position.lerpVectors(fromPos, toPos, p);
    });
  }

  function resetView() {
    flyTo(new THREE.Vector3(0, 0, 0), homeDistance, 900);
  }

  // ---------- Selection & hover ----------
  /** Select residue `index` (null clears). `text` is the floating label. */
  function select(index, { fly = true, text = '' } = {}) {
    const prev = selected;
    selected = index ?? null;
    paint(prev);
    paint(selected);

    const p = selected !== null ? positions[selected] : null;
    marker.visible = Boolean(p);
    label.hidden = !p;
    if (!p) return;
    marker.position.set(...p);
    label.textContent = text;
    // A little "pop" when the marker appears.
    tween(350, (t) => marker.scale.setScalar(0.3 + 0.7 * t), (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);
    if (fly) flyTo(new THREE.Vector3(...p), null, 650);
  }

  /** Select and zoom right in (double-click). */
  function focus(index, text) {
    select(index, { fly: false, text });
    const p = positions[index];
    if (p) flyTo(new THREE.Vector3(...p), Math.max(14, radius * 0.5), 900);
  }

  function setHover(index) {
    const prev = hovered;
    hovered = index ?? null;
    if (prev === hovered) return;
    paint(prev);
    paint(hovered);
    renderer.domElement.style.cursor = hovered !== null ? 'pointer' : '';
  }

  function setAutoRotate(on) {
    controls.autoRotate = Boolean(on);
  }

  function setMode(newMode) {
    mode = newMode === 'beads' ? 'beads' : 'cartoon';
    applyMode();
  }

  // ---------- Picking: what's under the mouse? ----------
  // A raycaster shoots an invisible ray from the camera through the mouse
  // and reports the first thing it hits.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pick(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    // Mouse position in "normalised device coordinates": −1 to 1 across the canvas.
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (mode === 'cartoon' && cartoon) {
      const hit = raycaster.intersectObject(cartoon.mesh, false)[0];
      // Each triangle corner knows which amino acid it belongs to.
      return hit ? cartoon.vertexResidue[hit.face.a] : null;
    }
    if (beads) {
      const hit = raycaster.intersectObject(beads.mesh, false)[0];
      return hit?.instanceId !== undefined ? beads.instToRes[hit.instanceId] : null;
    }
    return null;
  }

  const canvas = renderer.domElement;
  let pendingMove = null; // picking is done once per frame, not per mouse event
  let down = null;
  canvas.addEventListener('pointermove', (e) => {
    pendingMove = e;
  });
  canvas.addEventListener('pointerleave', (e) => {
    pendingMove = null;
    onHover?.(null, e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    // Rotating also ends in pointerup; only a tiny movement counts as a click.
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved < CLICK_SLOP) onSelect?.(pick(e.clientX, e.clientY), { source: '3d' });
  });
  canvas.addEventListener('dblclick', (e) => {
    const i = pick(e.clientX, e.clientY);
    if (i !== null) onSelect?.(i, { source: '3d', zoom: true });
  });

  // ---------- Resize + render loop ----------
  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const projected = new THREE.Vector3();
  renderer.setAnimationLoop((now) => {
    runTweens(now);
    controls.update();

    if (pendingMove && !down) {
      onHover?.(pick(pendingMove.clientX, pendingMove.clientY), pendingMove);
      pendingMove = null;
    }

    if (marker.visible) {
      // Pulse the halo and keep the ring facing the camera.
      const pulse = reduceMotion() ? 0 : Math.sin(now / 260);
      markerHalo.scale.setScalar(1 + 0.18 * pulse);
      markerHalo.material.opacity = 0.22 + 0.1 * pulse;
      markerRing.quaternion.copy(camera.quaternion);
      markerRing.scale.setScalar(1 + 0.08 * Math.sin(now / 400));

      // Pin the HTML label just above the marker on screen.
      marker.getWorldPosition(projected).project(camera);
      const behind = projected.z > 1;
      label.hidden = behind;
      if (!behind) {
        const x = ((projected.x + 1) / 2) * container.clientWidth;
        const y = ((1 - projected.y) / 2) * container.clientHeight;
        label.style.transform = `translate(${x}px, ${y}px) translate(-50%, calc(-100% - 22px))`;
      }
    }
    renderer.render(scene, camera);
  });

  /** Fog must match the background colour (light vs dark mode). */
  function setBackground(color) {
    scene.fog.color.set(color);
    dimColor.set(color);
    paintAll();
  }

  return {
    load,
    setColors,
    setDim,
    select,
    focus,
    setHover,
    setAutoRotate,
    isAutoRotating: () => controls.autoRotate,
    setMode,
    getMode: () => mode,
    resetView,
    setBackground,
  };
}
