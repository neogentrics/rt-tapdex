'use strict';
// Everything behind the "Sync now?" screen, for a desktop app's main process. No Electron in here.
//   const sync = createSync({ me, app, store, finder, folder, types, records, beforeSync, onChange, onSynced });
//   ipcMain.handle('sync', (_e, action, ...args) => sync.act(action, ...args));
// store: { load(), save(data) }. It holds pairing keys, so the app encrypts it (Electron safeStorage).

const createSync = require('./session.js')({ link: require('./link.js'), folders: require('./folder.js') });

module.exports = { createSync };
