'use strict';
// The phone's version of the desktop preload: the same window.tapdex the screens already talk to, built on the phone's own storage and
// share sheet. Nothing here knows about Capacitor; the few things it needs from the phone come in as `phone`, so it runs in tests too.
const { lookUp } = require('../shared/company');
const { cleanCard, newId, ID } = require('../shared/card');
const { toVCard, vcardFileName } = require('../shared/vcard');
const { packCard, unpackCard, LIMITS } = require('../shared/rtcard');
const { readFile: readIncomingFile, isOpenable } = require('../shared/incoming');
const { compareVersions } = require('../main/core/updater/version');
const { due } = require('../main/core/whats-new-notes/notes');
const { createWallet } = require('../shared/walletstore');
const { createPhoneSync } = require('./sync');
const { localSide } = require('../shared/syncside');

const SETTING_KEYS = { theme: 40, look: 40, crystal: 5, font: 60, pageUrl: 300, motion: 10, textSize: 3, mainCardId: 16, seenVersion: 40, companyLookup: 5 };
const RELEASES_API = 'https://api.github.com/repos/neogentrics/rt-tapdex-releases/releases/latest';
const RELEASES_PAGE = 'https://github.com/neogentrics/rt-tapdex-releases/releases';
const SIX_HOURS = 6 * 60 * 60 * 1000;
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);

function createMobileStore(files) {
  const cardFile = (id) => { if (!ID.test(id ?? '')) throw new Error('That is not a card.'); return `cards/${id}.json`; };
  const readJson = async (file) => {
    for (const f of [file, `${file}.tmp`]) {                      // the .tmp is the whole new copy if the app died between the two steps
      const text = await files.read(f);
      if (text !== null) { try { return JSON.parse(text); } catch { /* try the other */ } }
    }
    return null;
  };
  const writeJson = async (file, value) => { await files.write(`${file}.tmp`, JSON.stringify(value, null, 2)); await files.rename(`${file}.tmp`, file); };

  async function readCard(id) { const raw = await readJson(cardFile(id)); if (!raw) return null; try { return cleanCard({ ...raw, id }); } catch { return null; } }
  async function settings() { const s = await readJson('settings.json'); return s && typeof s === 'object' ? s : {}; }
  async function setSettings(patch) {
    const now = await settings();
    for (const [k, v] of Object.entries(patch ?? {})) {
      if (!(k in SETTING_KEYS)) continue;
      if (typeof v === 'boolean') now[k] = v; else if (typeof v === 'string' && v.length <= SETTING_KEYS[k]) now[k] = v;
    }
    await writeJson('settings.json', now);
    return now;
  }
  async function list() {
    const ids = [...new Set((await files.list('cards')).map((n) => n.replace(/\.json(\.tmp)?$/, '')).filter((n) => ID.test(n)))];
    const main = (await settings()).mainCardId;
    const cards = (await Promise.all(ids.map(readCard))).filter(Boolean).map((c) => ({ id: c.id, label: c.label, name: c.person.name, updated: c.updated, finish: c.design.finish, main: c.id === main }));
    return cards.sort((a, b) => (b.main - a.main) || (b.updated - a.updated));
  }
  return {
    list, get: readCard, settings, setSettings,
    async save(card) {
      const c = cleanCard(card);
      const saved = { ...c, id: c.id || newId(), updated: Date.now() };
      await writeJson(cardFile(saved.id), saved);
      if (!(await settings()).mainCardId) await setSettings({ mainCardId: saved.id });
      return saved;
    },
    async remove(id) {
      const file = cardFile(id);
      await files.remove(`${file}.tmp`); await files.remove(file);
      if ((await settings()).mainCardId === id) await setSettings({ mainCardId: (await list())[0]?.id ?? '' });
    },
    /** For sync: stores a card as it is, keeping the time it was last changed. */
    async put(card) {
      const c = cleanCard(card);
      await writeJson(cardFile(c.id), c);
      if (!(await settings()).mainCardId) await setSettings({ mainCardId: c.id });
    },
    async setMain(id) { if (!(await readCard(id))) throw new Error('That card is not here.'); await setSettings({ mainCardId: id }); },
  };
}

