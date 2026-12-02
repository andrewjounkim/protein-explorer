import { describe, it, expect } from 'vitest';
import { smoothShapes, findSegments, buildCartoon } from '../src/cartoon.js';
import { computePhiPsi } from '../src/geometry.js';
import { classify } from '../src/regions.js';
import { buildBackbone } from './helpers/buildBackbone.js';

const regionsOf = (residues) => computePhiPsi(residues).map((a) => classify(a.phi, a.psi));
const caPositions = (residues) => residues.map((r) => r.atoms.CA ?? null);

describe('smoothShapes()', () => {
  it('needs 4 in a row for a helix and 3 for a sheet', () => {
    const H = 'helix';
    const S = 'sheet';
    expect(smoothShapes([H, H, H, 'other', S, S, 'other', H, H, H, H])).toEqual([
      'loop', 'loop', 'loop', 'loop', 'loop', 'loop', 'loop', 'helix', 'helix', 'helix', 'helix',
    ]);
    expect(smoothShapes([S, S, S, null])).toEqual(['sheet', 'sheet', 'sheet', 'loop']);
  });
});

describe('findSegments()', () => {
  it('splits at chain changes and big gaps', () => {
    const residues = buildBackbone(10, -57, -47);
    residues.slice(5).forEach((r) => (r.chain = 'B'));
    expect(findSegments(residues).map((s) => s.length)).toEqual([5, 5]);
  });

  it('splits where a CA atom is missing', () => {
    const residues = buildBackbone(6, -120, 130);
    delete residues[2].atoms.CA;
    expect(findSegments(residues)).toEqual([[0, 1], [3, 4, 5]]);
  });
});

describe('buildCartoon()', () => {
  for (const [name, phi, psi] of [['helix', -57, -47], ['strand', -120, 130], ['loop', 90, -90]]) {
    it(`builds a clean ribbon for an ideal ${name}`, () => {
      const residues = buildBackbone(20, phi, psi);
      const { geometry, vertexResidue, residueRanges } = buildCartoon(
        caPositions(residues), residues, regionsOf(residues)
      );
      const p = geometry.getAttribute('position').array;
      expect(p.length).toBeGreaterThan(0);
      expect(p.every(Number.isFinite)).toBe(true); // no NaN anywhere
      expect(vertexResidue.length).toBe(p.length / 3);
      // Every amino acid owns some of the ribbon, so every one can be clicked.
      residueRanges.forEach((ranges) => expect(ranges.length).toBeGreaterThan(0));
      // Every triangle points at real vertices.
      const idx = geometry.getIndex().array;
      expect(Math.max(...idx)).toBeLessThan(p.length / 3);
    });
  }

  it('makes the helix ribbon wider than the loop tube', () => {
    const helix = buildBackbone(20, -57, -47);
    const loop = buildBackbone(20, 90, -90);
    const radius = (res) => buildCartoon(caPositions(res), res, regionsOf(res)).geometry.boundingSphere.radius;
    // Not a perfect measure, but a fat ribbon has a bigger bounding sphere
    // relative to its own CA spread than a thin tube does.
    const spread = (res) => {
      const ca = res.map((r) => r.atoms.CA);
      const c = ca.reduce((s, p) => s.map((v, k) => v + p[k] / ca.length), [0, 0, 0]);
      return Math.max(...ca.map((p) => Math.hypot(...p.map((v, k) => v - c[k]))));
    };
    expect(radius(helix) - spread(helix)).toBeGreaterThan(radius(loop) - spread(loop));
  });
});
