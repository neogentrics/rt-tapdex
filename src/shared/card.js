'use strict';
// The card: who it is for (person) and how it looks (design: a front and a back made of items). Pure data, checked here, so the
// window, the files and the web page all agree on what a card is. Sizes are fractions of the card (0 to 1), so a card looks the same
// at any size and on any screen.
const CARD_VERSION = 1;
const RATIO = 3.5 / 2;                         // a standard card, 3.5 by 2 inches
const FACE_W = 1050, FACE_H = 600;             // pixels a face is drawn at
const FIELDS = ['name', 'title', 'company', 'phone', 'email', 'website', 'portfolio', 'video', 'location'];
const FIELD_LABELS = { name: 'Name', title: 'Job title', company: 'Company', phone: 'Phone', email: 'Email', website: 'Website', portfolio: 'Portfolio link', video: 'Video link', location: 'Location' };
const LINK_FIELDS = ['website', 'portfolio', 'video'];
const SOCIAL_KINDS = ['LinkedIn', 'Instagram', 'X', 'GitHub', 'Facebook', 'YouTube', 'TikTok', 'Other'];
const FINISHES = ['matte', 'metallic', 'crystal', 'glass'];
const FONTS = ['sans', 'serif', 'mono'];
const MAX = { field: 200, text: 300, items: 40, social: 12, url: 500, name: 60, picture: 2_500_000, pictures: 7_000_000 };
// A picture on a card is kept inside the card, and only as a JPEG or PNG the app itself made. Never a web address.
const PICTURE = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-f0-9]{16}$/;

const newId = (random = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')) => random();

/** A web address a card may carry: https only. Returns the cleaned address, or '' when it isn't one. */
function cleanUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  let url;
  try { url = new URL(withScheme); } catch { return ''; }
  if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return '';
  const out = url.toString();
  return out.length <= MAX.url ? out : '';
}

function cleanText(value, max = MAX.field) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
}

const GRADIENT_DEFAULT = { from: '#3b2d78', to: '#0b1230', angle: 135 };

function cleanItem(raw, at = 0) {
  const i = raw && typeof raw === 'object' ? raw : {};
  const type = ['text', 'shape', 'line', 'qr', 'image'].includes(i.type) ? i.type : 'text';
  const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const out = { id: /^[a-z0-9]{1,12}$/i.test(i.id ?? '') ? i.id : `i${at}`, type, x: num(i.x, -0.5, 1.5, 0.1), y: num(i.y, -0.5, 1.5, 0.1), w: num(i.w, 0.01, 2, 0.3), h: num(i.h, 0.005, 2, 0.1) };
  if (type === 'text') {
    out.text = cleanText(i.text, MAX.text);
    out.bind = FIELDS.includes(i.bind) ? i.bind : '';
    out.size = num(i.size, 0.02, 0.5, 0.08);
    out.color = HEX.test(i.color ?? '') ? i.color : '#ffffff';
    out.weight = i.weight === 'bold' ? 'bold' : 'normal';
    out.align = ['left', 'center', 'right'].includes(i.align) ? i.align : 'left';
    out.font = FONTS.includes(i.font) ? i.font : 'sans';
  } else if (type === 'shape') {
    out.shape = ['rect', 'round', 'circle', 'glow'].includes(i.shape) ? i.shape : 'rect';
    out.fill = HEX.test(i.fill ?? '') ? i.fill : '#f59e0b';
    out.opacity = num(i.opacity, 0, 1, 1);
  } else if (type === 'line') {
    out.color = HEX.test(i.color ?? '') ? i.color : '#ffe08a';
    out.opacity = num(i.opacity, 0, 1, 1);
  } else if (type === 'image') {
    out.src = typeof i.src === 'string' && i.src.length <= MAX.picture && PICTURE.test(i.src) ? i.src : '';
    out.fit = i.fit === 'cover' ? 'cover' : 'contain';
    out.mask = ['round', 'circle'].includes(i.mask) ? i.mask : 'none';
  } else {
    out.color = HEX.test(i.color ?? '') ? i.color : '#0b1230';
    out.paper = HEX.test(i.paper ?? '') ? i.paper : '#ffffff';
  }
  return out;
}

