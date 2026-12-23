'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createBridge, findUpdate } = require('../src/mobile/bridge');
const { newCard } = require('../src/shared/card');
const { packCard } = require('../src/shared/rtcard');

function fakePhone() {
  const disk = new Map(); const shared = [];
  const phone = {
    disk, shared, picked: null,
    files: {
      async read(p) { return disk.has(p) ? disk.get(p) : null; },
      async write(p, t) { disk.set(p, t); },
      async rename(a, b) { disk.set(b, disk.get(a)); disk.delete(a); },
      async remove(p) { disk.delete(p); },
      async list(dir) { return [...disk.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1)); },
    },
    async shareFile(name, body) { shared.push({ name, ...body }); },
    async shareText(text) { shared.push({ text }); },
    async copy() {}, open() {}, async pickFile() { return phone.picked; },
    async fetch() { throw new Error('offline'); },
  };
  return phone;
}
const make = (p) => createBridge(p, { version: '0.2.0', checkUpdates: false });
const card = () => newCard('dusk', { name: 'Ana Rivera', phone: '+1 555 0142' }, '');

test('cards are saved, listed, made main and removed', async () => {
  const p = fakePhone(); const t = make(p);
  const [a, b] = await Promise.all([t.cards.save(card()), t.cards.save(card())]);
  assert.ok(a.ok && b.ok);
  let list = (await t.cards.list()).value;
  assert.equal(list.length, 2); assert.equal(list[0].id, a.value.id); assert.equal(list[0].main, true);
  await t.cards.setMain(b.value.id);
  assert.equal((await t.cards.list()).value[0].id, b.value.id);
  await t.cards.remove(b.value.id);
  list = (await t.cards.list()).value;
  assert.deepEqual(list.map((c) => c.id), [a.value.id]); assert.equal(list[0].main, true);
});

test('a save cut off between writing and renaming still opens', async () => {
  const p = fakePhone(); const t = make(p);
  const id = (await t.cards.save(card())).value.id;
  p.disk.set(`cards/${id}.json.tmp`, p.disk.get(`cards/${id}.json`)); p.disk.delete(`cards/${id}.json`);
  assert.equal((await t.cards.list()).value.length, 1);
  assert.equal((await t.cards.get(id)).value.person.name, 'Ana Rivera');
});

test('ids from the screen never become paths, and settings keep only known keys', async () => {
  const p = fakePhone(); const t = make(p);
  assert.equal((await t.cards.get('../settings')).ok, false);
  assert.equal((await t.cards.remove('../../x')).ok, false);
  const s = (await t.settings.set({ theme: 'dusk', evil: 'x', pageUrl: 'y'.repeat(400) })).value;
  assert.deepEqual(s, { theme: 'dusk' });
});

test('sharing sends a contact file, a card file that opens again, and a link', async () => {
  const p = fakePhone(); const t = make(p);
  const id = (await t.cards.save(card())).value.id;
  await t.share.saveContact(id, 'https://example.com/#c=x');
  assert.equal(p.shared[0].name, 'Ana-Rivera.vcf'); assert.match(p.shared[0].text, /FN:Ana Rivera/);
  await t.share.exportCard(id);
  p.picked = new Uint8Array(Buffer.from(p.shared[1].base64, 'base64'));
  const back = (await t.share.importCard()).value;
  assert.notEqual(back.id, id); assert.equal(back.person.name, 'Ana Rivera');
  await t.share.email('https://example.com/#c=x', 'Ana');
  assert.match(p.shared[2].text, /https:\/\/example\.com/);
  await t.share.email('Ana Rivera\n+1 555 0100', 'Ana');                   // with no card page yet, the details themselves go
  assert.match(p.shared[3].text, /555 0100/);
  assert.equal((await t.share.email('', 'x')).ok, false);
});

test('closing the share sheet is not an error', async () => {
  const p = fakePhone(); const t = make(p);
  p.shareFile = async () => { throw new Error('Share canceled'); };
  const id = (await t.cards.save(card())).value.id;
  assert.deepEqual(await t.share.saveContact(id, ''), { ok: true, value: { saved: false } });
});

test('an unpicked or wrong file', async () => {
  const p = fakePhone(); const t = make(p);
  assert.deepEqual(await t.share.importCard(), { ok: true, value: null });
  p.picked = new Uint8Array([1, 2, 3]);
  assert.equal((await t.share.importCard()).ok, false);
  p.picked = packCard(card());
  assert.equal((await t.share.importCard()).ok, true);
});

test('the update card appears only for a newer release that has an Android file', async () => {
  const reply = (tag, assets = [{ name: 'RT-TapDex.apk' }]) => async () => ({ ok: true, json: async () => ({ tag_name: tag, assets, html_url: 'https://evil.example/x' }) });
  assert.deepEqual(await findUpdate(reply('v0.3.0'), '0.2.0'), { state: 'available', version: '0.3.0', url: 'https://github.com/neogentrics/rt-tapdex-releases/releases' });
  assert.equal((await findUpdate(reply('v0.2.0'), '0.2.0')).state, 'idle');
  assert.equal((await findUpdate(reply('v0.3.0', [{ name: 'setup.exe' }]), '0.2.0')).state, 'idle');
  assert.equal((await findUpdate(async () => ({ ok: false }), '0.2.0')).state, 'idle');
  assert.equal((await findUpdate(async () => { throw new Error('offline'); }, '0.2.0')).state, 'idle');
});
