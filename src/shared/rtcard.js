'use strict';
// The card file (.rtcard): a zip with card.json and, later, the card's pictures under images/. Reading one never trusts its names or
// sizes: only the names below are taken, and a file that is too big or too crowded is refused whole.
const { zipSync, unzipSync, strToU8, strFromU8 } = require('fflate');
const { cleanCard } = require('./card');

const LIMITS = { files: 50, file: 10 * 1024 * 1024, total: 30 * 1024 * 1024 };
const OKAY = /^(card\.json|images\/[A-Za-z0-9][A-Za-z0-9._-]{0,80})$/;

function packCard(card, images = {}) {
  const c = cleanCard(card);
  const files = { 'card.json': strToU8(JSON.stringify(c, null, 2)) };
  for (const [name, bytes] of Object.entries(images)) { if (!OKAY.test(`images/${name}`)) throw new Error(`Picture name not allowed: ${name}`); files[`images/${name}`] = bytes; }
  return zipSync(files, { level: 6 });
}

function unpackCard(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > LIMITS.total) throw new Error('That is not a TapDex card file.');
  let count = 0, total = 0, bad = null;
  let files;
  try {
    files = unzipSync(bytes, { filter: (f) => {
      count += 1; total += f.originalSize;
      if (count > LIMITS.files || f.originalSize > LIMITS.file || total > LIMITS.total) { bad = bad ?? 'This card file is too big or has too many files.'; return false; }
      if (!OKAY.test(f.name)) { bad = bad ?? 'This card file has a file it should not have.'; return false; }
      return true;
    } });
  } catch { throw new Error('That is not a TapDex card file.'); }
  if (bad) throw new Error(bad);
  if (!files['card.json']) throw new Error('This card file has no card in it.');
  let raw;
  try { raw = JSON.parse(strFromU8(files['card.json'])); } catch { throw new Error('The card in this file is damaged.'); }
  const images = {}; for (const [n, b] of Object.entries(files)) if (n.startsWith('images/')) images[n.slice(7)] = b;
  return { card: cleanCard(raw), images };
}

module.exports = { packCard, unpackCard, LIMITS };
