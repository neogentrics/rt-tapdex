'use strict';
// Nearby sync in two real app windows that find each other on this network. It is switched off, so this is run by hand:
//   TAPDEX_NEARBY_SYNC=1 npm run build:renderer && xvfb-run -a node test/e2e/nearby.e2e.cjs
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];

async function open(on) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-nearby-'));
  const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_NEARBY_SYNC: on ? '1' : '' }; delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [root, '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1200, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  return { app, win, data };
}
const card = async (win, name) => { await win.fill('#welcome-name', name); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name'); };
const names = (win) => win.evaluate(async () => (await window.tapdex.cards.list()).value.map((c) => c.name).sort());

(async () => {
  const off = await open(false);
  assert.equal(await off.win.evaluate(() => typeof window.tapdex.nearby), 'undefined'); await off.win.click('#btn-prefs');
  assert.equal(await off.win.locator('#nearby').count(), 0); await off.app.close(); log('without the switch there is nothing to see or call');

  const a = await open(true); const b = await open(true);
  await card(a.win, 'Maria Gonzalez'); await card(b.win, 'Sam Okafor');
  for (const d of [a, b]) { await d.win.click('#btn-prefs'); await d.win.getByRole('button', { name: 'Add a device' }).click(); }
  await b.win.getByRole('button', { name: 'Pair', exact: true }).first().click({ timeout: 30000 }); log('the two windows find each other');
  const code = async (d) => (await d.win.locator('.rs-code').textContent({ timeout: 20000 })).trim();
  const [one, two] = [await code(a), await code(b)]; assert.equal(one, two);
  await a.win.screenshot({ path: path.join(shots, 'nearby-code.png') });
  for (const d of [a, b]) await d.win.getByRole('button', { name: 'They match' }).click();
  await b.win.getByRole('button', { name: 'Sync now' }).first().click({ timeout: 30000 }); log(`paired with the same code (${one.length} characters)`);
  await b.win.waitForSelector('.rs-list li strong >> text=My card', { timeout: 20000 });
  await b.win.screenshot({ path: path.join(shots, 'nearby-plan.png') });
  await b.win.getByRole('button', { name: 'Sync', exact: true }).click();
  await b.win.waitForSelector('.rs-status >> text=Synced with', { timeout: 20000 });
  for (const d of [a, b]) {
    for (let i = 0; i < 40 && (await names(d.win)).length < 2; i++) await d.win.waitForTimeout(250);
    assert.deepEqual(await names(d.win), ['Maria Gonzalez', 'Sam Okafor']);
  }
  log('both windows now hold both cards');
  await a.app.close(); await b.app.close();
  assert.deepEqual(errors, []); log('no errors in either window');
  console.log(shots);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
