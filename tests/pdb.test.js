import { describe, it, expect } from 'vitest';
import { parsePdb, isValidPdbId, fetchPdb } from '../src/pdb.js';

// These first lines are copied exactly from the real 1UBQ file (ubiquitin),
// trailing spaces included, so we test against genuine PDB formatting.
const UBQ = [
  'TITLE     STRUCTURE OF UBIQUITIN REFINED AT 1.8 ANGSTROMS RESOLUTION            ',
  'ATOM      1  N   MET A   1      27.340  24.430   2.614  1.00  9.67           N  ',
  'ATOM      2  CA  MET A   1      26.266  25.413   2.842  1.00 10.38           C  ',
  'ATOM      3  C   MET A   1      26.913  26.639   3.531  1.00  9.62           C  ',
  'ATOM      4  O   MET A   1      27.886  26.463   4.263  1.00  9.62           O  ',
  'ATOM      5  CB  MET A   1      25.112  24.880   3.649  1.00 13.77           C  ',
  'ATOM      9  N   GLN A   2      26.335  27.770   3.258  1.00  9.27           N  ',
  'ATOM     10  CA  GLN A   2      26.850  29.021   3.898  1.00  9.07           C  ',
  'ATOM     11  C   GLN A   2      26.100  29.253   5.202  1.00  8.72           C  ',
  'ATOM     12  O   GLN A   2      24.865  29.024   5.330  1.00  8.22           O  ',
].join('\n');

// Build a fixed-column ATOM/HETATM line by hand for edge cases.
function atomLine({ record = 'ATOM', serial = 1, name, altLoc = ' ', resName = 'ALA',
  chain = 'A', resSeq, iCode = ' ', x = 0, y = 0, z = 0 }) {
  const n = name.length < 4 ? ` ${name}`.padEnd(4) : name;
  return (
    record.padEnd(6) +
    String(serial).padStart(5) + ' ' +
    n + altLoc + resName.padStart(3) + ' ' + chain +
    String(resSeq).padStart(4) + iCode + '   ' +
    x.toFixed(3).padStart(8) + y.toFixed(3).padStart(8) + z.toFixed(3).padStart(8) +
    '  1.00  0.00'
  );
}

describe('parsePdb on real 1UBQ lines', () => {
  const { title, residues } = parsePdb(UBQ);

  it('reads the title', () => {
    expect(title).toBe('STRUCTURE OF UBIQUITIN REFINED AT 1.8 ANGSTROMS RESOLUTION');
  });

  it('groups atoms into residues in file order', () => {
    expect(residues).toHaveLength(2);
    expect(residues[0]).toMatchObject({ chain: 'A', resSeq: 1, iCode: '', resName: 'MET' });
    expect(residues[1]).toMatchObject({ chain: 'A', resSeq: 2, resName: 'GLN' });
  });

  it('reads coordinates from the fixed columns', () => {
    expect(residues[0].atoms.N).toEqual([27.34, 24.43, 2.614]);
    expect(residues[0].atoms.CA).toEqual([26.266, 25.413, 2.842]);
    expect(residues[1].atoms.C).toEqual([26.1, 29.253, 5.202]);
  });

  it('keeps only backbone atoms N, CA, C (drops O and side chains)', () => {
    expect(Object.keys(residues[0].atoms).sort()).toEqual(['C', 'CA', 'N']);
  });
});

