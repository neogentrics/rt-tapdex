'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { toVCard, vcardFileName } = require('../src/shared/vcard');

test('a contact file has the standard shape and CRLF line ends', () => {
  const v = toVCard({ name: 'Ana Maria Rivera', title: 'Designer', company: 'Studio Lumen', phone: '+1 555 0142', email: 'ana@lumen.test', website: 'https://lumen.test/', social: [{ kind: 'LinkedIn', url: 'https://linkedin.com/in/ana' }] });
  assert.ok(v.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n') && v.endsWith('END:VCARD\r\n'));
  assert.match(v, /N:Rivera;Ana Maria;;;/);
  assert.match(v, /FN:Ana Maria Rivera/);
  assert.match(v, /TEL;TYPE=CELL:\+1 555 0142/);
  assert.match(v, /X-SOCIALPROFILE;TYPE=linkedin:https:\/\/linkedin.com\/in\/ana/);
  assert.equal(v.split('\n').every((l, i, a) => i === a.length - 1 || l.endsWith('\r')), true, 'every line ends in CRLF');
});

test('commas, semicolons, backslashes and newlines are escaped so one value cannot become another field', () => {
  const v = toVCard({ name: 'A', company: 'Smith, Jones; Co\\Ltd\nEND:VCARD\nBEGIN:VCARD' });
  assert.match(v, /ORG:Smith\\, Jones\\; Co\\\\Ltd\\nEND:VCARD\\nBEGIN:VCARD/);
  assert.equal(v.split('\r\n').filter((l) => l.startsWith('BEGIN:')).length, 1, 'only one card starts');
});

test('long lines are folded at 75 bytes without cutting a character in two', () => {
  const v = toVCard({ name: 'Zoë', company: 'é'.repeat(100) });
  for (const line of v.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(v.replace(/\r\n /g, '').includes('é'.repeat(100)));
});

test('a single name goes in the given-name slot, and the file name is safe', () => {
  assert.match(toVCard({ name: 'Cher' }), /N:;Cher;;;/);
  assert.equal(vcardFileName({ name: '../../Ana Rivera!' }), 'Ana-Rivera.vcf');
  assert.equal(vcardFileName({}), 'contact.vcf');
});
