'use strict';
// A contact file (vCard 3.0) from a person. Every phone and address book reads this one. Values are escaped, lines are folded at 75 bytes, and
// lines end in CRLF as the format says.
const esc = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = []; let cur = '', bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { parts.push(cur); cur = ' '; bytes = 1; limit = 75; }
    cur += ch; bytes += n;
  }
  parts.push(cur);
  return parts.join('\r\n');
}

/** person: the card's person object. Returns the .vcf text. */
function toVCard(person, { cardUrl = '', note = '', photo = '' } = {}) {
  const p = person ?? {};
  const name = String(p.name ?? '').trim();
  const bits = name.split(/\s+/).filter(Boolean);
  const family = bits.length > 1 ? bits[bits.length - 1] : '';
  const given = bits.length > 1 ? bits.slice(0, -1).join(' ') : bits[0] ?? '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(family)};${esc(given)};;;`, `FN:${esc(name || p.company || 'Contact')}`];
  if (p.company) lines.push(`ORG:${esc(p.company)}`);
  if (p.title) lines.push(`TITLE:${esc(p.title)}`);
  if (p.phone) lines.push(`TEL;TYPE=CELL:${esc(p.phone)}`);
  if (p.email) lines.push(`EMAIL;TYPE=INTERNET:${esc(p.email)}`);
  if (p.website) lines.push(`URL:${esc(p.website)}`);
  if (p.portfolio) lines.push(`URL;TYPE=portfolio:${esc(p.portfolio)}`);
  if (p.video) lines.push(`URL;TYPE=video:${esc(p.video)}`);
  if (p.location) lines.push(`ADR;TYPE=WORK:;;${esc(p.location)};;;;`);
  for (const s of p.social ?? []) lines.push(`X-SOCIALPROFILE;TYPE=${esc(String(s.kind).toLowerCase())}:${esc(s.url)}`);
  if (cardUrl) lines.push(`URL;TYPE=card:${esc(cardUrl)}`);
  if (note) lines.push(`NOTE:${esc(note)}`);
  const picture = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+=*)$/.exec(photo);
  if (picture) lines.push(`PHOTO;ENCODING=b;TYPE=${picture[1].toUpperCase()}:${picture[2]}`);
  lines.push('END:VCARD');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** A safe file name for the contact file. */
const vcardFileName = (person) => `${String(person?.name || 'contact').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'contact'}.vcf`;

module.exports = { toVCard, vcardFileName };