describe('parsePdb edge cases', () => {
  it('keeps altLoc A and drops altLoc B', () => {
    const text = [
      atomLine({ name: 'CA', altLoc: 'A', resSeq: 5, x: 1 }),
      atomLine({ name: 'CA', altLoc: 'B', resSeq: 5, x: 9 }),
    ].join('\n');
    const { residues } = parsePdb(text);
    expect(residues).toHaveLength(1);
    expect(residues[0].atoms.CA[0]).toBe(1);
  });

  it('skips HETATM records such as water', () => {
    const text = [
      atomLine({ name: 'CA', resSeq: 1 }),
      atomLine({ record: 'HETATM', name: 'O', resName: 'HOH', resSeq: 101 }),
      // A calcium ion is literally named "CA" — it must not become a residue.
      atomLine({ record: 'HETATM', name: 'CA', resName: 'CA', resSeq: 102 }),
    ].join('\n');
    const { residues } = parsePdb(text);
    expect(residues.map((r) => r.resSeq)).toEqual([1]);
  });

  it('keeps selenomethionine (MSE), a modified amino acid stored as HETATM', () => {
    const text = [
      atomLine({ name: 'CA', resSeq: 1 }),
      atomLine({ record: 'HETATM', name: 'N', resName: 'MSE', resSeq: 2 }),
      atomLine({ record: 'HETATM', name: 'CA', resName: 'MSE', resSeq: 2 }),
      atomLine({ record: 'HETATM', name: 'C', resName: 'MSE', resSeq: 2 }),
      atomLine({ name: 'CA', resSeq: 3 }),
    ].join('\n');
    const { residues } = parsePdb(text);
    expect(residues.map((r) => r.resSeq)).toEqual([1, 2, 3]);
    expect(residues[1].resName).toBe('MSE');
    expect(Object.keys(residues[1].atoms).sort()).toEqual(['C', 'CA', 'N']);
  });

  it('stops at the first ENDMDL (first NMR model only)', () => {
    const text = [
      'MODEL        1',
      atomLine({ name: 'CA', resSeq: 1 }),
      'ENDMDL',
      'MODEL        2',
      atomLine({ name: 'CA', resSeq: 2 }),
      'ENDMDL',
    ].join('\n');
    expect(parsePdb(text).residues.map((r) => r.resSeq)).toEqual([1]);
  });

  it('treats insertion codes as separate residues', () => {
    const text = [
      atomLine({ name: 'CA', resSeq: 52 }),
      atomLine({ name: 'CA', resSeq: 52, iCode: 'A' }),
    ].join('\n');
    const { residues } = parsePdb(text);
    expect(residues.map((r) => r.iCode)).toEqual(['', 'A']);
  });

  it('separates the same number in different chains', () => {
    const text = [
      atomLine({ name: 'CA', chain: 'A', resSeq: 1 }),
      atomLine({ name: 'CA', chain: 'B', resSeq: 1 }),
    ].join('\n');
    expect(parsePdb(text).residues.map((r) => r.chain)).toEqual(['A', 'B']);
  });

  it('reads touching negative coordinates (why we use columns, not spaces)', () => {
    // y fills all 8 of its columns, so it runs straight into x: "-10.500-100.123"
    const line = atomLine({ name: 'CA', resSeq: 1, x: -10.5, y: -100.123, z: -1 });
    expect(line).toContain('-10.500-100.123');
    expect(line.split(/\s+/)).not.toContain('-100.123'); // splitting on spaces would break
    expect(parsePdb(line).residues[0].atoms.CA).toEqual([-10.5, -100.123, -1]);
  });

  it('joins multi-line titles', () => {
    const text = 'TITLE     THE FIRST PART\nTITLE    2 AND THE SECOND PART';
    expect(parsePdb(text).title).toBe('THE FIRST PART AND THE SECOND PART');
  });
});

describe('expert HELIX / SHEET labels', () => {
  // Real HELIX/SHEET lines from 1UBQ, plus atoms for residues 1–40 of chain A.
  const text = [
    'HELIX    1  H1 ILE A   23  GLU A   34  1                                  12    ',
    'SHEET    2 BET 5 MET A   1  THR A   7 -1',
    ...Array.from({ length: 40 }, (_, k) => atomLine({ name: 'CA', resSeq: k + 1 })),
  ].join('\n');
  const parsed = parsePdb(text);
  const label = (seq) => parsed.residues.find((r) => r.resSeq === seq).expert;

  it('marks residues inside a HELIX range, ends included', () => {
    expect([label(22), label(23), label(30), label(34), label(35)]).toEqual([
      null, 'helix', 'helix', 'helix', null,
    ]);
  });

  it('marks residues inside a SHEET range', () => {
    expect([label(1), label(7), label(8)]).toEqual(['sheet', 'sheet', null]);
  });

  it('reports whether the file had any labels', () => {
    expect(parsed.hasExpertLabels).toBe(true);
    expect(parsePdb(atomLine({ name: 'CA', resSeq: 1 })).hasExpertLabels).toBe(false);
  });
});

