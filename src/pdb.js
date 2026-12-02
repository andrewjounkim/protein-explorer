// pdb.js — download a protein from the Protein Data Bank (PDB) and read it.
//
// A PDB file is plain text, one atom per line. It is FIXED-COLUMN: every field
// lives at an exact character position, decided back in the punch-card era.
// We must NOT split on spaces, because neighbouring fields can touch with no
// space between them (e.g. a big negative coordinate like "-100.123-45.678").

// Official column positions, written 1-based like the PDB documentation.
// slice() is 0-based and end-exclusive, so slice(start - 1, end) reads them.
const COLS = {
  record: [1, 6],
  name: [13, 16],
  altLoc: [17, 17],
  resName: [18, 20],
  chain: [22, 22],
  resSeq: [23, 26],
  iCode: [27, 27],
  x: [31, 38],
  y: [39, 46],
  z: [47, 54],
};

function col(line, field) {
  const [start, end] = COLS[field];
  return line.slice(start - 1, end);
}

// The protein "backbone" is the repeating chain N–CA–C, N–CA–C, ... that runs
// through every amino acid. Those three atoms are all we need for the twist
// angles φ and ψ, so we throw every other atom (side chains, oxygen) away.
const BACKBONE = new Set(['N', 'CA', 'C']);

// A few amino acids are slightly modified versions of the standard ones, and
// files list them as HETATM ("other stuff") even though they sit right inside
// the chain. The common one is selenomethionine (MSE): methionine with a
// selenium atom swapped in for sulfur, a lab trick that helps X-ray
// experiments. Its backbone is completely normal, so we keep it. Skipping it
// would punch a fake hole in the chain (GFP, 1EMA, has four of them).
const MODIFIED_AMINO_ACIDS = new Set(['MSE']);

/**
 * Turn the text of a PDB file into a list of amino acids ("residues").
 * @returns {{ title: string, residues: Array<{chain, resSeq, iCode, resName, atoms}> }}
 */
export function parsePdb(text) {
  const titleParts = [];
  const residues = [];
  const expertRanges = []; // scientists' HELIX / SHEET labels (see below)
  // Look up a residue by "chain|number|insertion code" so atoms join the right one.
  const byKey = new Map();

  for (const line of text.split(/\r?\n/)) {
    const record = col(line, 'record').trim();

    // TITLE can span several lines; the text starts at column 11.
    if (record === 'TITLE') {
      titleParts.push(line.slice(10).trim());
      continue;
    }

    if (record === 'HELIX') {
      expertRanges.push(readRange(line, 'helix', HELIX_COLS));
      continue;
    }
    if (record === 'SHEET') {
      expertRanges.push(readRange(line, 'sheet', SHEET_COLS));
      continue;
    }

    // NMR experiments store many slightly different copies ("models") of the
    // same protein. We only want the first one, so stop at its end.
    if (record === 'ENDMDL') break;

    // Only real protein atoms. HETATM lines are "other stuff": water,
    // metal ions, drug molecules, and so on. The exception is a modified
    // amino acid that is part of the chain (see MODIFIED_AMINO_ACIDS).
    const isModifiedAminoAcid =
      record === 'HETATM' && MODIFIED_AMINO_ACIDS.has(col(line, 'resName').trim());
    if (record !== 'ATOM' && !isModifiedAminoAcid) continue;

    const name = col(line, 'name').trim();
    if (!BACKBONE.has(name)) continue;

    // Sometimes the scientists saw an atom in two places ("alternate
    // locations" A and B). Keep one version so each atom appears once.
    const altLoc = col(line, 'altLoc');
    if (altLoc !== ' ' && altLoc !== 'A') continue;

    const chain = col(line, 'chain').trim();
    const resSeq = parseInt(col(line, 'resSeq'), 10);
    // Insertion codes (52, 52A, 52B...) let a lab add residues without
    // renumbering everything, so they're part of a residue's identity.
    const iCode = col(line, 'iCode').trim();
    const key = `${chain}|${resSeq}|${iCode}`;

    let residue = byKey.get(key);
    if (!residue) {
      residue = { chain, resSeq, iCode, resName: col(line, 'resName').trim(), atoms: {} };
      byKey.set(key, residue);
      residues.push(residue); // file order = order along the chain
    }

    // If an atom somehow appears twice, the first one wins.
    if (!residue.atoms[name]) {
      residue.atoms[name] = [
        parseFloat(col(line, 'x')),
        parseFloat(col(line, 'y')),
        parseFloat(col(line, 'z')),
      ];
    }
  }

  labelFromExperts(residues, expertRanges);

  return {
    title: titleParts.join(' ').replace(/\s+/g, ' ').trim(),
    residues,
    hasExpertLabels: expertRanges.length > 0,
  };
}

