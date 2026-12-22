// The page that opens a shared card. The card is in the address after the #, so this page never receives it and keeps nothing.
import { readLink } from '../../src/shared/link.js';
import { toVCard } from '../../src/shared/vcard.js';
import { essentialsLink } from '../../src/shared/link.js';
import { createStage } from '../../src/renderer/stage.js';

const $ = (id) => document.getElementById(id);
const add = (host, label, text, href) => {
  const li = document.createElement('li'); const k = document.createElement('span'); k.className = 'k'; k.textContent = label; li.append(k);
  if (href) { const a = document.createElement('a'); a.textContent = text; a.href = href; a.rel = 'noopener noreferrer'; li.append(a); } else li.append(document.createTextNode(text));
  $('links').append(li);
};

try {
  const { card } = readLink(location.href);
  const p = card.person;
  document.title = `${p.name || 'Contact'} · contact card`;
  $('who').textContent = p.name || 'Contact card'; $('what').textContent = [p.title, p.company].filter(Boolean).join(' · ');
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
  for (const s of p.social) add($('links'), s.kind, s.url, s.url);
  if (p.location) add($('links'), 'Location', p.location);
  $('msg').hidden = true; $('card').hidden = false;
} catch (error) {
  $('msg').textContent = String(error.message || error).replace(/^Error: /, '') || 'This link did not open.';
}
