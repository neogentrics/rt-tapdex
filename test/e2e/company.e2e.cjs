'use strict';
// Company lookup: off until turned on, asks before sending, and shows what came back. Wikidata is stood in for.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-company-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;

(async () => {
  const app = await electron.launch({ args: [root, '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  await app.evaluate(({ net }) => {
    global.asked = [];
    net.fetch = async (url) => {
      global.asked.push(String(url));
      const body = String(url).includes('wbsearchentities') ? { search: [{ id: 'Q1', label: 'Lumen Print Studio', description: 'made-up print studio' }] }
        : { entities: { Q1: { claims: { P856: [{ rank: 'normal', mainsnak: { datavalue: { value: 'https://lumenprint.example/' } } }] } } } };
      return { ok: true, status: 200, json: async () => body };
    };
  });
  const asked = () => app.evaluate(() => global.asked);
  const dialogText = () => win.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join('\n'));
  const openWallet = async () => { await win.getByRole('button', { name: 'Wallet', exact: true }).first().click(); };
  const lookButton = () => win.getByRole('button', { name: 'Look up this company…' });

  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');
  await openWallet(); await win.getByRole('button', { name: 'Type one in' }).click(); await win.waitForSelector('#w-name');
  await win.fill('#w-name', 'Maria Gonzalez'); await win.fill('#w-company', 'Lumen Print Studio'); await win.fill('#w-email', 'maria@lumenprint.com');
  assert.equal(await lookButton().count(), 0);
  const refused = await win.evaluate(() => window.tapdex.company.lookUp('Lumen Print Studio'));
  assert.equal(refused.ok, false); assert.match(refused.error, /off/); assert.deepEqual(await asked(), []); log('off at the start: no button, and nothing can be sent');

  await win.click('#btn-prefs'); assert.equal(await win.isChecked('#p-lookup'), false); await win.check('#p-lookup'); await win.click('#p-close');
  await lookButton().waitFor(); log('turned on in Preferences, the button appears on the open card');

  await lookButton().click();
  assert.match(await dialogText(), /only the company name, “Lumen Print Studio”/);
  await win.getByRole('button', { name: 'Cancel', exact: true }).click(); await win.waitForTimeout(200);
  assert.deepEqual(await asked(), []); log('it says what it will send, and Cancel sends nothing');

  await lookButton().click(); await win.getByRole('button', { name: 'Send the name' }).click(); await win.waitForSelector('.company-list li');
  const text = await dialogText();
  assert.match(text, /made-up print studio/); assert.match(text, /From Wikidata/); await win.screenshot({ path: path.join(shots, 'company-1.png') });
  const sent = await asked();
  assert.equal(sent.length, 2); assert.ok(sent.every((u) => !/Maria|maria|lumenprint\.com/.test(u)), 'nothing else from the card is sent'); log('the result shows with its credit, and only the name was sent');
  await win.keyboard.press('Escape'); await win.waitForTimeout(300); assert.equal(await dialogText(), ''); log('Escape closes it');

  await app.close();
  assert.deepEqual(errors, []); log('no errors in the window');
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
