// buildBackbone.js — build a fake protein whose twist angles we CHOSE.
//
// Why this exists: to test computePhiPsi we need a protein where we already
// know the right answer. Real PDB files don't come with an answer key. So we
// build our own backbone atom by atom, deliberately setting φ and ψ to values
// we pick, and then check that computePhiPsi gets those same numbers back.
// If it does, the math is right: building and measuring are independent.
//
// Building uses only the place-an-atom method below (NeRF); it never calls
// our dihedral() function, so a bug in dihedral() can't hide itself here.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => scale(a, 1 / Math.hypot(...a));
const rad = (deg) => (deg * Math.PI) / 180;

/**
 * NeRF ("Natural Extension Reference Frame"): place a new atom D after A, B, C.
 * Think of a robot arm: we know how long the last segment is (bond), how
 * sharply it bends at C (angle B–C–D), and how far it's twisted around the
 * B–C axis (torsion A–B–C–D). That's enough to pin D down exactly.
 */
export function placeAtom(A, B, C, bond, angleDeg, torsionDeg) {
  const angle = rad(angleDeg);
  const torsion = rad(torsionDeg);

  // A little coordinate system sitting at C:
  //   bc points along the last bond, n is perpendicular to the A-B-C plane,
  //   m completes the right-handed set.
  const bc = unit(sub(C, B));
  const n = unit(cross(sub(B, A), bc));
  const m = cross(n, bc);

  // D's position in that local system, from simple trigonometry.
  const d = [
    -bond * Math.cos(angle),
    bond * Math.sin(angle) * Math.cos(torsion),
    bond * Math.sin(angle) * Math.sin(torsion),
  ];

  return add(C, add(scale(bc, d[0]), add(scale(m, d[1]), scale(n, d[2]))));
}

// Engh & Huber ideal backbone geometry: the standard textbook bond lengths
// (Å, 1 Å = one ten-billionth of a metre) and bond angles (degrees).
export const IDEAL = {
  N_CA: 1.458,
  CA_C: 1.525,
  C_N: 1.329,
  N_CA_C: 111.2,
  CA_C_N: 116.2,
  C_N_CA: 121.7,
};

/**
 * Build n alanine residues, every one with the same φ and ψ, ω = 180°
 * (ω is the peptide bond itself, which is almost always flat, "trans").
 * Returns residues in the same shape parsePdb produces.
 */
export function buildBackbone(n, phi, psi, chain = 'A', startSeq = 1) {
  // Residue 0: put the first three atoms anywhere sensible.
  let N = [0, 0, 0];
  let CA = [IDEAL.N_CA, 0, 0];
  const a = rad(180 - IDEAL.N_CA_C);
  let C = add(CA, [IDEAL.CA_C * Math.cos(a), IDEAL.CA_C * Math.sin(a), 0]);

  const residues = [];
  for (let i = 0; i < n; i++) {
    residues.push({ chain, resSeq: startSeq + i, iCode: '', resName: 'ALA', atoms: { N, CA, C } });
    if (i === n - 1) break;

    // Each new atom is placed by the twist that "owns" it:
    const nextN = placeAtom(N, CA, C, IDEAL.C_N, IDEAL.CA_C_N, psi); // ψ: twist after CA
    const nextCA = placeAtom(CA, C, nextN, IDEAL.N_CA, IDEAL.C_N_CA, 180); // ω: flat peptide bond
    const nextC = placeAtom(C, nextN, nextCA, IDEAL.CA_C, IDEAL.N_CA_C, phi); // φ: twist before CA
    N = nextN;
    CA = nextCA;
    C = nextC;
  }
  return residues;
}
