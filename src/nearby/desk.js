'use strict';
// Sync over the home network on a computer. SWITCHED OFF: main.js loads this only for a developer's copy (see README.md).
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSync } = require('./recon-sync/host.js');
const { finder } = require('./recon-sync/find.js');
const { nearbyRecords } = require('./records');
const { localSide } = require('../shared/syncside');

// Who this computer is, and the pairing keys, locked with the system keychain. With no keychain the keys are not kept.
function keptFile(file, safeStorage) {
  let disk = {};
  try { disk = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* the first time */ }
  const lockable = safeStorage.isEncryptionAvailable();
  let data = {};
  try { if (disk.locked && lockable) data = JSON.parse(safeStorage.decryptString(Buffer.from(disk.locked, 'base64'))); } catch { /* pair again */ }
  const write = () => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(disk)); fs.renameSync(`${file}.tmp`, file); };
  if (!/^[0-9a-f]{32}$/.test(disk.id)) { disk.id = crypto.randomBytes(16).toString('hex'); write(); }
  return {
    id: disk.id,
    store: {
      load: () => data,
      save(next) {
        data = next;
        if (lockable) { disk.locked = safeStorage.encryptString(JSON.stringify(next)).toString('base64'); write(); }
      },
    },
  };
}

function startNearby({ app, ipcMain, handle, window, store, wallet, safeStorage }) {
  const kept = keptFile(path.join(store.dir, 'nearby.json'), safeStorage);
  const tell = (channel, ...args) => { const w = window(); if (w) w.webContents.send(channel, ...args); };
  // The window saves what is being typed before anything is compared.
  let asked = 0;
  const flush = () => new Promise((resolve) => {
    if (!window()) return resolve();
    const id = ++asked;
    const done = (_e, got) => { if (got !== id) return; clearTimeout(timer); ipcMain.removeListener('nearby:flushed', done); resolve(); };
    const timer = setTimeout(() => done(null, id), 5000);
    ipcMain.on('nearby:flushed', done);
    tell('nearby:flush', id);
  });
  const { records, label, ignore } = nearbyRecords(localSide(store, wallet));
  const sync = createSync({
    me: { id: kept.id, name: os.hostname() }, app: 'tapdex', store: kept.store, finder: finder(), records, label, ignore,
    beforeSync: flush, onChange: (state) => tell('nearby:state', state), onSynced: () => tell('nearby:synced'),
  });
  handle('nearby:act', (name, ...args) => sync.act(String(name), ...args));
  app.on('will-quit', () => { sync.close().catch(() => {}); });
  sync.start().catch((error) => console.error('Nearby sync did not start:', error.message));
  return sync;
}

module.exports = { startNearby };
