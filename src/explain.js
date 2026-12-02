// explain.js — the 5-step beginner tour.
//
// Written for someone with zero biology. Each step can "focus" one panel
// (by element id), which main.js highlights while the step is showing.

export const TOUR = [
  {
    title: 'What is a protein?',
    focus: null,
    body: `
      <p>A protein is like a <b>string of beads</b>. Each bead is an
      <b>amino acid</b>, and there are 20 kinds of bead.</p>
      <p>The string doesn't stay straight. It folds up into a precise 3D
      shape, and <b>that shape decides what the protein does</b>: carry
      oxygen, glow green, fight germs, and so on.</p>`,
  },
  {
    title: 'The 3D view',
    focus: 'viewer',
    body: `
      <p>The <b>ribbon</b> follows the string of beads from start to end.
      Where it curls into a <b>spiral</b>, that's a helix. Where it becomes a
      <b>flat arrow</b>, that's a sheet. Thin tubes are loops.</p>
      <p><b>Drag</b> to rotate, <b>scroll</b> to zoom, <b>double-click</b> to
      fly in. Switch to <b>Beads</b> in the dock below to see one ball per
      amino acid. This is real data, downloaded live from the
      <b>Protein Data Bank</b>, a free public library of protein shapes.</p>`,
  },
  {
    title: 'Two twists per bead',
    focus: 'twist',
    body: `
      <p>The string can't bend freely, but it can <b>twist</b> at each bead,
      like turning a doorknob.</p>
      <p>Each amino acid has two twists: <b>φ (phi)</b>, the twist just before
      it, and <b>ψ (psi)</b>, the twist just after. We compute them with
      vector math from four atoms in a row. That's called a
      <b>dihedral angle</b>. Try the slider here to see one.</p>`,
  },
  {
    title: 'The Ramachandran plot',
    focus: 'plot',
    body: `
      <p>This is a <b>map of twist settings</b>: φ across, ψ up. Every
      amino acid is one dot.</p>
      <p>Most of the map is empty, because those twists would make atoms
      <b>crash into each other</b>. Dots crowd into islands:</p>
      <ul>
        <li><b style="color:#e4572e">α-helix</b>: a spiral, like a phone cord.</li>
        <li><b style="color:#2e86de">β-sheet</b>: flat zig-zag strands lined up, like pleated paper.</li>
      </ul>`,
  },
  {
    title: 'Connect the two views',
    focus: 'details',
    body: `
      <p><b>Click a dot</b> and the camera flies to that amino acid in 3D.
      <b>Click the ribbon</b> and its dot lights up on the plot.</p>
      <p>Press <b>▶ Walk the chain</b> (or the ← → keys) to travel along the
      protein one amino acid at a time. Click a colour in the legend to
      spotlight just the helices or just the sheets.</p>
      <p>Then compare <b>hemoglobin (4HHB)</b>, almost all spirals, with
      <b>GFP (1EMA)</b>, a barrel made of sheets.</p>`,
  },
];
