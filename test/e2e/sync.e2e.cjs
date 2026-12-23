'use strict';
// Two copies of the real app sharing one sync file, the way a desktop and a laptop would through a Drive folder.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
const cloud = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-cloud-')), 'TapDex.tapdexsync');
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];

async function device() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-dev-'));
  const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [root, '--no-sandbox', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  // The system's file windows can't be clicked from a test, so they answer with the shared file.
  await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, cloud);
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  return { app, win, data };
}
const make = async (win, name) => { await win.fill('#welcome-name', name); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name', { state: 'visible' }); await win.waitForTimeout(900); };
const setUp = async (win, button, passphrase) => {
  await win.click('#btn-prefs'); await win.click('text=Set up sync…'); const fields = win.locator('dialog.sync input'); await fields.nth(0).fill(passphrase); await fields.nth(1).fill(passphrase);
  await win.click(`dialog.sync >> text=${button}`);
};
const names = (win) => win.locator('.card-item .name').allInnerTexts().then((n) => n.sort());

(async () => {
  const a = await device(), b = await device();
  await make(a.win, 'Ana Rivera');
  await setUp(a.win, 'This is my first device', 'correct horse battery');
  await a.win.waitForSelector('#sync-box >> text=Last synced', { timeout: 30000 }); assert.ok(fs.statSync(cloud).size > 100); log('the first device makes a locked file');
  assert.ok(!fs.readFileSync(cloud).includes('Ana Rivera'));
  await a.win.screenshot({ path: path.join(shots, 's1-prefs.png') }); await a.win.click('#p-close');

  await setUp(b.win, 'Use the file from my other device', 'wrong passphrase!');
  await b.win.waitForSelector('#toast.on >> text=passphrase'); log('a wrong passphrase is refused');
  await b.win.click('#p-close');
  await setUp(b.win, 'Use the file from my other device', 'correct horse battery');
  await b.win.waitForSelector('#sync-box >> text=Last synced', { timeout: 30000 }); await b.win.click('#p-close');
  await b.win.waitForSelector('.card-item >> text=Ana Rivera'); log('the second device gets the card');

  await b.win.locator('.card-item').first().click(); await b.win.waitForSelector('#f-name', { state: 'visible' }); await b.win.fill('#f-phone', '+351 210 000 000'); await b.win.waitForTimeout(900);
  const syncNow = async (win) => { await win.click('#btn-prefs'); await win.click('#sync-box >> text=Sync now'); await win.waitForSelector('#toast.on >> text=Synced'); await win.click('#p-close'); await win.waitForTimeout(400); };
  await syncNow(b.win); await syncNow(a.win);
  assert.equal(await a.win.inputValue('#f-phone'), '+351 210 000 000'); log('an edit on one shows on the other, on the open card');
  await a.win.click('#btn-new'); await make(a.win, 'Second Card'); await syncNow(a.win); await syncNow(b.win);
  assert.deepEqual(await names(b.win), ['Ana Rivera', 'Second Card']); log('a new card travels');

  await a.win.click('#btn-prefs'); a.win.once('dialog', (d) => d.accept()); await a.win.click('#sync-box >> text=Turn off'); await a.win.waitForSelector('#sync-box >> text=Off.'); await a.win.click('#p-close');
  assert.equal((await names(a.win)).length, 2); log('turning it off keeps the cards');
  await a.app.close(); await b.app.close(); assert.deepEqual(errors, []); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
