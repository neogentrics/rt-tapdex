'use strict';
// Opens the shared-card page the way a person without TapDex would: from a link.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { newCard } = require('../../src/shared/card');
const { essentialsLink, fullLink } = require('../../src/shared/link');

const root = path.join(__dirname, '..', '..');
const page = `file://${path.join(root, 'dist', 'site', 'card', 'index.html')}`;
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
const card = newCard('dusk', { name: 'Ana Rivera', title: 'Designer', company: 'Studio Lumen', phone: '+1 555 0142', email: 'ana@lumen.test', website: 'lumen.test', video: 'https://video.lumen.test/hello', social: [{ kind: 'GitHub', url: 'https://github.com/ana' }] });
const env = { ...process.env, TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;

async function open(url) {
  const app = await electron.launch({ args: [path.join(__dirname, 'page-host.cjs'), '--no-sandbox'], env: { ...env, TAPDEX_PAGE_URL: url } });
  const win = await app.firstWindow(); const errors = []; win.on('pageerror', (e) => errors.push(String(e))); return { app, win, errors };
}
(async () => {
  let { app, win, errors } = await open(essentialsLink(card, page));
  await win.waitForSelector('#card:not([hidden])'); assert.equal(await win.innerText('#who'), 'Ana Rivera'); console.log('ok 1 the short link opens the card with the name');
  assert.match(await win.getAttribute('#save', 'download'), /^Ana-Rivera\.vcf$/);
  const vcf = await win.evaluate(async () => (await fetch(document.getElementById('save').href)).text()); assert.match(vcf, /FN:Ana Rivera/); assert.match(vcf, /TEL;TYPE=CELL:\+1 555 0142/); console.log('ok 2 Save contact gives a contact file with the details');
  assert.equal(await win.locator('.links a[href^="tel:"]').count(), 1); assert.equal(await win.locator('.links a[href^="mailto:"]').count(), 1); assert.equal(await win.locator('.links a.item', { hasText: 'Watch my video' }).count(), 1); assert.ok(await win.evaluate(() => document.getElementById('qr').width > 100)); console.log('ok 3 phone, email, video, links and a QR code are there');
  await win.waitForTimeout(800); await win.click('#flip'); await win.waitForTimeout(1500); await win.screenshot({ path: path.join(shots, '9-page-back.png') }); console.log('ok 4 the card flips');
  assert.deepEqual(errors, []); await app.close();

  ({ app, win, errors } = await open(fullLink(card, page))); await win.waitForSelector('#card:not([hidden])'); await win.waitForTimeout(800);
  await win.screenshot({ path: path.join(shots, '9-page-full.png') }); console.log('ok 5 the full-design link opens too'); await app.close();

  ({ app, win } = await open(`${page}#c=AAAA`)); await win.waitForSelector('#msg:not([hidden])'); assert.match(await win.innerText('#msg'), /damaged/); assert.equal(await win.locator('#card').isHidden(), true); console.log('ok 6 a broken link says so in words'); await app.close();
  ({ app, win } = await open(page)); await win.waitForSelector('#msg:not([hidden])'); assert.match(await win.innerText('#msg'), /no card/); console.log('ok 7 no link at all says so'); await app.close();
  const evil = essentialsLink({ ...card, person: { ...card.person, name: '<img src=x onerror=alert(1)>', website: 'javascript:alert(1)' } }, page);
  ({ app, win } = await open(evil)); await win.waitForSelector('#card:not([hidden])'); assert.equal(await win.locator('#who img').count(), 0); assert.equal(await win.locator('.links a[href^="javascript"]').count(), 0); console.log('ok 8 hostile text stays text'); await app.close();
  console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
