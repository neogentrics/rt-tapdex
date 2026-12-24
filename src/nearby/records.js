'use strict';
// TapDex's cards and wallet entries as records for the shared sync module (recon-sync, docs/records.md), on a computer
// and a phone. This is the app's own part; finding, pairing, encryption and merging are all the module's.
const { summarize, fieldHashes } = require('./recon-sync/records.js');
const { ID } = require('../shared/card');

const IGNORE = ['updated'];     // changes on every save; travels, but never causes a sync

const same = (a, b) => {
  if (!a || !b) return !a && !b;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => a[k] === b[k]);
};

/** local: what src/shared/syncside.js gives, {cards, wallet} each with all, get, put and remove. */
function nearbyRecords(local) {
  const sides = { card: local.cards, wallet: local.wallet };
  const names = new Map();
  // Keys come from the other device: only "card/<id>" and "wallet/<id>" are ever touched.
  const split = (key) => {
    const [kind, id, more] = String(key).split('/');
    if (!Object.hasOwn(sides, kind) || !ID.test(id ?? '') || more !== undefined) throw new Error('that is not a card');
    return [sides[kind], id];
  };
  const read = async (key) => { const [side, id] = split(key); return (await side.get(id)) ?? null; };

  return {
    ignore: IGNORE,
    // The other device sends only fingerprints until a record is copied, so a card new from there has no name yet.
    label(key) { return `${key.startsWith('wallet/') ? 'Wallet' : 'My card'}: ${names.get(key) || 'one from the other device'}`; },
    records: {
      async list() {
        const all = [];
        for (const [kind, side] of Object.entries(sides)) {
          for (const data of await side.all()) {
            const key = `${kind}/${data.id}`;
            names.set(key, data.person?.name || data.label || '');
            all.push({ key, data, mtime: data.updated || 0 });
          }
        }
        return summarize(all, { ignore: IGNORE });
      },
      async get(keys) {
        const out = {};
        for (const key of keys) {
          const data = await read(key);
          if (data) { out[key] = data; names.set(key, data.person?.name || data.label || ''); }
        }
        return out;
      },
      async commit(changes) {
        const results = [];
        for (const { key, expect, data } of changes) {
          try {
            const [side, id] = split(key);
            const now = await read(key);
            if (!same(now && fieldHashes(now, IGNORE), expect)) { results.push({ key, ok: false, why: 'it changed while syncing' }); continue; }
            // put cleans every field, the same as anything else that comes from outside.
            if (data === null) await side.remove(id); else await side.put({ ...data, id });
            results.push({ key, ok: true });
          } catch (error) { results.push({ key, ok: false, why: error.message }); }
        }
        return results;
      },
    },
  };
}

module.exports = { nearbyRecords };
