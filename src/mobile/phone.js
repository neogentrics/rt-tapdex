// The only file that talks to Capacitor. It puts window.tapdex in place before the screens start.
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Clipboard } from '@capacitor/clipboard';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { createBridge } from './bridge.js';
import changelog from '../../CHANGELOG.md';
import { readLines } from './reader.js';
import { mask } from './remover.js';

const Contacts = registerPlugin('Contacts');
const SyncFile = registerPlugin('SyncFile');
const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const Tap = registerPlugin('Tap', { web: () => ({ status: async () => ({ able: false, on: false }), takeLink: async () => ({ url: '' }), stop: async () => {}, addListener: async () => ({}) }) });

const platform = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
const ios = platform === 'ios';

// iPhone: whatever is opened with TapDex arrives as an address: a card or contact file, or a card link.
function openedOnIphone() {
  const waiting = { file: '', link: '' };
  const tell = { file: () => {}, link: () => {} };
  App.addListener('appUrlOpen', ({ url }) => {
    const kind = url.startsWith('file:') ? 'file' : 'link';
    waiting[kind] = url; tell[kind]();
  });
  const take = (kind) => { const url = waiting[kind]; waiting[kind] = ''; return url; };
  return {
    async takeFile() {
      const path = take('file');
      if (!path) return null;
      if ((await Filesystem.stat({ path })).size > 30 * 1024 * 1024) throw new Error('That file is too big to be a card.');
      const { data } = await Filesystem.readFile({ path });
      try { await Filesystem.deleteFile({ path }); } catch { /* it was only the phone's copy */ }
      return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    },
    onFile: (fn) => { tell.file = fn; },
    // An iPhone cannot pretend to be a card, so there is nothing to send by tap.
    tap: {
      status: async () => ({ able: false, on: false }), start: async () => {}, stop: async () => {}, openSettings: async () => {},
      takeLink: async () => take('link'), onLink: (fn) => { tell.link = fn; },
    },
  };
}

const DATA = Directory.Data;
const files = {
  async read(path) { try { return (await Filesystem.readFile({ path, directory: DATA, encoding: Encoding.UTF8 })).data; } catch { return null; } },
  async write(path, text) { await Filesystem.writeFile({ path, data: text, directory: DATA, encoding: Encoding.UTF8, recursive: true }); },
  async rename(from, to) {
    const move = () => Filesystem.rename({ from, to, directory: DATA, toDirectory: DATA });
    try { await move(); } catch { await Filesystem.deleteFile({ path: to, directory: DATA }); await move(); }
  },
  async remove(path) { try { await Filesystem.deleteFile({ path, directory: DATA }); } catch { /* not there */ } },
  async list(path) { try { return (await Filesystem.readdir({ path, directory: DATA })).files.map((f) => f.name); } catch { return []; } },
};

const phone = {
  platform,
  files,
  async shareFile(name, body, title, text) {
    const { uri } = await Filesystem.writeFile({ path: `share/${name}`, directory: Directory.Cache, recursive: true, ...(body.base64 ? { data: body.base64 } : { data: body.text, encoding: Encoding.UTF8 }) });
    await Share.share({ title, dialogTitle: title, files: [uri], ...(text ? { text } : {}) });
  },
  async shareText(text, title) { await Share.share({ title, text, dialogTitle: title }); },
  async copy(text) { await Clipboard.write({ string: text }); },
  open(url) { window.open(url, '_blank', 'noopener'); },
  pickFile() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input'); input.type = 'file'; input.hidden = true;
      const done = () => input.remove();
      input.addEventListener('change', async () => {
        const f = input.files?.[0]; done();
        if (!f) return resolve(null);
        if (f.size > 30 * 1024 * 1024) return reject(new Error('That file is too big to be a card.'));
        try { resolve(new Uint8Array(await f.arrayBuffer())); } catch (e) { reject(e); }
      });
      input.addEventListener('cancel', () => { done(); resolve(null); });
      document.body.append(input); input.click();
    });
  },
  addContact: (fields) => Contacts.add(fields),
  // The text size in Preferences, on top of the phone's own font size.
  textSize: (percent) => { document.documentElement.style.zoom = String(percent / 100); },
  // A card or contact file opened with TapDex from another app.
  async takeFile() {
    const { data } = await Tap.takeFile();
    return data ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : null;
  },
  onFile: (fn) => { Tap.addListener('file', fn); },
  readLines,
  syncFile: {
    pick: (create) => SyncFile.pick({ create }),
    read: async (uri) => { const r = await SyncFile.read({ uri }); return r.missing ? null : Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)); },
    write: (uri, bytes) => SyncFile.write({ uri, data: toBase64(bytes) }),
  },
  cutout: mask,
  tap: {
    status: () => Tap.status(), start: (url) => Tap.start({ url }), stop: () => Tap.stop(), openSettings: () => Tap.openSettings(),
    takeLink: async () => (await Tap.takeLink()).url, onLink: (fn) => { Tap.addListener('link', fn); },
  },
  fetch: (...a) => fetch(...a),
};
if (ios) Object.assign(phone, openedOnIphone());

const bridge = createBridge(phone, { version: process.env.TAPDEX_VERSION, changelog, checkUpdates: !ios && process.env.TAPDEX_CHANNEL !== 'play' });
window.tapdex = bridge;
bridge.start();

// The back button closes what is open first, then leaves the app.
App.addListener('backButton', () => {
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  if (!open) return App.minimizeApp();
  // Back is Escape on a phone: a form with something typed asks before it is thrown away.
  if (open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))) open.close();
});
