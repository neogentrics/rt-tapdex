'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { merge, lock, unlock, syncOnce } = require('../src/shared/sync');
const { createSync } = require('../src/shared/syncrun');
const { newCard } = require('../src/shared/card');
const { createStore } = require('../src/main/store');
const { createWallet } = require('../src/shared/walletstore');
const { nodeFiles } = require('../src/main/files');
const { localSide } = require('../src/shared/syncside');

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';
const PASS = 'correct horse battery';
function device(shared) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-sync-'));
  const store = createStore(dir); const wallet = createWallet(nodeFiles(dir));
  let conf = null;
  const sync = createSync({
    local: localSide(store, wallet), chooser: async (create) => { if (create) fs.writeFileSync(shared, ''); return shared; },
    open: (ref) => ({ name: path.basename(ref), read: async () => (fs.existsSync(ref) ? new Uint8Array(fs.readFileSync(ref)) : null), write: async (b) => fs.writeFileSync(ref, b) }),
    config: { read: async () => (conf ? structuredClone(conf) : null), write: async (c) => { conf = c && structuredClone(c); } },
    secret: { keep: (w) => w, recall: (w) => w || '' },
  });
  return { store, wallet, sync };
}
const names = (d) => d.store.list().map((c) => c.name).sort();

test('the file is locked: only the passphrase opens it, and nothing readable is inside', async () => {
  const sealed = await lock({ set: 'a'.repeat(16), cards: { x: newCard('dusk', { name: 'Secret Person' }) }, wallet: {} }, PASS);
  assert.ok(!Buffer.from(sealed).includes('Secret Person'));
  assert.equal(Object.values((await unlock(sealed, PASS)).cards)[0].person.name, 'Secret Person');
  await assert.rejects(() => unlock(sealed, 'wrong passphrase'), /passphrase/);
  const bad = Uint8Array.from(sealed); bad[bad.length - 1] ^= 1; await assert.rejects(() => unlock(bad, PASS));
  await assert.rejects(() => unlock(new TextEncoder().encode('hello, not a sync file at all, sorry about that ok'), PASS), /not a TapDex/);
});

test('two devices: cards and wallet travel, edits and deletions follow, clashes keep both', async () => {
  const shared = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-cloud-')), 'tapdex.sync');
  const a = device(shared), b = device(shared);
  const card = a.store.save(newCard('dusk', { name: 'Ana' }, ''));
  const met = await a.wallet.save({ person: { name: 'Sam' } }, { front: PIC });
  await a.sync.setup({ mode: 'new', passphrase: PASS });
  b.store.save(newCard('paper', { name: 'Ben' }, ''));
  await b.sync.setup({ mode: 'existing', passphrase: PASS });
  assert.deepEqual(names(b), ['Ana', 'Ben']); assert.equal((await b.wallet.get(met.id)).front, PIC);
  await a.sync.now(); assert.deepEqual(names(a), ['Ana', 'Ben']);

  // edited on one device: the other takes it, and the time it was made is kept
  await b.wallet.save({ ...(await b.wallet.get(met.id)), notes: 'fair' }); await b.sync.now(); await a.sync.now();
  assert.equal((await a.wallet.get(met.id)).notes, 'fair'); assert.equal((await a.wallet.get(met.id)).added, met.added);

  // saved again without a change is not a clash
  a.store.save(a.store.get(card.id)); b.store.save(b.store.get(card.id));
  assert.deepEqual((await a.sync.now()).clashes, []); assert.deepEqual((await b.sync.now()).clashes, []);

  // deleted on one device: gone on the other
  await a.wallet.remove(met.id); await a.sync.now(); await b.sync.now(); assert.deepEqual(await b.wallet.list(), []);

  // changed on both: both copies are kept and the person is told
  a.store.save({ ...a.store.get(card.id), person: { name: 'Ana One' } }); b.store.save({ ...b.store.get(card.id), person: { name: 'Ana Two' } });
  await a.sync.now(); const r = await b.sync.now(); assert.equal(r.clashes.length, 1); await a.sync.now();
  assert.deepEqual(names(a), ['Ana One', 'Ana Two', 'Ben']); assert.deepEqual(names(b), names(a));

  // turning sync off keeps everything on the device
  await a.sync.off(); assert.deepEqual(await a.sync.status(), { on: false }); assert.equal(a.store.list().length, 3);
});