function cleanFace(raw) {
  const f = raw && typeof raw === 'object' ? raw : {};
  const bg = f.bg && typeof f.bg === 'object' ? f.bg : {};
  return {
    bg: { from: HEX.test(bg.from ?? '') ? bg.from : GRADIENT_DEFAULT.from, to: HEX.test(bg.to ?? '') ? bg.to : GRADIENT_DEFAULT.to, angle: Number.isFinite(Number(bg.angle)) ? Number(bg.angle) % 360 : GRADIENT_DEFAULT.angle },
    items: (Array.isArray(f.items) ? f.items : []).slice(0, MAX.items).map(cleanItem).filter((i) => i.type !== 'image' || i.src),
  };
}

/** Whatever came in (a file, a link, an old version) becomes a card this app can draw, or throws with the reason. */
function cleanCard(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('That is not a card.');
  if (raw.v !== undefined && raw.v !== CARD_VERSION) throw new Error(`This card is from a newer version of TapDex (card format ${raw.v}).`);
  const p = raw.person && typeof raw.person === 'object' ? raw.person : {};
  const person = {};
  for (const key of FIELDS) person[key] = LINK_FIELDS.includes(key) ? cleanUrl(p[key]) : cleanText(p[key]);
  person.social = (Array.isArray(p.social) ? p.social : []).slice(0, MAX.social)
    .map((s) => ({ kind: SOCIAL_KINDS.includes(s?.kind) ? s.kind : 'Other', url: cleanUrl(s?.url) })).filter((s) => s.url);
  const d = raw.design && typeof raw.design === 'object' ? raw.design : {};
  const faces = { front: cleanFace(d.front), back: cleanFace(d.back) };
  let pictures = 0;                                                  // all pictures together, so a card file stays openable
  for (const f of [faces.front, faces.back]) f.items = f.items.filter((i) => i.type !== 'image' || (pictures += i.src.length) <= MAX.pictures);
  return {
    v: CARD_VERSION,
    id: ID.test(raw.id ?? '') ? raw.id : '',
    label: cleanText(raw.label, MAX.name),
    person,
    design: { finish: FINISHES.includes(d.finish) ? d.finish : 'matte', ...faces },
    updated: Number.isFinite(Number(raw.updated)) ? Number(raw.updated) : 0,
  };
}

