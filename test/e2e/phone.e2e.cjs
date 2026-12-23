'use strict';
// The phone build's screens at a phone's size, using Capacitor's browser stand-ins for storage. Not a phone: it checks the layout and
// that cards are kept, not the Android share sheet or file picker.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
// Served the way the phone serves it (from localhost), so the text reader's worker and files load as they will there.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const site = path.join(root, 'dist', 'mobile');
const server = http.createServer((req, res) => {
  const file = path.join(site, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\]|\.\.)+/, '') || 'index.html');
  fs.readFile(file, (err, body) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(body); });
});
const env = { ...process.env, TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-phone-'));

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); env.TAPDEX_PAGE_URL = `http://localhost:${server.address().port}/index.html`;
  const app = await electron.launch({ args: [path.join(__dirname, 'page-host.cjs'), '--no-sandbox', `--user-data-dir=${profile}`], env });
  const win = await app.firstWindow(); const errors = []; win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => {
    // With nothing released yet, asking GitHub for the newest version answers "not found"; that is expected.
    if (m.type() === 'error' && !/favicon|Autofill/.test(m.text()) && !m.location().url.startsWith('https://api.github.com/')) errors.push(m.text() + ' ' + m.location().url);
  });
  await win.setViewportSize({ width: 390, height: 780 });
  const noSideways = async (where) => assert.ok(await win.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('main').scrollWidth <= document.getElementById('main').clientWidth + 1), `${where} scrolls sideways`);

  await win.waitForSelector('#welcome:not([hidden])'); await noSideways('welcome'); await win.screenshot({ path: path.join(shots, 'p1-welcome.png') }); console.log('ok 1 welcome fits a phone');
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click();
  await win.waitForSelector('#f-name'); await win.fill('#f-phone', '+1 555 0142'); await noSideways('details'); console.log('ok 2 a card is made');
  await win.click('#tab-design'); await win.waitForSelector('.design-canvas'); await noSideways('design'); await win.screenshot({ path: path.join(shots, 'p2-design.png') }); console.log('ok 3 designer fits');
  await win.click('#tab-show'); await win.waitForSelector('#stage canvas'); await win.waitForTimeout(900); await noSideways('show'); await win.screenshot({ path: path.join(shots, 'p3-show.png') }); console.log('ok 4 floating card fits');
  await win.click('#tab-share'); await win.waitForSelector('#qr svg'); await noSideways('share'); await win.screenshot({ path: path.join(shots, 'p4-share.png') });
  assert.equal(await win.innerText('#s-email'), 'Share with an app…'); console.log('ok 5 share tab has the phone wording');
  await win.waitForTimeout(900); await win.reload();
  await win.waitForSelector('#f-name'); assert.equal(await win.inputValue('#f-name'), 'Ana Rivera'); assert.equal(await win.inputValue('#f-phone'), '+1 555 0142'); console.log('ok 6 the card is still there after a restart');
  // Tap to share: no NFC in a browser, so the button is hidden; then the phone's part is played to check the screens.
  assert.equal(await win.locator('#s-tap').isVisible(), false);
  await win.evaluate(() => {
    const ok = (value) => Promise.resolve({ ok: true, value });
    window.__nfc = { able: true, on: false, delivered: false, sent: '' };
    Object.assign(window.tapdex.tap, { status: () => ok({ ...window.__nfc }), start: (u) => { window.__nfc.sent = u; return ok({}); }, stop: () => ok(null), openSettings: () => ok(null) });
    document.getElementById('s-tap').hidden = false;
  });
  await win.click('#tab-share'); await win.click('#s-tap'); await win.waitForSelector('dialog.tap >> text=NFC is off'); await noSideways('nfc off');
  await win.evaluate(() => { window.__nfc.on = true; }); await win.click('dialog.tap >> text=Try again'); await win.waitForSelector('dialog.tap >> text=Waiting for a tap');
  assert.match(await win.evaluate(() => window.__nfc.sent), /^https:\/\/recontowers\.com\/tapdex\/card\/#c=/); await win.screenshot({ path: path.join(shots, 'p8-tap.png') });
  await win.evaluate(() => { window.__nfc.delivered = true; }); await win.waitForSelector('dialog.tap >> text=Card read'); await win.click('dialog.tap >> text=Done'); console.log('ok tap screens: NFC off is explained, then waiting, then read');

  await win.click('#mode-wallet'); await win.waitForSelector('.wallet-home'); await noSideways('wallet');
  const photo = await win.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#453a2e'; g.fillRect(0, 0, 1200, 900);
    g.fillStyle = '#f5f2ea'; g.fillRect(100, 180, 1000, 570); g.fillStyle = '#222'; g.font = 'bold 66px sans-serif'; g.fillText('Maria Gonzalez', 160, 310);
    g.font = '40px sans-serif'; g.fillText('Lumen Print Studio', 160, 390); g.fillText('+1 555 010 4477', 160, 560); g.fillText('maria@lumenprint.com', 160, 630);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  });
  const file = path.join(profile, 'card.jpg'); fs.writeFileSync(file, Buffer.from(photo, 'base64'));
  const chooser = win.waitForEvent('filechooser'); await win.click('text=Add from a picture…'); await (await chooser).setFiles(file);
  await win.waitForSelector('dialog.scan .corner-canvas'); await win.screenshot({ path: path.join(shots, 'p5-corners.png') });
  await win.click('dialog.scan >> text=Use this'); await win.click('dialog.scan >> text=No, keep it as it is');
  await win.waitForSelector('#w-name', { timeout: 120000 });
  assert.equal(await win.inputValue('#w-name'), 'Maria Gonzalez'); assert.equal(await win.inputValue('#w-email'), 'maria@lumenprint.com'); await noSideways('wallet card'); await win.screenshot({ path: path.join(shots, 'p6-wallet-card.png') }); console.log('ok 7 the phone reads a photographed card by itself');
  await win.click('text=Back to the wallet'); await win.waitForSelector('.tile'); await noSideways('wallet list'); await win.screenshot({ path: path.join(shots, 'p7-wallet.png') });
  await win.reload(); await win.waitForSelector('body[data-state=ready]'); await win.click('#mode-wallet'); await win.waitForSelector('.tile'); console.log('ok 8 the wallet card is still there after a restart');
  await app.close(); server.close(); assert.deepEqual(errors, []); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
