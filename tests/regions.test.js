import { describe, it, expect } from 'vitest';
import { REGIONS, classify, summarize, compareWithExperts } from '../src/regions.js';
import { aaName, aaNote } from '../src/aminoAcids.js';

describe('classify()', () => {
  it.each([
    [-57, -47, 'helix'], // textbook α-helix
    [-120, 130, 'sheet'], // textbook β-strand
    [-140, -170, 'sheet'], // wraps past ψ = −180 back into the sheet island
    [-140, 180, 'sheet'], // exactly on the ±180 edge
    [-140, -180, 'sheet'],
    [60, 45, 'leftHelix'],
    [90, -90, 'other'],
    // Stretched-out loop ("polyproline"): sheet-like ψ, but φ is too far
    // right. Must NOT count as sheet, or hemoglobin would look 8% sheet.
    [-70, 145, 'other'],
    [-90, 120, 'sheet'], // exactly on the sheet box's edge
  ])('φ=%d ψ=%d → %s', (phi, psi, expected) => {
    expect(classify(phi, psi)).toBe(expected);
  });

  it.each([
    [null, -47],
    [-57, null],
    [NaN, 10],
    [10, NaN],
    [undefined, 10],
  ])('returns null for unknown angles (%s, %s)', (phi, psi) => {
    expect(classify(phi, psi)).toBeNull();
  });

  it('every region has a label, a color and a plain sentence', () => {
    for (const r of Object.values(REGIONS)) {
      expect(r.label).toBeTruthy();
      expect(r.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(r.plain).toBeTruthy();
    }
  });
});

describe('summarize()', () => {
  it('counts each region and ignores unknown angles', () => {
    const angles = [
      { phi: -57, psi: -47 },
      { phi: -60, psi: -40 },
      { phi: -120, psi: 130 },
      { phi: 60, psi: 45 },
      { phi: 90, psi: -90 },
      { phi: null, psi: 100 },
      { phi: -57, psi: null },
    ];
    expect(summarize(angles)).toEqual({ helix: 2, sheet: 1, leftHelix: 1, other: 1 });
  });

  it('handles an empty list', () => {
    expect(summarize([])).toEqual({ helix: 0, sheet: 0, leftHelix: 0, other: 0 });
  });
});

describe('compareWithExperts()', () => {
  it('counts matches; leftHelix/other count as "neither"; skips unknown angles', () => {
    const residues = [
      { expert: 'helix' }, // ours helix → agree
      { expert: 'sheet' }, // ours helix → disagree
      { expert: null }, //    ours other → agree
      { expert: null }, //    ours leftHelix → agree
      { expert: 'helix' }, // ours unknown → not compared
    ];
    const angles = [
      { phi: -57, psi: -47 },
      { phi: -57, psi: -47 },
      { phi: 90, psi: -90 },
      { phi: 60, psi: 45 },
      { phi: null, psi: -47 },
    ];
    expect(compareWithExperts(residues, angles)).toEqual({ agree: 3, total: 4, percent: 75 });
  });

  it('returns null when nothing can be compared', () => {
    expect(compareWithExperts([{ expert: 'helix' }], [{ phi: null, psi: null }])).toBeNull();
  });
});

describe('aminoAcids', () => {
  it('knows the standard names', () => {
    expect(aaName('GLY')).toBe('Glycine');
    expect(aaName('gly')).toBe('Glycine');
    expect(aaNote('PRO')).toMatch(/breaks helices/);
  });

  it('falls back gracefully for unknown codes', () => {
    expect(aaName('XYZ')).toBe('XYZ');
    expect(aaName(undefined)).toBe('Unknown');
    expect(aaNote('XYZ')).toMatch(/unusual/);
  });
});
