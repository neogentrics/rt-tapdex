'use strict';
// Pictures on your own card, in the real app: add one, cut its background off, undo, see it on the floating card, and make a card
// from a photo of a printed one.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-photo-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);

(async () => {
  const app = await electron.launch({ args: [root, '--no-sandbox'], env }); const win = await app.firstWindow();
  const errors = []; win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  const draw = (code) => win.evaluate((src) => { const c = document.createElement('canvas'); const g = c.getContext('2d'); new Function('c', 'g', src)(c, g); return c.toDataURL('image/jpeg', 0.92).split(',')[1]; }, code);
  const choose = async (click, file) => { const chooser = win.waitForEvent('filechooser'); await win.click(click); await (await chooser).setFiles(file); };

  const person = path.join(data, 'person.jpg');
  fs.writeFileSync(person, Buffer.from(await draw(`c.width = 600; c.height = 600; g.fillStyle = '#bed7eb'; g.fillRect(0, 0, 600, 600); g.fillStyle = '#3c2823'; g.beginPath(); g.arc(300, 225, 105, 0, 7); g.fill(); g.fillStyle = '#27407a'; g.beginPath(); g.ellipse(300, 560, 180, 200, 0, 0, 7); g.fill();`), 'base64'));

  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');
  await win.click('#tab-design'); await win.waitForSelector('.design-canvas');
  await choose('.design-bar >> text=+ Picture', person); await win.waitForSelector('text=Remove the background'); log('a picture is added to the card');
  const alphaOfCorner = () => win.evaluate(async () => {
    const card = (await window.tapdex.cards.get((await window.tapdex.cards.list()).value[0].id)).value;
    const item = card.design.front.items.find((i) => i.type === 'image'); if (!item) return null;
    const img = new Image(); img.src = item.src; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return { kind: item.src.slice(5, 14), corner: g.getImageData(5, 5, 1, 1).data[3], middle: g.getImageData(img.width / 2, img.height * 0.37, 1, 1).data[3] };
  });
  const saved = async (test) => { for (let i = 0; i < 80; i++) { const v = await alphaOfCorner(); if (v && test(v)) return v; await win.waitForTimeout(250); } throw new Error(`never saved: ${JSON.stringify(await alphaOfCorner())}`); };
  await saved((v) => v.kind === 'image/jpe');
  await win.click('text=Remove the background'); const cut = await saved((v) => v.kind === 'image/png'); assert.ok(cut.corner < 40 && cut.middle > 200, JSON.stringify(cut)); log(`the background is removed (corner ${cut.corner}, face ${cut.middle})`);
  await win.screenshot({ path: path.join(shots, 'h1-design.png') });
  await win.click('.design-bar >> text=Undo'); await saved((v) => v.kind === 'image/jpe'); await win.click('.design-bar >> text=Redo'); await saved((v) => v.kind === 'image/png'); log('undo and redo bring the picture back');
  await win.selectOption('.design-panel select >> nth=2', 'glass').catch(() => {}); await win.locator('.design-panel fieldset', { hasText: 'Finish' }).locator('select').selectOption('glass');
  await win.click('#tab-show'); await win.waitForSelector('#stage canvas'); await win.waitForTimeout(1500); await win.screenshot({ path: path.join(shots, 'h2-glass.png') }); log('the glass card is shown');

  const printed = path.join(data, 'printed.jpg');
  fs.writeFileSync(printed, Buffer.from(await draw(`c.width = 1600; c.height = 1200; g.fillStyle = '#4a3b2a'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#f5f2ea'; g.fillRect(250, 300, 1100, 630); g.fillStyle = '#222'; g.font = 'bold 72px sans-serif'; g.fillText('Sam Poe', 320, 450); g.font = '40px sans-serif'; g.fillText('Poe Design Studio', 320, 530); g.fillText('sam@poedesign.com', 320, 780); g.fillText('+1 555 010 9911', 320, 850);`), 'base64'));
  for (const [button, check] of [['Keep my design', 'image'], ['Use an app design', 'text']]) {
    await win.click('#btn-new'); await choose('#btn-photo-file', printed);
    await win.click('dialog.scan >> text=Use this'); await win.click(`dialog.scan >> text=${button}`); await win.waitForSelector('#f-name', { state: 'visible' });
    await win.waitForFunction(() => document.querySelector('#f-name').value === 'Sam Poe', null, { timeout: 90000 }); assert.equal(await win.inputValue('#f-email'), 'sam@poedesign.com');
    const types = await win.evaluate(async () => { const list = (await window.tapdex.cards.list()).value; const card = (await window.tapdex.cards.get(list.sort((a, b) => b.updated - a.updated)[0].id)).value; return card.design.front.items.map((i) => i.type); });
    assert.ok(types.includes(check), types.join()); log(`a card is made from a photo: ${button.toLowerCase()}`);
  }
  await win.waitForTimeout(3500); await win.click('#btn-new'); await win.screenshot({ path: path.join(shots, 'h3-welcome.png') });
  // New card pressed while an edit is still being saved: no error, and the edited card keeps its change.
  await win.click('#tab-details'); await win.locator('.card-item').first().click(); await win.waitForSelector('#f-name');
  const id = await win.locator('.card-item[aria-current=true]').getAttribute('data-id');
  await win.fill('#f-location', 'Lisbon'); await win.click('#btn-new'); await win.waitForTimeout(1200);
  assert.equal(await win.locator('#toast.on').count() ? await win.innerText('#toast') : '', '');
  assert.equal(await win.evaluate(async (i) => (await window.tapdex.cards.get(i)).value.person.location, id), 'Lisbon'); log('New card during a save keeps the edit and shows no error');
  await app.close(); assert.deepEqual(errors, []); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
