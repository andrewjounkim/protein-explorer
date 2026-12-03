# CLAUDE.md — Protein Explorer

See SPEC.md for what we're building. These are the rules for working on it.

## Stack
- Plain JavaScript (ES modules), Vite, Three.js, Vitest.
- No frameworks, no TypeScript, no backend.

## Code style
- Keep modules small and focused, matching the architecture in SPEC.md (one job per file in `src/`).
- Comment the WHY, in plain language. The author has to explain this code in an oral exam to a non-biologist, so comments should read like an explanation, not a restatement of the code.

## User-facing text
- Everything a user sees must be understandable by a high schooler. Explain technical words (amino acid, φ/ψ, dihedral, helix, sheet) the first time they appear.

## Workflow
- Work in small steps.
- After each step, run `npm test` and tell the user what to check manually.
- Do NOT commit or push. The user reviews and commits.

## Decisions (fill the gaps in SPEC.md; agreed 2026-12-01)
Goal: the strongest possible live demo for the oral exam.

Math & parsing
- The bond check applies to BOTH angles: φ(i) needs C(i−1)–N(i) < 2.0 Å, ψ(i) needs C(i)–N(i+1) < 2.0 Å, same chain.
- `dihedral()` returns degrees in (−180, 180]: map −180 to +180. Tests compare angles so that ±180 count as equal.
- If three points are collinear (a plane normal has ~zero length), `dihedral()` returns null.
- Alternate locations: keep altLoc ' ' or 'A' and ignore the others. Residue key = chain + resSeq + insertion code.
- HETATM records are skipped EXCEPT selenomethionine (MSE), a modified amino acid that sits inside the chain (list: `MODIFIED_AMINO_ACIDS` in pdb.js). 1EMA's chromophore (CRO 66) is still skipped, so its neighbours get null angles. That's correct and worth showing in the demo.

Data & errors
- ID regex `^[0-9][A-Za-z0-9]{3}$`, converted to uppercase.
- Download from `https://files.rcsb.org/download/{ID}.pdb`. `fetchPdb` returns the parsed `{ id, title, residues, hasExpertLabels }`. On a 404, ask `data.rcsb.org/rest/v1/core/entry/{ID}`: if it exists, say "real, but too big for this app" (mmCIF-only giant); otherwise "no protein with that ID".
- fetch throwing → "Couldn't download {ID}. Either that ID doesn't exist, or the Protein Data Bank can't be reached right now..."
- Listen for `hashchange` so links and the back button work.
- Tests never touch the network (fixture lines live inline in the test files; fetch is faked).

Classification
- One region table in `regions.js` is the single source of truth for both `classify()` and the plot's shading.
- Sheet box is φ −180…−90, ψ 100…180 (+ wrap to −150). Tightened from φ ≤ −45 / ψ ≥ 90 on 2026-12-02 so the polyproline loop area isn't called sheet (hemoglobin went 8% → 3% sheet, 0 false arrows; agreement with experts rose on all 5 test proteins).
- Categories: helix, sheet, leftHelix, other, unknown (φ or ψ is null). Unknown is gray in 3D and has no dot on the plot. The info card explains why.
- UI wording says "helix-like angles" and never claims a residue IS in a helix.
- A secondary-structure summary bar (percent per category) is part of the MVP.

Interaction
- Shared state: `hovered` and `selected` residue indices (index into one flat residue array).

Deploy
- Vite `base` is `./` (relative), so the built site works under GitHub Pages' `/protein-explorer/` path.

Stretch features built: dihedral playground (`src/twistDemo.js`, an extra module beyond SPEC's list) and check-against-the-experts (HELIX/SHEET parsed in pdb.js, `compareWithExperts` in regions.js).
- Residue card says "Based on its twists, this amino acid is probably ..." (not "is"), because one residue's angles alone don't prove it's in a helix.

UI redesign (2026-12-01)
- The 3D stage fills the window; plot, details and twist playground are floating panels (`src/panels.js`: hide/collapse/drag, layout saved in localStorage, bottom sheets on phones).
- `src/cartoon.js` builds the ribbon (helix ribbons, sheet arrows, loop tubes) from CA positions + our classification; shapes need runs of ≥4 helix / ≥3 sheet. Tested in `tests/cartoon.test.js`.
- Viewer has two representations (Ribbon / Beads), three colour schemes (shape / chain / rainbow), region spotlight, camera fly-to, grow-in intro, selection marker + label.
- Keyboard: ← → step, Enter zoom, Space spin, R reset, M ribbon/beads, C colours, P/D/T panels, Esc clear.
- Welcome screen (`src/intro.js`, added 2026-12-02): shown on a bare URL, over the live viewer spinning 1EMA in rainbow (loaded with `load(id, { quiet: true })`, so no hash/toast). Start keeps that protein and fades to shape colours; a card or typed ID loads that one. `#ID` links skip it; the logo and the back button to a bare URL return to it. While it's open, viewer hover/click and keyboard shortcuts are ignored (Esc enters).

## Security
- Never add API keys or secrets. (The RCSB API needs none.)
