'use strict';
// Walks every screen and checks that each control has a name a screen reader can say, that the help screens open,
// and that the text size setting works and is kept.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-a11y-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;

const unnamed = (win) => win.evaluate(() => {
  const seen = (n) => !!(n.offsetWidth || n.offsetHeight) && getComputedStyle(n).visibility !== 'hidden';
  const named = (n) => (n.getAttribute('aria-label') || n.getAttribute('aria-labelledby') || n.getAttribute('title') || (n.labels && [...n.labels].map((l) => l.textContent).join('')) || (['BUTTON', 'A', 'SUMMARY'].includes(n.tagName) || n.getAttribute('role') ? n.textContent || n.querySelector('img[alt]')?.alt : '') || '').trim();
  const top = document.querySelector('dialog[open]') ?? document;
  return [...top.querySelectorAll('button, a[href], input, select, textarea, canvas, [tabindex]:not([tabindex="-1"]), [role=button], [role=tab]')]
    .filter((n) => seen(n) && n.type !== 'hidden' && !n.closest('[aria-hidden=true]') && !(n.tagName === 'CANVAS' && n.closest('[aria-label]')) && !named(n))
    .map((n) => n.outerHTML.slice(0, 120));
});

async function start() {
  const app = await electron.launch({ args: [root, '--no-sandbox', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  return { app, win };
}

(async () => {
  let { app, win } = await start();
  const problems = [];
  const look = async (where) => { for (const n of await unnamed(win)) problems.push(`${where}: ${n}`); };
  await look('welcome');
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name', { state: 'visible' }); await win.waitForTimeout(700); await look('details');
  await win.click('#tab-design'); await win.waitForTimeout(500); await look('design');
  await win.click('#tab-show'); await win.waitForTimeout(800); await look('show');
  await win.click('#tab-share'); await win.waitForTimeout(800); await look('share');
  await win.click('#mode-wallet'); await win.waitForTimeout(500); await look('wallet');
  await win.click('#mode-mine'); await win.click('#btn-prefs'); await win.waitForTimeout(300); await look('preferences');
  log('walked every screen');
  assert.deepEqual(problems, []); log('every control has a name');

  for (const [button, expected] of [['How to use', 'How to use RT TapDex'], ['Keyboard shortcuts', 'Keyboard shortcuts'], ['Privacy', 'no server'], ['Licences', 'tesseract.js']]) {
    await win.click(`#help-links >> text=${button}`); await win.waitForSelector(`dialog.help[open] >> text=${expected}`); await look(button);
    if (button === 'Privacy') await win.screenshot({ path: path.join(shots, 'h1-privacy.png') });
    await win.keyboard.press('Escape');
  }
  log('help, shortcuts, privacy and licences open and close with the keyboard');
  assert.deepEqual(problems, []);

  await win.click('#p-close');
  await app.evaluate(({ shell }) => { shell.openExternal = async () => {}; });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('update:status', { state: 'available', version: '9.9.9' }));
  await win.waitForSelector('text=Version 9.9.9 is available.'); await look('update card');
  await win.screenshot({ path: path.join(shots, 'h3-update.png') });
  await win.click('text=Open the download page >> visible=true').catch(() => {}); await win.click('button:has-text("Later")'); await win.waitForSelector('text=Version 9.9.9 is available.', { state: 'hidden' });
  assert.deepEqual(problems, []); log('the update card shows, and Later puts it away');
  await win.click('#btn-prefs');

  const zoom = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
  await win.selectOption('#p-size', '130'); await win.waitForTimeout(400); assert.equal(Math.round((await zoom()) * 100), 130);
  await win.screenshot({ path: path.join(shots, 'h2-large.png') }); await app.close();
  ({ app, win } = await start()); assert.equal(Math.round((await zoom()) * 100), 130); log('the text size changes and is kept after a restart');
  await app.close();
  assert.deepEqual(errors, []); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
