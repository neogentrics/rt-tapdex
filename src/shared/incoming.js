'use strict';
// Someone's card or contact arriving from outside: a scanned or pasted code, a link, or a file. All of it is a stranger's input, so it
// is read here and then cleaned again by whoever keeps it.
const { readLink } = require('./link');
const { fromVCard } = require('./vcard');
const { unpackCard, LIMITS } = require('./rtcard');
const { cleanCard } = require('./card');

/** Text from a QR code or a paste: { card } for a TapDex card link, { person, notes } for a contact. */
function readText(text) {
  const t = String(text ?? '').trim();
  if (/^(BEGIN:VCARD|MECARD:)/i.test(t)) return fromVCard(t);
  if (/^https:\/\/\S+#[cd]=/.test(t)) return { card: readLink(t).card };
  throw new Error('That is not a TapDex card link or a contact.');
}

/** A .rtcard or .vcf file's bytes. */
function readFile(bytes) {
  if (bytes.length > LIMITS.total) throw new Error('That file is too big to be a card.');
  const head = new TextDecoder().decode(bytes.subarray(0, 40)).replace(/^\uFEFF/, '').trimStart();
  if (/^BEGIN:VCARD/i.test(head)) return fromVCard(new TextDecoder().decode(bytes));
  let card;
  try { card = unpackCard(bytes).card; } catch { throw new Error('That file is not a TapDex card or a contact file.'); }
  return { card: cleanCard(card) };
}

/** What may be opened outside the app: web pages, and writing or calling to someone on a card. Nothing that carries extra commands. */
const isOpenable = (u) => typeof u === 'string' && u.length <= 4000 && (/^https:\/\/[^\s]+$/.test(u) || /^mailto:[^\s?&#%,;:]+@[^\s?&#%,;:]+$/.test(u) || /^(tel|sms):\+?[0-9*]{2,30}$/.test(u));

module.exports = { readText, readFile, isOpenable };
