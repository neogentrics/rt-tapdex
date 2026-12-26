// The wallet: other people's cards. Photograph or open one, straighten it, read it, keep it, find it again.
import { findCorners, warp, outputSize } from '../shared/warp.js';
import { readCard, withCode } from '../shared/readcard.js';
import { SITES } from '../shared/social.js';
import { linkEditor } from './links.js';
import { readCardPicture, strip } from './scan.js';
import { matches, fromCard } from '../shared/contact.js';
import jsQR from 'jsqr';
import { readText, isOpenable } from '../shared/incoming.js';
import { drawFace, loadPictures } from '../shared/draw.js';
import { FIELDS, FIELD_LABELS, LINK_FIELDS, cleanUrl, FACE_W, FACE_H } from '../shared/card.js';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return n;
};
const api = async (promise) => { const r = await promise; if (!r.ok) throw new Error(r.error); return r.value; };
const button = (text, onclick, cls = '') => el('button', { type: 'button', class: cls, text, onclick });
const onPhone = () => ['android', 'ios'].includes(window.tapdex.platform);

const canvasOf = (w, h) => el('canvas', { width: w, height: h });
/** A picture file as a canvas no bigger than `max` on its long side, turned the right way up. Redrawing it drops the hidden details. */
async function loadPicture(source, max = 2000) {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That file is not a picture that can be opened.'); });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = canvasOf(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height); bitmap.close();
  return c;
}
const jpeg = (canvas, quality = 0.88) => canvas.toDataURL('image/jpeg', quality);
function thumbOf(canvas) { const k = 300 / canvas.width; const c = canvasOf(300, Math.max(1, Math.round(canvas.height * k))); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return jpeg(c, 0.75); }
function designCanvas(entry, side = 'front', scale = 1) {
  const c = canvasOf(FACE_W * scale, FACE_H * scale); const g = c.getContext('2d'); g.scale(scale, scale);
  const draw = () => drawFace(g, entry.design[side], FACE_W, FACE_H, { person: entry.person, qrText: '' });
  draw(); loadPictures(entry.design).then(draw); return c;
}

