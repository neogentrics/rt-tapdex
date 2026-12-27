'use strict';
// The wallet in the real app: add a photographed card, fix it, group it, find it, and find it again after a restart.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-wallet-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const launch = () => electron.launch({ args: [root, '--no-sandbox'], env });
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);

/** A card lying at a slant on a table, drawn in the window and saved as a picture. */
const makePhoto = (win) => win.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d');
  g.fillStyle = '#5a4634'; g.fillRect(0, 0, 1600, 1200);
  g.translate(250, 300); g.transform(1, 0.05, -0.03, 1, 0, 0);
  g.fillStyle = '#f5f2ea'; g.fillRect(0, 0, 1100, 630);
  g.fillStyle = '#222'; g.font = 'bold 72px sans-serif'; g.fillText('Maria Gonzalez', 70, 150);
  g.font = '40px sans-serif'; g.fillText('Creative Director', 70, 215); g.fillText('Lumen Print Studio', 70, 280);
  g.fillText('+1 555 010 4477', 70, 440); g.fillText('maria@lumenprint.com', 70, 500); g.fillText('www.lumenprint.com', 70, 560);
  g.fillText('IG: lumenprint', 640, 440); g.fillText('@mariag', 640, 500);
  return c.toDataURL('image/jpeg', 0.92).split(',')[1];
});

(async () => {
  let app = await launch(); let win = await app.firstWindow();
  const errors = []; win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 });
  await win.waitForSelector('body[data-state=ready]');
  await win.click('#mode-wallet'); await win.waitForSelector('.wallet-home'); assert.match(await win.innerText('.wallet-home'), /No cards yet/); log('the wallet starts empty');

  const file = path.join(data, 'table.jpg'); fs.writeFileSync(file, Buffer.from(await makePhoto(win), 'base64'));
  const chooser = win.waitForEvent('filechooser'); await win.click('text=Add from a picture…'); await (await chooser).setFiles(file);
  await win.waitForSelector('dialog.scan .corner-canvas'); assert.match(await win.innerText('dialog.scan'), /Check the four corners/); log('the card is found in the photo');
  await win.screenshot({ path: path.join(shots, 'w1-corners.png') });
  await win.click('dialog.scan >> text=Use this'); await win.waitForSelector('dialog.scan >> text=Is there a back'); log('it asks about a back');
  await win.click('dialog.scan >> text=No, keep it as it is');
  await win.waitForSelector('dialog.scan >> text=Which site is @mariag on?', { timeout: 90000 });
  await win.screenshot({ path: path.join(shots, 'w1b-which-site.png') });
  await win.selectOption('dialog.scan select', 'X'); await win.click('dialog.scan >> text=Add the link'); log('a name with no site is asked about');
  await win.waitForSelector('#w-name', { timeout: 90000 });
  const read = {}; for (const k of ['name', 'title', 'company', 'phone', 'email', 'website']) read[k] = await win.inputValue(`#w-${k}`);
  assert.equal(read.name, 'Maria Gonzalez', JSON.stringify(read)); assert.equal(read.email, 'maria@lumenprint.com', JSON.stringify(read)); assert.match(read.phone, /555 010 4477/); assert.match(read.title, /Director/); assert.match(read.company, /Lumen/); log('the details are read off the card');
  const linkInputs = win.locator('.social-box .social-row input');
  const addresses = async () => linkInputs.evaluateAll((all) => all.map((i) => i.value));
  assert.deepEqual(await addresses(), ['https://www.instagram.com/lumenprint', 'https://x.com/mariag']); log('social links are read off the card into the list, not the website');
  await win.click('#w-social-add'); await win.selectOption('.social-box .social-row:nth-child(3) select', 'Threads'); await linkInputs.nth(2).fill('@maria.g');
  assert.match(await win.locator('.social-shown').nth(2).innerText(), /Saved as https:\/\/www\.threads\.com\/@maria\.g/); log('a handle is shown as the address it will be saved as');
  await win.locator('.social-box .social-row').nth(1).locator('text=Remove').click(); assert.equal(await linkInputs.count(), 2); log('a link is removed');

  await win.fill('#w-groups', 'Vendors'); await win.fill('#w-tags', 'print, spring fair'); await win.fill('#w-notes', 'Met at the spring fair');
  await win.screenshot({ path: path.join(shots, 'w2-detail.png') });
  await win.click('text=Pick the photo or logo…'); await win.click('dialog.scan >> text=Use this'); await win.waitForSelector('.contact-photo'); log('a photo or logo is cut from the card');
  await win.click('text=Back to the wallet'); await win.waitForSelector('.tile');
  await win.fill('input[type=search]', 'spring lumen'); assert.equal(await win.locator('.tile').count(), 1);
  await win.fill('input[type=search]', 'threads'); assert.equal(await win.locator('.tile').count(), 1);
  await win.fill('input[type=search]', 'bakery'); assert.equal(await win.locator('.tile').count(), 0); await win.fill('input[type=search]', ''); log('search finds it by company and note');

  await win.click('text=Type one in'); await win.waitForSelector('#w-name'); await win.fill('#w-name', 'Sam Poe'); await win.click('text=Back to the wallet'); await win.waitForSelector('.tile');
  assert.equal(await win.locator('.tile').count(), 2); await win.selectOption('select[aria-label=Group]', 'Vendors'); assert.equal(await win.locator('.tile').count(), 1); await win.selectOption('select[aria-label=Group]', ''); log('a typed card and group filter work');
  await win.screenshot({ path: path.join(shots, 'w3-gallery.png') });

  await win.click('#mode-mine'); await win.waitForSelector('#welcome:not([hidden])'); await win.click('#mode-wallet'); log('switching back and forth works');
  await app.close(); app = await launch(); win = await app.firstWindow(); await win.waitForSelector('body[data-state=ready]');
  await win.click('#mode-wallet'); await win.waitForSelector('.tile'); assert.equal(await win.locator('.tile').count(), 2); log('after a restart both cards are there');
  await win.locator('.tile', { hasText: 'Maria' }).click(); await win.waitForSelector('.face img'); assert.equal(await win.inputValue('#w-notes'), 'Met at the spring fair');
  assert.deepEqual(await win.locator('.social-box .social-row input').evaluateAll((all) => all.map((i) => i.value)), ['https://www.instagram.com/lumenprint', 'https://www.threads.com/@maria.g']); log('the links are still there after a restart');
  win.once('dialog', (d) => d.accept()); await win.click('button:has-text("Delete")'); await win.waitForSelector('.tile'); assert.equal(await win.locator('.tile').count(), 1); log('deleting removes it');
  await app.close();
  assert.deepEqual(errors.filter((e) => !/Autofill|DevTools/.test(e)), []);
  console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
