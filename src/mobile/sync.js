'use strict';
// Sync on the phone: the file is one the person picks in the system's file screen, where Google Drive and Dropbox show up.
// syncFile: { pick(create) -> {uri, name}|null, read(uri) -> Uint8Array|null, write(uri, bytes), release(uri) }
const { createSync } = require('../shared/syncrun');
const { localSide } = require('../shared/syncside');

function createPhoneSync({ store, wallet, files, syncFile }) {
  const sync = createSync({
    local: localSide(store, wallet),
    async chooser(create) { const got = await syncFile.pick(create); return got?.uri ? { uri: got.uri, name: got.name } : null; },
    open: (ref) => ({ name: ref.name, read: () => syncFile.read(ref.uri), write: (bytes) => syncFile.write(ref.uri, bytes) }),
    config: {
      async read() { const text = await files.read('sync.json'); try { return text ? JSON.parse(text) : null; } catch { return null; } },
      async write(c) { if (!c) return files.remove('sync.json'); await files.write('sync.json', JSON.stringify(c)); },
    },
    // Kept in the app's own private storage, next to the cards it protects in the cloud; phone backups of the app are off.
    secret: { keep: (word) => word, recall: (kept) => kept || '' },
  });
  return sync;
}

module.exports = { createPhoneSync };
