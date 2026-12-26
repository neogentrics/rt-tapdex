'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWallet } = require('../src/shared/walletstore');
const { nodeFiles } = require('../src/main/files');
const { matches, cleanContact, fromCard } = require('../src/shared/contact');
const { newCard } = require('../src/shared/card');
const { readCard } = require('../src/shared/readcard');
const { warp, findCorners, homography, outputSize } = require('../src/shared/warp');

const PIC = 'data:image/jpeg;base64,/9j/4AAQ';
const wallet = () => createWallet(nodeFiles(fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-wallet-'))));

test('a card is kept with both sides, edited, and removed', async () => {
  const w = wallet();
  const a = await w.save({ person: { name: 'Ana Rivera' }, tags: ['print', 'print', ' '] }, { front: PIC, back: PIC });
  assert.deepEqual(a.tags, ['print']);
  await w.save({ ...a, notes: 'Met at the fair' }, {});
  let got = await w.get(a.id);
  assert.equal(got.front, PIC); assert.equal(got.back, PIC); assert.equal(got.notes, 'Met at the fair'); assert.equal(got.added, a.added);
  await w.save(got, { back: '' });
  assert.equal((await w.get(a.id)).back, '');
  await w.remove(a.id);
  assert.deepEqual(await w.list(), []);
});

test('the wallet refuses paths and things that are not pictures', async () => {
  const w = wallet();
  await assert.rejects(() => w.get('../settings'));
  await assert.rejects(() => w.save({ person: {} }, { front: 'data:image/svg+xml;base64,PHN2Zz4=' }));
  assert.equal(cleanContact({ thumb: 'javascript:alert(1)', id: 'x/../y' }).thumb, '');
});

test('search finds people by name, company, note, tag, group or part of a number', () => {
  const e = cleanContact({ person: { name: 'Zoë Brand', company: 'Lumen Studio', phone: '+1 (555) 010-4477' }, notes: 'fair in May', tags: ['print'], groups: ['Vendors'] });
  for (const q of ['zoe', 'lumen', 'may', 'print', 'vendors', '0104477', 'brand lumen']) assert.ok(matches(e, q), q);
  assert.ok(!matches(e, 'bakery')); assert.ok(!matches(e, '', { group: 'Friends' })); assert.ok(matches(e, '', { tag: 'print' }));
});

test('a digital card from someone else keeps its design', () => {
  const e = fromCard(newCard('night', { name: 'Sam Poe' }, ''), 'link');
  assert.equal(e.person.name, 'Sam Poe'); assert.ok(e.design.front.items.length); assert.equal(e.source, 'link');
});

test('details are read off the lines of a card', () => {
  const got = readCard([
    { text: 'LUMEN PRINT STUDIO', height: 30 }, { text: 'MARIA GONZALEZ', height: 44 }, { text: 'Creative Director', height: 24 },
    { text: 'T: +1 (555) 010-4477  F: +1 (555) 010-9999', height: 18 }, { text: 'maria @ lumenprint.com', height: 18 }, { text: 'www.lumenprint.com', height: 18 }, { text: '12 Harbor Street, Suite 4', height: 18 },
  ]);
  assert.deepEqual(got, { name: 'Maria Gonzalez', title: 'Creative Director', company: 'LUMEN PRINT STUDIO', phone: '+1 (555) 010-4477', email: 'maria@lumenprint.com', website: 'www.lumenprint.com', location: '12 Harbor Street, Suite 4', social: [], handles: [] });
  assert.equal(readCard([{ text: 'Fax: 555 010 9999', height: 10 }]).phone, '');
  assert.equal(readCard([]).name, '');
  assert.equal(readCard([{ text: 'maria@ilumenprint.com', height: 9 }, { text: 'www.lumenprint.com', height: 9 }]).email, 'maria@lumenprint.com');
  assert.equal(readCard([{ text: 'maria@lumen.com', height: 9 }, { text: 'www.other.com', height: 9 }]).email, 'maria@lumen.com');
});

test('a tilted card is found and straightened', () => {
  const w = 400, h = 300, px = new Uint8ClampedArray(w * h * 4);
  const corners = [[70, 60], [330, 85], [315, 240], [55, 215]];
  const inside = (x, y) => corners.every((a, i) => { const b = corners[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = inside(x, y) ? 225 : 70; px.set([v, v, v, 255], (y * w + x) * 4); }
  const found = findCorners(px, w, h);
  assert.ok(found, 'no card found');
  found.forEach((p, i) => assert.ok(Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < 8, `corner ${i}: ${p}`));
  const [ow, oh] = outputSize(found);
  const flat = warp(px, w, h, found, ow, oh);
  assert.ok(flat[((oh >> 1) * ow + (ow >> 1)) * 4] > 200); assert.ok(flat[(8 * ow + 8) * 4] > 200);
  assert.equal(findCorners(new Uint8ClampedArray(w * h * 4), w, h), null);
  assert.equal(homography([[0, 0], [0, 0], [0, 0], [0, 0]], corners), null);
});

test('the contact file carries the note and the photo', () => {
  const { toVCard } = require('../src/shared/vcard');
  const v = toVCard({ name: 'Ana Rivera' }, { note: 'Met at the fair', photo: PIC });
  assert.match(v, /NOTE:Met at the fair/); assert.match(v, /PHOTO;ENCODING=b;TYPE=JPEG:\/9j\/4AAQ/);
  assert.doesNotMatch(toVCard({ name: 'Ana' }, { photo: 'data:text/html;base64,AAAA' }), /PHOTO/);
});
