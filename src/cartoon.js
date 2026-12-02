// cartoon.js — build the smooth "cartoon" ribbon that scientists draw proteins as.
//
// Instead of a ball per amino acid, we draw ONE smooth tube that follows the
// chain, and change its cross-section depending on the local shape:
//   helix → a wide, flat ribbon that spirals (like a curled ribbon on a gift)
//   sheet → a wide, flat strip that ends in an ARROW (pointing along the chain)
//   loop  → a thin round tube
// The shape at each spot comes from our φ/ψ classification, so the ribbon
// and the colours tell the same story.
//
// How it works, in four steps:
//   1. Split the chain into unbroken pieces ("segments"): gaps stay gaps.
//   2. Run a smooth curve (Catmull-Rom spline) through the CA atoms.
//   3. Walk along the curve in small steps; at each step place a ring of
//      points (the cross-section), oriented using the local "frame".
//   4. Stitch neighbouring rings together with triangles.

import * as THREE from 'three';

const MAX_CA_CA = 4.2; // Å: neighbours farther apart than this = a gap

// Cross-section size per shape (Å). `round` = 1 is an ellipse; smaller
// values make the corners boxier (a flatter, crisper ribbon).
export const SHAPES = {
  loop: { width: 0.5, thick: 0.5, round: 1 },
  helix: { width: 2.1, thick: 0.42, round: 0.35 },
  sheet: { width: 1.8, thick: 0.42, round: 0.25 },
};
const ARROW_WIDTH = 2.9; // the arrowhead starts wider than the strip

/**
 * Turn per-residue regions into ribbon shapes, ignoring tiny runs:
 * a single helix-like amino acid in a loop isn't a helix, so we need at
 * least 4 in a row for a helix and 3 in a row for a sheet.
 */
export function smoothShapes(regions) {
  const shapes = regions.map((r) => (r === 'helix' ? 'helix' : r === 'sheet' ? 'sheet' : 'loop'));
  const minRun = { helix: 4, sheet: 3 };
  let i = 0;
  while (i < shapes.length) {
    let j = i;
    while (j < shapes.length && shapes[j] === shapes[i]) j++;
    const need = minRun[shapes[i]];
    if (need && j - i < need) for (let k = i; k < j; k++) shapes[k] = 'loop';
    i = j;
  }
  return shapes;
}

/** Split residues into unbroken pieces: same chain, CA present, CA–CA < 4.2 Å. */
export function findSegments(residues) {
  const segments = [];
  let current = [];
  residues.forEach((r, i) => {
    const prev = residues[i - 1];
    const connected =
      current.length > 0 &&
      r.atoms.CA &&
      prev?.atoms.CA &&
      prev.chain === r.chain &&
      Math.hypot(...r.atoms.CA.map((v, k) => v - prev.atoms.CA[k])) < MAX_CA_CA;
    if (!connected && current.length) {
      segments.push(current);
      current = [];
    }
    if (r.atoms.CA) current.push(i);
  });
  if (current.length) segments.push(current);
  return segments;
}

const smoothstep = (x) => x * x * (3 - 2 * x);
const lerp = (a, b, t) => a + (b - a) * t;
const signedPow = (v, p) => Math.sign(v) * Math.abs(v) ** p;

/**
 * Which way should the flat side of the ribbon face at each residue?
 * We use the direction the chain BENDS at that amino acid: in a helix it
 * points outward from the spiral's axis, in a sheet it points up/down out
 * of the sheet (sheets zig-zag, or "pleat"). That's exactly the side a
 * ribbon should face.
 */
