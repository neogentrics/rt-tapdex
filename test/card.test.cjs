'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { cleanCard, cleanUrl, newCard, TEMPLATES, ID } = require('../src/shared/card');

test('a new card from each template is valid and has a front, a back and its finish', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const c = newCard(id, { name: 'Ana Rivera' });
    assert.match(c.id, ID);
    assert.ok(c.design.front.items.length > 2 && c.design.back.items.length > 0);
    assert.ok(c.design.back.items.some((i) => i.type === 'qr'), `${id} has a QR on the back`);
    assert.deepEqual(cleanCard(c), c, 'cleaning a clean card changes nothing');
  }
});

test('web addresses must be https and look like a real site; bare names get https', () => {
  assert.equal(cleanUrl('example.com/me'), 'https://example.com/me');
  assert.equal(cleanUrl('http://example.com'), '');
  assert.equal(cleanUrl('javascript:alert(1)'), '');
  assert.equal(cleanUrl('https://user:pw@example.com'), '');
  assert.equal(cleanUrl('https://localhost'), '');
  assert.equal(cleanUrl(''), '');
});

test('junk in a card is cleaned, not trusted', () => {
  const c = cleanCard({ person: { name: 'A\u0000B', website: 'http://x.com', social: [{ kind: 'LinkedIn', url: 'https://linkedin.com/in/a' }, { kind: 'Evil', url: 'javascript:1' }], title: 'x'.repeat(999) },
    design: { finish: 'lava', front: { bg: { from: 'red', to: '#112233', angle: 'a' }, items: [{ type: 'text', x: 'zz', size: 99, color: 'nope', text: '<img onerror=1>' }, { type: 'wat' }] } } });
  assert.equal(c.person.name, 'AB');
  assert.equal(c.person.website, '');
  assert.equal(c.person.social.length, 1);
  assert.equal(c.person.title.length, 200);
  assert.equal(c.design.finish, 'matte');
  assert.equal(c.design.front.bg.from, '#3b2d78');
  assert.equal(c.design.front.items[0].size, 0.5);
  assert.equal(c.design.front.items[0].color, '#ffffff');
  assert.equal(c.design.front.items[1].type, 'text');
});

test('a card from a newer format is refused with a sentence, and non-cards too', () => {
  assert.throws(() => cleanCard({ v: 99 }), /newer version/);
  assert.throws(() => cleanCard(null), /not a card/);
  assert.throws(() => cleanCard('x'), /not a card/);
});

test('too many items are cut, not crashed on', () => {
  const items = Array.from({ length: 500 }, () => ({ type: 'shape' }));
  assert.equal(cleanCard({ design: { front: { items } } }).design.front.items.length, 40);
});
