// twistDemo.js — "What's a twist angle?" A 4-atom playground.
//
// Four atoms in a chain: A–B–C–D. The slider spins D around the B–C bond,
// like turning a doorknob. The number shown is NOT the slider value: it's
// measured from the atoms' 3D positions by our real dihedral() function,
// the same one that measures every protein. If the math were wrong, the
// number and the slider would disagree.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { dihedral } from './geometry.js';

const ARM = [0.5, 1.2]; // how far A and D stick out from the middle bond

/** Positions of the 4 atoms when D is spun to `deg` degrees. Pure math, tested. */
export function twistPositions(deg) {
  const t = (deg * Math.PI) / 180;
  const B = [-0.75, 0, 0];
  const C = [0.75, 0, 0];
  const A = [B[0] - ARM[0], ARM[1], 0]; // fixed, pointing "up"
  // D starts pointing up too (same side as A = 0°) and circles around the x-axis.
  const D = [C[0] + ARM[0], ARM[1] * Math.cos(t), ARM[1] * Math.sin(t)];
  return [A, B, C, D];
}

/** Build the playground inside `root` (which already contains the markup). */
export function createTwistDemo(root) {
  const stage = root.querySelector('.twist-stage');
  const slider = root.querySelector('input[type=range]');
  const readout = root.querySelector('.twist-value');
  const sliderOut = root.querySelector('.twist-slider-value');
  const badge = root.querySelector('.twist-badge');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(2.2, 1.6, 6);
  scene.add(camera);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const light = new THREE.DirectionalLight(0xffffff, 1.5);
  light.position.set(1, 1, 2);
  camera.add(light);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.4, 0);
  controls.enableZoom = false; // keep the page scrollable
  controls.update();

  const ball = (color, r = 0.28) =>
    new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
  const atoms = [ball('#8a9199'), ball('#1d6f5f'), ball('#1d6f5f'), ball('#e4572e')];
  atoms.forEach((m) => scene.add(m));

  // Bonds are thin cylinders stretched between two atoms.
  const bondMat = new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.6 });
  const bonds = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 12), bondMat);
    scene.add(m);
    return m;
  });
  const up = new THREE.Vector3(0, 1, 0);
  function placeBond(mesh, a, b) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    mesh.position.copy(va).add(vb).multiplyScalar(0.5);
    mesh.scale.set(1, dir.length(), 1);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
  }

  // A faint ring shows the circle D travels on.
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(ARM[1], 0.015, 8, 96),
    new THREE.MeshBasicMaterial({ color: '#e4572e', transparent: true, opacity: 0.35 })
  );
  ring.rotation.y = Math.PI / 2;
  ring.position.x = 0.75 + ARM[0];
  scene.add(ring);

  function render() {
    renderer.render(scene, camera);
  }

  function update() {
    const deg = Number(slider.value);
    const pts = twistPositions(deg);
    pts.forEach((p, i) => atoms[i].position.set(...p));
    placeBond(bonds[0], pts[0], pts[1]);
    placeBond(bonds[1], pts[1], pts[2]);
    placeBond(bonds[2], pts[2], pts[3]);

    // The honest part: measure the angle from the actual 3D positions.
    const measured = dihedral(...pts);
    sliderOut.textContent = `${deg}°`;
    readout.textContent = measured === null ? '—' : `${measured.toFixed(1)}°`;

    const abs = Math.abs(measured ?? 0);
    if (abs < 15) {
      badge.textContent = 'cis (0°): the two ends point the same way';
      badge.dataset.kind = 'cis';
    } else if (abs > 165) {
      badge.textContent = 'trans (180°): the two ends point opposite ways';
      badge.dataset.kind = 'trans';
    } else {
      badge.textContent = measured < 0 ? 'twisted one way (negative)' : 'twisted the other way (positive)';
      badge.dataset.kind = '';
    }
    render();
  }

  function resize() {
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }

  slider.addEventListener('input', update);
  controls.addEventListener('change', render); // only re-draw when something moves
  new ResizeObserver(resize).observe(stage);
  resize();
  update();

  return { setAngle(deg) { slider.value = deg; update(); } };
}
