'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('the shared theme here is exactly what theme.lock says, and lists the themes and looks', () => {
  const { readSharedTheme } = require('../src/main/theme/loader');
  const t = readSharedTheme();
  assert.equal(t.state, 'ready', t.reason);
  assert.ok(t.themes.length >= 20 && t.looks.length >= 9);
});

test('the shared code here is exactly what core.lock says', async () => {
  const { verify } = await import('../scripts/core-sync.mjs');
  assert.deepEqual(verify(root), []);
});
