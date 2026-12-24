'use strict';
// Nearby sync is switched off. These tests keep it that way, and prove TapDex's own part with two sets of cards.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createStore } = require('../src/main/store');
const { nodeFiles } = require('../src/main/files');
const { createWallet } = require('../src/shared/walletstore');
const { localSide } = require('../src/shared/syncside');
const { newCard } = require('../src/shared/card');
const { nearbyRecords } = require('../src/nearby/records');
const { createSync } = require('../src/nearby/recon-sync/host.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the sync module here is exactly what recon-sync.lock says', async () => {
  const { verify } = await import('../scripts/recon-sync.mjs');
  assert.deepEqual(verify(root), []);
});

test('nothing of nearby sync goes into a released build', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(!pkg.build.files.some((f) => !f.startsWith('!') && /nearby|^src\/\*\*/.test(f)), 'not in the installer');
  assert.ok(!pkg.dependencies['bonjour-service'], 'not a package the app ships');
  assert.match(read('src/main/main.js'), /!app\.isPackaged && process\.env\.TAPDEX_NEARBY_SYNC === '1'/);
  assert.ok(!fs.existsSync(path.join(root, 'android/app/src/main/java/com/recontowers/sync')), 'the plugin is in debug builds only');
  assert.doesNotMatch(read('android/app/src/main/AndroidManifest.xml'), /ACCESS_LOCAL_NETWORK/);
});

// Two devices in one process: a stand-in for finding each other, and the module's own encrypted link over 127.0.0.1.
function network() {
  const announced = new Map();
  const watchers = new Set();
  const tell = () => { for (const w of watchers) w([...announced.values()]); };
  return {
    announce({ port, id, pairing, name }) {
      announced.set(id, { id, name, pairing, port, host: '127.0.0.1' }); tell();
      return async () => { announced.delete(id); tell(); };
    },
    watch(_app, onChange) { watchers.add(onChange); onChange([...announced.values()]); return () => watchers.delete(onChange); },
  };
}

function device(net, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-nearby-'));
  const store = createStore(dir);
  const wallet = createWallet(nodeFiles(dir));
  const { records, label, ignore } = nearbyRecords(localSide(store, wallet));
  let kept = {};
  const d = { dir, store, wallet, records, state: {} };
  d.sync = createSync({
    me: { id: name.repeat(32), name }, app: 'tapdex', records, label, ignore, finder: net, address: { host: '127.0.0.1' },
    store: { load: () => kept, save: (x) => { kept = x; } },
    onChange: (s) => { d.state = s; if (s.code) d.sync.act('answerCode', true); },
  });
  return d;
}

const until = async (check, what) => {
  for (let i = 0; i < 400; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error(`timed out waiting for ${what}`);
};
const settled = (d) => until(() => !d.state.busy, 'the sync to finish');

test('two devices pair and bring their cards and wallets together, asking about clashes and deletions', async (t) => {
  const net = network();
  const a = device(net, 'a');
  const b = device(net, 'b');
  t.after(async () => { await a.sync.close(); await b.sync.close(); for (const d of [a, b]) fs.rmSync(d.dir, { recursive: true, force: true }); });

  const card = a.store.save(newCard('dusk', { name: 'Maria Gonzalez', company: 'Lumen Print Studio', email: 'maria@example.com' }, ''));
  const picture = `data:image/png;base64,${Buffer.alloc(900 * 1024, 7).toString('base64')}`;
  const entry = await b.wallet.save({ person: { name: 'Sam Okafor', phone: '+1 555 0100' } }, { front: picture });

  await a.sync.act('startPairing');
  await b.sync.act('startPairing');
  await until(() => b.state.devices?.some((d) => !d.paired), 'the other device to appear');
  await b.sync.act('pairWith', 'a'.repeat(32));
  await until(() => a.state.devices?.some((d) => d.paired) && b.state.devices?.some((d) => d.paired && d.nearby), 'pairing');

  const look = async () => { await b.sync.act('look', 'a'.repeat(32)); await until(() => b.state.plan, `the plan (${b.state.message})`); return b.state.plan.items; };
  const go = async (choices) => { await b.sync.act('syncNow', choices); await settled(b); await settled(a); };

  const first = await look();
  assert.deepEqual(first.map((i) => i.action).sort(), ['receive', 'send']);
  assert.deepEqual(first.map((i) => i.label).sort(), ['My card: Maria Gonzalez', 'Wallet: Sam Okafor'], 'also the one only the other device has');
  await go();
  assert.equal(b.store.get(card.id).person.email, 'maria@example.com');
  assert.equal((await a.wallet.get(entry.id)).front.length, picture.length, 'the picture travels with the entry');
  assert.equal((await look()).length, 0, 'a second look finds nothing to do');
  await go();

  // More than one message holds: the module sends it in pieces.
  for (let i = 0; i < 12; i++) await a.wallet.save({ person: { name: `Made Up ${i}` } }, { front: picture });
  assert.equal((await look()).length, 12);
  await go();
  assert.equal((await b.wallet.list()).length, 13, b.state.message);
  assert.equal((await look()).length, 0);
  await go();

  // Both change the same part of one card: the person chooses. B's side of the screen says "here".
  a.store.save({ ...a.store.get(card.id), person: { ...a.store.get(card.id).person, title: 'Owner' } });
  b.store.save({ ...b.store.get(card.id), person: { ...b.store.get(card.id).person, title: 'Founder' } });
  const clash = await look();
  assert.deepEqual(clash.map((i) => i.action), ['both-changed']);
  await go({ [`record:card/${card.id}`]: 'here' });
  assert.equal(a.store.get(card.id).person.title, 'Founder');

  // A deletion is never carried over without being asked for.
  await a.wallet.remove(entry.id);
  assert.deepEqual((await look()).map((i) => i.action), ['deleted-there']);
  await go();
  assert.ok(await b.wallet.get(entry.id), 'left alone without a choice');
  await look();
  await go({ [`record:wallet/${entry.id}`]: 'delete' });
  await assert.rejects(async () => b.wallet.get(entry.id));
});

test('keys from the other device can only name a card or a wallet entry', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-nearby-'));
  const { records } = nearbyRecords(localSide(createStore(dir), createWallet(nodeFiles(dir))));
  for (const key of ['settings/x', 'card/../settings', '__proto__/0123456789abcdef', 'card/0123456789abcdef/x']) {
    const [result] = await records.commit([{ key, expect: null, data: { id: 'x' } }]);
    assert.equal(result.ok, false, key);
  }
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing was written');
  fs.rmSync(dir, { recursive: true, force: true });
});
