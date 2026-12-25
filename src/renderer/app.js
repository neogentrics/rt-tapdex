import { createStage } from './stage.js';
import { createDesigner } from './designer.js';
import { createWallet } from './wallet.js';
import { setUpTap } from './tap.js';
import { setUpSync } from './syncui.js';
import { setUpHelp } from './help.js';
import { createOffer } from './offer.js';
import { askDiscard } from './ask.js';
import { guardForms } from '../main/core/close-guard/forms.js';
import { loadPicture, toDataUrl } from './picture.js';
import { qrSvg } from '../shared/qr.js';
import { essentialsLink, fullLink, linkSize } from '../shared/link.js';
import { newCard, cleanUrl, LINK_FIELDS, FIELDS, FIELD_LABELS, SOCIAL_KINDS, TEMPLATES, FACE_W, FACE_H } from '../shared/card.js';
import { drawFace, loadPictures } from '../shared/draw.js';
import { applyChoice, cleanChoice, followSystem, replacedTheme } from '../theme/picker.js';
import { mountThemeButton } from '../theme/theme-button.js';
import { utilityButton } from '../theme/shell.js';
import themes from '../theme/themes.json';
import looks from '../theme/looks.json';
import { createUpdateNotice } from '../main/core/update-notice/update-notice.js';
import '../main/core/whats-new/whats-new.js';   // sets window.RTWhatsNew

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return n;
};
const api = async (promise) => { const r = await promise; if (!r.ok) throw new Error(r.error); return r.value; };
const DEFAULT_PAGE = 'https://recontowers.com/tapdex/card/';
const lists = { themes, looks };

// Closing never loses work: every change is saved as it is made, and the window only closes once the last one is on disk.
const unsaved = { edits: 0, saved: 0, failed: new Map() };
let wallet = null;
const pending = () => unsaved.edits !== unsaved.saved || unsaved.failed.size > 0 || !!wallet?.pending() || forms.holding();
const reportPending = () => window.tapdex.close?.report(pending());
const forms = guardForms({ ask: askDiscard, onChange: () => reportPending() });

const state = { list: [], card: null, back: '', tab: 'details', settings: {}, stage: null, designer: null, saveTimer: 0 };
let toastTimer = 0;
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200); }
const fail = (e) => toast(String(e?.message || e));

const pageUrl = () => state.settings.pageUrl || DEFAULT_PAGE;
/** What a QR code of the open card holds: its page when there is one, otherwise the contact itself. */
const qrPayload = () => essentialsLink(state.card, pageUrl());
const info = () => ({ person: state.card.person, qrText: (() => { try { return qrPayload(); } catch { return ''; } })() });
const reduceMotion = () => state.settings.motion === 'simple' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- cards: list, open, save ----------
function thumb(card) { const c = document.createElement('canvas'); c.width = 252; c.height = 144; const g = c.getContext('2d'); g.scale(252 / FACE_W, 144 / FACE_H);
  const draw = () => drawFace(g, card.design.front, FACE_W, FACE_H, { person: card.person, qrText: '' });
  draw(); loadPictures(card.design).then(draw); return c; }

async function loadList(selectId) {
  state.list = await api(window.tapdex.cards.list());
  const ul = $('cards'); ul.replaceChildren();
  for (const item of state.list) {
    const full = item.id === state.card?.id ? state.card : await api(window.tapdex.cards.get(item.id)).catch(() => null);
    if (!full) continue;
    const b = el('button', { type: 'button', class: 'card-item', 'aria-current': String(item.id === (selectId ?? state.card?.id)), 'data-id': item.id },
      thumb(full), el('span', {}, el('span', { class: 'name', text: item.name || item.label || 'Untitled' }), el('span', { class: 'sub', text: item.main ? 'Main card' : item.finish })));
    b.addEventListener('click', () => openCard(item.id)); ul.append(el('li', {}, b));
  }
}

async function openCard(id) {
  await flushSave();
  state.card = await api(window.tapdex.cards.get(id));
  state.back = ''; $('welcome').hidden = true; showTab(state.tab); await loadList(id); fillDetails(); state.designer?.reset(); refreshViews();
}