export function createWallet(host, { toast, fail, forms, settings = () => ({}), onChange = () => {} }) {
  const view = { doubts: {}, list: [], query: '', group: '', tag: '', open: null, timer: 0, edits: 0, saved: 0 };
  const dialog = el('dialog', { class: 'scan shortcuts', 'aria-label': 'Add a card' });
  document.body.append(dialog);
  const close = () => { stopCamera(); dialog.close(); dialog.replaceChildren(); };
  dialog.addEventListener('close', () => stopCamera());
  forms?.add(dialog, { dismiss: '.cancel', close: () => close() });

  // ---------- the gallery ----------
  const search = el('input', { type: 'search', placeholder: 'Search names, companies, tags, notes', 'aria-label': 'Search the wallet', oninput: () => { view.query = search.value; drawGrid(); } });
  const groupSel = el('select', { 'aria-label': 'Group', onchange: () => { view.group = groupSel.value; drawGrid(); } });
  const tagSel = el('select', { 'aria-label': 'Tag', onchange: () => { view.tag = tagSel.value; drawGrid(); } });
  const grid = el('ul', { class: 'gallery' });
  const note = el('p', { class: 'hint' });
  const adders = el('div', { class: 'row' },
    button('Add from a picture…', () => pickPicture().then((c) => c && adjust(c)).catch(fail), 'big-btn'),
    button(onPhone() ? 'Take a photo…' : 'Use the camera…', () => takePhoto().then((c) => c && adjust(c)).catch(fail)),
    button('Scan a QR code…', () => scanCode().catch(fail)),
    button('Add from a link or file…', () => fromDigital()),
    button('Type one in', () => openNew({ source: 'typed' })));
  const home = el('div', { class: 'wallet-home screen' }, adders, el('div', { class: 'wallet-filters' }, search, groupSel, tagSel), note, grid);
  const detail = el('div', { class: 'wallet-detail', hidden: true });
  host.append(home, detail);

  async function refresh() {
    view.list = await api(window.tapdex.wallet.list());
    for (const [sel, all, key, label] of [[groupSel, 'All groups', 'groups', 'group'], [tagSel, 'All tags', 'tags', 'tag']]) {
      const values = [...new Set(view.list.flatMap((e) => e[key]))].sort((a, b) => a.localeCompare(b));
      if (!values.includes(view[label])) view[label] = '';
      sel.replaceChildren(el('option', { value: '', text: all }), ...values.map((v) => el('option', { value: v, text: v })));
      sel.value = view[label]; sel.hidden = !values.length;
    }
    drawGrid();
  }
  function drawGrid() {
    const found = view.list.filter((e) => matches(e, view.query, { group: view.group, tag: view.tag }));
    note.textContent = !view.list.length ? 'No cards yet. Add one from a picture, the camera, a QR code, a link or a file, or type it in. They stay on this device.' : !found.length ? 'Nothing matches.' : `${found.length} of ${view.list.length}`;
    grid.replaceChildren(...found.map((e) => {
      const pic = e.thumb ? el('img', { src: e.thumb, alt: '' }) : e.design ? designCanvas(e, 'front', 0.3) : el('div', { class: 'no-pic', 'data-look-plain': '', text: (e.person.name || '?').slice(0, 1).toUpperCase() });
      return el('li', {}, el('button', { type: 'button', class: 'tile', onclick: () => open(e.id).catch(fail) }, pic,
        el('span', { class: 'name', text: e.person.name || 'No name' }), el('span', { class: 'sub', text: e.person.company || e.person.title || '' })));
    }));
  }

  // ---------- one card ----------
  const save = async () => { clearTimeout(view.timer); view.timer = 0; const e = view.open; if (!e) return; const upTo = view.edits; const saved = await api(window.tapdex.wallet.save(e)); e.id = saved.id; e.added = saved.added; view.saved = upTo; onChange(); };
  const later = () => { view.edits += 1; clearTimeout(view.timer); view.timer = setTimeout(() => save().catch(fail), 500); onChange(); };
  async function back() { if (view.timer) await save().catch(fail); view.open = null; detail.hidden = true; detail.replaceChildren(); home.hidden = false; await refresh(); }
  async function open(id) { show(await api(window.tapdex.wallet.get(id))); }
  async function openNew(entry, images = {}, doubts = {}) {
    const blank = { person: {}, notes: '', tags: [], groups: [], design: null, thumb: '', ...entry };
    const saved = await api(window.tapdex.wallet.save(blank, images));
    view.doubts[saved.id] = doubts;
    await open(saved.id);
  }

  function show(entry) {
    view.open = entry; home.hidden = true; detail.hidden = false; detail.replaceChildren();
    let side = 'front';
    const face = el('div', { class: 'face' });
    const flipBtn = button('Show the back', () => { side = side === 'front' ? 'back' : 'front'; drawFaceView(); });
    const hasBack = !!entry.back || !!entry.design;
    function drawFaceView() {
      face.replaceChildren(entry[side] ? el('img', { src: entry[side], alt: `The ${side} of the card` }) : entry.design ? designCanvas(entry, side) : el('div', { class: 'no-pic', 'data-look-plain': '', text: 'No picture' }));
      flipBtn.textContent = side === 'front' ? 'Show the back' : 'Show the front'; flipBtn.hidden = !hasBack;
    }
    drawFaceView();
    const fields = el('div', { class: 'fields' }, ...FIELDS.map((key) => {
      const warn = el('span', { class: 'bad', 'aria-live': 'polite' });
      const check = () => { warn.textContent = LINK_FIELDS.includes(key) && input.value && !cleanUrl(input.value) ? 'Not saved: use a secure web address (https).' : ''; };
      // A detail the reader was not sure of is marked, with its line of the card beside it, until it is touched.
      const crop = view.doubts[entry.id]?.[key];
      const doubt = crop ? el('span', { class: 'doubt' }, el('span', { text: 'Hard to read. Check it against the card:' }), el('img', { src: crop, alt: `The ${FIELD_LABELS[key].toLowerCase()} as printed on the card` })) : null;
      const input = el('input', { type: 'text', id: `w-${key}`, maxlength: '200', autocomplete: 'off', oninput: () => { entry.person = { ...entry.person, [key]: input.value }; doubt?.remove(); delete view.doubts[entry.id]?.[key]; check(); later(); } });
      input.value = entry.person?.[key] ?? '';
      check();
      return el('label', { class: 'field' }, el('span', { text: FIELD_LABELS[key] }), input, warn, doubt);
    }));
    const list = (label, key) => {
      const input = el('input', { type: 'text', id: `w-${key}`, maxlength: '400', autocomplete: 'off', oninput: () => { entry[key] = input.value.split(',').map((s) => s.trim()).filter(Boolean); later(); } });
      input.value = (entry[key] ?? []).join(', ');
      return el('label', { class: 'field' }, el('span', { text: `${label} (separate with commas)` }), input);
    };
    const notes = el('textarea', { id: 'w-notes', maxlength: '4000', rows: '3', oninput: () => { entry.notes = notes.value; later(); } }); notes.value = entry.notes ?? '';
    // Calling, writing and visiting, straight from the card. Drawn again when a detail is changed.
    const reach = el('div', { class: 'row reach' });
    function drawReach() {
      const p = entry.person ?? {}; const number = String(p.phone ?? '').replace(/[^0-9+*]/g, '');
      const web = (v) => (v ? (/^https:/i.test(v) ? v : `https://${v.replace(/^http:\/\//i, '')}`) : '');
      const list = [['Call', number && `tel:${number}`], ['Text', onPhone() && number && `sms:${number}`], ['Email', p.email && `mailto:${p.email.trim()}`], ['Website', web(p.website)], ['Portfolio', web(p.portfolio)], ['Video', web(p.video)]];
      reach.replaceChildren(...list.filter(([, url]) => url && isOpenable(url)).map(([label, url]) => button(label, () => api(window.tapdex.openExternal(url)).catch(fail))));
      const company = String(p.company ?? '').trim();
      if (settings().companyLookup === true && company) reach.append(button('Look up this company\u2026', () => lookUpCompany(company).catch(fail)));
    }
    view.drawReach = drawReach;
    drawReach(); fields.addEventListener('input', drawReach);
    entry.person.social ??= [];
    const links = el('div', { class: 'social-box' });
    linkEditor(links, { links: () => entry.person.social, onChange: later, toast, addId: 'w-social-add', open: (url) => api(window.tapdex.openExternal(url)).catch(fail) });
    detail.append(
      el('div', { class: 'row' }, button('‹ Back to the wallet', () => back().catch(fail))),
      el('div', { class: 'detail-cols' },
        el('div', { class: 'detail-picture' }, face, el('div', { class: 'row' }, flipBtn,
          entry.front ? button('Pick the photo or logo…', () => pickPhoto(entry).catch(fail)) : null),
          entry.photo ? el('div', { class: 'row' }, el('img', { class: 'contact-photo', src: entry.photo, alt: 'Photo or logo for the contact' }), button('Remove', () => { entry.photo = ''; save().then(() => show(entry)).catch(fail); })) : null),
        el('div', { class: 'form screen' },
          el('div', { class: 'row' },
            button('Save to contacts', async () => { try { await save(); const r = await api(window.tapdex.wallet.toContacts(entry.id)); if (r?.message) toast(r.message); } catch (e) { fail(e); } }, 'big-btn'),
            button(onPhone() ? 'Send contact file…' : 'Save contact file…', async () => { try { await save(); const r = await api(window.tapdex.wallet.contactFile(entry.id)); if (r?.saved) toast('Contact file saved.'); } catch (e) { fail(e); } }),
            button('Delete', async () => { if (!confirm(`Delete ${entry.person.name || 'this card'} from the wallet? This cannot be undone.`)) return; try { clearTimeout(view.timer); view.timer = 0; view.open = null; view.saved = view.edits; onChange(); await api(window.tapdex.wallet.remove(entry.id)); await back(); } catch (e) { fail(e); } })),
          reach, fields, el('fieldset', { class: 'group' }, el('legend', { text: 'Social links' }), links),
          list('Groups', 'groups'), list('Tags', 'tags'),
          el('label', { class: 'field' }, el('span', { text: 'Notes, such as where you met' }), notes))));
  }

  /** Drag a square over the face or the logo on the card; it goes into the contact when saved to contacts. */
  async function pickPhoto(entry) {
    const img = new Image(); img.src = entry.front; await img.decode();
    const c = canvasOf(img.naturalWidth, img.naturalHeight); c.className = 'corner-canvas';
    const g = c.getContext('2d');
    let box = { x: c.width * 0.05, y: c.height * 0.1, s: c.height * 0.4 }, start = null;
    const paint = () => { g.drawImage(img, 0, 0); g.lineWidth = c.width / 250; g.strokeStyle = '#ffe08a'; g.strokeRect(box.x, box.y, box.s, box.s); };
    const at = (e) => { const b = c.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * c.width, ((e.clientY - b.top) / b.height) * c.height]; };
    c.addEventListener('pointerdown', (e) => { start = at(e); c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => { if (!start) return; const p = at(e); const s = Math.max(24, Math.abs(p[0] - start[0]), Math.abs(p[1] - start[1])); box = { x: p[0] < start[0] ? start[0] - s : start[0], y: p[1] < start[1] ? start[1] - s : start[1], s }; paint(); });
    c.addEventListener('pointerup', () => { start = null; });
    const done = () => { dialog.removeEventListener('cancel', done); close(); };
    dialog.addEventListener('cancel', done);
    dialog.replaceChildren(el('h2', { text: 'Pick the photo or logo' }), el('p', { class: 'hint', text: 'Drag a square over it.' }), c,
      el('div', { class: 'row' }, button('Use this', async () => { const out = canvasOf(320, 320); const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 320, 320); o.drawImage(img, box.x, box.y, box.s, box.s, 0, 0, 320, 320); entry.photo = jpeg(out, 0.85); done(); try { await save(); show(entry); } catch (e) { fail(e); } }, 'big-btn'), button('Cancel', done)));
    paint(); dialog.showModal();
  }

  // ---------- adding from a picture ----------
  function chooseFile(capture) {
    return new Promise((resolve) => {
      const input = el('input', { type: 'file', accept: 'image/*', hidden: true, capture: capture ? 'environment' : undefined });
      input.addEventListener('change', () => { const f = input.files?.[0]; input.remove(); resolve(f ?? null); });
      input.addEventListener('cancel', () => { input.remove(); resolve(null); });
      document.body.append(input); input.click();
    });
  }
  async function pickPicture() { const f = await chooseFile(false); return f ? loadPicture(f) : null; }

  let stream = null;
  function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }
  async function takePhoto() {
    if (onPhone()) { const f = await chooseFile(true); return f ? loadPicture(f) : null; }
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'environment' }, audio: false }); }
    catch { throw new Error('No camera could be opened. Check that one is connected and that TapDex may use it, or add a picture instead.'); }
    return new Promise((resolve) => {
      const video = el('video', { autoplay: true, muted: true, playsinline: true }); video.srcObject = stream;
      const done = (result) => { close(); resolve(result); };
      dialog.replaceChildren(el('h2', { text: 'Hold the card up to the camera' }), video,
        el('div', { class: 'row' }, button('Take the picture', () => { if (!video.videoWidth) return; const c = canvasOf(video.videoWidth, video.videoHeight); c.getContext('2d').drawImage(video, 0, 0); done(c); }, 'big-btn'), button('Cancel', () => done(null))));
      dialog.showModal();
    });
  }

  /** Lets the person check the four corners, then calls back with the straightened card. */
  function straighten(photo, title) {
    return new Promise((resolve) => {
      const smallW = Math.min(420, photo.width), k = smallW / photo.width;
      const small = canvasOf(smallW, Math.max(1, Math.round(photo.height * k))); const sg = small.getContext('2d', { willReadFrequently: true }); sg.drawImage(photo, 0, 0, small.width, small.height);
      const found = findCorners(sg.getImageData(0, 0, small.width, small.height).data, small.width, small.height);
      const inset = (x, y) => [x * photo.width, y * photo.height];
      let corners = found ? found.map(([x, y]) => [x / k, y / k]) : [inset(0.1, 0.1), inset(0.9, 0.1), inset(0.9, 0.9), inset(0.1, 0.9)];
      const view_ = canvasOf(photo.width, photo.height); view_.className = 'corner-canvas'; view_.tabIndex = 0;
      view_.setAttribute('aria-label', 'Drag the four dots onto the corners of the card. Keys 1 to 4 pick a corner and the arrows move it.');
      const g = view_.getContext('2d');
      let held = -1, picked = 0;
      const paint = () => {
        g.drawImage(photo, 0, 0);
        const r = Math.max(photo.width, photo.height) / 60;
        g.lineWidth = r / 4; g.strokeStyle = '#4da3ff'; g.beginPath(); corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
        corners.forEach(([x, y], i) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = i === picked ? '#ffe08a' : '#4da3ff'; g.fill(); g.strokeStyle = '#fff'; g.stroke(); g.strokeStyle = '#4da3ff'; });
      };
      const at = (e) => { const b = view_.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * photo.width, ((e.clientY - b.top) / b.height) * photo.height]; };
      const put = (i, x, y) => { corners[i] = [Math.min(photo.width - 1, Math.max(0, x)), Math.min(photo.height - 1, Math.max(0, y))]; paint(); };
      view_.addEventListener('pointerdown', (e) => { const p = at(e); held = corners.reduce((best, c, i) => (Math.hypot(c[0] - p[0], c[1] - p[1]) < Math.hypot(corners[best][0] - p[0], corners[best][1] - p[1]) ? i : best), 0); picked = held; view_.setPointerCapture(e.pointerId); put(held, ...p); });
      view_.addEventListener('pointermove', (e) => { if (held >= 0) put(held, ...at(e)); });
      view_.addEventListener('pointerup', () => { held = -1; }); view_.addEventListener('pointercancel', () => { held = -1; });
      view_.addEventListener('keydown', (e) => {
        if (/^[1-4]$/.test(e.key)) { picked = Number(e.key) - 1; paint(); return; }
        const step = (e.shiftKey ? 0.02 : 0.003) * photo.width; const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (mv) { e.preventDefault(); put(picked, corners[picked][0] + mv[0], corners[picked][1] + mv[1]); }
      });
      const flatten = (all) => {
        const c = all ? [[0, 0], [photo.width - 1, 0], [photo.width - 1, photo.height - 1], [0, photo.height - 1]] : corners;
        const [w, h] = outputSize(c);
        const src = photo.getContext('2d').getImageData(0, 0, photo.width, photo.height).data;
        const out = canvasOf(w, h); out.getContext('2d').putImageData(new ImageData(warp(src, photo.width, photo.height, c, w, h), w, h), 0, 0);
        return out;
      };
      const done = (result) => { dialog.removeEventListener('cancel', esc); close(); resolve(result); };
      const esc = () => done(null);
      dialog.addEventListener('cancel', esc);
      dialog.replaceChildren(el('h2', { text: title }), el('p', { class: 'hint', text: found ? 'Check the four corners; drag any that are off.' : 'The corners were not found. Drag the four dots onto the corners of the card.' }), view_,
        el('div', { class: 'row' }, button('Use this', () => { try { done(flatten(false)); } catch (e) { fail(e); } }, 'big-btn'), button('Use the whole picture', () => done(flatten(true))), button('Cancel', () => done(null))));
      paint(); if (!dialog.open) dialog.showModal();
    });
  }

  // Only after the person agrees, and only the company's name. Nothing that comes back is kept.
  async function lookUpCompany(company) {
    const name = company.slice(0, 120);
    const go = await ask('Look up this company?', `This sends only the company name, \u201c${name}\u201d, to Wikidata (wikidata.org). Nothing else on the card is sent.`, [['Send the name', true], ['Cancel', false]]);
    if (!go) return;
    const closeButton = () => el('div', { class: 'row' }, button('Close', () => close(), 'cancel big-btn'));
    const waiting = el('h2', { text: 'Looking it up\u2026' });
    dialog.replaceChildren(waiting, closeButton()); dialog.showModal();
    let found;
    try { found = await api(window.tapdex.company.lookUp(name)); } catch (e) { if (waiting.isConnected) close(); throw e; }
    if (!waiting.isConnected) return;             // closed while waiting
    const go2 = (label, url) => button(label, () => api(window.tapdex.openExternal(url)).catch(fail));
    dialog.replaceChildren(el('h2', { text: `About \u201c${name}\u201d` }),
      found.length ? el('ul', { class: 'company-list' }, ...found.map((c) => el('li', {}, el('strong', { text: c.name }), c.about ? el('p', { text: c.about }) : null,
        el('div', { class: 'row' }, c.website ? go2('Website', c.website) : null, go2('Wikidata page', c.page)))))
        : el('p', { text: 'Nothing was found with that name.' }),
      el('p', { class: 'hint', text: 'From Wikidata, public domain (CC0). Anyone can edit it, so check before you rely on it.' }), closeButton());
  }

  function ask(title, text, choices) {
    return new Promise((resolve) => {
      const done = (v) => { dialog.removeEventListener('cancel', esc); close(); resolve(v); };
      const esc = () => done(null);
      dialog.addEventListener('cancel', esc);
      dialog.replaceChildren(el('h2', { text: title }), el('p', { text }), el('div', { class: 'row' }, ...choices.map(([label, value], i) => button(label, () => done(value), i ? '' : 'big-btn'))));
      dialog.showModal();
    });
  }

  // A name on its own ("@ana") does not say which site it is on, so the person is asked. What they leave out is returned, to be kept.
  function askSite(handle) {
    return new Promise((resolve) => {
      const pick = el('select', { 'aria-label': 'Which site' }, el('option', { value: '', text: 'Choose the site\u2026' }), ...SITES.filter((s) => s.make(handle)).map((s) => el('option', { value: s.kind, text: s.kind })));
      const done = (v) => { dialog.removeEventListener('cancel', esc); close(); resolve(v); };
      const esc = () => done('');
      dialog.addEventListener('cancel', esc);
      dialog.replaceChildren(el('h2', { text: `Which site is @${handle} on?` }), el('p', { class: 'hint', text: 'The card does not say.' }), pick,
        el('div', { class: 'row' }, button('Add the link', () => { if (pick.value) done(pick.value); else toast('Choose the site first.'); }, 'big-btn'), button('Not a link', () => done(''), 'cancel')));
      dialog.showModal();
    });
  }
  async function askHandles(person) {
    const left = [];
    for (const handle of person.handles ?? []) {
      const kind = await askSite(handle);
      const url = kind ? SITES.find((s) => s.kind === kind).make(handle) : '';
      if (url) person.social.push({ kind, url }); else left.push(`@${handle}`);
    }
    delete person.handles;
    return left.length ? `On the card: ${left.join(', ')}` : '';
  }

  const readLines = (picture) => api(window.tapdex.read.lines(picture));

  async function adjust(photo) {
    const front = await straighten(photo, 'The front of the card');
    if (!front) return;
    let backSide = null;
    const how = await ask('Is there a back to this card?', 'If there is, add it now so both sides stay together.', [['No, keep it as it is', 'no'], ['Yes, take a photo', 'camera'], ['Yes, choose a picture', 'file'], ['Cancel', null]]);
    if (how === null) return;
    if (how !== 'no') { const second = await (how === 'camera' ? takePhoto() : pickPicture()); if (second) backSide = await straighten(second, 'The back of the card'); }
    dialog.replaceChildren(el('h2', { text: 'Reading the card…' }), el('p', { class: 'hint', text: 'This happens on your device.' })); dialog.showModal();
    let lines = [];
    try {
      for (const c of [front, backSide]) if (c) lines = lines.concat((await readCardPicture(c, readLines)).map((l) => ({ ...l, side: c })));
    } catch (e) { fail(e); } finally { close(); }
    const code = codeIn(front) || (backSide ? codeIn(backSide) : '') || codeIn(photo);
    const read = readCard(lines);
    const { from = {}, ...details } = read;
    const { person, notes } = withCode(details, code);
    const doubts = {};
    for (const [key, n] of Object.entries(from)) {
      const line = lines[n];
      if (line.confidence < 80 && person[key] && person[key] === details[key]) doubts[key] = strip(line.side, line).toDataURL('image/jpeg', 0.85);   // not one the QR code gave
    }
    const left = await askHandles(person);
    await openNew({ person, notes: [notes, left].filter(Boolean).join('\n'), source: 'scan', thumb: thumbOf(front) }, { front: jpeg(front), back: backSide ? jpeg(backSide) : '' }, doubts);
    toast('Check what was read and fix anything that is wrong.');
  }

  // ---------- adding a digital card or contact ----------
  const addFound = (found, source) => openNew(found.card ? fromCard(found.card, source) : { person: found.person, notes: found.notes ?? '', source });

  function fromDigital() {
    const input = el('input', { type: 'text', 'aria-label': 'Card link', placeholder: 'Paste a card link', maxlength: '12000' });
    const done = () => { dialog.removeEventListener('cancel', close); close(); };
    dialog.addEventListener('cancel', close);
    dialog.replaceChildren(el('h2', { text: 'Add a digital card' }), el('label', { class: 'field' }, el('span', { text: 'A link someone sent you' }), input),
      el('div', { class: 'row' },
        button('Add from the link', async () => { try { const found = readText(input.value); done(); await addFound(found, 'link'); } catch (e) { fail(e); } }, 'big-btn'),
        button('Open a card or contact file…', async () => { done(); try { const found = await api(window.tapdex.wallet.openCardFile()); if (found) await addFound(found, 'file'); } catch (e) { fail(e); } }),
        button('Cancel', done, 'cancel')));
    dialog.showModal();
  }

  /** The text of the QR code in a picture, or ''. */
  function codeIn(picture) {
    for (const longest of [1600, 1000, 2400, 640]) {
      const k = Math.min(1, longest / Math.max(picture.width, picture.height));
      const c = canvasOf(Math.round(picture.width * k), Math.round(picture.height * k));
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(picture, 0, 0, c.width, c.height);
      const found = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      if (found?.data) return found.data;
    }
    return '';
  }
  async function scanCode() {
    const how = await ask('Scan a QR code', 'Take a picture of the code, or choose a picture or screenshot that shows it.', [[onPhone() ? 'Take a photo' : 'Use the camera', 'camera'], ['Choose a picture', 'file'], ['Cancel', null]]);
    if (!how) return;
    const picture = await (how === 'camera' ? takePhoto() : pickPicture());
    if (!picture) return;
    const text = codeIn(picture);
    if (!text) throw new Error('No QR code was found in that picture. Get the whole code in, straight on, and try again.');
    await addFound(readText(text), 'scan');
    toast('Added to your wallet.');
  }

  async function addArrived(found) { if (view.timer) await save().catch(fail); await addFound(found, found.card ? 'link' : 'file'); }

  /** A photo of your own card: straightened and read, for making an editable card from it. */
  async function scanOwn(camera) {
    const photo = await (camera ? takePhoto() : pickPicture());
    if (!photo) return null;
    const flat = await straighten(photo, 'Your card');
    if (!flat) return null;
    dialog.replaceChildren(el('h2', { text: 'Reading the card\u2026' }), el('p', { class: 'hint', text: 'This happens on your device.' })); dialog.showModal();
    let person = {};
    try { person = withCode(readCard(await readCardPicture(flat, readLines)), codeIn(flat) || codeIn(photo)).person; } catch (e) { fail(e); } finally { close(); }
    await askHandles(person);
    const how = await ask('How should your new card look?', 'Use the photo as the front of the card, or start from one of the app\u2019s designs with the details filled in. Either way you can change everything afterwards.', [['Keep my design', 'photo'], ['Use an app design', 'template'], ['Cancel', null]]);
    return how ? { flat, person, how } : null;
  }

  return { scanOwn, addArrived, refresh, show: back, pending: () => view.edits !== view.saved,
    redrawReach: () => view.drawReach?.(),
    /** Saves what was typed. False when it could not be. */
    flush: async () => { if (!view.timer && view.edits === view.saved) return true; try { await save(); return true; } catch (e) { fail(e); return false; } }, addPicture: (blob) => loadPicture(blob).then(adjust) };
}