function residueNormals(P, shapes) {
  const n = P.length;
  const normals = new Array(n).fill(null);
  for (let i = 1; i < n - 1; i++) {
    const a = P[i].clone().sub(P[i - 1]);
    const b = P[i + 1].clone().sub(P[i]);
    const bend = a.sub(b);
    if (bend.lengthSq() > 1e-6) normals[i] = bend.normalize();
  }
  // Fill the ends and any straight spots from a neighbour.
  for (let i = 0; i < n; i++) if (!normals[i]) normals[i] = normals[i - 1]?.clone() ?? null;
  for (let i = n - 1; i >= 0; i--) if (!normals[i]) normals[i] = normals[i + 1]?.clone() ?? null;
  if (!normals[0]) {
    // A perfectly straight piece: any direction perpendicular to it works.
    const dir = P[n - 1].clone().sub(P[0]).normalize();
    const any = Math.abs(dir.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const perp = any.cross(dir).normalize();
    for (let i = 0; i < n; i++) normals[i] = perp.clone();
  }
  // Sheets zig-zag, so the bend flips sign every residue. Flip it back so
  // the ribbon doesn't corkscrew. (Not in helices: there the direction
  // genuinely rotates ~100° per residue as it goes round the spiral.)
  for (let i = 1; i < n; i++) {
    if (shapes[i] === 'helix' && shapes[i - 1] === 'helix') continue;
    if (normals[i].dot(normals[i - 1]) < 0) normals[i].negate();
  }
  return normals;
}

/**
 * Build the ribbon.
 * @param positions per residue: [x,y,z] of CA (already centred) or null
 * @param residues  parsed residues (for chain + CA presence)
 * @param regions   per residue: 'helix' | 'sheet' | 'leftHelix' | 'other' | null
 * @returns {{ geometry, vertexResidue, residueRanges }}
 *   vertexResidue[v] = which residue vertex v belongs to (for picking)
 *   residueRanges[i] = list of [start, end) vertex ranges (for recolouring)
 */
export function buildCartoon(positions, residues, regions) {
  const big = residues.length > 3000;
  const STEPS = big ? 4 : residues.length > 1200 ? 6 : 8; // samples per residue
  const RING = big ? 8 : 12; // points around each cross-section

  const pos = [];
  const index = [];
  const vertexResidue = [];
  const residueRanges = residues.map(() => []);

  const addRange = (res, start, end) => {
    const list = residueRanges[res];
    const last = list[list.length - 1];
    if (last && last[1] === start) last[1] = end;
    else list.push([start, end]);
  };

  for (const seg of findSegments(residues)) {
    const n = seg.length;
    if (n < 2) continue; // a lone amino acid has no direction to draw
    const P = seg.map((i) => new THREE.Vector3(...positions[i]));
    const curve = new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.5);
    const shapes = smoothShapes(seg.map((i) => regions[i]));
    const normals = residueNormals(P, shapes);

    // Sheets end in an arrow over their last residue.
    const arrowEnds = new Set();
    for (let a = 0; a < n; a++) {
      if (shapes[a] === 'sheet' && shapes[a + 1] !== 'sheet' && a >= 1) arrowEnds.add(a);
    }
    // Past an arrow tip the ribbon continues as a loop.
    const shapeAt = (r) => (arrowEnds.has(r) ? 'loop' : shapes[r]);

    // Positions along the chain, in residue units (0 = first CA, n−1 = last).
    // An arrowhead is a sudden widening, so we add a second ring at the
    // same spot: one at strip width, one at arrowhead width.
    const samples = [];
    for (let k = 0; k <= (n - 1) * STEPS; k++) {
      const s = k / STEPS;
      samples.push({ s, arrowStart: false });
      if (Number.isInteger(s) && arrowEnds.has(s + 1)) samples.push({ s, arrowStart: true });
    }

    const segStart = pos.length / 3;
    let prevNormal = null;

    samples.forEach(({ s, arrowStart }, sampleIdx) => {
      const t = s / (n - 1);
      const centre = curve.getPoint(t);
      const tangent = curve.getTangent(t).normalize();

      // Blend the ribbon direction between the two nearest residues,
      // then make it exactly perpendicular to the curve.
      const r0 = Math.min(Math.floor(s), n - 2);
      const f = s - r0;
      const normal = normals[r0].clone().lerp(normals[r0 + 1], f);
      normal.sub(tangent.clone().multiplyScalar(normal.dot(tangent)));
      if (normal.lengthSq() < 1e-8) normal.copy(prevNormal ?? normals[r0]);
      normal.normalize();
      if (prevNormal && normal.dot(prevNormal) < 0 && shapes[r0] !== 'helix') normal.negate();
      prevNormal = normal;
      const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();

      // Cross-section size: arrowheads taper, everything else blends smoothly.
      let width, thick, round;
      const arrowEnd = [...arrowEnds].find((a) => s >= a - 1 && s <= a);
      if (arrowEnd !== undefined && (s > arrowEnd - 1 || arrowStart)) {
        const g = s - (arrowEnd - 1);
        width = lerp(ARROW_WIDTH, SHAPES.loop.width, g);
        thick = lerp(SHAPES.sheet.thick, SHAPES.loop.thick, g);
        round = lerp(SHAPES.sheet.round, SHAPES.loop.round, g);
      } else {
        const a = SHAPES[shapeAt(r0)];
        const b = SHAPES[shapeAt(Math.min(r0 + 1, n - 1))];
        const e = smoothstep(f);
        width = lerp(a.width, b.width, e);
        thick = lerp(a.thick, b.thick, e);
        round = lerp(a.round, b.round, e);
      }

      // The ring of points around this spot.
      const res = seg[Math.min(Math.round(s), n - 1)];
      const ringStart = pos.length / 3;
      for (let j = 0; j < RING; j++) {
        const theta = (2 * Math.PI * j) / RING;
        const x = (width / 2) * signedPow(Math.cos(theta), round);
        const y = (thick / 2) * signedPow(Math.sin(theta), round);
        pos.push(
          centre.x + binormal.x * x + normal.x * y,
          centre.y + binormal.y * x + normal.y * y,
          centre.z + binormal.z * x + normal.z * y
        );
        vertexResidue.push(res);
      }
      addRange(res, ringStart, ringStart + RING);

      // Stitch this ring to the previous one with two triangles per square.
      if (sampleIdx > 0) {
        const prev = ringStart - RING;
        for (let j = 0; j < RING; j++) {
          const j2 = (j + 1) % RING;
          index.push(prev + j, prev + j2, ringStart + j, ringStart + j, prev + j2, ringStart + j2);
        }
      }
    });

    // Close both ends with a cap so the tube isn't hollow.
    const segEnd = pos.length / 3;
    for (const [ringStart, res, flip] of [
      [segStart, seg[0], true],
      [segEnd - RING, seg[n - 1], false],
    ]) {
      const c = [0, 0, 0];
      for (let j = 0; j < RING; j++) for (let k = 0; k < 3; k++) c[k] += pos[(ringStart + j) * 3 + k] / RING;
      const centreIdx = pos.length / 3;
      pos.push(...c);
      vertexResidue.push(res);
      addRange(res, centreIdx, centreIdx + 1);
      for (let j = 0; j < RING; j++) {
        const a = ringStart + j;
        const b = ringStart + ((j + 1) % RING);
        if (flip) index.push(centreIdx, b, a);
        else index.push(centreIdx, a, b);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals(); // smooth shading
  geometry.computeBoundingSphere();

  return { geometry, vertexResidue: Int32Array.from(vertexResidue), residueRanges };
}