function scheduleSave() { unsaved.edits += 1; clearTimeout(state.saveTimer); state.saveTimer = setTimeout(flushSave, 600); reportPending(); }
/** Saves the open card, and any that failed before. False when something is still not on disk. */
async function flushSave() {
  clearTimeout(state.saveTimer); state.saveTimer = 0;
  const upTo = unsaved.edits;
  const cards = new Map(unsaved.failed);
  if (state.card) cards.set(state.card.id, state.card);   // hold on to them: another card may be opened while this one is being saved
  let ok = true;
  for (const [id, card] of cards) {
    try { const saved = await api(window.tapdex.cards.save(card)); card.id = saved.id; card.updated = saved.updated; unsaved.failed.delete(id); }
    catch (e) { ok = false; unsaved.failed.set(id, card); fail(e); }
  }
  if (ok) unsaved.saved = upTo;
  reportPending();
  if (cards.size) await loadList(state.card?.id).catch(fail);
  return ok;
}
function onCardChanged(card, liveOnly = false) { state.card = card; refreshViews(); if (!liveOnly) scheduleSave(); }

function refreshViews() {
  if (!state.card) return;
  state.stage?.setCard(state.card, info());
  if (state.tab === 'share') drawShare();
}

// ---------- tabs ----------
const TABS = ['details', 'design', 'show', 'share'];
function showTab(name) {
  state.tab = name;
  for (const t of TABS) { const on = t === name && state.card; $(`panel-${t}`).hidden = !on; const b = $(`tab-${t}`); b.classList.toggle('active', t === name); b.setAttribute('aria-selected', String(t === name)); b.tabIndex = t === name ? 0 : -1; }
  if (!state.card) return;
  if (name === 'design') { if (!state.designer) state.designer = createDesigner($('designer'), { getCard: () => state.card, setCard: onCardChanged, getInfo: info, fail }); state.designer.redraw(); }
  if (name === 'show') ensureStage();
  state.stage?.setActive(name === 'show');
  if (name === 'share') drawShare();
}
function ensureStage() {
  if (!state.stage) {
    state.stage = createStage($('stage'), { reduceMotion, forceFlat: state.settings.motion === 'simple' });
    $('stage-note').textContent = state.stage.mode === 'webgl' ? 'Drag the card, or click it, to turn it over.' : 'Click the card to turn it over (simple motion).';
  }
  state.stage.setCard(state.card, info());
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) showTab(b.id.slice(4)); });
$('tabs').addEventListener('keydown', (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; const i = TABS.indexOf(state.tab) + (e.key === 'ArrowRight' ? 1 : -1); const next = TABS[(i + TABS.length) % TABS.length]; showTab(next); $(`tab-${next}`).focus(); });
window.addEventListener('tapdex-picture', () => { if (state.card && state.tab === 'show') state.stage?.setCard(state.card, info()); });
$('btn-flip').addEventListener('click', () => state.stage?.flip());
$('stage').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); state.stage?.flip(); } });

