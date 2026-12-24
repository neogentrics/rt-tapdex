'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, safeStorage, powerMonitor, net } = require('electron');
const { createStore } = require('./store');
const { hardenWindow } = require('./security');
const { buildMenu } = require('./menu');
const { cleanCard, ID } = require('../shared/card');
const { toVCard, vcardFileName } = require('../shared/vcard');
const { packCard, unpackCard } = require('../shared/rtcard');
const { createWallet } = require('../shared/walletstore');
const { nodeFiles } = require('./files');
const { createReader } = require('./reader');
const { createRemover } = require('./remover');
const { createDeskSync } = require('./syncdesk');
const { createCloseGuard } = require('./core/close-guard/close-guard');
const { due } = require('./core/whats-new-notes/notes');
const { lookUp } = require('../shared/company');
const { readFile: readIncomingFile, isOpenable } = require('../shared/incoming');

const { refusePortable } = require('./core/system-check/system-check');
// A portable copy on a computer the app doesn't support says so and closes; an installed copy was checked by its installer.
if (refusePortable({ app, dialog, name: 'RT TapDex' })) return;
if (process.env.TAPDEX_SOFTWARE_GL) { app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); }   // test machines with no graphics card
const RELEASES = { owner: 'neogentrics', repo: 'rt-tapdex-releases' };   // where installed apps look for updates (open question 8)
let store; let wallet; let firstRun = Promise.resolve(false); let guard = null; let win = null; const reader = createReader(); const remover = createRemover(); let updater = null; let ready = '';

const isHttps = (u) => typeof u === 'string' && u.length <= 4000 && /^https:\/\/[^\s]+$/.test(u);
const send = (channel, ...args) => { if (win && !win.isDestroyed()) win.webContents.send(channel, ...args); };
const needCard = (id) => { const c = store.get(id); if (!c) throw new Error('That card is not here.'); return c; };

function refreshMenu() {
  Menu.setApplicationMenu(buildMenu({
    send: (name) => send('menu', name), updateReady: ready, version: app.getVersion(),
    checkForUpdates: async () => {
      const r = await (updater?.check({ silent: false }) ?? Promise.resolve({ state: 'error', message: 'Updates are only checked in the installed app.' }));
      const text = { current: `RT TapDex ${app.getVersion()} is up to date.`, ready: `Version ${r.version} is ready. Choose Restart to Update.`, downloading: `Version ${r.version} is downloading.`, available: `Version ${r.version} is available.` }[r.state] ?? (r.message || 'Could not check for updates.');
      dialog.showMessageBox(win, { type: 'info', message: text, buttons: ['OK'] });
    },
    restartToUpdate: () => updater?.installNow(),
    about: () => dialog.showMessageBox(win, { type: 'info', title: 'About RT TapDex', message: `RT TapDex ${app.getVersion()}`, detail: 'Digital business cards. Your cards stay on this computer unless you share them.\n© 2026 Recon Towers.', buttons: ['OK'] }),
  }));
}

function startUpdater() {
  try {
    const { Updater } = require('./core/updater/updater');
    updater = new Updater((status) => {
      ready = status.state === 'ready' ? status.version : ready;
      send('update:status', status); refreshMenu();
    }, { ...RELEASES, userAgent: 'RTTapDex', appName: 'RT TapDex', disableEnv: 'TAPDEX_DISABLE_UPDATES' });
    updater.start();
  } catch (error) { updater = null; }
}

// A card or contact file opened with TapDex (double-clicked, or "Open with"): held until the window asks for it.
let waitingFile = '';
const fileIn = (args) => args.find((a) => /\.(rtcard|vcf)$/i.test(a) && fs.existsSync(a)) ?? '';
function openedWith(file) { if (!file) return; waitingFile = file; send('file:incoming'); }
function incomingFrom(file) {
  if (fs.statSync(file).size > 30 * 1024 * 1024) throw new Error('That file is too big to be a card.');
  return readIncomingFile(new Uint8Array(fs.readFileSync(file)));
}

