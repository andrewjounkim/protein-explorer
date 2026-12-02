import { describe, it, expect } from 'vitest';
import { dihedral, computePhiPsi, PEPTIDE_BOND_MAX } from '../src/geometry.js';
import { buildBackbone, IDEAL } from './helpers/buildBackbone.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Angles are on a circle, so +180 and −180 are the same angle.
// This compares the shortest way around the circle.
function angleDiff(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

describe('dihedral()', () => {
  const p0 = [1, 0, 0];
  const p1 = [0, 0, 0];
  const p2 = [0, 1, 0];

  it('cis: both ends on the same side → 0°', () => {
    expect(dihedral(p0, p1, p2, [1, 1, 0])).toBeCloseTo(0, 6);
  });

  it('trans: ends on opposite sides → ±180°', () => {
    expect(angleDiff(dihedral(p0, p1, p2, [-1, 1, 0]), 180)).toBeLessThan(1e-6);
  });

  it('IUPAC sign: [0,1,1] → −90°', () => {
    expect(dihedral(p0, p1, p2, [0, 1, 1])).toBeCloseTo(-90, 6);
  });

  it('IUPAC sign: [0,1,−1] → +90°', () => {
    expect(dihedral(p0, p1, p2, [0, 1, -1])).toBeCloseTo(90, 6);
  });

  it('does not depend on bond lengths', () => {
    // Stretch each bond differently; the twist should be unchanged.
    const q0 = [7, 0, 0];
    const q2 = [0, 3, 0];
    const q3 = [0, 3 + 0.5, -2.5];
    expect(dihedral(q0, p1, q2, q3)).toBeCloseTo(90, 6);
  });
});

describe('buildBackbone helper (sanity check on the test tool itself)', () => {
  it('uses ideal bond lengths', () => {
    const [r0, r1] = buildBackbone(2, -57, -47);
    expect(dist(r0.atoms.N, r0.atoms.CA)).toBeCloseTo(IDEAL.N_CA, 6);
    expect(dist(r0.atoms.CA, r0.atoms.C)).toBeCloseTo(IDEAL.CA_C, 6);
    expect(dist(r0.atoms.C, r1.atoms.N)).toBeCloseTo(IDEAL.C_N, 6);
    expect(dist(r0.atoms.C, r1.atoms.N)).toBeLessThan(PEPTIDE_BOND_MAX);
  });
});

describe('computePhiPsi()', () => {
  it('recovers an ideal α-helix (φ=−57, ψ=−47) to 3 decimals', () => {
    const angles = computePhiPsi(buildBackbone(10, -57, -47));
    for (const a of angles.slice(1, -1)) {
      expect(a.phi).toBeCloseTo(-57, 3);
      expect(a.psi).toBeCloseTo(-47, 3);
    }
  });

  it('recovers an ideal β-strand (φ=−120, ψ=130)', () => {
    const angles = computePhiPsi(buildBackbone(10, -120, 130));
    for (const a of angles.slice(1, -1)) {
      expect(a.phi).toBeCloseTo(-120, 3);
      expect(a.psi).toBeCloseTo(130, 3);
    }
  });

  it('first residue has no φ, last has no ψ (chain ends)', () => {
    const angles = computePhiPsi(buildBackbone(5, -57, -47));
    expect(angles[0].phi).toBeNull();
    expect(angles[0].psi).not.toBeNull();
    expect(angles[4].psi).toBeNull();
    expect(angles[4].phi).not.toBeNull();
  });

  it('returns index, chain, resSeq and resName for each residue', () => {
    const angles = computePhiPsi(buildBackbone(3, -57, -47, 'B', 10));
    expect(angles[1]).toMatchObject({ index: 1, chain: 'B', resSeq: 11, resName: 'ALA' });
  });

  it('does not connect across a chain boundary', () => {
    // One continuous backbone, relabelled so the second half is chain B.
    // The atoms are a real bond's distance apart, so ONLY the chain check
    // can stop us from joining them.
    const residues = buildBackbone(10, -57, -47);
    residues.slice(5).forEach((r) => (r.chain = 'B'));
    const angles = computePhiPsi(residues);
    expect(angles[4].psi).toBeNull(); // last of chain A
    expect(angles[5].phi).toBeNull(); // first of chain B
    expect(angles[3].psi).toBeCloseTo(-47, 3);
    expect(angles[6].phi).toBeCloseTo(-57, 3);
  });

  it('treats a big gap in the same chain as a break', () => {
    const residues = buildBackbone(6, -57, -47);
    // Shove the second half 10 Å away: a missing stretch of protein.
    for (const r of residues.slice(3)) {
      for (const k of Object.keys(r.atoms)) r.atoms[k] = r.atoms[k].map((v) => v + 10);
    }
    const angles = computePhiPsi(residues);
    expect(angles[2].psi).toBeNull();
    expect(angles[3].phi).toBeNull();
  });

  it('a missing C atom gives null angles there without crashing', () => {
    const residues = buildBackbone(8, -57, -47);
    delete residues[4].atoms.C;
    const angles = computePhiPsi(residues);
    expect(angles).toHaveLength(residues.length);
    expect(angles[4].phi).toBeNull(); // needs C(4)
    expect(angles[4].psi).toBeNull(); // needs C(4)
    expect(angles[5].phi).toBeNull(); // needs C(4) as the previous C
    expect(angles[3].psi).toBeCloseTo(-47, 3); // untouched neighbour still works
  });
});

describe('twist playground positions', async () => {
  // twistDemo.js imports three, which is fine in Node; only the positions are tested.
  const { twistPositions } = await import('../src/twistDemo.js');

  it.each([0, 30, 60, -60, 90, -120, 179, 180])('dihedral() measures the slider angle %d°', (deg) => {
    expect(angleDiff(dihedral(...twistPositions(deg)), deg)).toBeLessThan(1e-9);
  });
});