test('a missing, new or different file never causes deletions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-cloud-'));
  const a = device(path.join(dir, 'one.sync'));
  a.store.save(newCard('dusk', { name: 'Ana' }, ''));
  await a.sync.setup({ mode: 'new', passphrase: PASS });
  fs.rmSync(path.join(dir, 'one.sync'));
  await assert.rejects(() => a.sync.now(), /not there/); assert.equal(a.store.list().length, 1);
  assert.match((await a.sync.status()).error, /not there/);
  fs.writeFileSync(path.join(dir, 'one.sync'), '');                    // an empty file appears in its place
  await a.sync.now(); assert.equal(a.store.list().length, 1);
  await assert.rejects(() => a.sync.setup({ mode: 'existing', passphrase: 'short' }), /8 characters/);
});

test('an item deleted here but changed there is kept', () => {
  const x = { id: 'a'.repeat(16), label: 'X', updated: 2, person: { name: 'X' } };
  const { out, clashes } = merge({ cards: { [x.id]: 'old' } }, { cards: {}, wallet: {} }, { cards: { [x.id]: x }, wallet: {} });
  assert.ok(out.cards[x.id]); assert.equal(clashes.length, 1);
  assert.equal(typeof syncOnce, 'function');
});

test('a phone and a computer share the same file', async () => {
  const { createBridge } = require('../src/mobile/bridge');
  const shared = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-cloud-')), 'tapdex.sync');
  const mem = new Map();
  const files = {
    read: async (p) => mem.get(p) ?? null, write: async (p, t) => { mem.set(p, t); }, remove: async (p) => { mem.delete(p); },
    rename: async (a, b) => { mem.set(b, mem.get(a)); mem.delete(a); },
    list: async (d) => [...mem.keys()].filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)),
  };
  const phone = createBridge({ files, syncFile: { pick: async () => ({ uri: shared, name: 'tapdex.sync' }), read: async (u) => new Uint8Array(fs.readFileSync(u)), write: async (u, b) => fs.writeFileSync(u, b) } }, { version: '1.0.0', checkUpdates: false });
  const desk = device(shared);
  desk.store.save(newCard('dusk', { name: 'From Desk' }, ''));
  await desk.wallet.save({ person: { name: 'Met At Desk' } }, { front: PIC });
  await desk.sync.setup({ mode: 'new', passphrase: PASS });
  await phone.cards.save(newCard('night', { name: 'From Phone' }, ''));
  const joined = await phone.sync.setup({ mode: 'existing', passphrase: PASS });
  assert.ok(joined.ok, joined.error);
  assert.deepEqual((await phone.cards.list()).value.map((c) => c.name).sort(), ['From Desk', 'From Phone']);
  assert.equal((await phone.wallet.list()).value[0].person.name, 'Met At Desk');
  await desk.sync.now();
  assert.deepEqual(names(desk), ['From Desk', 'From Phone']);
});

test('sending a contact file from the phone sends the card link with it', async () => {
  const { createBridge } = require('../src/mobile/bridge');
  const mem = new Map(); const sent = [];
  const files = { read: async (p) => mem.get(p) ?? null, write: async (p, t) => { mem.set(p, t); }, remove: async (p) => { mem.delete(p); }, rename: async (a, b) => { mem.set(b, mem.get(a)); mem.delete(a); }, list: async (d) => [...mem.keys()].filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)) };
  const phone = createBridge({ files, shareFile: async (...a) => { sent.push(a); } }, { version: '1.0.0', checkUpdates: false });
  const saved = (await phone.cards.save(newCard('dusk', { name: 'Ana' }, ''))).value;
  await phone.share.saveContact(saved.id, 'https://recontowers.com/tapdex/card#c=abc');
  assert.match(sent[0][3], /https:\/\/recontowers\.com\/tapdex\/card#c=abc/);
  await phone.share.saveContact(saved.id, 'javascript:alert(1)');
  assert.ok(!sent[1][3]);
});
