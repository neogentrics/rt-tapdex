'use strict';
// Every setting is changed, seen to take effect, and found still in effect after the app is restarted.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const { themes } = require('../../src/theme/themes.json');
const { looks } = require('../../src/theme/looks.json');
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-settings-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const settings = () => JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'));
let app, win;

async function start() {
  app = await electron.launch({ args: [root, '--no-sandbox', `--user-data-dir=${path.join(data, 'profile')}`], env: { ...env, TAPDEX_SOFTWARE_GL: '1' } });
  win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.waitForSelector('body[data-state=ready]');
}
const restart = async () => { await app.close(); await start(); };
const root_ = () => win.evaluate(() => ({ ...document.documentElement.dataset }));
const paint = () => win.evaluate(() => { const s = getComputedStyle(document.body); const b = getComputedStyle(document.querySelector('#btn-new')); return `${s.backgroundColor} ${s.backgroundImage} ${s.color} ${b.backgroundColor} ${b.backgroundImage} ${b.boxShadow}`; });
const width = () => win.evaluate(() => window.innerWidth);
const prefs = () => win.click('#btn-prefs');
const done = async () => { await win.click('#p-close'); await win.waitForTimeout(500); };   // saving takes a moment
const stageKind = async () => { await win.click('#tab-show'); await win.waitForSelector('#stage canvas, #stage .flat-stage'); return win.evaluate(() => (document.querySelector('#stage .flat-stage') ? 'flat' : '3D')); };
const shareWords = async () => { await win.click('#tab-share'); await win.waitForSelector('#qr svg'); return win.evaluate(() => ({ copy: document.querySelector('#s-copy').textContent, full: !document.querySelector('#s-copy-full').hidden })); };

(async () => {
  await start();
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');

  // text size: the page gets fewer CSS pixels as everything grows
  const normal = await width();
  await prefs(); await win.selectOption('#p-size', '150'); await win.waitForTimeout(600);
  const big = await width(); assert.ok(big < normal * 0.72, `largest text takes effect at once (${normal} -> ${big})`); await done();
  await restart(); assert.ok((await width()) < normal * 0.72, 'and is still on after a restart');
  await prefs(); assert.equal(await win.inputValue('#p-size'), '150'); await win.selectOption('#p-size', '100'); await win.waitForTimeout(600); await done();
  assert.ok(Math.abs((await width()) - normal) <= 2); log('text size changes at once, stays after a restart, and goes back');

  // a tick box sits beside its words, on the same line, box first
  await prefs();
  const [box, words] = [await win.locator('#p-lookup').boundingBox(), await win.locator('#p-lookup + span, label:has(#p-lookup) span').first().boundingBox()];
  assert.ok(box.x + box.width <= words.x && Math.abs((box.y + box.height / 2) - (words.y + words.height / 2)) < 8, `tick box ${JSON.stringify(box)} beside ${JSON.stringify(words)}`);
  await done(); log('the tick box sits beside its words');

  // motion
  assert.equal(await stageKind(), '3D');
  await prefs(); await win.selectOption('#p-motion', 'simple'); await done(); assert.equal(await stageKind(), 'flat');
  await restart(); assert.equal(await stageKind(), 'flat');
  await prefs(); assert.equal(await win.inputValue('#p-motion'), 'simple'); await win.selectOption('#p-motion', 'full'); await done(); assert.equal(await stageKind(), '3D');
  log('simple motion shows the flat card, stays after a restart, and full 3D comes back');

  // leaving Preferences with a changed choice asks first, the same as for typed words
  await prefs(); await win.selectOption('#p-motion', 'simple'); await win.keyboard.press('Escape'); await win.waitForTimeout(400);
  const asked = await win.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join(' '));
  assert.ok(/throw/i.test(asked), `Esc after changing the motion choice asks before throwing it away; open: ${asked.slice(0, 160)}`);
  await win.getByRole('button', { name: /throw/i }).click(); await win.waitForTimeout(300);
  assert.equal(await stageKind(), '3D'); log('Esc with a changed choice asks, and throwing away leaves things as they were');

  // card page address
  let s = await shareWords(); assert.deepEqual(s, { copy: 'Copy card link', full: true });
  const copied = async () => { await win.click('#s-copy'); await win.waitForTimeout(400); return app.evaluate(({ clipboard }) => clipboard.readText()); };
  assert.ok((await copied()).startsWith('https://recontowers.com/tapdex/card/#c='), 'with nothing set, links go to the Recon Towers page');
  await prefs(); await win.fill('#p-page', 'http://insecure.example'); await done();
  assert.ok(await win.evaluate(() => document.querySelector('#prefs').open), 'an address without https is refused and Preferences stays');
  await win.fill('#p-page', 'https://cards.example/me/'); await done();
  s = await shareWords(); assert.deepEqual(s, { copy: 'Copy card link', full: true });
  const link = await copied(); assert.ok(link.startsWith('https://cards.example/me/#'), link.slice(0, 60));
  await restart(); s = await shareWords(); assert.equal(s.copy, 'Copy card link');
  await prefs(); await win.fill('#p-page', ''); await done(); await shareWords(); assert.ok((await copied()).startsWith('https://recontowers.com/tapdex/card/#c='));
  log('your own card page address is used in links, stays after a restart, and can be cleared');

  // every theme and every look
  await win.click('#tab-details');
  const seen = new Map();
  await win.click('#btn-theme');
  for (const theme of themes) {
    await win.locator(`#picker .rt-colour[data-value="${theme.id}"]`).click(); await win.waitForTimeout(200);
    assert.equal((await root_()).theme, theme.id); const p = await paint(); assert.ok(!seen.has(p), `${theme.label} looks the same as ${seen.get(p)}`); seen.set(p, theme.label);
  }
  log(`all ${themes.length} themes change the window`);
  const byLook = new Map();
  for (const look of looks) {
    await win.locator(`#picker .rt-look[data-value="${look.id}"]`).click(); await win.waitForTimeout(200);
    const d = await root_(); byLook.set(look.label, `${await paint()} ${d.surface ?? ''}`);
  }
  const same = [...byLook].filter(([n, v]) => [...byLook].some(([m, w]) => m !== n && v === w)).map(([n]) => n);
  console.log(`   looks that paint the main window and its main button alike: ${same.join(', ') || 'none'}`);
  const last = await root_(); await win.click('#t-close'); await restart();
  assert.deepEqual(await root_(), last); log('the chosen theme and look are still on after a restart');

  await app.close();
  assert.deepEqual(errors, []); log('no errors in the window');
})().catch(async (e) => { console.error(e.stack || e.message); try { await app.close(); } catch { /* gone */ } process.exit(1); });
