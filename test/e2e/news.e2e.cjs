'use strict';
// The "What's new" window: never on a first run, once after an update, and again whenever asked for.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const { version } = require('../../package.json');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-news-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const settingsFile = path.join(data, 'settings.json');
const settings = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
const open = 'dialog[open].rt-whats-new, dialog[open] .rt-whats-new, dialog.rt-whats-new[open]';

async function start() {
  const app = await electron.launch({ args: [root, '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  await win.waitForTimeout(800);
  return { app, win };
}
const dialogText = (win) => win.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join('\n'));

const released = [...fs.readFileSync(path.join(__dirname, '..', '..', 'CHANGELOG.md'), 'utf8').matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);

(async () => {
  let { app, win } = await start();
  assert.equal(await dialogText(win), '', 'a first run shows no window');
  assert.equal(settings().seenVersion, version); log('a first run shows nothing and remembers the version');
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');
  await app.close();

  fs.writeFileSync(settingsFile, JSON.stringify({ ...settings(), seenVersion: released[2] }));
  ({ app, win } = await start());
  let text = await dialogText(win);
  assert.ok(text.includes(`What’s new in ${version}`), `after an update the window shows; got: ${text.slice(0, 200)}`);
  assert.ok(text.includes(`Version ${released[1]}`) && !text.includes(`Version ${released[2]}`), `it lists only what is newer than the version last seen; got: ${text.slice(0, 400)}`);
  await win.screenshot({ path: path.join(shots, 'news-1.png') });
  await win.keyboard.press('Escape'); await win.waitForTimeout(300);
  assert.equal(await dialogText(win), '', 'Escape closes it');
  assert.equal(settings().seenVersion, version); log('after an update it shows once, lists only the newer notes, and Escape closes it');
  await app.close();

  ({ app, win } = await start());
  assert.equal(await dialogText(win), ''); log('the next start shows nothing');
  await win.click('#btn-prefs'); await win.click('#btn-whats-new'); await win.waitForTimeout(400);
  text = await dialogText(win);
  assert.ok(text.includes(`What’s new in ${version}`), 'Preferences reopens it'); await win.screenshot({ path: path.join(shots, 'news-2.png') });
  assert.equal(settings().seenVersion, version); log('Preferences reopens it over Preferences');
  await app.close();

  assert.deepEqual(errors, []); log('no errors in the window');
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
