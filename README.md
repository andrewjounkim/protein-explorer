<!-- DRAFT written as an example. Rewrite it in your own words before submitting; the course requires the README to be written by you. -->

# Protein Explorer

Type in any protein's ID and see it in 3D, right next to its **Ramachandran plot**: a map of how each amino acid in the chain is twisted. Click an amino acid in either view and it lights up in both. Everything on screen is written so a high schooler can follow it.

- **Live site:** https://andrewjounkim.github.io/protein-explorer/
- **Demo video:** [add your YouTube / Drive link]
- **Made for:** CMU 15-114 *Effective Coding with AI*, Project 3 (Capstone 2)

![Hemoglobin (4HHB) as a ribbon, with its Ramachandran plot and summary](docs/screenshot.png)

## What it does

Every protein is one long chain of amino acids that folds into an exact shape. Two twist angles at each amino acid, called **φ (phi)** and **ψ (psi)**, decide most of that shape. Protein Explorer:
1. downloads a protein's atoms live from the [RCSB Protein Data Bank](https://www.rcsb.org/),
2. measures both twist angles at every amino acid,
3. sorts each one into a shape: spiral (α-helix), flat sheet (β-sheet), left-handed helix, or loop,
4. draws the protein two linked ways: a 3D ribbon and a 2D map of the angles.

## How to use it

1. Open the live site. On the welcome page, press **Start exploring**, pick one of the example proteins, or type any 4-character ID (for example `2K39`).
2. **Rotate** the protein by dragging, **zoom** with the scroll wheel, and **double-click** to fly in close.
3. **Click a dot** on the plot or a piece of the ribbon. The same amino acid lights up in both views, and a card explains it in plain English.
4. Press **▶ Walk the chain** to step through the amino acids from start to end, or use the ← → keys.
5. Click a colour in the legend to **spotlight** one shape, such as only the sheets.
6. Open **Twist** in the bottom dock to play with a twist angle yourself.
7. New to all of this? Press **Take the 1-minute tour**.

Keyboard shortcuts: ← → step · Enter zoom · Space spin · R reset view · M ribbon/beads · C colours · P / D / T panels · ? all shortcuts.

Links like `…/protein-explorer/#4HHB` open that protein directly, so they can be shared.

## Features I'm most proud of

- **The math is my own and tested independently.** The twist (dihedral) angle is computed from cross products and `atan2`. The tests build perfect helices and strands atom by atom from *known* angles, then check that the code measures the same angles back.
- **The two views are truly linked.** One shared "selected amino acid" number drives the 3D view, the plot, the card and the keyboard.
- **It checks itself against the experts.** The app compares its own guesses with the scientists' helix/sheet labels in the file and shows the agreement, for example 79% for hemoglobin. Then it explains why that isn't 100%.
- **The twist playground.** The angle you see is measured by the app's own `dihedral()` function, not copied from the slider, so it proves the math works.
- **Honest error messages.** A typo, a made-up ID, a giant structure the app can't read, DNA-only entries, and being offline each get their own plain-English message.

## Run it locally

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/andrewjounkim/protein-explorer.git
cd protein-explorer
npm install
npm run dev     # opens http://localhost:5173
npm test        # 83 tests (Vitest)
npm run build   # static site in dist/
```

## Secrets

There are none. The RCSB Protein Data Bank is a free public service that needs no API key, and the app is a static site with no backend. Nothing secret is stored in the code or in GitHub.

## How I used AI

I used **Claude Code** (Claude Opus 5.5) in VS Code as an agent:
- I wrote the spec (SPEC.md) and the working rules (CLAUDE.md) first.
- Then I fed it the build one small step at a time, with the tests run after each step.
- I asked for a strict review against my spec (REVIEW.md) and decided myself which problems to fix.

Claude Code wrote most of the code; see the commit messages (`Co-Authored-By: Claude`). The part I wrote myself is the core math: the dihedral (twist angle) function `dihedral()` in [src/geometry.js](src/geometry.js). I rewrote it by hand after working through how two cross products and `atan2` turn four atoms into one signed angle, and the existing tests confirm my version measures the known helix and strand angles correctly. My full prompts, which tool did what, and my process are in [prompt_log.md](prompt_log.md). My reflection is in [REFLECTION.md](REFLECTION.md).

---

## AI-generated documentation

*The sections below were written by Claude Code.*

### How it works

```
PDB ID ──► fetchPdb ──► parsePdb ──► computePhiPsi ──► classify ──► 3D view + plot
          (download)   (read the     (measure each     (which box
                        fixed-column  amino acid's      does (φ, ψ)
                        text file)    two twists)       fall in?)
```

| File | Job |
|---|---|
| `src/pdb.js` | Downloads the file and reads it by fixed column positions. It keeps the backbone atoms (N, CA, C), the first model, and alternate position "A". |
| `src/geometry.js` | `dihedral()` and `computePhiPsi()`: the core math. An angle is left blank (null) across chain breaks, at chain ends and where atoms are missing. |
| `src/regions.js` | One table of boxes decides the shape *and* shades the plot, so they always agree. Also compares the result with the scientists' labels. |
| `src/viewer3d.js`, `src/cartoon.js` | Three.js scene. The ribbon is a shape swept along a smooth curve through the amino acids. Clicking uses raycasting. |
| `src/ramachandran.js` | The 2D plot on a canvas, with hover and click. |
| `src/main.js` | Holds the shared selection and wires everything together. A `loadToken` stops a slow old download from overwriting a newer one. |
| `src/panels.js`, `src/intro.js`, `src/explain.js`, `src/twistDemo.js` | Floating panels, the welcome page, the tour, and the twist playground. |

### Testing and CI

The tests are in `tests/`:
- `geometry.test.js` checks the math against ideal backbones built from known angles, including the cis/trans/±90° sign cases.
- `pdb.test.js` parses real lines from the 1UBQ file and covers the edge cases: alternate atom positions, NMR models, insertion codes, touching negative numbers, and the error messages.
- `regions.test.js` and `cartoon.test.js` cover the region boxes and the ribbon shapes.

Network calls are faked, so the tests never go online. GitHub Actions runs the tests on every push (`.github/workflows/ci.yml`) and deploys to GitHub Pages from `main` (`deploy.yml`).

### Limitations

- The shape boxes are simple rectangles, not the real curved regions. Agreement with the scientists' labels is about 65–80%.
- Giant structures, such as ribosomes, only exist in a newer file format (mmCIF) that the app doesn't read. It tells you so.
- Side chains, drugs and other small molecules aren't shown.

### Built with

Plain JavaScript (ES modules), [Three.js](https://threejs.org/), [Vite](https://vitejs.dev/), [Vitest](https://vitest.dev/). Data from the [RCSB Protein Data Bank](https://www.rcsb.org/).