/** Is there a newer build for the website download? Gives a status for the update card, or idle. Never throws. */
async function findUpdate(fetchImpl, current) {
  try {
    const res = await fetchImpl(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return { state: 'idle' };
    const release = await res.json();
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    const hasApk = Array.isArray(release.assets) && release.assets.some((a) => String(a.name).toLowerCase().endsWith('.apk'));
    if (!/^\d+\.\d+\.\d+/.test(version) || !hasApk || compareVersions(version, current) <= 0) return { state: 'idle' };
    return { state: 'available', version, url: isHttps(release.html_url) && release.html_url.startsWith(RELEASES_PAGE) ? release.html_url : RELEASES_PAGE };
  } catch { return { state: 'idle' }; }
}

/**
 * phone: { files: {read, write, rename, remove, list}, shareFile(name, {text} | {base64}, title, message), shareText(text, title),
 *          copy(text), open(url), textSize(percent), takeFile() -> Uint8Array|null, pickFile() -> Uint8Array|null, addContact(fields), readLines(picture), cutout(rgba), syncFile: {pick, read, write}, tap: {status, start, stop, openSettings, takeLink, onLink}, fetch }
 * options: { version, changelog: the text of CHANGELOG.md, checkUpdates: false for the Play build (Google Play updates it) }
 */
function createBridge(phone, { version, changelog = '', checkUpdates = true } = {}) {
  const store = createMobileStore(phone.files);
  let queue = Promise.resolve();                                  // one write at a time, in the order asked
  const inTurn = (fn) => { const next = queue.then(fn, fn); queue = next.catch(() => {}); return next; };
  const answer = (fn) => async (...args) => { try { return { ok: true, value: await inTurn(() => fn(...args)) }; } catch (e) { return { ok: false, error: String(e?.message || e) }; } };
  const wallet = createWallet(phone.files);
  // Read at once, before anything is written: no settings and an empty wallet means a first run, not an update.
  const firstRun = Promise.all([store.settings(), wallet.list()]).then(([s, cards]) => !Object.keys(s).length && !cards.length, () => false);
  const syncer = phone.syncFile && createPhoneSync({ store, wallet, files: phone.files, syncFile: phone.syncFile });
  const nearby = phone.nearby && phone.nearby(localSide(store, wallet), phone.files);   // developer builds only
  const needCard = async (id) => { const c = await store.get(id); if (!c) throw new Error('That card is not here.'); return c; };
  // The share sheet stays open as long as the person likes, so it is not waited for inside the queue.
  const share = async (job) => { try { await job(); } catch (e) { if (!/cancel|abort/i.test(String(e?.message || e))) throw e; } return { saved: false }; };
  const outside = (fn) => async (...args) => { try { return { ok: true, value: await fn(...args) }; } catch (e) { return { ok: false, error: String(e?.message || e) }; } };

  let status = { state: 'idle' };
  const listeners = new Set();
  async function check() {
    if (checkUpdates) { status = await findUpdate(phone.fetch, version); for (const fn of listeners) fn(status); }
    return status;
  }

  return {
    platform: 'android',
    start() { if (!checkUpdates) return null; check(); return setInterval(check, SIX_HOURS); },
    version: answer(() => version),
    whatsNew: answer(async (onStart) => {
      const { notes, remember } = due({ changelog, current: version, seen: (await store.settings()).seenVersion, fresh: await firstRun, onStart: onStart === true });
      if (remember) await store.setSettings({ seenVersion: remember });
      return notes;
    }),
    cards: { list: answer(() => store.list()), get: answer(needCard), save: answer((c) => store.save(c)), remove: answer((id) => store.remove(id)), setMain: answer((id) => store.setMain(id)) },
    settings: { get: answer(() => store.settings()), set: answer((p) => store.setSettings(p)) },
    company: {
      lookUp: answer(async (name) => {
        if ((await store.settings()).companyLookup !== true) throw new Error('Company lookup is off. Turn it on in Preferences.');
        return lookUp(phone.fetch, name);
      }),
    },
    share: {
      saveContact: outside(async (id, cardUrl) => { const c = await needCard(id); const url = isHttps(cardUrl) ? cardUrl : ''; return share(() => phone.shareFile(vcardFileName(c.person), { text: toVCard(c.person, { cardUrl: url }) }, 'Send contact file', url && `Here is my contact card:\n\n${url}`)); }),
      exportCard: outside(async (id) => {
        const c = await needCard(id); const bytes = packCard(c);
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return share(() => phone.shareFile(`${(c.label || 'card').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.rtcard`, { base64: btoa(bin) }, 'Send card file'));
      }),
      importCard: outside(async () => {
        const bytes = await phone.pickFile();
        if (!bytes) return null;
        if (bytes.length > LIMITS.total) throw new Error('That file is too big to be a card.');
        const { card } = unpackCard(bytes);
        return inTurn(() => store.save({ ...cleanCard(card), id: '' }));      // an imported card is always a new card of yours
      }),
      email: outside(async (what, name) => {
        if (typeof what !== 'string' || !what || what.length > 20000) throw new Error('There is nothing to send.');
        await share(() => phone.shareText(`Here is my contact card:\n\n${what}`, `${String(name || 'My').slice(0, 80)}${name ? '\u2019s' : ''} contact card`));
      }),
      copy: outside(async (text) => { if (typeof text !== 'string' || text.length > 20000) throw new Error('Too long to copy.'); await phone.copy(text); }),
    },
    wallet: {
      list: answer(() => wallet.list()), get: answer((id) => wallet.get(id)), save: answer((e, images) => wallet.save(e, images ?? {})), remove: answer((id) => wallet.remove(id)),
      toContacts: outside(async (id) => {
        const e = await wallet.get(id);
        const p = e.person;
        await phone.addContact({ name: p.name, company: p.company, title: p.title, phone: p.phone, email: p.email, website: p.website, location: p.location, note: e.notes, photo: e.photo.split(',')[1] || '' });
        return {};
      }),
      contactFile: outside(async (id) => { const e = await wallet.get(id); return share(() => phone.shareFile(vcardFileName(e.person), { text: toVCard(e.person, { note: e.notes, photo: e.photo }) }, 'Send contact file')); }),
      openCardFile: outside(async () => { const bytes = await phone.pickFile(); return bytes ? readIncomingFile(bytes) : null; }),
    },
    read: { lines: outside((picture) => phone.readLines(picture)) },
    cutout: { mask: outside((rgba) => phone.cutout(rgba)) },
    tap: phone.tap && {
      status: outside(() => phone.tap.status()),
      start: outside((link) => { if (!isHttps(link)) throw new Error('That is not a card link.'); return phone.tap.start(link); }),
      stop: outside(() => phone.tap.stop()), openSettings: outside(() => phone.tap.openSettings()),
      takeLink: outside(() => phone.tap.takeLink()), onLink: (fn) => phone.tap.onLink(fn),
    },
    sync: syncer && { status: outside(() => syncer.status()), now: outside(() => syncer.now()), setup: outside((o) => syncer.setup(o)), unlockWith: outside((w) => syncer.unlockWith(w)), off: outside(() => syncer.off()) },
    nearby: nearby && { act: outside(nearby.act), onState: nearby.onState, onSynced: nearby.onSynced, onFlush: nearby.onFlush },
    openExternal: outside((url) => { if (!isOpenable(url)) throw new Error('That link cannot be opened.'); phone.open(url); }),
    textSize: (percent) => { if ([100, 115, 130, 150].includes(percent)) phone.textSize?.(percent); },
    incoming: phone.takeFile && { take: outside(async () => { const bytes = await phone.takeFile(); return bytes ? readIncomingFile(bytes) : null; }), onFile: (fn) => phone.onFile(fn) },
    update: {
      status: outside(() => status), check: outside(check), install: outside(() => false), later: outside(() => {}),
      openPage: outside(() => phone.open(status.url || RELEASES_PAGE)),
      onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    },
    onMenu() { return () => {}; },
  };
}

module.exports = { createBridge, createMobileStore, findUpdate, RELEASES_PAGE };
