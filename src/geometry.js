// geometry.js — the core math: how twisted is the protein chain at each amino acid?
//
// A protein's backbone is a long chain of atoms. Bond LENGTHS and bond ANGLES
// barely change, so the only real freedom is TWISTING around bonds, like
// turning a doorknob. Two twists per amino acid, called φ (phi) and ψ (psi),
// decide almost the whole 3D shape. This file measures them.
//
// No Three.js here on purpose: plain arrays [x, y, z] keep the math readable
// and easy to test.

// Tiny vector helpers. A vector is just an arrow: [x, y, z].
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; // arrow from b to a
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; // "how much do they point the same way"
const cross = (a, b) => [
  // an arrow perpendicular to both a and b
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a) => Math.sqrt(dot(a, a));
const distance = (a, b) => length(sub(a, b));

// A real peptide bond (C of one amino acid to N of the next) is about 1.33 Å.
// If the two atoms are farther apart than 2.0 Å, they are NOT bonded: there's
// a gap in the data (missing residues), so we refuse to measure across it.
export const PEPTIDE_BOND_MAX = 2.0;

// Smaller than this, a "perpendicular arrow" is basically zero: three atoms
// lie on a straight line and the twist angle has no meaning.
const TINY = 1e-9;

/**
 * Dihedral (twist) angle of four points, in degrees, in (−180, 180].
 * Picture the middle bond p1→p2 as an axle. The angle is how far p3 is
 * rotated around that axle compared with p0.
 * Sign follows the IUPAC convention used by every structural biologist.
 * Returns null if three of the points are in a straight line.
 */
export function dihedral(p0, p1, p2, p3) {
  // The three bonds, as arrows.
  const b1 = sub(p1, p0);
  const b2 = sub(p2, p1); // the axle we twist around
  const b3 = sub(p3, p2);

  // n1 is perpendicular to the plane of the first three atoms (p0, p1, p2).
  // n2 is perpendicular to the plane of the last three atoms (p1, p2, p3).
  // The twist angle is simply the angle between those two planes.
  const n1 = cross(b1, b2);
  const n2 = cross(b2, b3);

  // If a normal has zero length, three atoms are in a line: no plane, no angle.
  if (length(n1) < TINY || length(n2) < TINY) return null;

  // x: how much the two planes face the same way (the cosine part).
  // y: which way, and how far, the second plane is turned (the sine part).
  //    Multiplying by |b2| puts y on the same scale as x, so atan2 gets
  //    a fair comparison.
  const x = dot(n1, n2);
  const y = length(b2) * dot(b1, n2);

  // atan2(y, x) turns the (x, y) pair into an angle and keeps the sign,
  // so we know clockwise from counter-clockwise.
  let degrees = (Math.atan2(y, x) * 180) / Math.PI;

  // atan2 can return exactly −180 (e.g. when y is "negative zero").
  // −180 and +180 are the same twist; we always report +180.
  if (degrees <= -180) degrees = 180;
  return degrees;
}

// Are residue a (earlier) and b (next) really joined by a peptide bond?
// Same chain AND the C→N distance looks like a real bond.
function bonded(a, b) {
  if (!a || !b || a.chain !== b.chain) return false;
  const c = a.atoms.C;
  const n = b.atoms.N;
  return Boolean(c && n) && distance(c, n) < PEPTIDE_BOND_MAX;
}

// dihedral(), but null if any atom is missing (some PDB files skip atoms).
function safeDihedral(p0, p1, p2, p3) {
  if (!p0 || !p1 || !p2 || !p3) return null;
  return dihedral(p0, p1, p2, p3);
}

/**
 * Measure φ and ψ for every residue (amino acid).
 *   φ(i) = twist around the N–CA bond: dihedral(C(i−1), N(i), CA(i), C(i))
 *   ψ(i) = twist around the CA–C bond: dihedral(N(i), CA(i), C(i), N(i+1))
 * φ needs the PREVIOUS residue and ψ needs the NEXT one, so at chain ends,
 * chain breaks and missing atoms the angle is null (unknown), never a guess.
 * Always returns one entry per input residue, in the same order.
 */
export function computePhiPsi(residues) {
  return residues.map((res, i) => {
    const prev = residues[i - 1];
    const next = residues[i + 1];
    const { N, CA, C } = res.atoms;

    const phi = bonded(prev, res) ? safeDihedral(prev.atoms.C, N, CA, C) : null;
    const psi = bonded(res, next) ? safeDihedral(N, CA, C, next.atoms.N) : null;

    return { index: i, chain: res.chain, resSeq: res.resSeq, resName: res.resName, phi, psi };
  });
}
