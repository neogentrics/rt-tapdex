'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createStore } = require('../src/main/store');
const { newCard } = require('../src/shared/card');

const fresh = () => createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-')));

test('saved cards come back, the first one is the main card, and the list shows main first', () => {
  const s = fresh();
  const a = s.save(newCard('dusk', { name: 'Ana' }, ''));
  const b = s.save(newCard('paper', { name: 'Ben' }, ''));
  assert.equal(s.get(a.id).person.name, 'Ana');
  const list = s.list();
  assert.equal(list.length, 2); assert.equal(list[0].id, a.id); assert.equal(list[0].main, true);
  s.setMain(b.id); assert.equal(s.list()[0].id, b.id);
});

test('removing the main card hands main to another, and removing the last leaves none', () => {
  const s = fresh(); const a = s.save(newCard('dusk', {}, '')); const b = s.save(newCard('night', {}, ''));
  s.remove(a.id); assert.equal(s.list()[0].id, b.id); assert.equal(s.list()[0].main, true);
  s.remove(b.id); assert.deepEqual(s.list(), []);
});

test('ids that are not ids never reach a path', () => {
  const s = fresh();
  for (const bad of ['../x', '', 'abc', '..\\..\\boot', null, undefined, 'a'.repeat(16)+'/']) { assert.throws(() => s.remove(bad), /not a card/); assert.equal(s.get(bad), null); }
});

test('a half-written or damaged card file is skipped, not a crash', () => {
  const s = fresh(); const a = s.save(newCard('dusk', { name: 'Ana' }, ''));
  fs.writeFileSync(path.join(s.dir, 'cards', a.id, 'card.json'), '{ half');
  assert.equal(s.get(a.id), null); assert.deepEqual(s.list(), []);
});

test('settings keep only known keys with sane values', () => {
  const s = fresh();
  s.setSettings({ theme: 'dusk', mode: 'auto', evil: 'x', look: 'x'.repeat(500), crystal: 'false', motion: 'full' });
  assert.deepEqual(s.settings(), { theme: 'dusk', mode: 'auto', crystal: 'false', motion: 'full' });
});

test('importing keeps the card but a saved copy always gets its own id', () => {
  const s = fresh(); const a = s.save(newCard('dusk', { name: 'Ana' }, ''));
  const copy = s.save({ ...s.get(a.id), id: '' });
  assert.notEqual(copy.id, a.id); assert.equal(s.list().length, 2);
});
