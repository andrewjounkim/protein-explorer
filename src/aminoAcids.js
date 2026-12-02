// aminoAcids.js — friendly names for the 20 building blocks of proteins.
//
// PDB files name each amino acid with a 3-letter code (ALA, GLY, ...).
// Beginners need the real name plus one memorable fact.

const AMINO_ACIDS = {
  ALA: { name: 'Alanine', note: 'small and simple; it loves to be in helices' },
  ARG: { name: 'Arginine', note: 'long and positively charged; it often sits on the surface, touching water' },
  ASN: { name: 'Asparagine', note: 'often found in tight turns of the chain' },
  ASP: { name: 'Aspartic acid', note: 'negatively charged; it often grabs metal ions or other molecules' },
  CYS: { name: 'Cysteine', note: 'contains sulfur; two cysteines can lock together like a staple' },
  GLN: { name: 'Glutamine', note: 'a medium-sized, water-friendly amino acid' },
  GLU: { name: 'Glutamic acid', note: 'negatively charged and common in helices' },
  GLY: { name: 'Glycine', note: "the smallest and most flexible; it can bend where others can't" },
  HIS: { name: 'Histidine', note: 'can switch between charged and neutral, so it often does the chemistry in enzymes' },
  ILE: { name: 'Isoleucine', note: 'oily (avoids water), so it usually hides inside the protein; likes sheets' },
  LEU: { name: 'Leucine', note: 'oily and very common; a favorite in helices' },
  LYS: { name: 'Lysine', note: 'long and positively charged; usually on the surface' },
  MET: { name: 'Methionine', note: 'contains sulfur, and is usually the first amino acid of a new protein' },
  PHE: { name: 'Phenylalanine', note: 'has a flat ring; oily, so it hides inside the protein' },
  PRO: { name: 'Proline', note: 'its ring locks φ near −65°, so it breaks helices' },
  SER: { name: 'Serine', note: 'small and water-friendly; a common spot for the cell to attach "on/off" tags' },
  THR: { name: 'Threonine', note: 'small and water-friendly; it prefers sheets' },
  TRP: { name: 'Tryptophan', note: 'the biggest one, with a double ring' },
  TYR: { name: 'Tyrosine', note: 'has a ring with a water-friendly tip' },
  VAL: { name: 'Valine', note: 'oily and branched; it fits nicely into sheets' },
  // Selenomethionine: methionine with selenium swapped in for sulfur, which
  // scientists use as a trick to help solve a structure.
  MSE: { name: 'Selenomethionine', note: 'methionine with selenium instead of sulfur, a lab trick for solving structures' },
};

/** Plain-English name, or the raw code if we don't know it. */
export function aaName(code) {
  return AMINO_ACIDS[code?.toUpperCase?.()]?.name ?? code ?? 'Unknown';
}

/** One beginner-friendly fact, or a generic fallback. */
export function aaNote(code) {
  return (
    AMINO_ACIDS[code?.toUpperCase?.()]?.note ??
    'an unusual or modified building block that isn\'t one of the standard 20'
  );
}
