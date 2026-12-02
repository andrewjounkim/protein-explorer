# SPEC — Protein Explorer

## One-liner
Type in any protein's ID and see it in 3D next to its Ramachandran plot. Clicking either view highlights the same amino acid in both, and everything is explained so a high schooler can follow.

## Audience
Curious non-biologists, including students and my oral examiner. No biology background is assumed. Every technical word (amino acid, φ/ψ, dihedral, helix, sheet) is explained in plain language the first time it shows up.

## Course requirements this meets
- **WebGL / rich interactivity:** Three.js 3D viewer with rotate, zoom, hover and click picking.
- **Data visualization:** the Ramachandran plot, plus a summary of secondary structure.
- **Third-party data:** live fetch from the RCSB Protein Data Bank public API. No key is needed, so there are no secrets.

## Architecture (static site, no backend)
```
index.html
src/
  main.js          wires everything together, holds the shared `selected` state
  pdb.js           fetch from RCSB + parse fixed-column PDB text → residues
  geometry.js      core math: dihedral() and computePhiPsi()
  regions.js       classify (φ,ψ) → helix / sheet / left-handed / other
  viewer3d.js      Three.js scene: CA balls (InstancedMesh) + backbone sticks, raycast picking
  ramachandran.js  canvas plot with shaded regions, hover/click
  explain.js       5-step beginner tour
  aminoAcids.js    3-letter code → plain-English name + note
tests/             Vitest; helpers/buildBackbone.js builds ideal helices/strands with KNOWN angles
.github/workflows  ci.yml (tests on every push), deploy.yml (GitHub Pages)
```

**Data flow:** ID → `fetchPdb` → `parsePdb` → `computePhiPsi` → `classify` → both views.
Selection is a single residue index shared by both views. That index is what keeps them linked.

## Core math
- **Dihedral:** with b1 = p1−p0, b2 = p2−p1, b3 = p3−p2, take the plane normals n1 = b1×b2 and n2 = b2×b3. The angle is atan2(|b2|·b1·n2, n1·n2), which gives the signed angle in (−180°, 180°].
- **φ(i)** = dihedral(C(i−1), N(i), CA(i), C(i)); **ψ(i)** = dihedral(N(i), CA(i), C(i), N(i+1)).
- Two residues count as bonded only if they're in the same chain and C(i−1)–N(i) < 2.0 Å (a real peptide bond is about 1.33 Å). Otherwise the angle is null. This handles chain ends, chain breaks and missing atoms.

## MVP checklist
- [ ] Load by ID and by example chips (1UBQ, 4HHB, 1EMA, 4INS); `#ID` in the URL is shareable
- [ ] Friendly errors: bad ID format, not found, offline, no protein backbone
- [ ] dihedral + computePhiPsi implemented, all tests green
- [ ] 3D view colored by region; plot with shaded regions
- [ ] Linked hover + click selection across both views; residue info card in plain English
- [ ] Beginner tour (5 steps) that highlights the panel being explained
- [ ] Deployed on GitHub Pages; linked from portfolio

## Stretch ideas (pick 1–2 if there's time)
- **Dihedral playground:** a 4-atom demo with a slider that twists the bond, so you can see what "φ = −60°" means.
- **Check against the experts:** read the HELIX/SHEET records in the PDB file and compare them to my φ/ψ classification (accuracy %).
- **"Suspicious residues":** flag non-glycine residues in disallowed regions as possible errors in the data.
- **Brush select:** drag a box on the plot to highlight a whole region in 3D.
- Smooth cartoon ribbon instead of balls and sticks.

## Testing
- `geometry.test.js`: cis/trans/±90° sign cases; recovers the angles of ideal helices and strands built with known angles; chain breaks; missing atoms.
- `pdb.test.js`: fixed-column parsing on real 1UBQ lines, alternate locations, HETATM skipped, first model only, error messages.
- `regions.test.js`: textbook angles land in the right regions, the ψ = ±180° wraparound, null handling.

## Out of scope
Side chains, ligands, mmCIF-only giant structures, mobile-first layout (it should still work on a phone, but desktop comes first).
