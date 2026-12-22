'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { deflateSync } = require('fflate');
const { newCard } = require('../src/shared/card');
const { essentialsLink, fullLink, readLink, linkSize, pack } = require('../src/shared/link');

const card = newCard('dusk', { name: 'Ana Rivera', title: 'Designer', company: 'Studio Lumen', phone: '+1 555 0142', email: 'ana@lumen.test', website: 'lumen.test', social: [{ kind: 'GitHub', url: 'https://github.com/ana' }] });

test('the web address carries the card after the # and nothing before it', () => {
  const l = essentialsLink(card, 'https://example.test/card/');
  assert.ok(l.startsWith('https://example.test/card/#c='));
  assert.equal(l.split('#')[0], 'https://example.test/card/');
  assert.ok(!l.includes('Ana'), 'the details are not readable in the link text');
});

test('essentials round-trip to the same person and colours, and fit a QR code comfortably', () => {
  const l = essentialsLink(card);
  const { kind, card: back } = readLink(l);
  assert.equal(kind, 'essentials');
  assert.deepEqual(back.person, card.person);
  assert.equal(back.design.front.bg.from, card.design.front.bg.from);
  assert.ok(l.length < 700, `essentials link is ${l.length} characters`);
});

test('the full link round-trips the whole design', () => {
  const l = fullLink(card);
  const { kind, card: back } = readLink(l);
  assert.equal(kind, 'full');
  assert.deepEqual(back.design, card.design);
  assert.deepEqual(back.person, card.person);
  assert.equal(typeof linkSize(l).risky, 'boolean');
});

test('links that are not cards, damaged, or hostile are refused with a sentence', () => {
  assert.throws(() => readLink('https://x.test/'), /no card/);
  assert.throws(() => readLink('https://x.test/#c=@@@'), /not a TapDex card/);
  assert.throws(() => readLink('https://x.test/#c=AAAA'), /damaged/);
  const bomb = Buffer.from(deflateSync(new TextEncoder().encode(`{"p":"${'a'.repeat(5_000_000)}"}`), { level: 9 })).toString('base64url');
  assert.ok(bomb.length < 12000, 'the test bomb is small');
  assert.throws(() => readLink(`https://x.test/#c=${bomb}`), /too large/);
  assert.throws(() => readLink(`https://x.test/#c=${'A'.repeat(20000)}`), /not a TapDex card/);
});

test('a link cannot smuggle in a bad web address or script', () => {
  const evil = pack({ v: 1, p: { name: 'x', website: 'javascript:alert(1)', social: [{ kind: 'X', url: 'http://insecure.test' }] }, c: ['red', 'blue', 'x'] });
  const { card: c } = readLink(`https://x.test/#c=${evil}`);
  assert.equal(c.person.website, '');
  assert.deepEqual(c.person.social, []);
});
