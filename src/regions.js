// regions.js — turn a pair of twist angles (φ, ψ) into a shape name.
//
// When scientists plotted φ against ψ for thousands of real proteins
// (a "Ramachandran plot"), the dots bunched up in a few islands. Each
// island matches a shape the chain is making. Everything outside the
// islands is rare, because atoms would bump into each other.
//
// SIMPLIFICATION: real islands have curvy edges. We use plain rectangles
// ("boxes") so they're easy to explain and to check by hand.
// The plot shades these SAME boxes, so the label a dot gets and the
// colored area it sits in can never disagree.

export const REGIONS = {
  helix: {
    label: 'α-helix',
    color: '#e4572e',
    plain: 'part of a spiral, like a spiral staircase or a phone cord',
    boxes: [{ phi: [-160, -20], psi: [-120, 50] }],
  },
  sheet: {
    label: 'β-sheet',
    color: '#2e86de',
    plain:
      'part of a flat, zig-zag strand that lines up side by side with others, like pleated paper',
    // Two boxes because angles wrap around: ψ = 180° and ψ = −180° are the
    // same twist, so the sheet island continues off the top of the plot
    // and reappears at the bottom.
    //
    // Why φ stops at −90° (not further right): next door, around φ ≈ −70°,
    // ψ ≈ +145°, sits a stretched-out LOOP shape called "polyproline". It
    // looks like a sheet in the angles but isn't paired up with anything.
    // An earlier, wider box swallowed it and claimed hemoglobin (which has
    // no sheets at all) was 8% sheet. We measured the scientists' labels
    // on 5 real proteins; this tighter box agreed with them best.
    boxes: [
      { phi: [-180, -90], psi: [100, 180] },
      { phi: [-180, -90], psi: [-180, -150] },
    ],
  },
  leftHelix: {
    label: 'left-handed helix',
    color: '#9b59b6',
    plain:
      'twisted the "wrong" way (a left-handed spiral). This is rare, and is usually glycine, the most flexible amino acid',
    boxes: [{ phi: [20, 100], psi: [0, 100] }],
  },
  other: {
    label: 'loop / other',
    color: '#7f8c8d',
    plain: 'part of a flexible loop or turn that connects the helices and sheets',
    boxes: [],
  },
};

// The order we check boxes in. Sheet first, then helix, then left-handed;
// if none match, it's a loop.
const ORDER = ['sheet', 'helix', 'leftHelix'];

const isAngle = (v) => typeof v === 'number' && Number.isFinite(v);
const inBox = (phi, psi, box) =>
  phi >= box.phi[0] && phi <= box.phi[1] && psi >= box.psi[0] && psi <= box.psi[1];

/**
 * Which region do these angles fall in?
 * @returns {'helix'|'sheet'|'leftHelix'|'other'|null} null if an angle is unknown.
 */
export function classify(phi, psi) {
  if (!isAngle(phi) || !isAngle(psi)) return null;
  for (const key of ORDER) {
    if (REGIONS[key].boxes.some((box) => inBox(phi, psi, box))) return key;
  }
  return 'other';
}

/**
 * How often does our angle-based label match the scientists' own HELIX/SHEET
 * labels from the file? Scientists only say helix, sheet, or neither, so
 * our 'leftHelix' and 'other' both count as "neither".
 * Only residues where we could measure both angles are compared.
 * @returns {{ agree, total, percent } | null} null if there's nothing to compare.
 */
export function compareWithExperts(residues, angles) {
  let agree = 0;
  let total = 0;
  angles.forEach((a, i) => {
    const ours = classify(a.phi, a.psi);
    if (!ours) return;
    const oursSimple = ours === 'helix' || ours === 'sheet' ? ours : null;
    total += 1;
    if (oursSimple === (residues[i].expert ?? null)) agree += 1;
  });
  if (total === 0) return null;
  return { agree, total, percent: (100 * agree) / total };
}

/**
 * Count how many residues land in each region. Unknown angles aren't counted.
 * @param {Array<{phi, psi}>} angles output of computePhiPsi
 */
export function summarize(angles) {
  const counts = { helix: 0, sheet: 0, leftHelix: 0, other: 0 };
  for (const a of angles) {
    const region = classify(a.phi, a.psi);
    if (region) counts[region] += 1;
  }
  return counts;
}
