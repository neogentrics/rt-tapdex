'use strict';
// Contacts and cards from outside: scanned codes, pasted text and files.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readText, readFile, isOpenable } = require('../src/shared/incoming');
const { toVCard } = require('../src/shared/vcard');
const { essentialsLink } = require('../src/shared/link');
const { packCard } = require('../src/shared/rtcard');
const { newCard } = require('../src/shared/card');

const ana = { name: 'Ana Núñez', company: 'Rivera, Studio', title: 'Designer', phone: '+1 555 0100', email: 'ana@example.com', website: 'https://example.com', location: 'Austin; TX', social: [{ kind: 'LinkedIn', url: 'https://linkedin.com/in/x' }] };

test('a contact file made by TapDex reads back the same', () => {
  const { person } = readText(toVCard(ana));
  for (const k of ['name', 'company', 'title', 'phone', 'email', 'website', 'location']) assert.equal(person[k], ana[k], k);
  assert.deepEqual(person.social, ana.social);
  assert.equal(readFile(new TextEncoder().encode(toVCard(ana))).person.name, ana.name);
});

test('contacts from other apps: old quoted-printable, several phones, MECARD', () => {
  const old = 'BEGIN:VCARD\nVERSION:2.1\nN:N=C3=BA=C3=B1ez;Ana\nN;ENCODING=QUOTED-PRINTABLE:N=C3=BA=C3=B1ez;Ana\nTEL;HOME:111\nTEL;CELL:222\nEND:VCARD\nBEGIN:VCARD\nFN:Second\nEND:VCARD';
  const { person } = readText(old);
  assert.equal(person.name, 'Ana Núñez'); assert.equal(person.phone, '222');
  assert.deepEqual(readText('MECARD:N:Doe,John;TEL:555;EMAIL:j@example.com;NOTE:met at a fair;;').person, { social: [], name: 'John Doe', phone: '555', email: 'j@example.com' });
});

test('card links and card files are cards; other things are refused', () => {
  const card = newCard('night', { name: 'Sam Poe' }, '');
  assert.equal(readText(essentialsLink(card, '')).card.person.name, 'Sam Poe');
  assert.equal(readFile(packCard(card)).card.person.name, 'Sam Poe');
  for (const bad of ['https://example.com/', 'javascript:alert(1)', 'WIFI:T:WPA;S:x;;', '', 'BEGIN:VCARD\nEND:VCARD']) assert.throws(() => readText(bad), bad);
  assert.throws(() => readFile(new Uint8Array([1, 2, 3, 4])), /not a TapDex card or a contact/);
});

test('only web pages and plain call, text and mail addresses may be opened', () => {
  for (const ok of ['https://example.com/a?b=1', 'mailto:ana@example.com', 'tel:+15550100', 'sms:5550100']) assert.ok(isOpenable(ok), ok);
  for (const bad of ['http://example.com', 'file:///c:/x', 'javascript:1', 'mailto:a@b.com?attach=c:/x', 'tel:1;x', 'tel:', 'smb://host/share']) assert.ok(!isOpenable(bad), bad);
});