// HELIX and SHEET records are the scientists' own labels: "residues 23 to 34
// of chain A form a helix". Their column positions (1-based, inclusive):
const HELIX_COLS = { startChain: 20, startSeq: [22, 25], startICode: 26, endSeq: [34, 37], endICode: 38 };
const SHEET_COLS = { startChain: 22, startSeq: [23, 26], startICode: 27, endSeq: [34, 37], endICode: 38 };

function readRange(line, type, cols) {
  const at = (c) => line.slice(c - 1, c).trim();
  const num = ([s, e]) => parseInt(line.slice(s - 1, e), 10);
  return {
    type, // 'helix' or 'sheet'
    chain: at(cols.startChain),
    start: `${num(cols.startSeq)}|${at(cols.startICode)}`,
    end: `${num(cols.endSeq)}|${at(cols.endICode)}`,
  };
}

// Give each residue an `expert` label: 'helix', 'sheet' or null (neither).
// A range runs from its start residue to its end residue IN FILE ORDER,
// which handles insertion codes (52, 52A, 53...) correctly.
function labelFromExperts(residues, ranges) {
  for (const r of residues) r.expert = null;
  if (ranges.length === 0) return;

  const indexOf = new Map(residues.map((r, i) => [`${r.chain}|${r.resSeq}|${r.iCode}`, i]));
  for (const range of ranges) {
    const from = indexOf.get(`${range.chain}|${range.start}`);
    const to = indexOf.get(`${range.chain}|${range.end}`);
    if (from === undefined || to === undefined || from > to) continue;
    for (let i = from; i <= to; i++) {
      if (residues[i].chain === range.chain) residues[i].expert = range.type;
    }
  }
}

/** A PDB ID is a digit followed by 3 letters or digits, like 1UBQ. */
export function isValidPdbId(id) {
  return typeof id === 'string' && /^[0-9][A-Za-z0-9]{3}$/.test(id);
}

/**
 * Download a protein by ID and parse it.
 * `fetchFn` is swappable so tests can pretend to be the internet.
 * Every error message is written for a beginner, because it's shown on screen.
 * @returns {Promise<{ id, title, residues, hasExpertLabels }>}
 */
export async function fetchPdb(id, fetchFn = fetch) {
  const clean = String(id ?? '').trim().toUpperCase();

  // Check the format before touching the network, so typos fail instantly.
  if (!isValidPdbId(clean)) {
    throw new Error(
      `"${String(id ?? '').trim()}" isn't a protein ID. IDs are 4 characters: a number then 3 letters or numbers, like 1UBQ.`
    );
  }

  let response;
  try {
    response = await fetchFn(`https://files.rcsb.org/download/${clean}.pdb`);
  } catch {
    // fetch only throws when no answer arrived at all: offline, blocked,
    // or a server reply the browser refused to show us.
    throw new Error(
      `Couldn't download ${clean}. Either that ID doesn't exist, or the Protein Data Bank can't be reached right now. Check your internet and try again.`
    );
  }

  if (response.status === 404) {
    // A 404 has two possible meanings. Either the ID really doesn't exist, or
    // it's a giant structure (like a ribosome) that is too big for the old
    // .pdb file format, so only the newer format exists. Ask the PDB's
    // catalogue which one it is, so we don't claim a real protein is missing.
    if (await entryExists(clean, fetchFn)) {
      throw new Error(
        `${clean} is real, but it's too big for this app. Giant structures are only stored in a newer file format that this app doesn't read. Try a smaller one, like 4HHB.`
      );
    }
    throw new Error(
      `There's no protein with the ID ${clean}. Try one of the examples, like 1UBQ.`
    );
  }
  if (!response.ok) {
    throw new Error(
      `The Protein Data Bank had a problem sending ${clean} (error ${response.status}). Please try again in a minute.`
    );
  }

  const { title, residues, hasExpertLabels } = parsePdb(await response.text());

  // DNA/RNA-only entries have no N–CA–C backbone, so nothing would show up.
  if (residues.length < 3) {
    throw new Error(
      `${clean} doesn't contain enough protein to draw. It might be made only of DNA or RNA. Try another ID.`
    );
  }

  return { id: clean, title, residues, hasExpertLabels };
}

// Does the PDB's catalogue know this ID? If the check itself fails (offline,
// error), answer "no" and fall back to the plain "doesn't exist" message.
async function entryExists(id, fetchFn) {
  try {
    const res = await fetchFn(`https://data.rcsb.org/rest/v1/core/entry/${id}`);
    return res.ok;
  } catch {
    return false;
  }
}
