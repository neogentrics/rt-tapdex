'use strict';
// Sync without a server: everything is one encrypted file that the person keeps in their own Google Drive, Dropbox or any folder their
// devices share. Each device reads it, merges, and writes it back. A three-way merge against what this device saw last time tells
// apart "changed here", "changed there", "deleted" and "changed in both places". The last keeps both copies; nothing is lost silently.
const { gzipSync, gunzipSync, strToU8, strFromU8 } = require('fflate');
const { cleanCard, newId, ID } = require('./card');
const { cleanContact, cleanPicture } = require('./contact');

const MAGIC = 'TDSYNC1';
const ROUNDS = 600_000;
const MAX_BYTES = 200 * 1024 * 1024;
const KINDS = ['cards', 'wallet'];

const cleanItem = {
  cards: (raw) => cleanCard(raw),
  wallet: (raw) => ({ ...cleanContact(raw), front: cleanPicture(raw?.front), back: cleanPicture(raw?.back) }),
};

// ---------- the locked file ----------
async function keyFrom(passphrase, salt, usage) {
  const material = await globalThis.crypto.subtle.importKey('raw', strToU8(passphrase), 'PBKDF2', false, ['deriveKey']);
  return globalThis.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
async function lock(data, passphrase) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(passphrase, salt, 'encrypt'), gzipSync(strToU8(JSON.stringify(data)))));
  const out = new Uint8Array(7 + 16 + 12 + sealed.length);
  out.set(strToU8(MAGIC), 0); out.set(salt, 7); out.set(iv, 23); out.set(sealed, 35);
  return out;
}
async function unlock(bytes, passphrase) {
  if (bytes.length > MAX_BYTES || bytes.length < 52 || strFromU8(bytes.subarray(0, 7)) !== MAGIC) throw new Error('That file is not a TapDex sync file.');
  let plain;
  try { plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(23, 35) }, await keyFrom(passphrase, bytes.subarray(7, 23), 'decrypt'), bytes.subarray(35)); }
  catch { throw new Error('The passphrase does not open the sync file, or the file is damaged.'); }
  const data = JSON.parse(strFromU8(gunzipSync(new Uint8Array(plain))));
  const out = { set: ID.test(data?.set ?? '') ? data.set : '', cards: {}, wallet: {} };
  for (const kind of KINDS) for (const raw of Object.values(data?.[kind] ?? {})) { const item = cleanItem[kind](raw); if (item.id) out[kind][item.id] = item; }
  return out;
}

// ---------- merging ----------
/** A short fingerprint of what an item says, leaving out when it was saved. */
function fingerprint(item) {
  const text = JSON.stringify(item, (k, v) => (k === 'updated' || k === 'added' ? undefined : v));
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
const fingerprints = (items) => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, fingerprint(item)]));
const nameOf = (item) => item?.label || item?.person?.name || 'A card';

/**
 * base: fingerprints from the last sync on this device. local, remote: { cards: {id: item}, wallet: {id: item} }.
 * Returns what both sides should now hold, and a list of clashes to tell the person about.
 */
function merge(base, local, remote, makeId = newId) {
  const out = { cards: {}, wallet: {} }, clashes = [];
  for (const kind of KINDS) {
    const b = base?.[kind] ?? {}, l = local[kind] ?? {}, r = remote[kind] ?? {};
    for (const id of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const L = l[id], R = r[id];
      if (L && R) {
        const fl = fingerprint(L), fr = fingerprint(R);
        if (fl === fr) out[kind][id] = (L.updated >= R.updated ? L : R);
        else if (fl === b[id]) out[kind][id] = R;
        else if (fr === b[id]) out[kind][id] = L;
        else {                                                  // changed in both places: keep both
          const [win, other] = L.updated >= R.updated ? [L, R] : [R, L];
          out[kind][id] = win;
          const copyId = makeId();
          const copy = { ...other, id: copyId };
          if (kind === 'cards') copy.label = `${nameOf(other)} (other copy)`.slice(0, 60); else copy.tags = [...new Set([...(other.tags ?? []), 'other copy'])];
          out[kind][copyId] = cleanItem[kind](copy);
          clashes.push({ kind, name: nameOf(win), what: 'changed on two devices; both copies are kept' });
        }
      } else {
        const only = L ?? R;
        if (b[id] === undefined) out[kind][id] = only;           // new on one side
        else if (fingerprint(only) !== b[id]) { out[kind][id] = only; clashes.push({ kind, name: nameOf(only), what: 'deleted on one device but changed on another, so it is kept' }); }
        // else: deleted on the other side and untouched here, so it goes
      }
    }
  }
  return { out, clashes };
}

/**
 * One round. local: { cards, wallet }, each { all() -> items, get(id) -> item|null, put(item), remove(id) }.
 * file: { read() -> bytes (empty when brand new) | null when missing, write(bytes) }. state: what was kept from last time.
 */
async function syncOnce({ local, file, passphrase, state }) {
  const bytes = await file.read();
  if (bytes === null) throw new Error('The sync file is not there any more. Choose it again.');
  const remote = bytes.length ? await unlock(bytes, passphrase) : { set: '', cards: {}, wallet: {} };
  // Only trust the memory of last time if this is the same file as last time; otherwise nothing may be treated as deleted.
  const base = remote.set && remote.set === state?.set ? state.base : {};
  const mine = {};
  for (const kind of KINDS) mine[kind] = Object.fromEntries((await local[kind].all()).map((item) => [item.id, cleanItem[kind](item)]));
  const { out, clashes } = merge(base, mine, remote);
  const set = remote.set || newId();
  const same = (x, y) => KINDS.every((k) => Object.keys(x[k]).length === Object.keys(y[k]).length && Object.entries(x[k]).every(([id, item]) => y[k][id] && fingerprint(y[k][id]) === fingerprint(item)));
  if (!remote.set || !same(out, remote)) await file.write(await lock({ set, ...out }, passphrase));
  let incoming = 0;
  for (const kind of KINDS) {
    // Something edited while this round was running is left alone; the next round sees it.
    const untouched = async (id) => { const now = await local[kind].get(id); return mine[kind][id] ? !!now && fingerprint(cleanItem[kind](now)) === fingerprint(mine[kind][id]) : !now; };
    for (const [id, item] of Object.entries(out[kind])) if ((!mine[kind][id] || fingerprint(mine[kind][id]) !== fingerprint(item)) && await untouched(id)) { await local[kind].put(item); incoming += 1; }
    for (const id of Object.keys(mine[kind])) if (!out[kind][id] && await untouched(id)) { await local[kind].remove(id); incoming += 1; }
  }
  return { state: { set, base: { cards: fingerprints(out.cards), wallet: fingerprints(out.wallet) } }, clashes, incoming };
}

module.exports = { syncOnce, merge, lock, unlock, fingerprint };
