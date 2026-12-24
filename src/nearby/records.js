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
  // Keys come from the other device: only "card/<id>" and "wallet/<id>" are ever touched.
  const split = (key) => {
    const [kind, id, more] = String(key).split('/');
    if (!Object.hasOwn(sides, kind) || !ID.test(id ?? '') || more !== undefined) throw new Error('that is not a card');
    return [sides[kind], id];
  };
  const read = async (key) => { const [side, id] = split(key); return (await side.get(id)) ?? null; };

  // What a person would call a record; the other device shows it.
  const nameOf = (kind, data) => `${kind === 'wallet' ? 'Wallet' : 'My card'}: ${data.person?.name || data.label || 'unnamed'}`;

  // A large sync arrives in several commits. No card or wallet entry depends on another, so each stands alone.
  return {
    ignore: IGNORE,
    label(key) { return key.startsWith('wallet/') ? 'A wallet entry' : 'A card'; },   // only for a record with no name
    records: {
      async list() {
        const all = [];
        for (const [kind, side] of Object.entries(sides)) {
          for (const data of await side.all()) all.push({ key: `${kind}/${data.id}`, data, mtime: data.updated || 0, name: nameOf(kind, data) });
        }
        return summarize(all, { ignore: IGNORE });
      },
      async get(keys) {
        const out = {};
        for (const key of keys) {
          const data = await read(key);
          if (data) out[key] = data;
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