// A developer's copy only, and only when asked for.
const NEARBY = !app.isPackaged && process.env.TAPDEX_NEARBY_SYNC === '1';

function registerIpc() {
  const handle = (channel, fn) => ipcMain.handle(channel, async (_e, ...args) => { try { return { ok: true, value: await fn(...args) }; } catch (e) { return { ok: false, error: String(e?.message || e) }; } });
  handle('app:version', () => app.getVersion());
  // What's new: once after an update, and again whenever asked. The notes are the CHANGELOG.md the app carries.
  handle('app:whatsNew', async (onStart) => {
    let changelog = '';
    try { changelog = fs.readFileSync(path.join(app.getAppPath(), 'CHANGELOG.md'), 'utf8'); } catch { /* nothing to show */ }
    const fresh = await firstRun;
    const { notes, remember } = due({ changelog, current: app.getVersion(), seen: store.settings().seenVersion, fresh, onStart: onStart === true });
    if (remember) store.setSettings({ seenVersion: remember });
    return notes;
  });
  handle('app:textSize', (percent) => { if ([100, 115, 130, 150].includes(percent)) win?.webContents.setZoomFactor(percent / 100); });
  handle('cards:list', () => store.list());
  handle('cards:get', (id) => needCard(id));
  handle('cards:save', (card) => store.save(card));
  handle('cards:remove', (id) => store.remove(id));
  handle('cards:setMain', (id) => store.setMain(id));
  handle('settings:get', () => store.settings());
  handle('settings:set', (patch) => store.setSettings(patch));
  handle('app:openExternal', (url) => { if (!isOpenable(url)) throw new Error('That link cannot be opened.'); return shell.openExternal(url); });
  handle('share:saveContact', async (id, cardUrl) => {
    const c = needCard(id); const r = await dialog.showSaveDialog(win, { defaultPath: vcardFileName(c.person), filters: [{ name: 'Contact', extensions: ['vcf'] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, toVCard(c.person, { cardUrl: isHttps(cardUrl) ? cardUrl : '' }), 'utf8'); return { saved: true, path: r.filePath };
  });
  handle('share:exportCard', async (id) => {
    const c = needCard(id); const r = await dialog.showSaveDialog(win, { defaultPath: `${(c.label || 'card').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.rtcard`, filters: [{ name: 'TapDex card', extensions: ['rtcard'] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, packCard(c)); return { saved: true, path: r.filePath };
  });
  handle('share:importCard', async (path_) => {
    let file = path_;
    if (!file) { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'TapDex card', extensions: ['rtcard'] }] }); if (r.canceled || !r.filePaths[0]) return null; file = r.filePaths[0]; }
    if (fs.statSync(file).size > 30 * 1024 * 1024) throw new Error('That file is too big to be a card.');
    const { card } = unpackCard(new Uint8Array(fs.readFileSync(file)));
    return store.save({ ...cleanCard(card), id: '' });          // an imported card is always a new card of yours
  });
  handle('share:email', (what, name) => {
    if (typeof what !== 'string' || !what || what.length > 20000) throw new Error('There is nothing to email.');
    const subject = encodeURIComponent(`${String(name || 'My').slice(0, 80)}${name ? '\u2019s' : ''} contact card`);
    return shell.openExternal(`mailto:?subject=${subject}&body=${encodeURIComponent(`Here is my contact card:\n\n${what}`)}`);
  });
  handle('share:copy', (text) => { if (typeof text !== 'string' || text.length > 20000) throw new Error('Too long to copy.'); clipboard.writeText(text); });
  handle('wallet:list', () => wallet.list());
  handle('wallet:get', (id) => wallet.get(id));
  handle('wallet:save', (entry, images) => wallet.save(entry, images ?? {}));
  handle('wallet:remove', (id) => wallet.remove(id));
  handle('wallet:contactFile', async (id) => {
    const e = await wallet.get(id);
    const r = await dialog.showSaveDialog(win, { defaultPath: vcardFileName(e.person), filters: [{ name: 'Contact', extensions: ['vcf'] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, toVCard(e.person, { note: e.notes, photo: e.photo }), 'utf8'); return { saved: true };
  });
  // "Save to contacts" on a computer: hand the contact file to whatever opens contacts (Contacts on a Mac, the same on others).
  handle('wallet:toContacts', async (id) => {
    const e = await wallet.get(id);
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'tapdex-contact-'));
    const file = path.join(dir, vcardFileName(e.person));
    fs.writeFileSync(file, toVCard(e.person, { note: e.notes, photo: e.photo }), 'utf8');
    const problem = await shell.openPath(file);
    return { message: problem ? 'No contacts app opened the file. Use Save contact file instead.' : 'Opened in your contacts app.' };
  });
  handle('wallet:openCardFile', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Card or contact file', extensions: ['rtcard', 'vcf'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return incomingFrom(r.filePaths[0]);
  });
  handle('file:take', () => { const file = waitingFile; waitingFile = ''; return file ? incomingFrom(file) : null; });
  handle('read:lines', (picture) => reader.lines(picture));
  handle('cutout:mask', (rgba) => remover.mask(rgba));
  handle('company:lookUp', (name) => {
    if (store.settings().companyLookup !== true) throw new Error('Company lookup is off. Turn it on in Preferences.');
    return lookUp((url, options) => net.fetch(url, options), name);
  });
  const sync = createDeskSync({ store, wallet, dataDir: store.dir, dialog, window: () => win, safeStorage });
  handle('sync:status', () => sync.status());
  handle('sync:now', () => sync.now());
  handle('sync:setup', (o) => sync.setup(o ?? {}));
  handle('sync:unlock', (word) => sync.unlockWith(word));
  handle('sync:off', () => sync.off());
  // Sync over the home network (shared recon-sync module). SWITCHED OFF: never in an installed app (src/nearby/README.md).
  if (NEARBY) require('../nearby/desk').startNearby({ app, ipcMain, handle, window: () => win, store, wallet, safeStorage });
  handle('update:status', () => updater?.status ?? { state: 'idle' });
  handle('update:install', () => updater?.installNow() ?? false);
  handle('update:openPage', () => shell.openExternal(updater?.status?.url || updater?.releasesUrl || `https://github.com/${RELEASES.owner}/${RELEASES.repo}/releases`));
  handle('update:check', () => updater?.check({ silent: false }) ?? { state: 'error' });
  handle('update:later', () => { updater?.cancelRestart?.(); });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600, backgroundColor: '#0e1014', title: 'RT TapDex',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),   // Linux takes its window icon from here
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, additionalArguments: NEARBY ? ['--tapdex-nearby'] : [] },
  });
  hardenWindow(win, { openExternal: (u) => shell.openExternal(u) });
  guard.watch(win);                       // every way of closing waits until what was typed is saved
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } openedWith(fileIn(argv.slice(1))); });
  app.on('open-file', (e, file) => { e.preventDefault(); openedWith(file); });     // macOS
  waitingFile = fileIn(process.argv.slice(1));
  app.whenReady().then(() => {
    const dataDir = process.env.TAPDEX_DATA_DIR || app.getPath('userData');
    store = createStore(dataDir); wallet = createWallet(nodeFiles(dataDir));
    // Asked before anything is written: no settings and an empty wallet means this is a first run, not an update.
    const noSettings = !Object.keys(store.settings()).length;
    firstRun = Promise.resolve(wallet.list()).then((cards) => noSettings && !cards.length, () => noSettings);
    guard = createCloseGuard({ app, ipcMain, powerMonitor, onCancel: () => updater?.cancelRestart?.() });
    registerIpc(); refreshMenu(); createWindow(); startUpdater();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
