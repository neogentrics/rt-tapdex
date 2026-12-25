// The card designer: the card drawn big, items you can pick up and move, and a panel for what is picked. It draws with the same code as
// everything else (shared/draw.js), so what you design is what is shown, shared and printed on the phone.
import { drawFace, itemBox } from '../shared/draw.js';
import { chooseFile, loadPicture, toDataUrl, removeBackground } from './picture.js';
import { FACE_W, FACE_H, FIELDS, FIELD_LABELS, TEMPLATES, FINISHES, newCard } from '../shared/card.js';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return n;
};
const rid = () => Math.random().toString(36).slice(2, 8);
const FINISH_LABEL = { matte: 'Matte', metallic: 'Metallic', crystal: 'Crystal', glass: 'Glass' };

export function createDesigner(host, { getCard, setCard, getInfo, fail }) {
  let side = 'front', selected = null, history = [], future = [], drag = null;
  const canvas = el('canvas', { class: 'design-canvas', width: FACE_W, height: FACE_H, tabindex: '0', 'aria-label': 'Card design. Pick an item and drag it, or use the arrow keys to move it. Delete removes it.' });
  const ctx = canvas.getContext('2d');
  const bar = el('div', { class: 'design-bar', role: 'toolbar', 'aria-label': 'Design tools' });
  const panel = el('div', { class: 'design-panel look-card' });
  const stage = el('div', { class: 'design-stage' }, canvas);
  host.append(bar, el('div', { class: 'design-main' }, stage, panel));

  const face = () => getCard().design[side];
  const items = () => face().items;
  const current = () => items().find((i) => i.id === selected) ?? null;
  // Undo history keeps one copy of each picture, not one for every step.
  const kept = new Map(), numbers = new Map();
  const snapshot = () => JSON.stringify(getCard().design, (k, v) => { if (k !== 'src' || typeof v !== 'string') return v; if (!numbers.has(v)) { numbers.set(v, `#${numbers.size}`); kept.set(numbers.get(v), v); } return numbers.get(v); });
  const restore = (text) => JSON.parse(text, (k, v) => (k === 'src' && kept.has(v) ? kept.get(v) : v));
  function commit(change) {
    const before = snapshot(); change(getCard());
    if (snapshot() !== before) { history.push(before); if (history.length > 60) history.shift(); future = []; setCard(getCard()); }
    paint(); drawPanel();
  }
  function undo() { if (!history.length) return; future.push(snapshot()); const c = getCard(); c.design = restore(history.pop()); setCard(c); paint(); drawPanel(); }
  function redo() { if (!future.length) return; history.push(snapshot()); const c = getCard(); c.design = restore(future.pop()); setCard(c); paint(); drawPanel(); }

  function paint() {
    const info = { ...getInfo(), showEmpty: true };
    drawFace(ctx, face(), FACE_W, FACE_H, info);
    const it = current();
    if (it) { const b = itemBox(ctx, it, FACE_W, FACE_H, info); ctx.save(); ctx.strokeStyle = '#4da3ff'; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12); ctx.restore(); }
  }

  const toFace = (e) => { const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * FACE_W, y: ((e.clientY - r.top) / r.height) * FACE_H }; };
  function hit(p) {
    const info = { ...getInfo(), showEmpty: true };
    for (const it of [...items()].reverse()) { const b = itemBox(ctx, it, FACE_W, FACE_H, info); const pad = it.type === 'line' ? 14 : 4; if (p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad) return it; }
    return null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus(); const p = toFace(e); const it = hit(p); selected = it?.id ?? null;
    if (it) { drag = { id: it.id, dx: p.x / FACE_W - it.x, dy: p.y / FACE_H - it.y, before: snapshot() }; canvas.setPointerCapture(e.pointerId); }
    paint(); drawPanel();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const p = toFace(e); const it = items().find((i) => i.id === drag.id); if (!it) return;
    it.x = Math.round((p.x / FACE_W - drag.dx) * 1000) / 1000; it.y = Math.round((p.y / FACE_H - drag.dy) * 1000) / 1000; paint();
  });
  const end = () => { if (!drag) return; const changed = snapshot() !== drag.before; if (changed) { history.push(drag.before); future = []; setCard(getCard()); } drag = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    const it = current(); const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (!it) return;
    const step = e.shiftKey ? 0.02 : 0.005; const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); commit(() => { it.x = Math.round((it.x + mv[0]) * 1000) / 1000; it.y = Math.round((it.y + mv[1]) * 1000) / 1000; }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'Escape') { selected = null; paint(); drawPanel(); }
  });

  const remove = () => commit((c) => { c.design[side].items = c.design[side].items.filter((i) => i.id !== selected); selected = null; });
  // A new piece of text or a QR code goes where there is room, not on top of what is already written.
  const roomFor = (item) => {
    if (item.type !== 'text' && item.type !== 'qr') return item;
    const taken = getCard().design[side].items.filter((i) => ['text', 'qr', 'image'].includes(i.type));
    const free = (x, y) => !taken.some((i) => x < i.x + i.w && x + item.w > i.x && y < i.y + i.h && y + item.h > i.y);
    for (const y of [item.y, 0.1, 0.6, 0.04, 0.82]) for (const x of [item.x, 0.62, 0.36, 0.07]) if (x + item.w <= 1 && y + item.h <= 1 && free(x, y)) return { ...item, x, y };
    return item;
  };
  const add = (item) => commit((c) => { c.design[side].items.push({ id: rid(), ...item }); selected = c.design[side].items.at(-1).id; });

  window.addEventListener('tapdex-picture', () => { if (getCard() && canvas.offsetParent) paint(); });
  async function addPicture(camera) {
    const file = await chooseFile({ camera }); if (!file) return;
    const c = await loadPicture(file);
    const w = c.width >= c.height ? 0.34 : (0.6 * (c.width / c.height) * FACE_H) / FACE_W;
    add({ type: 'image', x: 0.6, y: 0.1, w: Math.round(w * 1000) / 1000, h: Math.round(((w * FACE_W * (c.height / c.width)) / FACE_H) * 1000) / 1000, src: toDataUrl(c), fit: 'contain', mask: 'none' });
  }
  let busy = false;
  async function cutOut(it, button) {
    if (busy) return;
    busy = true; button.disabled = true; button.textContent = 'Removing\u2026';
    const cardId = getCard().id, from = it.src;
    try {
      const src = toDataUrl(await removeBackground(await loadPicture(from)));
      const now = getCard()?.id === cardId ? items().find((i) => i.id === it.id && i.src === from) : null;   // still the same picture?
      if (now) commit(() => { now.src = src; });
    } catch (e) { fail(e); } finally { busy = false; drawPanel(); }
  }

  const field = (label, input) => el('label', { class: 'field' }, el('span', { text: label }), input);
  const range = (min, max, step, value, on) => { const i = el('input', { type: 'range', min, max, step, value }); i.addEventListener('change', () => on(Number(i.value))); i.addEventListener('input', () => { on(Number(i.value), true); }); return i; };
  const color = (value, on) => { const i = el('input', { type: 'color', value }); i.addEventListener('change', () => on(i.value)); i.addEventListener('input', () => on(i.value, true)); return i; };
  const select = (opts, value, on) => { const s = el('select'); for (const [v, l] of opts) { const o = el('option', { value: v, text: l }); if (v === value) o.selected = true; s.append(o); } s.addEventListener('change', () => on(s.value)); return s; };
  // While a slider or colour is being moved the card repaints at once; the release records one step of history and saves.
  let liveBase = null;
  const beginLive = () => { if (liveBase === null) liveBase = snapshot(); };
  const endLive = () => { if (liveBase === null) return; if (snapshot() !== liveBase) { history.push(liveBase); if (history.length > 60) history.shift(); future = []; setCard(getCard()); } liveBase = null; paint(); drawPanel(); };
  const settle = (it, apply) => (v, isLive) => { beginLive(); apply(it, v); if (isLive) paint(); else endLive(); };

  function drawBar() {
    bar.replaceChildren();
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Which side' });
    for (const s of ['front', 'back']) { const b = el('button', { type: 'button', class: side === s ? 'active' : '', 'aria-pressed': String(side === s), text: s === 'front' ? 'Front' : 'Back' }); b.addEventListener('click', () => { side = s; selected = null; drawBar(); paint(); drawPanel(); }); seg.append(b); }
    const btn = (label, fn, title) => { const b = el('button', { type: 'button', class: 'tb-btn', text: label, title }); b.addEventListener('click', fn); return b; };
    bar.append(seg,
      btn('+ Text', () => add(roomFor({ type: 'text', x: 0.07, y: 0.1, w: 0.5, h: 0.1, text: 'Your text', bind: '', size: 0.06, color: '#ffffff', weight: 'normal', align: 'left', font: 'sans' }))),
      btn('+ Shape', () => add({ type: 'shape', shape: 'round', x: 0.1, y: 0.3, w: 0.3, h: 0.3, fill: '#f59e0b', opacity: 0.9 })),
      btn('+ Picture', () => addPicture(false).catch(fail), 'A photo or logo'),
      btn('+ Line', () => add({ type: 'line', x: 0.1, y: 0.6, w: 0.3, h: 0.006, color: '#ffe08a', opacity: 1 })),
      btn('+ QR code', () => add(roomFor({ type: 'qr', x: 0.6, y: 0.2, w: 0.28, h: 0.5, color: '#0b1230', paper: '#ffffff' }))),
      btn('Undo', undo, 'Ctrl+Z'), btn('Redo', redo, 'Ctrl+Y'));
  }

  function drawPanel() {
    panel.replaceChildren();
    const c = getCard(); const f = c.design[side];
    const bgBox = el('fieldset', { class: 'group' }, el('legend', { text: `Background (${side})` }),
      field('From', color(f.bg.from, settle(f, (o, v) => { o.bg.from = v; }))), field('To', color(f.bg.to, settle(f, (o, v) => { o.bg.to = v; }))),
      field('Angle', range(0, 360, 5, f.bg.angle, settle(f, (o, v) => { o.bg.angle = v; }))));
    const finishBox = el('fieldset', { class: 'group' }, el('legend', { text: 'Finish (shown on the 3D card)' }), field('Finish', select(FINISHES.map((x) => [x, FINISH_LABEL[x]]), c.design.finish, (v) => commit((cc) => { cc.design.finish = v; }))));
    const tplBox = el('fieldset', { class: 'group' }, el('legend', { text: 'Start over from' }), field('Template', (() => {
      const s = select([['', 'Choose…'], ...Object.entries(TEMPLATES).map(([k, t]) => [k, t.label])], '', (v) => { if (!v) return; if (!confirm('Replace this card\u2019s design with the template? Your details stay.')) { s.value = ''; return; } commit((cc) => { const n = newCard(v, cc.person, cc.id); cc.design = n.design; selected = null; }); }); return s; })()));
    panel.append(el('h3', { text: 'Item' }));
    const it = current();
    if (!it) panel.append(el('p', { class: 'hint', text: 'Click something on the card to change it, or add text, a picture, a shape, a line or a QR code above.' }));
    else {
      const box = el('div', { class: 'group' });
      if (it.type === 'text') {
        const txt = el('input', { type: 'text', value: it.text, maxlength: '300', 'aria-label': 'Text' }); txt.addEventListener('input', () => { beginLive(); it.text = txt.value; paint(); }); txt.addEventListener('change', endLive);
        const fill = select([['', 'Typed text'], ...FIELDS.map((k) => [k, `Fill from: ${FIELD_LABELS[k]}`])], it.bind, (v) => commit(() => { it.bind = v; }));
        const bold = el('input', { type: 'checkbox' }); bold.checked = it.weight === 'bold'; bold.addEventListener('change', () => commit(() => { it.weight = bold.checked ? 'bold' : 'normal'; }));
        box.append(field('Text', txt), field('Fill from', fill), field('Size', range(0.02, 0.3, 0.005, it.size, settle(it, (o, v) => { o.size = v; }))), field('Width', range(0.05, 1, 0.01, it.w, settle(it, (o, v) => { o.w = v; }))),
          field('Colour', color(it.color, settle(it, (o, v) => { o.color = v; }))), field('Bold', bold),
          field('Align', select([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], it.align, (v) => commit(() => { it.align = v; }))),
          field('Typeface', select([['sans', 'Sans serif'], ['serif', 'Serif'], ['mono', 'Monospace']], it.font, (v) => commit(() => { it.font = v; }))));
      } else if (it.type === 'shape') {
        box.append(field('Shape', select([['rect', 'Rectangle'], ['round', 'Rounded'], ['circle', 'Circle'], ['glow', 'Soft glow']], it.shape, (v) => commit(() => { it.shape = v; }))), field('Fill', color(it.fill, settle(it, (o, v) => { o.fill = v; }))),
          field('Opacity', range(0, 1, 0.05, it.opacity, settle(it, (o, v) => { o.opacity = v; }))), field('Width', range(0.02, 1.5, 0.01, it.w, settle(it, (o, v) => { o.w = v; }))), field('Height', range(0.02, 1.5, 0.01, it.h, settle(it, (o, v) => { o.h = v; }))));
      } else if (it.type === 'image') {
        const cut = el('button', { type: 'button', text: 'Remove the background' }); cut.addEventListener('click', () => cutOut(it, cut));
        box.append(field('Size', range(0.05, 1, 0.01, it.w, settle(it, (o, v) => { o.h = Math.round(o.h * (v / o.w) * 1000) / 1000; o.w = v; }))),
          field('Shape', select([['none', 'As it is'], ['round', 'Rounded corners'], ['circle', 'Circle']], it.mask, (v) => commit(() => { it.mask = v; }))),
          field('Fit', select([['contain', 'Show all of it'], ['cover', 'Fill the box']], it.fit, (v) => commit(() => { it.fit = v; }))), cut);
      } else if (it.type === 'line') {
        box.append(field('Colour', color(it.color, settle(it, (o, v) => { o.color = v; }))), field('Opacity', range(0, 1, 0.05, it.opacity, settle(it, (o, v) => { o.opacity = v; }))), field('Length', range(0.05, 1, 0.01, it.w, settle(it, (o, v) => { o.w = v; }))), field('Thickness', range(0.002, 0.03, 0.001, it.h, settle(it, (o, v) => { o.h = v; }))));
      } else {
        box.append(el('p', { class: 'hint', text: 'This code is made from your details, so it updates when they change. Scanning it saves your contact.' }), field('Code colour', color(it.color, settle(it, (o, v) => { o.color = v; }))), field('Paper colour', color(it.paper, settle(it, (o, v) => { o.paper = v; }))), field('Size', range(0.1, 0.6, 0.01, it.w, settle(it, (o, v) => { o.w = v; o.h = v * (FACE_W / FACE_H); }))));
      }
      const row = el('div', { class: 'row' });
      const small = (label, fn) => { const b = el('button', { type: 'button', text: label }); b.addEventListener('click', fn); return b; };
      row.append(small('Bring forward', () => commit(() => { const a = items(); const k = a.indexOf(it); if (k < a.length - 1) [a[k], a[k + 1]] = [a[k + 1], a[k]]; })),
        small('Send back', () => commit(() => { const a = items(); const k = a.indexOf(it); if (k > 0) [a[k], a[k - 1]] = [a[k - 1], a[k]]; })),
        small('Duplicate', () => add({ ...JSON.parse(JSON.stringify(it)), id: undefined, x: it.x + 0.03, y: it.y + 0.03 })), small('Delete', remove));
      box.append(row); panel.append(box);
    }
    panel.append(bgBox, finishBox, tplBox);
  }

  drawBar(); drawPanel();
  return { paint, redraw() { paint(); drawPanel(); }, setSide(s) { side = s; selected = null; drawBar(); paint(); drawPanel(); }, reset() { history = []; future = []; selected = null; paint(); drawPanel(); } };
}
