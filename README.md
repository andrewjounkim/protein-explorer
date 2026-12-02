# Protein Explorer

Type in any protein's ID and see it in 3D, right next to its **Ramachandran plot** (a map of how each amino acid in the chain is twisted). Click an amino acid in either view and it lights up in both. Everything on screen is written so a high schooler can follow it.

**Live site:** https://YOUR-USERNAME.github.io/protein-explorer/ ← replace after deploying

![Hemoglobin (4HHB) as a ribbon, with its Ramachandran plot and summary](docs/screenshot.png)

## What you can do

- **Load any protein** by its 4-character ID from the [Protein Data Bank](https://www.rcsb.org/), or try an example: ubiquitin (1UBQ), hemoglobin (4HHB), green fluorescent protein (1EMA), insulin (4INS). The URL updates (`#4HHB`), so you can share a link.
- **Look at it in 3D** as a ribbon (spirals for helices, arrows for sheets, tubes for loops) or as beads. Colour it by shape, by chain, or as a rainbow from start to end.
- **Read the map.** Each dot on the plot is one amino acid, placed by its two twist angles, φ (phi) and ψ (psi). The shaded boxes show where helices and sheets usually fall.
- **Linked selection.** Hover or click a dot and the same amino acid is highlighted in 3D, with a plain-English card that names it and explains its twists. Press ▶ to walk along the chain.
- **Learn the idea.** A 5-step tour, plus a "What's a twist angle?" playground where you turn a slider and watch my `dihedral()` function measure the angle live.
- **Check against the experts.** Scientists label helices and sheets in the file. The app compares its own angle-based guess with their labels and reports the agreement (for example, 79% for hemoglobin).

## How it works

```
PDB ID ──► fetchPdb ──► parsePdb ──► computePhiPsi ──► classify ──► 3D view + plot
          (download)   (read the     (measure each     (which box
                        fixed-column  amino acid's      does (φ, ψ)
                        text file)    two twists)       fall in?)
```

1. **Download.** The app fetches the protein's text file live from RCSB. No API key and no server of my own: it's a static site.
2. **Parse.** PDB files are *fixed-column*: each field sits at an exact character position, so the parser reads by column instead of splitting on spaces. It keeps only the backbone atoms (N, CA, C) and the first model.
3. **Measure.** For every amino acid it computes two **dihedral (twist) angles** from four atoms in a row: the angle between two planes, found with cross products and `atan2`. If the chain breaks (a missing amino acid, a different chain, the end of the chain), that angle is left blank and the card explains why.
4. **Classify.** One table of boxes in `regions.js` decides the shape (helix, sheet, left-handed helix, loop). The same table shades the plot, so a dot's colour and the box it sits in always agree.
5. **Draw.** Three.js renders the 3D ribbon. The plot is a plain 2D canvas. Both read one shared "selected amino acid" number, which is what keeps them linked.

## Run it locally

```bash
npm install
npm run dev     # opens http://localhost:5173
npm test        # 83 tests (Vitest)
npm run build   # static site in dist/
```

## Testing

The core math is tested **without** trusting the code under test. A helper (`tests/helpers/buildBackbone.js`) builds ideal helices and strands atom by atom from *known* angles, then checks that `computePhiPsi` measures those same angles back. The parser is tested on real lines from the 1UBQ file and on edge cases (alternate atom positions, NMR models, insertion codes, touching negative numbers). Network calls are faked, so tests never go online.

GitHub Actions runs the tests on every push (`ci.yml`) and deploys to GitHub Pages from `main` (`deploy.yml`).

## Built with

Plain JavaScript (ES modules), [Three.js](https://threejs.org/), [Vite](https://vitejs.dev/), [Vitest](https://vitest.dev/). Data from the [RCSB Protein Data Bank](https://www.rcsb.org/).

## Limitations

- The shape boxes are simple rectangles, not the real curved regions, so the app agrees with the scientists' labels about 65–80% of the time. Scientists label whole stretches, while the app judges each amino acid on its own.
- Giant structures (like ribosomes) only exist in a newer file format (mmCIF) that the app doesn't read. It tells you so.
- Side chains, drugs and other small molecules aren't shown.

Made for CMU 15-114 *Effective Coding with AI* (Project 3: Capstone 2).
