// Sorting what was read off a card. Every person here is made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readCard, withCode } = require('../src/shared/readcard');
const { socialUrl, kindOfUrl } = require('../src/shared/social');
const { toVCard, fromVCard } = require('../src/shared/vcard');
const { matches, fromCard, cleanContact } = require('../src/shared/contact');

const read = (...texts) => readCard(texts.map((text) => ({ text, height: 0 })));

test('a web address is mended when the scan broke it, and nothing spills into the company', () => {
  for (const [line, site] of [
    ['www. anareyes .com', 'www.anareyes.com'], ['www.anareyes,com', 'www.anareyes.com'], ['WWW . anareyes. com', 'www.anareyes.com'],
    ['vvww.anareyes.com', 'www.anareyes.com'], ['www anareyes.com', 'www.anareyes.com'], ['anareyes.xyz', 'anareyes.xyz'],
    ['https:/lanareyes.com/Work', 'https://anareyes.com/Work'], ['https;//anareyes.com', 'https://anareyes.com'],
    ['http://Lumen.test.com/A?b=C', 'https://lumen.test.com/A?b=C'], ['www.anareyes.quux', 'www.anareyes.quux'],
  ]) {
    const got = read(line);
    assert.equal(got.website, site, line);
    assert.equal(got.company, '', line);
  }
});

test('ordinary words are left as they are', () => {
  const got = read('Ana Reyes', 'Reyes Company, Inc.', 'Dr. Ana works at St.Louis clinic');
  assert.equal(got.website, '');
  assert.equal(got.name, 'Ana Reyes');
  assert.equal(got.company, 'Reyes Company, Inc.');
});

test('a mended address is checked against the email; a clean one wins over the email', () => {
  assert.equal(read('ana@lumenprint.com', 'www.1umenprint,com').website, 'www.lumenprint.com');
  const got = read('ana@lumenprlnt.com', 'www.lumenprint.com');
  assert.equal(got.email, 'ana@lumenprint.com');
  assert.equal(read('ana@anareyes,com').email, 'ana@anareyes.com');
});

test('social addresses and labelled handles go to the links, not the website', () => {
  const got = read('Ana Reyes', 'instagram.com/anareyes', 'linkedin .com/in/ Ana-Reyes', 'www.anareyes.com');
  assert.equal(got.website, 'www.anareyes.com');
  assert.deepEqual(got.social.map((s) => [s.kind, s.url]), [['Instagram', 'https://instagram.com/anareyes'], ['LinkedIn', 'https://linkedin.com/in/Ana-Reyes']]);
  assert.equal(got.company, '');
  const labelled = read('IG: @ana.reyes | X: anareyes', 'in/ana-reyes', 'TikTok @anar', 'Follow us');
  assert.deepEqual(labelled.social.map((s) => s.url), ['https://www.instagram.com/ana.reyes', 'https://x.com/anareyes', 'https://www.linkedin.com/in/ana-reyes', 'https://www.tiktok.com/@anar']);
  assert.equal(labelled.company, '');
  assert.equal(labelled.website, '');
});

test('a handle with no site is asked about, not guessed; one beside a site name is that site', () => {
  const got = read('@anareyes', 'ana@anareyes.com');
  assert.deepEqual(got.handles, ['anareyes']);
  assert.deepEqual(got.social, []);
  assert.equal(got.company, '');
  assert.deepEqual(read('@anareyes on Instagram').social, [{ kind: 'Instagram', url: 'https://www.instagram.com/anareyes' }]);
  assert.equal(read('Discord Studios').company, 'Discord Studios');
  assert.equal(read('T: +1 555 010 4477').phone, '+1 555 010 4477');
});

test('a handle becomes the right address, and a pasted address is kept', () => {
  assert.equal(socialUrl('Instagram', '@ana.reyes'), 'https://www.instagram.com/ana.reyes');
  assert.equal(socialUrl('Bluesky', 'anareyes'), 'https://bsky.app/profile/anareyes.bsky.social');
  assert.equal(socialUrl('WhatsApp', '+1 (555) 010-4477'), 'https://wa.me/15550104477');
  assert.equal(socialUrl('Discord', 'ana'), '');
  assert.equal(socialUrl('Discord', 'discord.gg/abc'), 'https://discord.gg/abc');
  assert.equal(socialUrl('LinkedIn', 'http://linkedin.com/in/ana'), 'https://linkedin.com/in/ana');
  assert.equal(socialUrl('Other', 'ana'), '');
  assert.equal(socialUrl('X', 'javascript:alert(1)'), '');
  assert.equal(socialUrl('Instagram', 'ana reyes'), '');
  assert.equal(kindOfUrl('https://www.threads.net/@ana'), 'Threads');
  assert.equal(kindOfUrl('https://notx.com/a'), 'Other');
});

test('the QR code on the card wins over what was read', () => {
  const person = read('Ana Reycs', 'www.anareyes.com');
  const vcard = 'BEGIN:VCARD\nVERSION:3.0\nFN:Ana Reyes\nURL:https://instagram.com/anareyes\nEND:VCARD';
  const got = withCode(person, vcard);
  assert.equal(got.person.name, 'Ana Reyes');
  assert.equal(got.person.website, 'www.anareyes.com');
  assert.deepEqual(got.person.social, [{ kind: 'Instagram', url: 'https://instagram.com/anareyes' }]);
  assert.equal(withCode(person, 'https://anareyes.com/Card').person.website, 'https://anareyes.com/Card');
  const other = withCode(person, 'https://short.test.io/x');
  assert.equal(other.person.website, 'www.anareyes.com');
  assert.match(other.notes, /short\.test\.io\/x/);
  assert.equal(withCode(person, 'WIFI:S:net;;').person.website, 'www.anareyes.com');
});

test('links are kept through contact files and found by search', () => {
  const social = [{ kind: 'Threads', url: 'https://www.threads.com/@ana' }, { kind: 'Other', url: 'https://anareyes.com/links' }];
  const file = toVCard({ name: 'Ana Reyes', website: 'https://anareyes.com/', social });
  assert.equal((file.match(/URL;TYPE=social:/g) ?? []).length, 2);
  const back = fromVCard(file).person;
  assert.equal(back.website, 'https://anareyes.com/');
  assert.deepEqual(back.social, social);
  const entry = cleanContact({ person: { name: 'Ana Reyes', social } });
  assert.equal(entry.person.social.length, 2);
  assert.ok(matches(entry, 'threads'));
  assert.ok(matches(fromCard({ person: { name: 'x', social } }, 'file'), 'anareyes.com/links'));
});

test('a reading that says how sure it was also says which line each detail came off', () => {
  const got = readCard([{ text: 'Ana Reyes', height: 40, confidence: 60 }, { text: 'www.anareyes.com', height: 20, confidence: 95 }, { text: 'Designer', height: 20, confidence: 90 }]);
  assert.deepEqual(got.from, { website: 1, name: 0, title: 2 });
  assert.equal(read('Ana Reyes').from, undefined);
});

test('a broken web address is never taken for the name', () => {
  assert.equal(readCard([{ text: 'www.lumen PI', height: 80 }, { text: 'Ana Reyes', height: 40 }]).name, 'Ana Reyes');
  assert.equal(read('J.R. Reyes').name, 'J.R. Reyes');
});
