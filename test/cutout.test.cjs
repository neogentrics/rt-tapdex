'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { SIZE, toInput, toMask } = require('../src/shared/cutout');
const { createRemover } = require('../src/main/remover');
const { cleanCard, newCard, MAX } = require('../src/shared/card');
const { fullLink, readLink } = require('../src/shared/link');

test('a mask runs from 0 to 255 and a wrong-sized picture is refused', () => {
  assert.deepEqual([...toMask([2, 3, 4])], [0, 128, 255]);
  assert.throws(() => toInput(new Uint8Array(12)));
});

test('the shipped model keeps the figure and drops the backdrop', async () => {
  const rgba = new Uint8Array(SIZE * SIZE * 4).fill(255);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const figure = Math.hypot(x - 160, y - 120) < 55 || (Math.abs(x - 160) < 80 && y > 185);
    rgba.set(figure ? [60, 40, 35, 255] : [190, 215, 235, 255], (y * SIZE + x) * 4);
  }
  const mask = await createRemover(path.join(__dirname, '..', 'assets', 'u2netp.onnx')).mask(rgba);
  const at = (x, y) => mask[y * SIZE + x];
  assert.ok(at(160, 120) > 200, `middle of the figure: ${at(160, 120)}`); assert.ok(at(15, 15) < 50, `corner: ${at(15, 15)}`);
});

test('pictures on a card: only real JPEG or PNG, not too big, never in a link', () => {
  const pic = 'data:image/png;base64,iVBORw0KGgo=';
  const card = newCard('dusk', { name: 'Ana' });
  card.design.front.items.push({ id: 'p1', type: 'image', x: 0.1, y: 0.1, w: 0.3, h: 0.4, src: pic, mask: 'circle' });
  card.design.front.items.push({ id: 'p2', type: 'image', src: 'https://example.com/x.png' });
  card.design.front.items.push({ id: 'p3', type: 'image', src: `data:image/png;base64,${'A'.repeat(MAX.picture)}` });
  const clean = cleanCard(card);
  const images = clean.design.front.items.filter((i) => i.type === 'image');
  assert.equal(images.length, 1); assert.equal(images[0].mask, 'circle'); assert.equal(images[0].src, pic);
  const back = readLink(fullLink(clean, '')).card;
  assert.equal(back.design.front.items.filter((i) => i.type === 'image').length, 0);
  assert.ok(back.design.front.items.length > 3);
});

test('glass is a finish', () => assert.equal(cleanCard({ design: { finish: 'glass' } }).design.finish, 'glass'));
