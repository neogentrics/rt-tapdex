'use strict';
// The system can end the app without any close event (signing out on Linux, "shut down anyway", a crash). Everything typed
// more than a second ago must already be on disk. The app is killed outright here and started again.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-killed-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;
let app, win;
async function start() {
  app = await electron.launch({ args: [root, '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(data, 'profile')}`], env });
  win = await app.firstWindow(); await win.waitForSelector('body[data-state=ready]');
}
async function kill() {
  await win.waitForTimeout(1000);
  const gone = new Promise((r) => app.process().once('exit', r));
  app.process().kill('SIGKILL'); await gone;
}

(async () => {
  await start();
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');
  await win.locator('#f-company').pressSequentially('Studio Lumen', { delay: 30 });
  await kill(); await start();
  assert.equal(await win.inputValue('#f-company'), 'Studio Lumen'); console.log('ok 1 words typed on a card survive the app being killed');

  const saved = await win.evaluate(() => window.tapdex.wallet.save({ source: 'typed', person: { name: 'Sam Okafor' } }));
  assert.ok(saved.ok, saved.error);
  await win.click('#mode-wallet'); await win.locator('.tile').first().click();
  const note = win.locator('.wallet-detail textarea').first();
  await note.pressSequentially('Met at the spring fair', { delay: 30 });
  await kill(); await start();
  await win.click('#mode-wallet'); await win.locator('.tile').first().click();
  assert.equal(await win.locator('.wallet-detail textarea').first().inputValue(), 'Met at the spring fair'); console.log('ok 2 notes typed on a wallet card survive it too');
  await app.close();
})().catch(async (e) => { console.error(e.stack || e.message); try { await app.close(); } catch { /* gone */ } process.exit(1); });
