'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { zipSync, strToU8 } = require('fflate');
const { newCard } = require('../src/shared/card');
const { packCard, unpackCard } = require('../src/shared/rtcard');

test('a card file round-trips the card and its pictures', () => {
  const c = newCard('night', { name: 'Ben Okafor' });
  const { card, images } = unpackCard(packCard(c, { 'logo.png': Uint8Array.of(1, 2, 3) }));
  assert.deepEqual(card, c);
  assert.deepEqual([...images['logo.png']], [1, 2, 3]);
});

test('a file with a path that climbs out of the folder is refused', () => {
  const bad = zipSync({ 'card.json': strToU8('{}'), '../evil.txt': strToU8('x') });
  assert.throws(() => unpackCard(bad), /should not have/);
  assert.throws(() => unpackCard(zipSync({ 'images/../../x': strToU8('x'), 'card.json': strToU8('{}') })), /should not have/);
});

test('a file with no card, a damaged card, or no zip at all gives a sentence', () => {
  assert.throws(() => unpackCard(zipSync({ 'images/a.png': strToU8('x') })), /no card/);
  assert.throws(() => unpackCard(zipSync({ 'card.json': strToU8('{nope') })), /damaged/);
  assert.throws(() => unpackCard(Uint8Array.of(1, 2, 3)), /not a TapDex card file/);
});

test('too many files, or one that unpacks huge, is refused', () => {
  const many = { 'card.json': strToU8('{}') }; for (let i = 0; i < 60; i++) many[`images/p${i}.png`] = Uint8Array.of(i);
  assert.throws(() => unpackCard(zipSync(many)), /too big or has too many/);
  assert.throws(() => unpackCard(zipSync({ 'card.json': strToU8('{}'), 'images/big.bin': new Uint8Array(11 * 1024 * 1024) })), /too big or has too many/);
});

test('a card from a newer format is refused', () => {
  assert.throws(() => unpackCard(zipSync({ 'card.json': strToU8('{"v":9}') })), /newer version/);
});