// ---------- details ----------
function fillDetails() {
  const c = state.card; $('f-label').value = c.label;
  const host = $('fields'); host.replaceChildren();
  for (const key of FIELDS) {
    const input = el('input', { type: key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text', id: `f-${key}`, maxlength: '200', autocomplete: 'off' }); input.value = c.person[key] ?? '';
    const warn = el('span', { class: 'bad', 'aria-live': 'polite' });
    input.addEventListener('input', () => { c.person[key] = input.value; warn.textContent = LINK_FIELDS.includes(key) && input.value && !cleanUrl(input.value) ? 'Use a secure web address (https).' : ''; onCardChanged(c); });
    host.append(el('label', { class: 'field' }, el('span', { text: FIELD_LABELS[key] }), input, warn));
  }
  drawSocial(); $('btn-main').disabled = state.list.find((i) => i.id === c.id)?.main ?? false;
}
function drawSocial() {
  const c = state.card; const host = $('social'); host.replaceChildren();
  (c.person.social ?? []).forEach((s, i) => {
    const kind = el('select', { 'aria-label': 'Which site' }); for (const k of SOCIAL_KINDS) { const o = el('option', { value: k, text: k }); if (k === s.kind) o.selected = true; kind.append(o); }
    const url = el('input', { type: 'text', 'aria-label': 'Address', maxlength: '500' }); url.value = s.url;
    const rm = el('button', { type: 'button', text: 'Remove', 'aria-label': `Remove link ${i + 1}` });
    kind.addEventListener('change', () => { s.kind = kind.value; onCardChanged(c); }); url.addEventListener('input', () => { s.url = url.value; onCardChanged(c); });
    rm.addEventListener('click', () => { c.person.social.splice(i, 1); drawSocial(); onCardChanged(c); });
    host.append(el('div', { class: 'social-row' }, kind, url, rm));
  });
}
$('social-add').addEventListener('click', () => { const c = state.card; if (c.person.social.length >= 12) return toast('That is the most links a card holds.'); c.person.social.push({ kind: 'LinkedIn', url: '' }); drawSocial(); });
$('btn-copy-card').addEventListener('click', async () => {
  try {
    await flushSave();
    const card = state.card;
    const saved = await api(window.tapdex.cards.save({ ...card, id: '', label: `${(card.label || card.person.name || 'Card').slice(0, 52)} (copy)` }));
    await openCard(saved.id); toast('This is a copy. Change what differs.');
  } catch (e) { fail(e); }
});
$('f-label').addEventListener('input', () => { state.card.label = $('f-label').value; onCardChanged(state.card); });
$('btn-main').addEventListener('click', async () => { try { await flushSave(); await api(window.tapdex.cards.setMain(state.card.id)); await loadList(state.card.id); fillDetails(); toast('This is now your main card.'); } catch (e) { fail(e); } });
$('btn-delete').addEventListener('click', async () => {
  if (!confirm(`Delete "${state.card.label || 'this card'}"? This cannot be undone.`)) return;
  try { const id = state.card.id; state.card = null; clearTimeout(state.saveTimer); unsaved.saved = unsaved.edits; unsaved.failed.delete(id); reportPending(); await api(window.tapdex.cards.remove(id)); await start(); } catch (e) { fail(e); }
});

// ---------- share ----------
function drawShare() {
  const c = state.card; const note = $('qr-note'); const qr = $('qr'); qr.replaceChildren();
  try {
    const svg = qrSvg(qrPayload(), { dark: '#0b1230', light: '#ffffff' });
    qr.append(document.importNode(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, true));
    note.textContent = 'Point a phone camera at this to open your card.';
  } catch { note.textContent = 'This card has too much text for a QR code. Shorten a few fields.'; }
  const full = linkSize(fullLink(c, pageUrl()));
  $('s-size').textContent = full.risky ? `The link with the whole design is ${full.chars} characters long; some message apps cut links that long. The plain card link is shorter.` : '';
}
const copy = async (text, what) => { try { await api(window.tapdex.share.copy(text)); toast(`${what} copied.`); } catch (e) { fail(e); } };
$('s-copy').addEventListener('click', () => copy(essentialsLink(state.card, pageUrl()), 'Card link'));
$('s-copy-full').addEventListener('click', () => copy(fullLink(state.card, pageUrl()), 'Link with the whole design'));
$('s-email').addEventListener('click', () => api(window.tapdex.share.email(fullLink(state.card, pageUrl()), state.card.person.name)).catch(fail));
const cardLink = () => essentialsLink(state.card, pageUrl());
$('s-vcard').addEventListener('click', async () => { try { await flushSave(); const r = await api(window.tapdex.share.saveContact(state.card.id, cardLink())); if (r.saved) toast('Contact file saved.'); } catch (e) { fail(e); } });
$('s-export').addEventListener('click', async () => { try { await flushSave(); const r = await api(window.tapdex.share.exportCard(state.card.id)); if (r.saved) toast('Card file saved.'); } catch (e) { fail(e); } });

// ---------- new, import, welcome ----------
async function createFrom(templateId, name) {
  const card = newCard(templateId, { name }, ''); const saved = await api(window.tapdex.cards.save(card));
  state.tab = 'details'; await openCard(saved.id);
}
function drawWelcome() {
  const host = $('welcome-templates'); host.replaceChildren();
  for (const [id, t] of Object.entries(TEMPLATES)) {
    const sample = newCard(id, { name: 'Your Name', title: 'Your title', company: 'Your company', phone: '+1 555 0100', email: 'you@example.com', website: 'example.com' }, '0000000000000000');
    const c = thumb(sample); const b = el('button', { type: 'button', class: 'template', 'aria-label': `Start with the ${t.label} look` }, c, el('span', { text: t.label }));
    b.addEventListener('click', () => createFrom(id, $('welcome-name').value.trim()).catch(fail)); host.append(b);
  }
}
// The "new card" screen: the looks to start from, with a way back when there is a card to go back to.
function showWelcome() {
  $('welcome-title').textContent = state.list.length ? 'New card' : 'Make your first card';
  $('welcome-cancel').hidden = !state.back;
  drawWelcome(); $('welcome').hidden = false; for (const t of TABS) $(`panel-${t}`).hidden = true;
}
$('btn-new').addEventListener('click', async () => {
  await flushSave();
  state.back = state.card?.id || state.back; state.card = null; state.stage?.setActive(false); $('welcome-name').value = '';
  for (const b of $('cards').querySelectorAll('.card-item')) b.setAttribute('aria-current', 'false');
  showWelcome(); $('welcome-name').focus();
});
// Leaving the "new card" screen with a name typed asks first.
async function leaveWelcome() {
  if (!state.back || (!$('welcome').hidden && $('welcome-name').value.trim() && !(await askDiscard()))) return;
  await openCard(state.back);
}
$('welcome-cancel').addEventListener('click', () => leaveWelcome().catch(fail));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('welcome').hidden && state.back && !document.querySelector('dialog[open]')) { e.preventDefault(); leaveWelcome().catch(fail); } });
const importFile = async () => { try { const c = await api(window.tapdex.share.importCard()); if (c) { await openCard(c.id); toast('Card opened as a new card.'); } } catch (e) { fail(e); } };
$('btn-open').addEventListener('click', importFile);

