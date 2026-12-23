'use strict';
// Draws one face of a card onto a 2D canvas. The one place that knows how a card looks, so the editor, the list, the 3D card and the
// web page all show the same thing.
const { qrMatrix } = require('./qr');

const STACKS = { sans: 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, Menlo, Consolas, monospace' };
const LABELS = { name: 'Name', title: 'Job title', company: 'Company', phone: 'Phone', email: 'Email', website: 'Website', portfolio: 'Portfolio', video: 'Video', location: 'Location' };
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// Pictures on cards load a moment after they are first asked for; whoever drew without one is told to draw again.
const pictures = new Map();
function picture(src) {
  if (typeof Image === 'undefined') return null;
  let p = pictures.get(src);
  if (!p) {
    const img = new Image();
    p = { img, ready: false, done: null };
    p.done = new Promise((resolve) => {
      img.onload = () => { p.ready = true; resolve(); if (typeof window !== 'undefined') window.dispatchEvent(new Event('tapdex-picture')); };
      img.onerror = () => resolve();
    });
    img.src = src;
    pictures.set(src, p);
    if (pictures.size > 60) pictures.delete(pictures.keys().next().value);
  }
  return p;
}
/** Waits until every picture on the card can be drawn. */
const loadPictures = (design) => Promise.all([design?.front, design?.back].flatMap((f) => f?.items ?? []).filter((i) => i.type === 'image' && i.src).map((i) => picture(i.src)?.done));

function background(ctx, bg, W, H) {
  const rad = ((bg.angle - 90) * Math.PI) / 180; const dx = Math.cos(rad), dy = Math.sin(rad);
  const len = Math.abs(W * dx) + Math.abs(H * dy); const cx = W / 2, cy = H / 2;
  const g = ctx.createLinearGradient(cx - (dx * len) / 2, cy - (dy * len) / 2, cx + (dx * len) / 2, cy + (dy * len) / 2);
  g.addColorStop(0, bg.from); g.addColorStop(1, bg.to);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function textOf(item, info) {
  if (!item.bind) return { text: item.text, empty: !item.text };
  const v = info.person?.[item.bind] ?? '';
  return { text: v, empty: !v };
}

function fitFont(ctx, item, H, text, maxW) {
  let size = item.size * H; const min = size * 0.55;
  const font = (s) => `${item.weight === 'bold' ? 'bold ' : ''}${s}px ${STACKS[item.font] ?? STACKS.sans}`;
  ctx.font = font(size);
  while (ctx.measureText(text).width > maxW && size > min) { size -= 1; ctx.font = font(size); }
  return size;
}

/** The pixel box of an item, for selecting and dragging it. */
function itemBox(ctx, item, W, H, info = {}) {
  const x = item.x * W, y = item.y * H;
  if (item.type === 'text') {
    const t = textOf(item, info); const shown = t.empty && info.showEmpty ? `[${LABELS[item.bind] ?? 'Text'}]` : t.text;
    const size = fitFont(ctx, item, H, shown || ' ', item.w * W); const w = Math.min(item.w * W, Math.max(ctx.measureText(shown || ' ').width, size));
    const left = item.align === 'center' ? x + (item.w * W - w) / 2 : item.align === 'right' ? x + item.w * W - w : x;
    return { x: left, y, w, h: size * 1.25 };
  }
  if (item.type === 'qr') { const s = Math.min(item.w * W, item.h * H); return { x, y, w: s, h: s }; }
  return { x, y, w: item.w * W, h: Math.max(item.h * H, 8) };
}

function drawItem(ctx, item, W, H, info) {
  const x = item.x * W, y = item.y * H, w = item.w * W, h = item.h * H;
  if (item.type === 'shape') {
    if (item.shape === 'glow') {                       // a soft light: bright in the middle, gone at the edge
      const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 2);
      g.addColorStop(0, hexA(item.fill, item.opacity)); g.addColorStop(1, hexA(item.fill, 0));
      ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(1, h / w); ctx.translate(-(x + w / 2), -(y + h / 2));
      const r = w / 2; const gg = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, r); gg.addColorStop(0, hexA(item.fill, item.opacity)); gg.addColorStop(1, hexA(item.fill, 0));
      ctx.fillStyle = gg; ctx.fillRect(x, y, w, w); ctx.restore(); return;
    }
    ctx.fillStyle = hexA(item.fill, item.opacity);
    ctx.beginPath();
    if (item.shape === 'circle') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (item.shape === 'round') ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.18);
    else ctx.rect(x, y, w, h);
    ctx.fill();
  } else if (item.type === 'line') {
    ctx.fillStyle = hexA(item.color, item.opacity); ctx.fillRect(x, y, w, Math.max(2, h));
  } else if (item.type === 'text') {
    const t = textOf(item, info); if (t.empty && !info.showEmpty) return;
    const shown = t.empty ? `[${LABELS[item.bind] ?? 'Text'}]` : t.text;
    const size = fitFont(ctx, item, H, shown, w);
    ctx.fillStyle = t.empty ? hexA(item.color, 0.35) : item.color; ctx.textBaseline = 'top';
    ctx.textAlign = item.align; const ax = item.align === 'center' ? x + w / 2 : item.align === 'right' ? x + w : x;
    ctx.fillText(shown, ax, y + size * 0.1);
  } else if (item.type === 'image') {
    const p = picture(item.src); if (!p?.ready) return;
    const iw = p.img.naturalWidth, ih = p.img.naturalHeight;
    const k = item.fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * k, dh = ih * k;
    ctx.save(); ctx.beginPath();
    if (item.mask === 'circle') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (item.mask === 'round') ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.14);
    else ctx.rect(x, y, w, h);
    ctx.clip(); ctx.drawImage(p.img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore();
  } else if (item.type === 'qr') {
    const s = Math.min(w, h); const pad = s * 0.08;
    ctx.fillStyle = item.paper; ctx.beginPath(); ctx.roundRect(x, y, s, s, s * 0.06); ctx.fill();
    let m = null; if (info.qrText) { try { m = qrMatrix(info.qrText); } catch { m = null; } }
    const inner = s - pad * 2;
    if (!m) { ctx.fillStyle = hexA(item.color, 0.25); ctx.fillRect(x + pad, y + pad, inner, inner); return; }
    const cell = inner / m.size; ctx.fillStyle = item.color;
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
  }
}

/** face: card.design.front or .back. info: { person, qrText, showEmpty }. */
function drawFace(ctx, face, W, H, info = {}) {
  ctx.save(); ctx.clearRect(0, 0, W, H);
  background(ctx, face.bg, W, H);
  for (const item of face.items) drawItem(ctx, item, W, H, info);
  ctx.restore();
}

module.exports = { drawFace, itemBox, loadPictures, STACKS, LABELS };
