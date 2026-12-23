'use strict';
// Sync on a computer: the file is wherever the person puts it, usually inside their Google Drive or Dropbox folder.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createSync } = require('../shared/syncrun');
const { localSide } = require('../shared/syncside');

const FILTERS = [{ name: 'TapDex sync file', extensions: ['tapdexsync'] }];

function createDeskSync({ store, wallet, dataDir, dialog, window, safeStorage }) {
  const settingsFile = path.join(dataDir, 'sync.json');
  return createSync({
    local: localSide(store, wallet),
    async chooser(create) {
      const r = create
        ? await dialog.showSaveDialog(window(), { title: 'Where should the sync file live?', defaultPath: 'TapDex.tapdexsync', filters: FILTERS })
        : await dialog.showOpenDialog(window(), { title: 'Choose the sync file from your other device', properties: ['openFile'], filters: FILTERS });
      const file = create ? r.filePath : r.filePaths?.[0];
      if (r.canceled || !file) return null;
      if (create) await fs.writeFile(file, new Uint8Array(0));
      return file;
    },
    open: (file) => ({
      name: path.basename(file),
      async read() { try { return new Uint8Array(await fs.readFile(file)); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error('The sync file could not be read. Is the drive or folder available?'); } },
      async write(bytes) { const tmp = `${file}.${process.pid}.tmp`; await fs.writeFile(tmp, bytes); await fs.rename(tmp, file); },
    }),
    config: {
      async read() { try { return JSON.parse(await fs.readFile(settingsFile, 'utf8')); } catch { return null; } },
      async write(c) { if (!c) return fs.rm(settingsFile, { force: true }); await fs.writeFile(`${settingsFile}.tmp`, JSON.stringify(c)); await fs.rename(`${settingsFile}.tmp`, settingsFile); },
    },
    // The passphrase is kept locked by the system's own keychain; with no keychain it is asked for again next time.
    secret: {
      keep: (word) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(word).toString('base64') : ''),
      recall: (kept) => { try { return kept ? safeStorage.decryptString(Buffer.from(kept, 'base64')) : ''; } catch { return ''; } },
    },
  });
}

module.exports = { createDeskSync };