// ---------- preferences ----------
// The saved theme as a whole choice. A card saved before there was Light, Dark or Auto keeps the version it had.
const savedChoice = () => cleanChoice({ theme: state.settings.theme || 'dusk', mode: state.settings.mode, look: state.settings.look || 'solid', crystal: state.settings.crystal === true || state.settings.crystal === 'true', font: 'theme' }, lists);
const wear = (choice) => applyChoice(document.documentElement, choice, lists);
const keep = async (choice) => { state.settings = await api(window.tapdex.settings.set({ theme: choice.theme, mode: choice.mode, look: choice.look, crystal: !!choice.crystal })); };
let themeButton = null;
// The Theme button and its pop-up are the same in every app of the suite.
async function startTheme() {
  const gone = state.settings.theme && !state.settings.mode ? replacedTheme(state.settings.theme, themes) : null;
  const choice = savedChoice();
  wear(choice);
  themeButton = mountThemeButton($('btn-theme'), { themes, looks, fonts: { families: [], defaults: [] }, sections: ['colours', 'looks'], choice, onChange: (next) => { wear(next); keep(next).catch(fail); } });
  followSystem(() => wear(savedChoice()));
  if (gone) { await keep(choice); toast(`${gone.from.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')} is now ${gone.family.label}. You can change it under Theme.`); }
}
function openPrefs() {
  $('p-motion').value = state.settings.motion || 'full'; $('p-page').value = state.settings.pageUrl || ''; $('p-size').value = state.settings.textSize || '100';
  $('p-lookup').checked = state.settings.companyLookup === true;
  $('prefs').showModal();
}
{ const b = utilityButton('preferences', { onClick: openPrefs, keys: 'Ctrl+,' }); b.id = 'btn-prefs'; $('btn-prefs').replaceWith(b); }
// Support is a link and nothing more. It is left out on iPhone, whose store does not allow it.
const PATREON = 'https://www.patreon.com/ReconTowersSoftware';
$('btn-patreon').hidden = window.tapdex.platform === 'ios';
$('btn-patreon').addEventListener('click', () => api(window.tapdex.openExternal(PATREON)).catch(fail));
const applyTextSize = () => window.tapdex.textSize?.(Number(state.settings.textSize) || 100);
$('p-lookup').addEventListener('change', async () => { try { state.settings = await api(window.tapdex.settings.set({ companyLookup: $('p-lookup').checked })); wallet.redrawReach(); } catch (e) { fail(e); } });
$('p-size').addEventListener('change', async () => { try { state.settings = await api(window.tapdex.settings.set({ textSize: $('p-size').value })); applyTextSize(); } catch (e) { fail(e); } });
$('p-close').addEventListener('click', async () => {
  const page = $('p-page').value.trim(); if (page && !/^https:\/\/[^\s#]+$/.test(page)) { toast('The card page address must start with https://'); return; }
  try {
    const motion = $('p-motion').value; const changedMotion = motion !== (state.settings.motion || 'full');
    state.settings = await api(window.tapdex.settings.set({ motion, pageUrl: page }));
    if (changedMotion && state.stage) { state.stage.dispose(); state.stage = null; if (state.tab === 'show') ensureStage(); }
    refreshViews(); $('prefs').close();
  } catch (e) { fail(e); }
});

// A click outside closes these, the same as their Done button (they keep what was chosen).
function closeOnOutside(dialog, close = () => dialog.close()) {
  let downOutside = false;
  const outside = (e) => { const r = dialog.getBoundingClientRect(); return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  dialog.addEventListener('pointerdown', (e) => { downOutside = outside(e); });
  dialog.addEventListener('click', (e) => { if (downOutside && outside(e)) close(); downOutside = false; });
}
closeOnOutside($('prefs'), () => $('p-close').click());
// The card page address and the motion choice take effect on Done, so leaving Preferences another way asks first if one was changed.
forms.add($('prefs'), { dismiss: '', changed: () => $('p-page').value.trim() !== (state.settings.pageUrl || '') || $('p-motion').value !== (state.settings.motion || 'full') });
$('p-page').addEventListener('input', () => reportPending());
$('p-motion').addEventListener('change', () => reportPending());

// ---------- updates ----------
const notice = createUpdateNotice({
  text: () => ({ ready: 'Version {version} is ready to install.', available: 'Version {version} is available.', restart: 'Restart to update', download: 'Open the download page', later: 'Later', label: 'Update', dot: 'Update ready' }),
  onRestart: () => window.tapdex.update.install(), onDownload: () => window.tapdex.update.openPage(), onLater: () => window.tapdex.update.later(),
  dotTarget: () => $('btn-prefs'),
});
window.tapdex.update.onStatus((s) => notice.update(s));

// ---------- my cards or the wallet ----------
wallet = createWallet($('wallet'), { toast, fail, forms, settings: () => state.settings, onChange: () => reportPending() });
let mode = 'mine';
async function setMode(next) {
  if (next === mode) return;
  if (mode === 'mine') await flushSave(); else await wallet.flush();
  mode = next;
  const inWallet = mode === 'wallet';
  for (const [id, on] of [['mode-mine', !inWallet], ['mode-wallet', inWallet]]) { $(id).classList.toggle('active', on); $(id).setAttribute('aria-pressed', String(on)); }
  document.body.dataset.mode = mode;
  $('tabs').hidden = inWallet; document.querySelector('.sidebar').hidden = inWallet; $('wallet').hidden = !inWallet;
  if (inWallet) { $('welcome').hidden = true; for (const t of TABS) $(`panel-${t}`).hidden = true; state.stage?.setActive(false); await wallet.show(); }
  else if (state.card) showTab(state.tab); else showWelcome();
}
$('mode-mine').addEventListener('click', () => setMode('mine').catch(fail));
$('mode-wallet').addEventListener('click', () => setMode('wallet').catch(fail));

// A card or contact from outside is offered first, and kept only when asked.
const offer = createOffer({ toast, fail, keep: async (found) => { await setMode('wallet'); await wallet.addArrived(found); } });
// Tap to share, and cards that arrive by tap or link (phones only).
setUpTap({ toast, fail, offer, shareLink: async () => { await flushSave(); return essentialsLink(state.card, pageUrl()); } });
// A .rtcard or .vcf file opened with TapDex from outside it.
const takeFile = async () => { const found = await api(window.tapdex.incoming.take()); if (found) offer(found); };
window.tapdex.incoming?.onFile(() => takeFile().catch(fail));

// ---------- a card made from a photo of your own ----------
async function fromPhoto(camera) {
  const got = await wallet.scanOwn(camera);
  if (!got) return;
  const person = { ...got.person, name: got.person.name || $('welcome-name').value.trim() };
  const card = newCard('paper', person, '');
  if (got.how === 'photo') {
    const src = toDataUrl(await loadPicture(got.flat.toDataURL('image/jpeg', 0.92), 1050));
    card.design.front = { bg: { from: '#ffffff', to: '#ffffff', angle: 0 }, items: [{ id: 'photo', type: 'image', x: 0, y: 0, w: 1, h: 1, src, fit: 'cover', mask: 'none' }] };
  }
  const saved = await api(window.tapdex.cards.save(card));
  state.tab = 'details'; await openCard(saved.id);
  toast('Check what was read and fix anything that is wrong.');
}
$('btn-photo-file').addEventListener('click', () => fromPhoto(false).catch(fail));
$('btn-photo-camera').addEventListener('click', () => fromPhoto(true).catch(fail));

// Sync, and reloading what is on screen when something came in from another device.
setUpSync({
  toast, fail, forms,
  flush: async () => { if (state.saveTimer) await flushSave(); await wallet.flush(); },
  reload: async () => {
    state.settings = await api(window.tapdex.settings.get());
    if (state.card) {
      const id = state.card.id;
      const fresh = await api(window.tapdex.cards.get(id)).catch(() => null);
      if (!fresh) { state.card = null; if (mode === 'mine') await start(); else state.list = []; }
      else { state.card = fresh; await loadList(id); fillDetails(); state.designer?.reset(); refreshViews(); }
    } else if ((await api(window.tapdex.cards.list())).length && mode === 'mine') await start(); else await loadList();
    if (mode === 'wallet') await wallet.show();
  },
});

// ---------- help ----------
const onPhone = ['android', 'ios'].includes(window.tapdex.platform);
const showHelp = setUpHelp({ phone: onPhone });
api(window.tapdex.version()).then((v) => { $('about-version').textContent = `RT TapDex, version ${v}`; }).catch(() => {});
if (window.tapdex.platform === 'ios') { $('btn-check').parentElement.hidden = true; $('about-update').textContent = 'Updates come from the App Store.'; }
$('btn-check').addEventListener('click', async () => {
  const b = $('btn-check'); b.disabled = true; $('about-update').textContent = 'Looking…';
  try {
    const s = await api(window.tapdex.update.check()); notice.update(s);
    $('about-update').textContent = s.state === 'available' || s.state === 'ready' || s.state === 'downloading' ? `Version ${s.version} is available.` : s.state === 'error' ? 'Could not check. Try again later.' : 'No newer version was found.';
  } catch { $('about-update').textContent = 'Could not check. Try again later.'; } finally { b.disabled = false; }
});

// ---------- what's new ----------
const CHANGES_ONLINE = 'https://github.com/neogentrics/rt-tapdex/blob/main/CHANGELOG.md';
const whatsNew = window.RTWhatsNew.create({ openOnline: () => api(window.tapdex.openExternal(CHANGES_ONLINE)).catch(fail) });
document.getElementById('whatsNew')?.classList.add('shortcuts');   // the class every look knows a window by
// As the app opens it shows only after an update; asked for from Help or Preferences it shows this version's notes.
async function showWhatsNew(onStart) {
  const notes = await api(window.tapdex.whatsNew(onStart));
  if (!notes && onStart) return;
  const version = await api(window.tapdex.version());
  whatsNew.show({ heading: `What’s new in ${version}`, entries: notes?.entries ?? [] });
}
{ const b = document.createElement('button'); b.type = 'button'; b.id = 'btn-whats-new'; b.textContent = 'What’s new'; b.addEventListener('click', () => showWhatsNew(false).catch(fail)); $('help-links').append(b); }

// ---------- menu ----------
window.tapdex.onMenu(async (name) => {
  if (name.startsWith('help')) return showHelp(name.slice(5) || 'help');
  if (name === 'whats-new') return showWhatsNew(false).catch(fail);
  if (name === 'wallet') return setMode('wallet').catch(fail);
  if (name !== 'preferences') await setMode('mine').catch(fail);
  if (name === 'new-card') $('btn-new').click(); else if (name === 'import-card') importFile(); else if (name === 'preferences') openPrefs();
  else if (name === 'export-card' && state.card) $('s-export').click(); else if (name === 'save-contact' && state.card) $('s-vcard').click();
  else if (name.startsWith('tab-') && state.card) showTab(name.slice(4));
});

// ---------- start ----------
async function start() {
  state.settings = await api(window.tapdex.settings.get());
  await startTheme();
  applyTextSize();
  const list = await api(window.tapdex.cards.list());
  if (list.length) await openCard(list[0].id);
  else { state.card = null; state.back = ''; state.list = []; $('cards').replaceChildren(); showWelcome(); }
  document.body.dataset.state = 'ready';
  showWhatsNew(true).catch(fail);
  if (window.tapdex.incoming) takeFile().catch(fail);
  window.tapdex.update.status().then((r) => { if (r.ok) notice.update(r.value); });
}
if (onPhone) { $('s-email').textContent = 'Share with an app…'; $('s-vcard').textContent = 'Send contact file (.vcf)…'; $('s-export').textContent = 'Send card file (.rtcard)…'; }
// A phone can close the app without warning, so save as soon as it leaves the screen.
document.addEventListener('visibilitychange', () => { if (!document.hidden) return; if (state.saveTimer) flushSave(); wallet.flush(); });
window.addEventListener('beforeunload', () => { if (state.saveTimer) flushSave(); });
// Every way of closing the window waits here (computers; a phone has no close to wait for).
window.tapdex.close?.onSave(async () => {
  if (!(await forms.confirmAll())) return false;
  const cards = unsaved.edits === unsaved.saved && !unsaved.failed.size ? true : await flushSave();
  const others = await wallet.flush();
  return cards && others !== false;
});
window.tapdex.close?.report(false);
start().catch(fail);
