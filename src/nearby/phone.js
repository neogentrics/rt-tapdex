'use strict';
// Sync over the home network on an Android phone. SWITCHED OFF: only in a developer's build (see README.md).
const { createPhoneSync } = require('./recon-sync/phone.js');
const { nearbyRecords } = require('./records');

// plugin: the module's ReconSync plugin. watchActive(fn): calls fn(true or false) as the app comes and goes.
// Gives the bridge a factory: (this phone's cards and wallet, its files) -> what the screen talks to.
function phoneNearby(plugin, watchActive) {
  return (local, files) => {
    const screen = { state: () => {}, synced: () => {}, flush: async () => {} };
    let ready = null;
    const start = async () => {
      let id = await files.read('nearby-id');
      if (!/^[0-9a-f]{32}$/.test(id ?? '')) {
        id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
        await files.write('nearby-id', id);
      }
      const { records, label, ignore } = nearbyRecords(local);
      const sync = await createPhoneSync({
        plugin, me: { id, name: 'My phone' }, app: 'tapdex', records, label, ignore,
        beforeSync: () => screen.flush(), onChange: (state) => screen.state(state), onSynced: () => screen.synced(),
      });
      watchActive((active) => { if (active) sync.resume(); else sync.pause(); });
      await sync.start();
      return sync;
    };
    return {
      act: async (name, ...args) => (await (ready ||= start())).act(name, ...args),
      onState: (fn) => { screen.state = fn; },
      onSynced: (fn) => { screen.synced = fn; },
      onFlush: (fn) => { screen.flush = fn; },
    };
  };
}

module.exports = { phoneNearby };