describe('isValidPdbId', () => {
  it.each(['1UBQ', '4hhb', '1EMA', '9ZZZ'])('accepts %s', (id) => {
    expect(isValidPdbId(id)).toBe(true);
  });
  it.each(['', 'UBQ1', '1UB', '1UBQQ', '1UB!', null, undefined])('rejects %s', (id) => {
    expect(isValidPdbId(id)).toBe(false);
  });
});

describe('fetchPdb', () => {
  // A fake "internet": returns whatever response we choose, records the URL.
  // `catalogueStatus` is what the PDB's catalogue (data.rcsb.org) answers.
  const fakeFetch = (status, body = '', catalogueStatus = 404) => {
    const calls = [];
    const fn = async (url) => {
      calls.push(url);
      const s = url.includes('data.rcsb.org') ? catalogueStatus : status;
      return { ok: s >= 200 && s < 300, status: s, text: async () => body };
    };
    fn.calls = calls;
    return fn;
  };

  const threeResidues = [1, 2, 3].map((n) => atomLine({ name: 'CA', resSeq: n })).join('\n');

  it('downloads the uppercase ID and returns parsed residues', async () => {
    const f = fakeFetch(200, threeResidues);
    const result = await fetchPdb(' 1ubq ', f);
    expect(f.calls).toEqual(['https://files.rcsb.org/download/1UBQ.pdb']);
    expect(result.id).toBe('1UBQ');
    expect(result.residues).toHaveLength(3);
    expect(result.hasExpertLabels).toBe(false);
  });

  it("passes on whether the file had the scientists' labels", async () => {
    const helix = 'HELIX    1   1 ALA A    1  ALA A    3  1                                   3';
    const result = await fetchPdb('1UBQ', fakeFetch(200, `${helix}\n${threeResidues}`));
    expect(result.hasExpertLabels).toBe(true);
  });

  it('rejects a bad ID before any network call', async () => {
    const f = fakeFetch(200, threeResidues);
    await expect(fetchPdb('hello', f)).rejects.toThrow(/like 1UBQ/);
    expect(f.calls).toHaveLength(0);
  });

  it('explains a 404 and suggests an example', async () => {
    await expect(fetchPdb('0XYZ', fakeFetch(404))).rejects.toThrow(/no protein with the ID 0XYZ.*examples/);
  });

  it('says a giant structure is real but too big, instead of "doesn\'t exist"', async () => {
    // 4V6X (a ribosome) has no .pdb file, but the catalogue knows it.
    const f = fakeFetch(404, '', 200);
    await expect(fetchPdb('4V6X', f)).rejects.toThrow(/4V6X is real, but it's too big/);
    expect(f.calls[1]).toBe('https://data.rcsb.org/rest/v1/core/entry/4V6X');
  });

  it('explains a network failure', async () => {
    const offline = async () => { throw new TypeError('Failed to fetch'); };
    await expect(fetchPdb('1UBQ', offline)).rejects.toThrow(
      "Couldn't download 1UBQ. Either that ID doesn't exist, or the Protein Data Bank can't be reached right now"
    );
  });

  it('explains other server errors', async () => {
    await expect(fetchPdb('1UBQ', fakeFetch(503))).rejects.toThrow(/error 503/);
  });

  it('explains DNA/RNA-only entries (fewer than 3 residues)', async () => {
    await expect(fetchPdb('1BNA', fakeFetch(200, 'TITLE     DNA\n'))).rejects.toThrow(/DNA or RNA/);
  });
});
