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

/** The contact itself, for a QR code: any phone camera offers to save it, with no web page. The long extras go if the code would get too fine. */
function qrContact(person) {
  const full = toVCard(person);
  if (new TextEncoder().encode(full).length <= 900) return full;
  const p = person ?? {};
  return toVCard({ name: p.name, company: p.company, title: p.title, phone: p.phone, email: p.email, website: p.website });
}

/** The contact as plain lines, for a message or an email. */
function contactText(person) {
  const p = person ?? {};
  return [p.name, p.title, p.company, p.phone, p.email, p.website, p.portfolio, p.video, p.location, ...(p.social ?? []).filter((s) => s.url).map((s) => `${s.kind}: ${s.url}`)].filter(Boolean).join('\n');
}

// ---------- reading a contact that came from outside (a .vcf file, or a QR code made by another app) ----------
const unesc = (v) => v.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const parts = (v) => v.split(/(?<!\\);/).map((x) => unesc(x).trim());
const quoted = (v) => { const bytes = []; for (let i = 0; i < v.length; i += 1) { if (v[i] === '=' && /^[0-9A-F]{2}$/i.test(v.slice(i + 1, i + 3))) { bytes.push(parseInt(v.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(...new TextEncoder().encode(v[i])); } return new TextDecoder().decode(new Uint8Array(bytes)); };
const KINDS = { linkedin: 'LinkedIn', instagram: 'Instagram', facebook: 'Facebook', x: 'X', twitter: 'X', youtube: 'YouTube', tiktok: 'TikTok', github: 'GitHub' };

/** The first contact in a vCard (2.1, 3.0 or 4.0) or a MECARD code: { person, notes }. */
function fromVCard(text) {
  const source = String(text ?? '').slice(0, 2_000_000).trim();
  if (/^MECARD:/i.test(source)) return fromMeCard(source.slice(7));
  if (!/^BEGIN:VCARD/i.test(source)) throw new Error('That is not a contact.');
  // Long lines are folded: a line starting with a space carries on the one before. Old quoted-printable lines end in "=" instead.
  const lines = source.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').replace(/(ENCODING=QUOTED-PRINTABLE[^\n]*?)=\n/gi, '$1').split('\n');
  const person = { social: [] }; const notes = []; let cell = false;
  for (const line of lines) {
    if (/^END:VCARD/i.test(line)) break;
    const at = line.indexOf(':'); if (at < 0) continue;
    const [rawName, ...params] = line.slice(0, at).split(';');
    const name = rawName.replace(/^item\d+\./i, '').toUpperCase(), kinds = params.join(';').toLowerCase();
    let v = line.slice(at + 1); if (kinds.includes('quoted-printable')) v = quoted(v);
    if (!v.trim()) continue;
    if (name === 'FN') person.name = unesc(v).trim();
    else if (name === 'N') { const [family, given, middle] = parts(v); person.fromN = [given, middle, family].filter(Boolean).join(' '); }
    else if (name === 'ORG') person.company = parts(v)[0];
    else if (name === 'TITLE') person.title = unesc(v).trim();
    else if (name === 'TEL') { const isCell = kinds.includes('cell'); if (!person.phone || (isCell && !cell)) { person.phone = unesc(v).replace(/^tel:/i, '').trim(); cell = isCell; } }
    else if (name === 'EMAIL') person.email ||= unesc(v).trim();
    else if (name === 'URL') { const url = unesc(v).trim(); if (/type=portfolio/.test(kinds)) person.portfolio = url; else if (/type=video/.test(kinds)) person.video = url; else if (!/type=card/.test(kinds)) person.website ||= url; }
    else if (name === 'ADR') person.location ||= parts(v).filter(Boolean).join(', ');
    else if (name === 'NOTE') notes.push(unesc(v));
    else if (name === 'X-SOCIALPROFILE') { const kind = KINDS[/type=([a-z]+)/.exec(kinds)?.[1]] ?? 'Other'; person.social.push({ kind, url: unesc(v).trim() }); }
  }
  person.name ||= person.fromN; delete person.fromN;
  return checked(person, notes.join('\n'));
}
function fromMeCard(body) {
  const person = { social: [] }; let notes = '';
  for (const field of body.split(/(?<!\\);/)) {
    const at = field.indexOf(':'); if (at < 0) continue;
    const name = field.slice(0, at).toUpperCase(), v = field.slice(at + 1).replace(/\\(.)/g, '$1').trim();
    if (name === 'N') person.name = v.includes(',') ? v.split(',').reverse().join(' ').trim() : v;
    else if (name === 'ORG') person.company = v;
    else if (name === 'TEL') person.phone ||= v;
    else if (name === 'EMAIL') person.email ||= v;
    else if (name === 'URL') person.website ||= v;
    else if (name === 'ADR') person.location ||= v.split(',').filter(Boolean).join(', ');
    else if (name === 'NOTE') notes = v;
  }
  return checked(person, notes);
}
function checked(person, notes) {
  if (![person.name, person.company, person.phone, person.email].some(Boolean)) throw new Error('That contact has no name, company, phone or email in it.');
  return { person, notes };
}

module.exports = { toVCard, vcardFileName, qrContact, contactText, fromVCard };
