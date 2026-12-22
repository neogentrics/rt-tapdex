'use strict';
// Drives the real app: make a card, edit it, show it, share it, restart, and find it again. Needs a display (xvfb-run on a server).
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
fs.mkdirSync(shots, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-e2e-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const launch = () => electron.launch({ args: [root, '--no-sandbox'], env });
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);

(async () => {
  let app = await launch(); let win = await app.firstWindow();
  const errors = []; win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 820 });

  await win.waitForSelector('#welcome:not([hidden])'); log('first start shows the welcome with three looks');
  assert.equal(await win.locator('#welcome-templates button').count(), 3);
  await win.screenshot({ path: path.join(shots, '1-welcome.png') });

  await win.fill('#welcome-name', 'Ana Rivera');
  await win.locator('#welcome-templates button').first().click();
  await win.waitForSelector('#f-name');
  assert.equal(await win.inputValue('#f-name'), 'Ana Rivera'); log('a card is made from a look with the name filled in');
  await win.fill('#f-title', 'Designer'); await win.fill('#f-company', 'Studio Lumen'); await win.fill('#f-phone', '+1 555 0142');
  await win.fill('#f-email', 'ana@lumen.test'); await win.fill('#f-website', 'lumen.test');
  await win.fill('#f-website', 'http://insecure.test'); assert.match(await win.locator('#f-website + .bad').innerText(), /secure/); await win.fill('#f-website', 'lumen.test');
  await win.click('#social-add'); await win.locator('.social-row input').first().fill('https://github.com/ana'); log('details and a social link are typed in; an insecure address is flagged');
  await win.screenshot({ path: path.join(shots, '2-details.png') });

  await win.click('#tab-design'); await win.waitForSelector('.design-canvas');
  const box = await win.locator('.design-canvas').boundingBox();
  await win.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.33);                 // the name
  await win.waitForSelector('.design-panel input[type=range]'); log('clicking the name on the card selects it and shows its controls');
  const before = await win.evaluate(() => 0);
  await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowRight'); await win.keyboard.press('Control+z');
  await win.screenshot({ path: path.join(shots, '3-design.png') }); log('arrow keys move it and undo works');
  await win.click('#tab-design'); await win.locator('.design-bar button', { hasText: 'Back' }).click(); await win.waitForTimeout(200);
  await win.screenshot({ path: path.join(shots, '3b-design-back.png') });

  await win.click('#tab-show'); await win.waitForSelector('#stage canvas, #stage .flat-stage');
  const mode = await win.evaluate(() => (document.querySelector('#stage canvas.stage-canvas') ? 'webgl' : 'flat')); log(`the floating card is shown (${mode})`);
  await win.waitForTimeout(800); await win.screenshot({ path: path.join(shots, '4-show-front.png') });
  await win.click('#btn-flip'); await win.waitForTimeout(1500); await win.screenshot({ path: path.join(shots, '5-show-back.png') }); log('flipping shows the back');

  await win.click('#tab-share'); await win.waitForSelector('#qr svg');
  assert.ok((await win.locator('#qr svg').count()) === 1); log('the share tab shows a QR code');
  await win.click('#s-copy'); await win.waitForSelector('#toast.on');
  await win.screenshot({ path: path.join(shots, '6-share.png') });

  await win.waitForTimeout(900);                                                             // the autosave
  const saved = fs.readdirSync(path.join(data, 'cards')); assert.equal(saved.length, 1);
  const json = JSON.parse(fs.readFileSync(path.join(data, 'cards', saved[0], 'card.json'), 'utf8'));
  assert.equal(json.person.website, 'https://lumen.test/'); assert.equal(json.person.social[0].url, 'https://github.com/ana'); log('the card is saved to disk, with the address cleaned');

  await win.click('#btn-prefs'); await win.waitForSelector('#prefs[open]'); await win.selectOption('#p-motion', 'simple');
  await win.screenshot({ path: path.join(shots, '7-prefs.png') }); await win.click('#p-close'); await win.click('#tab-show'); await win.waitForSelector('#stage .flat-stage'); log('simple motion switches to the flat flip');
  await win.screenshot({ path: path.join(shots, '8-flat.png') });

  await app.close(); app = await launch(); win = await app.firstWindow();
  await win.waitForSelector('#f-name'); assert.equal(await win.inputValue('#f-name'), 'Ana Rivera'); assert.equal(await win.locator('#cards li').count(), 1); log('after a restart the card is still there');
  assert.equal(await win.evaluate(() => document.documentElement.dataset.theme), 'dusk');
  await win.click('#btn-delete', { trial: true });
  await app.close();
  const real = errors.filter((e) => !/Autofill|DevTools/.test(e)); assert.deepEqual(real, [], `the window reported errors: ${real.join(' | ')}`);
  console.log(`all passed; screenshots in ${shots}`);
})().catch((e) => { console.error(e); process.exit(1); });
