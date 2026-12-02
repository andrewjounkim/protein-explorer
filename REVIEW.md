# REVIEW — Protein Explorer vs SPEC.md

Reviewer stance: strict, and I didn't write this. Nothing below has been fixed.

**How this was checked:** `npm test` (71 tests, all passing), `npm run build` (succeeds), and the real
pipeline (`parsePdb → computePhiPsi → classify`) run in Node on files downloaded from RCSB:
1UBQ, 4HHB, 1EMA, 4INS, 1BNA, 2K39, 4V6X, 8GLV. **The UI has NOT been exercised in a browser.**
Everything about clicking, hovering, the tour, resizing and dark mode is judged from reading the
code and needs a manual check.

---

## 1. MVP checklist

| Item | Status | Evidence |
|---|---|---|
| Load by ID and example chips; `#ID` shareable | **Done (untested in browser)** | `main.js` form submit, 4 chips with `title` tooltips, `hashchange` listener, `location.hash = protein.id` on success. Startup reads the hash or defaults to 1UBQ. |
| Friendly errors: bad format, not found, offline, no backbone | **Partial** | All four messages exist in `pdb.js` and are tested (`pdb.test.js`, `fetchPdb` block). **But "not found" is wrong for big structures** (see bug B1). |
| `dihedral` + `computePhiPsi`, tests green | **Done** | `geometry.test.js`: cis/trans/±90 sign, bond-length independence, ideal helix and strand recovered to 3 dp, chain ends, chain boundary, gap, missing C. 71/71 green. |
| 3D view coloured by region; plot with shaded regions | **Done (untested in browser)** | `viewer3d.js` InstancedMesh colours come from `REGIONS`; `ramachandran.js` shades the same `REGIONS.boxes`. |
| Linked hover + click; plain-English residue card | **Done (untested in browser)** | One `selected` / `hovered` in `main.js`; both views call `select` / `hover`. The card covers name, note, φ/ψ boxes, region tag, and explanations for missing angles. |
| Beginner tour (5 steps) highlighting panels | **Done (untested in browser)** | `explain.js` TOUR (5 steps); `.focus` class toggled in `main.js`. |
| Deployed on GitHub Pages; linked from portfolio | **Missing** | `deploy.yml` exists but nothing is pushed. There's no git repo yet and no portfolio link. |
| (Course req.) Summary of secondary structure | **Done** | Summary sentence, stacked bar, legend counts. |
| Stretch: dihedral playground | **Done** | `twistDemo.js`. Its positions are tested so that `dihedral()` reads back the slider angle exactly (8 angles). |
| Stretch: check against the experts | **Done** | HELIX/SHEET parsing (tested with real 1UBQ lines), `compareWithExperts` (tested). |

SPEC testing section: `geometry.test.js`, `pdb.test.js` and `regions.test.js` cover every bullet listed.
The SPEC architecture differs in one small way: `twistDemo.js` is an extra module that isn't in the list.

---

## 2. Bugs and edge cases

Ordered by how much they'd hurt a demo.

**B1. Big structures say "no protein with that ID" (wrong message).**
RCSB has no `.pdb` file for huge entries (ribosomes, etc.), only mmCIF.
`files.rcsb.org/download/4V6X.pdb` → **404**, while `data.rcsb.org/rest/v1/core/entry/4V6X` → **200**.
Same for 8GLV. If an examiner types a famous big ID, the app claims it doesn't exist.
SPEC lists mmCIF-only structures as out of scope; the problem is the *message*, not the missing support.

**B2. GFP (1EMA), a demo example, has 4 fake gaps.**
1EMA stores selenomethionine (MSE) as HETATM at residues 78, 88, 153 and 218. `parsePdb` skips all HETATM,
so each MSE disappears: its neighbours lose φ/ψ, the 3D trace shows a break, and the card says
"the data has a gap". That's 8 of 1EMA's 12 null-angle residues. (The other 4 are the chromophore CRO 66,
which is a genuine gap and a good story, plus the chain ends.) `aminoAcids.js` has an MSE entry that
can never be reached. This was an explicit instruction ("only ATOM records"), so it's a decision to
revisit, not a coding slip.

