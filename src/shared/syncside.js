'use strict';
// This device's cards and wallet, in the shape sync works with. Works with the computer's store and the phone's.
function localSide(store, wallet) {
  return {
    cards: {
      all: async () => (await Promise.all((await store.list()).map((c) => store.get(c.id)))).filter(Boolean),
      get: async (id) => (await store.get(id)) ?? null,
      put: async (c) => { await store.put(c); }, remove: async (id) => { await store.remove(id); },
    },
    wallet: {
      all: async () => Promise.all((await wallet.list()).map((e) => wallet.get(e.id))),
      get: async (id) => wallet.get(id).catch(() => null),
      put: async (e) => { await wallet.put(e); }, remove: async (id) => { await wallet.remove(id); },
    },
  };
}

module.exports = { localSide };
