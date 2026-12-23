// The page that opens a shared card. The card is in the address after the #, so this page never receives it and keeps nothing.
import { readLink } from '../../src/shared/link.js';
import { toVCard } from '../../src/shared/vcard.js';
import { essentialsLink } from '../../src/shared/link.js';
import { createStage } from '../../src/renderer/stage.js';
import { qrMatrix } from '../../src/shared/qr.js';

const $ = (id) => document.getElementById(id);
// One big button for each way to reach the person; a line without an address is shown as plain words.
const add = (host, label, text, href) => {
  const li = document.createElement('li'); const inside = document.createElement(href ? 'a' : 'span'); inside.className = 'item';
  const k = document.createElement('span'); k.className = 'k'; k.textContent = label;
  const v = document.createElement('span'); v.className = 'v'; v.textContent = text.replace(/^https:\/\//, '').replace(/\/$/, '');
  inside.append(k, v);
  if (href) { inside.href = href; inside.rel = 'noopener noreferrer'; }
  li.append(inside); $('links').append(li);
};
/** The page wears the card's own colours, darkened enough that the writing stays readable. */
function theme(face) {
  const shade = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).join(',')})`;
  const root = document.documentElement.style;
  const light = (hex) => [1, 3, 5].reduce((s, i, n) => s + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][n], 0) > 110;
  root.setProperty('--top', shade(face.bg.from, light(face.bg.from) ? 0.35 : 0.85));
  root.setProperty('--bottom', shade(face.bg.to, light(face.bg.to) ? 0.18 : 0.6));
}
function drawQr(canvas, text) {
  let m; try { m = qrMatrix(text); } catch { return false; }
  const cell = 4, pad = 4 * cell; canvas.width = canvas.height = m.size * cell + pad * 2;
  const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#111';
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) g.fillRect(pad + c * cell, pad + r * cell, cell, cell);
  return true;
}

try {
  const { card } = readLink(location.href);
  const p = card.person;
  document.title = `${p.name || 'Contact'} · contact card`;
  $('who').textContent = p.name || 'Contact card'; $('what').textContent = [p.title, p.company].filter(Boolean).join(' · ');
  theme(card.design.front);
  const stage = createStage($('stage'), { reduceMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches });
  stage.setCard(card, { person: p, qrText: location.href.split('#')[0] + location.hash });
  stage.setActive(true);
  $('flip').addEventListener('click', () => stage.flip());
  $('stage').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stage.flip(); } });
  const vcf = toVCard(p, { cardUrl: location.href });
  $('save').href = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }));
  $('save').download = `${(p.name || 'contact').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'contact'}.vcf`;
  if (/^[+\d][\d\s().-]{3,30}$/.test(p.phone)) add($('links'), 'Phone', p.phone, `tel:${p.phone.replace(/[^\d+]/g, '')}`); else if (p.phone) add($('links'), 'Phone', p.phone);
  if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(p.email)) add($('links'), 'Email', p.email, `mailto:${p.email}`); else if (p.email) add($('links'), 'Email', p.email);
  if (p.website) add($('links'), 'Website', p.website, p.website);
  if (p.portfolio) add($('links'), 'Portfolio', p.portfolio, p.portfolio);
  if (p.video) add($('links'), 'Watch my video', p.video, p.video);
  for (const s of p.social) add($('links'), s.kind, s.url, s.url);
  if (p.location) add($('links'), 'Location', p.location);
  $('again').hidden = !drawQr($('qr'), essentialsLink(card, location.href.split('#')[0]));
  $('msg').hidden = true; $('card').hidden = false;
} catch (error) {
  $('msg').textContent = String(error.message || error).replace(/^Error: /, '') || 'This link did not open.';
}
