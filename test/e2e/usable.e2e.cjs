'use strict';
// What a person does with the app on a computer, from start to finish: share a card every way, design on it, collect other people's
// cards from a QR code, a pasted contact and a file opened with the app, call and email from them, and use Preferences.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { toVCard } = require('../../src/shared/vcard');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-usable-'));
const out = (name) => path.join(data, name);
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;

async function start(extra = []) {
  const app = await electron.launch({ args: [root, ...extra, '--no-sandbox', '--disable-gpu', `--user-data-dir=${out('profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  // Nothing leaves this computer in a test: opening links and saving are caught.
  await app.evaluate(({ shell }) => { global.opened = []; shell.openExternal = async (u) => { global.opened.push(u); }; });
  return { app, win };
}

(async () => {
  let { app, win } = await start();
  const opened = () => app.evaluate(() => global.opened);
  const clip = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const saveAs = (file) => app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
  const toastSays = async (re) => { await win.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast').textContent), re.source, { timeout: 10000 }); };
  const chooseWith = async (click, file) => { const chooser = win.waitForEvent('filechooser'); await win.click(click); await (await chooser).setFiles(file); };

  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name', { state: 'visible' });
  await win.fill('#f-phone', '+1 555 0100'); await win.fill('#f-email', 'ana@example.com'); await win.click('#social-add'); await win.fill('#social input', 'https://linkedin.com/in/ana'); await win.waitForTimeout(900);
  await win.click('#btn-copy-card'); await toastSays(/This is a copy/); assert.equal(await win.locator('#cards li').count(), 2); assert.equal(await win.inputValue('#social input'), 'https://linkedin.com/in/ana');
  log('details, a social link, and a copy of the card');

  // Share every way
  await win.click('#tab-share'); await win.waitForSelector('#qr svg');
  const myQr = out('my-qr.png'); await win.locator('#qr svg').screenshot({ path: myQr });
  await win.click('#s-copy'); await toastSays(/Card link copied/); assert.ok((await clip()).startsWith('https://recontowers.com/tapdex/card/#c='), await clip());
  await win.click('#s-email'); await win.waitForTimeout(300); assert.match((await opened()).at(-1), /^mailto:\?subject=.*tapdex%2Fcard%2F%23d%3D/);
  await saveAs(out('ana.vcf')); await win.click('#s-vcard'); await toastSays(/Contact file saved/); assert.match(fs.readFileSync(out('ana.vcf'), 'utf8'), /FN:Ana Rivera/);
  await saveAs(out('ana.rtcard')); await win.click('#s-export'); await toastSays(/Card file saved/); assert.ok(fs.statSync(out('ana.rtcard')).size > 100);
  log('copy, email, contact file and card file all give the card away');

  // Design: every kind of item, both sides, undo and redo
  await win.click('#tab-design'); await win.waitForSelector('.design-canvas');
  const design = () => win.evaluate(() => window.tapdex.cards.list().then((r) => window.tapdex.cards.get(r.value.find((c) => !c.main).id)).then((r) => r.value.design));
  const before = (await design()).front.items.length;
  for (const b of ['+ Text', '+ Shape', '+ Line', '+ QR code']) { await win.click(`.design-bar >> text=${b}`); await win.waitForTimeout(150); }
  await win.waitForTimeout(900);
  const items = (await design()).front.items; const fresh = items.find((i) => i.text === 'Your text');
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  assert.deepEqual(items.filter((i) => i !== fresh && i.type === 'text' && over(i, fresh)).map((i) => i.bind || i.text), [], 'new text lands where there is room');
  await chooseWith('.design-bar >> text=+ Picture', myQr); await win.waitForTimeout(1200);
  assert.equal((await design()).front.items.length, before + 5);
  await win.click('.design-bar >> text=Undo'); await win.waitForTimeout(900); assert.equal((await design()).front.items.length, before + 4);
  await win.click('.design-bar >> text=Redo'); await win.waitForTimeout(900); assert.equal((await design()).front.items.length, before + 5);
  await win.click('.design-panel >> text=Delete'); await win.click('.design-bar >> text=Back'); await win.click('.design-bar >> text=+ Text'); await win.waitForTimeout(900);
  assert.equal((await design()).front.items.length, before + 4); assert.ok((await design()).back.items.length >= 1);
  await win.screenshot({ path: path.join(shots, 'u1-design.png') });
  log('text, shape, line, QR code and picture are added, undone, redone, deleted, and the back face takes items');

  // The wallet: a QR code, a pasted contact, a typed one
  await win.click('#mode-wallet'); await win.waitForSelector('.wallet-home');
  await win.click('text=Scan a QR code…'); await chooseWith('dialog.scan button:has-text("Choose a picture")', myQr); await toastSays(/Added to your wallet/);
  assert.equal(await win.inputValue('#w-name'), 'Ana Rivera'); assert.equal(await win.inputValue('#w-email'), 'ana@example.com');
  assert.deepEqual(await win.locator('.reach button').allInnerTexts(), ['Call', 'Email']);
  await win.click('.reach >> text=Call'); await win.click('.reach >> text=Email'); await win.waitForTimeout(400);
  assert.deepEqual((await opened()).slice(-2), ['tel:+15550100', 'mailto:ana@example.com']);
  await win.fill('#w-website', 'example.org'); await win.waitForSelector('.reach >> text=Website');
  log('a QR code is scanned into the wallet, and its card can be called, emailed and visited');
  await win.click('text=Back to the wallet'); await win.waitForSelector('.wallet-home:visible');
  await win.click('text=Add from a link or file…'); await win.fill('dialog.scan input', 'MECARD:N:Doe,John;TEL:5550111;;'); await win.click('text=Add from the link'); await win.waitForSelector('#w-name');
  assert.equal(await win.inputValue('#w-name'), 'John Doe'); await win.click('text=Back to the wallet');
  fs.writeFileSync(out('mo.vcf'), toVCard({ name: 'Mo Filed', company: 'Files and Co', phone: '555 0122' }));
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, out('mo.vcf'));
  await win.click('text=Add from a link or file…'); await win.click('text=Open a card or contact file…'); await win.waitForSelector('#w-name'); assert.equal(await win.inputValue('#w-name'), 'Mo Filed');
  await win.click('text=Back to the wallet'); await win.fill('input[type=search]', 'files and'); assert.equal(await win.locator('.tile').count(), 1); await win.fill('input[type=search]', '');
  await win.screenshot({ path: path.join(shots, 'u2-wallet.png') });
  log('a pasted contact and a contact file go into the wallet, and search finds them');

  // Preferences: text size, motion, about
  await win.click('#mode-mine'); await win.click('#btn-prefs'); await win.waitForSelector('#prefs[open]');
  assert.match(await win.innerText('#about-version'), /version 0\./);
  await win.click('#btn-check'); await win.waitForFunction(() => /Could not check|No newer|available/.test(document.querySelector('#about-update').textContent));
  await win.selectOption('#p-size', '150'); await win.waitForTimeout(600); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor()), 1.5);
  await win.screenshot({ path: path.join(shots, 'u3-prefs-large.png') });
  await win.selectOption('#p-size', '100'); await win.selectOption('#p-motion', 'simple'); await win.click('#p-close');
  await win.click('#tab-show'); await win.waitForSelector('#stage .flat-card, #stage .flat-stage'); await win.click('#btn-flip');
  log('text size, simple motion and About work');

  // A card file opened with TapDex (double-clicked in the file manager)
  await app.close();
  ({ app, win } = await start([out('ana.rtcard')]));
  await win.waitForSelector('dialog.tap[open]'); assert.match(await win.innerText('dialog.tap[open]'), /Ana Rivera/);
  const count = () => win.evaluate(() => window.tapdex.wallet.list().then((r) => r.value.length));
  const had = await count(); await win.click('dialog.tap[open] >> text=Add to wallet'); await toastSays(/Added to your wallet/); assert.equal(await count(), had + 1);
  log('a card file opened with the app is offered and kept when asked');
  await app.close();

  assert.deepEqual(errors, []);
  console.log(`all passed; screenshots in ${shots}`);
})().catch((e) => { console.error(e); process.exit(1); });
