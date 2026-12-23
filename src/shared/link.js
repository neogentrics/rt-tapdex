'use strict';
// The card as a web address. The card travels after the "#", which a web server never receives, so the page that shows it stores
// nothing. Two forms:
//   #c=  essentials: the person and the card's colours. Small enough for a QR code or an NFC tap.
//   #d=  the whole design as well. For sending as text or email; some apps cut very long links, so size is reported.
const { deflateSync, Inflate } = require('fflate');
const { cleanCard, newCard, HEX } = require('./card');

const MAX_LINK = 12000;          // characters we will read
const MAX_JSON = 120000;         // bytes after unpacking
// Plain btoa/atob, so the same file runs in the app, on the web page and in Node (no Buffer in a browser).
const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); };
const fromB64 = (text) => { const s = atob(String(text).replace(/-/g, '+').replace(/_/g, '/')); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
const concat = (chunks) => { const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } return out; };

function pack(obj) { return toB64(deflateSync(new TextEncoder().encode(JSON.stringify(obj)), { level: 9 })); }

/** Unpacks without letting a tiny link expand into something huge. */
function unpack(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text) || text.length > MAX_LINK) throw new Error('This link is not a TapDex card.');
  const chunks = []; let total = 0, failed = null;
  const inf = new Inflate((chunk) => { total += chunk.length; if (total > MAX_JSON) { failed = new Error('This card is too large to open.'); inf.terminate(); } else chunks.push(chunk); });
  try { inf.push(fromB64(text), true); } catch { throw failed ?? new Error('This link is damaged.'); }
  if (failed) throw failed;
  try { return JSON.parse(new TextDecoder().decode(concat(chunks))); } catch { throw new Error('This link is damaged.'); }
}

const accentOf = (card) => {
  const items = card.design.front.items;
  const pick = items.find((i) => i.type === 'text' && i.weight === 'bold') ?? items.find((i) => i.type === 'shape') ?? items[0];
  const c = pick?.color ?? pick?.fill;
  return HEX.test(c ?? '') ? c : '#f59e0b';
};

const base = (b) => String(b || 'https://recontowers.com/tapdex/card/').replace(/#.*$/, '');

function essentialsLink(card, pageUrl) {
  const c = cleanCard(card);
  return `${base(pageUrl)}#c=${pack({ v: 1, p: Object.fromEntries(Object.entries(c.person).filter(([, v]) => (Array.isArray(v) ? v.length : v))), c: [c.design.front.bg.from, c.design.front.bg.to, accentOf(c)], f: c.design.finish })}`;
}
function fullLink(card, pageUrl) {
  const c = cleanCard(card);
  // Pictures are far too big for a link; they travel in the card file.
  const plain = (f) => ({ ...f, items: f.items.filter((i) => i.type !== 'image') });
  return `${base(pageUrl)}#d=${pack({ v: 1, person: c.person, design: { ...c.design, front: plain(c.design.front), back: plain(c.design.back) } })}`;
}

/** What the person who opens it sees: { kind, card } or throws a sentence a person can read. */
function readLink(address) {
  const m = /#(c|d)=([^&]*)/.exec(String(address ?? ''));
  if (!m) throw new Error('This link has no card in it.');
  const data = unpack(m[2]);
  if (m[1] === 'd') return { kind: 'full', card: cleanCard({ v: data.v, person: data.person, design: data.design }) };
  const col = Array.isArray(data.c) ? data.c : [];
  const card = newCard('dusk', data.p ?? {}, '0000000000000000');
  if (HEX.test(col[0] ?? '') && HEX.test(col[1] ?? '')) card.design.front.bg = { from: col[0], to: col[1], angle: 140 };
  if (HEX.test(col[2] ?? '')) for (const i of card.design.front.items) if (i.type === 'text' && i.weight === 'bold') i.color = col[2];
  card.design.finish = ['matte', 'metallic', 'crystal', 'glass'].includes(data.f) ? data.f : 'matte';
  return { kind: 'essentials', card: cleanCard(card) };
}

/** How the link will fare: some message apps cut links over about 2000 characters, and a QR code has a limit too. */
const linkSize = (link) => ({ chars: link.length, risky: link.length > 2000 });

module.exports = { essentialsLink, fullLink, readLink, linkSize, pack, unpack };
