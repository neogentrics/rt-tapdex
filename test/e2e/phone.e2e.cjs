'use strict';
// The phone build's screens at a phone's size, using Capacitor's browser stand-ins for storage. Not a phone: it checks the layout and
// that cards are kept, not the Android share sheet or file picker.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
const env = { ...process.env, TAPDEX_SOFTWARE_GL: '1', TAPDEX_PAGE_URL: `file://${path.join(root, 'dist', 'mobile', 'index.html')}` }; delete env.ELECTRON_RUN_AS_NODE;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-phone-'));

(async () => {
  const app = await electron.launch({ args: [path.join(__dirname, 'page-host.cjs'), '--no-sandbox', `--user-data-dir=${profile}`], env });
  const win = await app.firstWindow(); const errors = []; win.on('pageerror', (e) => errors.push(String(e)));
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
  await app.close(); assert.deepEqual(errors, []); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
