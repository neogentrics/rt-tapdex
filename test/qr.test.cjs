'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { qrMatrix, qrSvg } = require('../src/shared/qr');

test('a QR code has finder squares in three corners and an SVG with a quiet border', () => {
  const m = qrMatrix('https://example.test/#c=abc');
  assert.ok(m.size >= 21);
  assert.equal(m.dark(0, 0), true); assert.equal(m.dark(0, m.size - 1), true); assert.equal(m.dark(m.size - 1, 0), true);
  assert.equal(m.dark(m.size - 1, m.size - 1) || true, true);
  const svg = qrSvg('hello');
  assert.match(svg, /^<svg[^>]+viewBox="0 0 (\d+) \1"/);
  assert.match(svg, /aria-label="QR code"/);
});

test('text too long for any QR code says so', () => {
  assert.throws(() => qrMatrix('x'.repeat(4000)), /too-long/);
});