// Starting points. Each is plain data, so it can be edited like any card.
const T = (id, o) => ({ id, type: 'text', x: 0.07, y: 0.1, w: 0.7, h: 0.1, text: '', bind: '', size: 0.08, color: '#ffffff', weight: 'normal', align: 'left', font: 'sans', ...o });
const TEMPLATES = {
  dusk: {
    label: 'Dusk',
    front: { bg: { from: '#3b2d78', to: '#0b1230', angle: 140 }, items: [
      { id: 'glow', type: 'shape', shape: 'glow', x: 0.45, y: -0.55, w: 0.8, h: 1.4, fill: '#f59e0b', opacity: 0.55 },
      T('name', { bind: 'name', x: 0.07, y: 0.28, w: 0.8, size: 0.105, color: '#ffe08a', weight: 'bold' }),
      T('title', { bind: 'title', x: 0.07, y: 0.43, w: 0.8, size: 0.058, color: '#e8e6ff' }),
      T('company', { bind: 'company', x: 0.07, y: 0.51, w: 0.8, size: 0.05, color: '#b9b5e6' }),
      { id: 'rule', type: 'line', x: 0.07, y: 0.66, w: 0.18, h: 0.006, color: '#f59e0b', opacity: 1 },
      T('phone', { bind: 'phone', x: 0.07, y: 0.72, w: 0.6, size: 0.045, color: '#e8e6ff' }),
      T('email', { bind: 'email', x: 0.07, y: 0.80, w: 0.7, size: 0.045, color: '#e8e6ff' }),
      T('web', { bind: 'website', x: 0.07, y: 0.88, w: 0.7, size: 0.045, color: '#ffe08a' }),
    ] },
    back: { bg: { from: '#1d1840', to: '#0b1230', angle: 160 }, items: [
      { id: 'glow2', type: 'shape', shape: 'glow', x: -0.4, y: 0.25, w: 0.8, h: 1.4, fill: '#f59e0b', opacity: 0.3 },
      { id: 'qr', type: 'qr', x: 0.62, y: 0.14, w: 0.28, h: 0.5, color: '#0b1230', paper: '#ffe08a' },
      T('scan', { text: 'Scan to save my contact', x: 0.58, y: 0.8, w: 0.36, size: 0.04, color: '#e8e6ff', align: 'center' }),
      T('name2', { bind: 'name', x: 0.07, y: 0.4, w: 0.5, size: 0.07, color: '#ffe08a', weight: 'bold' }),
    ] },
    finish: 'metallic',
  },
  paper: {
    label: 'Paper',
    front: { bg: { from: '#f4f1ea', to: '#e9e4d8', angle: 90 }, items: [
      { id: 'bar', type: 'shape', shape: 'rect', x: 0, y: 0, w: 1, h: 0.05, fill: '#c0392b', opacity: 1 },
      T('name', { bind: 'name', x: 0.07, y: 0.24, w: 0.86, size: 0.11, color: '#1f2937', weight: 'bold', font: 'serif' }),
      T('title', { bind: 'title', x: 0.07, y: 0.4, w: 0.86, size: 0.055, color: '#374151' }),
      T('company', { bind: 'company', x: 0.07, y: 0.48, w: 0.86, size: 0.05, color: '#6b7280' }),
      T('phone', { bind: 'phone', x: 0.07, y: 0.72, w: 0.6, size: 0.045, color: '#1f2937' }),
      T('email', { bind: 'email', x: 0.07, y: 0.8, w: 0.7, size: 0.045, color: '#1f2937' }),
      T('web', { bind: 'website', x: 0.07, y: 0.88, w: 0.7, size: 0.045, color: '#c0392b' }),
    ] },
    back: { bg: { from: '#e9e4d8', to: '#f4f1ea', angle: 90 }, items: [
      { id: 'qr', type: 'qr', x: 0.36, y: 0.14, w: 0.28, h: 0.5, color: '#1f2937', paper: '#ffffff' },
      T('scan', { text: 'Scan to save my contact', x: 0.25, y: 0.8, w: 0.5, size: 0.045, color: '#374151', align: 'center' }),
    ] },
    finish: 'matte',
  },
  night: {
    label: 'Night',
    front: { bg: { from: '#14161c', to: '#05060a', angle: 120 }, items: [
      { id: 'edge', type: 'line', x: 0.07, y: 0.2, w: 0.86, h: 0.004, color: '#9aa4b2', opacity: 0.8 },
      T('name', { bind: 'name', x: 0.07, y: 0.28, w: 0.86, size: 0.1, color: '#ffffff', weight: 'bold' }),
      T('title', { bind: 'title', x: 0.07, y: 0.43, w: 0.86, size: 0.055, color: '#cbd5e1' }),
      T('phone', { bind: 'phone', x: 0.07, y: 0.74, w: 0.6, size: 0.045, color: '#e2e8f0' }),
      T('email', { bind: 'email', x: 0.07, y: 0.82, w: 0.7, size: 0.045, color: '#e2e8f0' }),
      T('web', { bind: 'website', x: 0.07, y: 0.9, w: 0.7, size: 0.045, color: '#93c5fd' }),
    ] },
    back: { bg: { from: '#05060a', to: '#14161c', angle: 120 }, items: [
      { id: 'qr', type: 'qr', x: 0.36, y: 0.14, w: 0.28, h: 0.5, color: '#05060a', paper: '#e2e8f0' },
    ] },
    finish: 'crystal',
  },
  ember: {
    label: 'Ember',
    front: { bg: { from: '#7c2d12', to: '#1c0a05', angle: 150 }, items: [
      { id: 'glow', type: 'shape', shape: 'glow', x: -0.35, y: -0.6, w: 0.9, h: 1.6, fill: '#fb923c', opacity: 0.5 },
      T('name', { bind: 'name', x: 0.07, y: 0.3, w: 0.86, size: 0.11, color: '#fff7ed', weight: 'bold', align: 'right' }),
      T('title', { bind: 'title', x: 0.07, y: 0.46, w: 0.86, size: 0.055, color: '#fed7aa', align: 'right' }),
      T('company', { bind: 'company', x: 0.07, y: 0.54, w: 0.86, size: 0.05, color: '#fdba74', align: 'right' }),
      T('phone', { bind: 'phone', x: 0.07, y: 0.72, w: 0.86, size: 0.045, color: '#ffedd5', align: 'right' }),
      T('email', { bind: 'email', x: 0.07, y: 0.8, w: 0.86, size: 0.045, color: '#ffedd5', align: 'right' }),
      T('web', { bind: 'website', x: 0.07, y: 0.88, w: 0.86, size: 0.045, color: '#fdba74', align: 'right' }),
    ] },
    back: { bg: { from: '#1c0a05', to: '#7c2d12', angle: 150 }, items: [
      { id: 'qr', type: 'qr', x: 0.36, y: 0.16, w: 0.28, h: 0.5, color: '#1c0a05', paper: '#ffedd5' },
      T('name2', { bind: 'name', x: 0.07, y: 0.8, w: 0.86, size: 0.06, color: '#fff7ed', align: 'center' }),
    ] },
    finish: 'metallic',
  },
  tide: {
    label: 'Tide',
    front: { bg: { from: '#0e7490', to: '#082f49', angle: 115 }, items: [
      { id: 'disc', type: 'shape', shape: 'circle', x: 0.72, y: -0.25, w: 0.42, h: 0.735, fill: '#a5f3fc', opacity: 0.18 },
      T('name', { bind: 'name', x: 0.07, y: 0.14, w: 0.7, size: 0.1, color: '#ecfeff', weight: 'bold' }),
      T('title', { bind: 'title', x: 0.07, y: 0.29, w: 0.7, size: 0.055, color: '#a5f3fc' }),
      T('company', { bind: 'company', x: 0.07, y: 0.37, w: 0.7, size: 0.05, color: '#67e8f9' }),
      { id: 'rule', type: 'line', x: 0.07, y: 0.6, w: 0.86, h: 0.004, color: '#a5f3fc', opacity: 0.6 },
      T('phone', { bind: 'phone', x: 0.07, y: 0.68, w: 0.6, size: 0.045, color: '#ecfeff' }),
      T('email', { bind: 'email', x: 0.07, y: 0.77, w: 0.7, size: 0.045, color: '#ecfeff' }),
      T('web', { bind: 'website', x: 0.07, y: 0.86, w: 0.7, size: 0.045, color: '#a5f3fc' }),
    ] },
    back: { bg: { from: '#082f49', to: '#0e7490', angle: 115 }, items: [
      { id: 'qr', type: 'qr', x: 0.36, y: 0.16, w: 0.28, h: 0.5, color: '#082f49', paper: '#ecfeff' },
    ] },
    finish: 'glass',
  },
};

/** A new card for this person from a template (default: Dusk). */
function newCard(templateId = 'dusk', person = {}, id = newId()) {
  const t = TEMPLATES[templateId] ?? TEMPLATES.dusk;
  return cleanCard({ v: CARD_VERSION, id, label: person.name ? `${person.name} (${t.label})` : `My ${t.label.toLowerCase()} card`, person, design: { finish: t.finish, front: t.front, back: t.back }, updated: Date.now() });
}

module.exports = { LINK_FIELDS, PICTURE, CARD_VERSION, RATIO, FACE_W, FACE_H, FIELDS, FIELD_LABELS, SOCIAL_KINDS, FINISHES, FONTS, MAX, HEX, ID, TEMPLATES, newId, newCard, cleanCard, cleanUrl, cleanText };