**B3. The "sheet" box over-counts, and the headline numbers show it.**
The sheet box (φ −180…−45, ψ 90…180) also catches extended loop residues (the "polyproline" area).

| Protein | Our helix / sheet | Scientists' helix / sheet | Our "sheet" that experts call loop |
|---|---|---|---|
| 1UBQ | 34% / 57% | 21% / 43% | 13 |
| 4HHB | 87% / 8% | 78% / 0% | 19 |
| 1EMA | 23% / 69% | 7% / 48% | 39 |
| 4INS | 60% / 31% | 55% / 6% | 18 |

Hemoglobin ("almost all helix") will show 8% sheet even though it has **no** β-sheet. Insulin shows 31% sheet.
Agreement with the experts: 1UBQ 68%, 4HHB 77%, 1EMA 65%, 4INS 62%, 2K39 61%.
(Our percentages use only residues with both angles measured; the experts' use all residues.)

**B4. On a failed load, the page shows the old protein next to the new ID.**
If 1UBQ is loaded and the user types `0XYZ`, the input says 0XYZ, the error bar is red, but the panels
and title still show 1UBQ. If the bad ID came from the URL (`#0XYZ`), the hash stays wrong.

**B5. Blank chain IDs produce odd text.**
Some old PDB files leave the chain column blank. The card shows "chain ?" and `missingReason` says
"the first amino acid of chain ." (empty name).

**B6. NMR files download in full.**
2K39 is 11.6 MB, and only model 1 is used. It parses fine (≈9 ms in Node), but the download and
`text.split` of the whole file will be slow on a phone or weak Wi-Fi. There's no progress indication beyond "Loading…".

**B7. Rapid clicking: handled, with one gap.**
`loadToken` drops stale results, so clicking chips quickly ends on the last one clicked. Good.
The Load button is disabled during loading, but the chips aren't (harmless, just inconsistent).

**B8. Clicking empty space clears the selection.**
In both views, a click that hits nothing calls `select(null)`. That's reasonable, but it's undocumented and
easy to trigger by accident while trying to rotate with a tiny drag (<5 px).

**B9. Resizing.**
Viewer, plot and playground each use a `ResizeObserver`, so this should be fine. Unverified: whether the
plot's `aspect-ratio: 1` canvas grows too tall in the 2-column layout (900–1100 px wide).

**B10. Input quirks.**
`maxlength="4"` truncates *before* trimming, so pasting " 1UBQ" (leading space) keeps " 1UB" → format error.

**B11. Accessibility.**
Neither canvas is reachable by keyboard or a screen reader, so you can't select a residue without a mouse or touch.
The tour dialog doesn't move focus into itself. The chip descriptions live in `title`, which touch users never see.

**B12. Dark mode contrast (unverified).**
Region fills use the colour plus `22` alpha (≈13%), which may be nearly invisible on the dark panel.

**B13. Tour popup overlaps content.**
It's fixed to the bottom-right at up to 380 px wide. On a laptop, step 3 scrolls to the twist panel,
and the popup may cover the 3D stage you're supposed to look at.

**Checked and fine:**
- Bad IDs are rejected before any request.
- 1BNA (DNA only) → 0 residues → "might be made only of DNA or RNA" message.
- 2K39 (NMR) → model 1 only, 76 residues.
- 4HHB (4 chains) → no angles across chain boundaries, 8 null angles = 4 chains × 2 ends.
- Insertion codes and altLocs handled.
- RCSB 404s *do* carry `access-control-allow-origin: *`, so the browser sees a genuine 404 rather than a network error.

---

## 3. Text a high schooler might not understand

- **"Ramachandran plot"** is used as a panel heading with no explanation except in the tour. Suggest a subtitle like "map of twist angles".
- **"chain A"** is never explained. Insulin says "102 amino acids in 4 chains", but insulin is 2 chains; the file holds 2 copies. A sharp student will ask.
- **α / β / φ / ψ** in the legend and tooltip appear without words ("α-helix" is OK once you know it, but the tooltip "φ −61° · ψ −41°" is bare).
- **"error 503"** in the server-error message.
- **The experts line**: "Our classification agrees with the scientists' labels for 68%". *Which* labels, and why not 100%? The explanation is hidden in a hover `title`.
- **Footer**: "Colours come from simplified twist-angle boxes" means nothing before the tour.
- **Warning text**: "may only list the central atom of each amino acid" is OK, but "twists" vs "angles" vs "dihedral" are used interchangeably across the UI.
- **Amino acid notes**: "can switch between charged and neutral", "a common spot for the cell to attach 'on/off' tags" (serine). Fine for most readers, borderline for some.

---

## 4. Things that will be hard to explain in the oral exam

1. **Why `atan2(|b2|·b1·n2, n1·n2)` and not `acos`**, and specifically why multiplying by `|b2|` makes the two arguments comparable.
2. **The NeRF `placeAtom`** in `tests/helpers/buildBackbone.js`: the local frame (bc, n, m) and why `d = [−bond·cos θ, bond·sin θ·cos τ, bond·sin θ·sin τ]`.
3. **Why the tests prove anything:** build with known angles, measure, compare. Know that building never calls `dihedral()`.
4. **Two distance thresholds:** 2.0 Å (C–N, for angles) vs 4.2 Å (CA–CA, for sticks). Why they differ.
5. **Why agreement is only 60–77%:** single-residue angles vs scientists labelling whole stretches; helix ends; the generous sheet box (B3).
6. **InstancedMesh:** one draw call, a matrix per instance, `setMatrixAt` / `setColorAt` and the `needsUpdate` flags.
7. **Raycasting:** converting mouse pixels to "normalised device coordinates" (−1…1), and what `instanceId` is.
8. **HiDPI canvas:** why the canvas is drawn at 2× and then `setTransform(dpr…)`.
9. **`loadToken`:** what a race condition is and how a counter fixes it.
10. **Why ψ wraps:** the sheet region has two boxes because +180° and −180° are the same twist.

---

## 5. Changed since this review (UI redesign, 2026-12-01)

Side effects of the redesign that touch items above:
- **B4:** after a failed load, the input now goes back to the protein that's still shown. (The hash can still be wrong.)
- **B5:** blank chain IDs now say "its chain" in the missing-angle text. (The card header still says "chain ?".)
- **B10:** `maxlength` raised to 6, so a pasted ID with a stray space survives trimming.
- **B13:** the tour card moves to the top while it explains the bottom (twist) panel.
- **B11 (keyboard):** you can now select residues without a mouse (← → Enter). The canvases are still invisible to screen readers.
- **New:** the ribbon's shape comes from our own classification, so B3's over-counted "sheets" also show up as false arrows in loops.

## 6. Fixed (2026-12-02)

- **B1 fixed:** on a 404, the app asks the PDB catalogue whether the ID exists. Giant entries (4V6X) now say "real, but too big for this app"; made-up IDs (0XYZ) still say "no protein". Tested with a fake fetch and checked live.
- **B2 fixed:** selenomethionine (MSE) HETATM lines are kept. 1EMA null angles: 12 → 4 (the chromophore gap + chain ends). Tested.
- **B3 fixed (mostly):** sheet box tightened to φ ≤ −90°, ψ ≥ 100°, chosen by measuring 15 box sizes against the scientists' labels.

| Protein | Sheet before → after | Agreement before → after | Ribbon arrows with no expert sheet |
|---|---|---|---|
| 1UBQ | 57% → 38% | 68% → 73% | 0 |
| 4HHB | 8% → 3% | 77% → 79% | 0 (was the worst case) |
| 1EMA | 69% → 51% | 65% → 67% | 1 of 12 |
| 4INS | 31% → 23% | 62% → 69% | 3 of 5 |
| 2K39 | 55% → 39% | 61% → 66% | 0 |

  Insulin's remaining "extra" arrows are stretched strands that pair with the *other copy* of insulin in the crystal, which the file's labels don't count. A good exam answer, not a bug.
- **B5 fixed:** card header leaves out "chain" when the file gives no chain letter.
- **New bug found and fixed:** `fetchPdb` dropped `hasExpertLabels`, so the "agrees with the scientists" line and the per-residue scientists' label never appeared in the browser. Now returned and tested; checked in Chrome (4HHB 79%, 1EMA 67%).
- **Still open (minor):** B6 (NMR downloads are big), B7 (chips not disabled while loading), B8, B11 (screen readers), B12 unverified.
